// PI_SDK_ENTRY=/path/to/pi-coding-agent/dist/index.js node --test pi/agent/tests/dynamic-workflow.integration.mjs
import assert from "node:assert/strict";
import { once } from "node:events";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";

const extension = fileURLToPath(new URL("../extensions/dynamic-workflows/index.ts", import.meta.url));
const script = `
phase('Discovery');
const paths = await agent('discover', { model: 'fixture/cheap', schema: { type: 'array', items: { type: 'string' } } });
phase('Implement');
return await pipeline(paths, (path) => agent('change ' + path, { files: [path] }));
`;

function completion(res, model, delta, reason) {
	res.writeHead(200, { "Content-Type": "text/event-stream" });
	for (const [message, finish_reason] of [[{ role: "assistant", ...delta }, null], [{}, reason]]) {
		const chunk = { id: "fixture", object: "chat.completion.chunk", created: 1, model, choices: [{ index: 0, delta: message, finish_reason }] };
		res.write(`data: ${JSON.stringify(chunk)}\n\n`);
	}
	res.end("data: [DONE]\n\n");
}

function call(name, args, id) {
	return { tool_calls: [{ index: 0, id, type: "function", function: { name, arguments: JSON.stringify(args) } }] };
}

const message = (body) => JSON.stringify(body.messages.findLast(({ role }) => role === "user")?.content);
const system = (body) => JSON.stringify(body.messages.filter(({ role }) => role === "system"));
const keywordLaunch = "Verify workflow isolation using dynamic workflows";

function fixtureHandler(requests, hold) {
	return async (req, res) => {
		let raw = "";
		for await (const chunk of req) raw += chunk;
		const body = JSON.parse(raw);
		requests.push(body);
		const input = message(body);
		const last = body.messages.at(-1);
		const send = (delta, reason = "stop") => completion(res, body.model, delta, reason);
		if (last.role === "user" && input.includes("model tiered:")) {
			return send(call("workflow", { title: "fixture", script }, "workflow-fixture"), "tool_calls");
		}
		if (last.role === "user" && input.includes(keywordLaunch)) {
			const isolate = `
if (typeof process !== 'undefined' || typeof require !== 'undefined' || typeof fetch !== 'undefined' || Object.keys(tools).length) throw Error('host access');
try { await agent('must not run', { model: 'fixture/missing' }); }
catch (error) { return error.message; }
throw Error('invalid model accepted');`;
			return send(call("workflow", { title: "isolation", script: isolate }, "workflow-isolation"), "tool_calls");
		}
		if (last.role === "user" && input.includes("Workflow: reject wrong shape")) {
			const validate = `
await agent('discover', { schema: { type: 'object', required: ['files'], properties: { files: { type: 'array' } } } });
await agent('must not run');`;
			return send(call("workflow", { title: "shape", script: validate }, "workflow-shape"), "tool_calls");
		}
		if (last.role === "user" && input.includes("What is workflow")) {
			return send(call("workflow", { title: "unauthorized", script }, "unauthorized-fixture"), "tool_calls");
		}
		if (last.role === "user" && input.includes("Workflow: stop after write")) {
			const script = `return await agent('hold after edit', { files: ['retained.txt'] });`;
			return send(call("workflow", { title: "cancellation", script }, "workflow-cancel"), "tool_calls");
		}
		if (input.includes("hold after edit")) {
			if (last.role === "user") return send(call("write", { path: "retained.txt", content: "already changed" }, "retained-write"), "tool_calls");
			res.once("close", hold.closed.resolve);
			hold.written.resolve();
			return;
		}
		if (last.role === "user" && input.includes("discover")) return send({ content: '["blocked.txt","allowed.txt"]' });
		if (last.role === "user" && input.includes("change ")) {
			const path = input.includes("blocked.txt") ? "blocked.txt" : "allowed.txt";
			return send(call("write", { path, content: "changed" }, "child-write"), "tool_calls");
		}
		if (last.role === "tool" && input.includes("change ")) return send({ content: JSON.stringify(last.content) });
		send({ content: "done" });
	};
}

async function createParent(t, dir, server, writes, bindings = { mode: "print" }) {
	const pi = await import(pathToFileURL(process.env.PI_SDK_ENTRY).href);
	const settingsManager = pi.SettingsManager.inMemory({ retry: { enabled: false } });
	const modelRuntime = await pi.ModelRuntime.create({ modelsPath: join(dir, "models.json"), authPath: join(dir, "auth.json") });
	const registry = new pi.ModelRegistry(modelRuntime);
	registry.registerProvider("fixture", {
		baseUrl: `http://127.0.0.1:${server.address().port}/v1`, apiKey: "fixture-key", api: "openai-completions",
		models: ["smart", "cheap"].map((id, i) => ({
			id, name: id, input: ["text"], reasoning: false, contextWindow: 16_000, maxTokens: 2_000,
			cost: { input: i ? 0.5 : 1, output: i ? 1 : 2, cacheRead: 0, cacheWrite: 0 },
		})),
	});
	const loader = new pi.DefaultResourceLoader({
		cwd: dir, agentDir: dir, settingsManager, noExtensions: true, noSkills: true, noPromptTemplates: true, noThemes: true, noContextFiles: true,
		additionalExtensionPaths: [extension], extensionFactories: [(api) => {
			api.on("tool_call", (event) => {
				if (event.toolName !== "write") return;
				writes.push([event.input.path, event.parentToolCallId]);
				if (event.input.path === "blocked.txt") return { block: true, reason: "fixture denial" };
			});
		}],
	});
	await loader.reload();
	assert.deepEqual(loader.getExtensions().errors, []);
	const { session } = await pi.createAgentSession({
		cwd: dir, agentDir: dir, modelRuntime, model: registry.find("fixture", "smart"), settingsManager,
		resourceLoader: loader, sessionManager: pi.SessionManager.inMemory(dir),
	});
	t.after(() => session.dispose());
	await session.bindExtensions(bindings);
	return session;
}

function toolResult(session, id) {
	return session.messages.findLast((entry) => entry.role === "toolResult" && entry.toolCallId === id);
}

function toolNames(body) {
	return body.tools?.map(({ function: { name } }) => name) ?? [];
}

test("real Pi SDK runs a tiered script, validates discovery, and routes writes through parent hooks", { timeout: 15_000 }, async (t) => {
	assert.ok(process.env.PI_SDK_ENTRY, "set PI_SDK_ENTRY to the installed Pi SDK");
	const dir = await mkdtemp(join(tmpdir(), "pi-dynamic-workflow-"));
	t.after(() => rm(dir, { force: true, recursive: true }));
	const requests = [];
	const writes = [];
	const hold = { closed: Promise.withResolvers(), written: Promise.withResolvers() };
	const server = createServer(fixtureHandler(requests, hold)).listen(0, "127.0.0.1");
	t.after(() => { server.closeAllConnections(); server.close(); });
	await once(server, "listening");
	const session = await createParent(t, dir, server, writes);

	await session.prompt("What is workflow?");
	const denied = toolResult(session, "unauthorized-fixture");
	assert.equal(denied.isError, true);
	assert.match(denied.content[0].text, /direct user request/);
	assert.equal(requests.filter((body) => message(body).includes("discover")).length, 0);

	await session.prompt("model tiered: use the fixture");
	const tieredRequest = requests.find((body) => message(body).includes("model tiered: use the fixture"));
	assert.match(system(tieredRequest), /scoped catalog/);
	assert.match(system(tieredRequest), /fixture\/cheap/);
	const launched = toolResult(session, "workflow-fixture");
	assert.equal(launched.isError, false, JSON.stringify(launched.content));
	const payload = JSON.parse(launched.content[0].text);
	assert.equal(payload.status, "done");
	assert.match(payload.outcome, /fixture denial/);
	assert.deepEqual(payload.agents.map(({ model }) => model), ["fixture/cheap", "fixture/smart", "fixture/smart"]);
	assert.equal(requests.find((body) => message(body).includes("discover")).model, "cheap");
	assert.ok(!toolNames(requests.find((body) => message(body).includes("discover"))).includes("write"));
	for (const body of requests.filter((entry) => message(entry).includes("change "))) {
		assert.ok(toolNames(body).includes("write"));
		assert.ok(!toolNames(body).includes("workflow"));
	}
	assert.equal(writes.length, 2);
	assert.deepEqual(writes.map(([path]) => path).sort(), ["allowed.txt", "blocked.txt"]);
	assert.ok(writes.every(([, parent]) => parent === "workflow-fixture"));
	const nested = launched.nestedCalls.calls.filter(({ name }) => name === "write");
	assert.equal(new Set(nested.map(({ id }) => id)).size, 2);
	assert.equal(await readFile(join(dir, "allowed.txt"), "utf8"), "changed");
	await assert.rejects(readFile(join(dir, "blocked.txt")), { code: "ENOENT" });

	const confirm = t.mock.fn(() => assert.fail("Workflow must not ask for approval"));
	const tui = await createParent(t, dir, server, writes, { mode: "tui", uiContext: { confirm, setStatus() {} } });
	const injectedStart = requests.length;
	await tui.prompt(keywordLaunch, { source: "extension" });
	const injected = toolResult(tui, "workflow-isolation");
	assert.equal(injected.isError, true);
	assert.match(injected.content[0].text, /direct user request/);
	const injectedRequests = requests.slice(injectedStart);
	assert.ok(injectedRequests.every((body) => message(body).includes(keywordLaunch)), "extension input must not dispatch children");
	assert.doesNotMatch(system(injectedRequests[0]), /This user message triggered the workflow tool/);

	const start = requests.length;
	await tui.prompt(keywordLaunch);
	assert.equal(confirm.mock.callCount(), 0);
	const launchRequest = requests[start];
	assert.match(system(launchRequest), /Do not ask for workflow launch confirmation/);
	assert.doesNotMatch(system(launchRequest), /scoped catalog/);
	const isolation = toolResult(tui, "workflow-isolation");
	assert.equal(isolation.isError, false);
	const isolated = JSON.parse(isolation.content[0].text);
	assert.match(isolated.outcome, /fixture\/missing.*out of scope/);
	assert.deepEqual(isolated.agents, []);

	await tui.prompt("What is workflow?");
	const deniedAfterLaunch = toolResult(tui, "unauthorized-fixture");
	assert.equal(deniedAfterLaunch.isError, true);
	assert.match(deniedAfterLaunch.content[0].text, /direct user request/);
	assert.equal(requests.filter((body) => message(body).includes("discover")).length, 1);

	await session.prompt("Workflow: reject wrong shape");
	const wrongShape = toolResult(session, "workflow-shape");
	assert.equal(wrongShape.isError, true);
	assert.match(wrongShape.content[0].text, /did not match/);
	assert.equal(requests.filter((body) => message(body).includes("must not run")).length, 0);

	const pending = session.prompt("Workflow: stop after write");
	await hold.written.promise;
	await session.abort();
	await pending;
	await hold.closed.promise;
	assert.equal(await readFile(join(dir, "retained.txt"), "utf8"), "already changed");
});
