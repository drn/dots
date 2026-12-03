// Run with PI_SDK_ENTRY=/path/to/pi-coding-agent/dist/index.js node --test pi/agent/tests/subagent.integration.mjs
import assert from "node:assert/strict";
import { once } from "node:events";
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";

const extensionsDir = new URL("../extensions/", import.meta.url);
function terminalContext(t) {
	return {
		mode: "tui", hasUI: true,
		ui: { confirm: t.mock.fn(() => assert.fail("Delegation must not ask for approval")) },
	};
}
const diff = "diff --git a/fixture.txt b/fixture.txt\n-old behavior\n+new behavior";
const prompts = ["Review Alpha", "Review Bravo", "Review Charlie"];
const holdPrompt = "Hold open until cancelled";
const input = {
	tasks: prompts.map((prompt, index) => index === 1 ? { prompt, model: "fixture/other/model" } : { prompt }),
	reference: diff,
};

function sendCompletion(res, model, delta, finishReason) {
	const common = { id: "fixture", object: "chat.completion.chunk", created: 1, model };
	res.writeHead(200, { "Content-Type": "text/event-stream" });
	for (const chunk of [
		{ choices: [{ index: 0, delta: { role: "assistant", ...delta }, finish_reason: null }] },
		{ choices: [{ index: 0, delta: {}, finish_reason: finishReason }] },
		{ choices: [], usage: { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15 } },
	]) res.write(`data: ${JSON.stringify({ ...common, ...chunk })}\n\n`);
	res.end("data: [DONE]\n\n");
}

function toolCall(name, args) {
	return { tool_calls: [{ index: 0, id: name + "-1", type: "function", function: { name, arguments: JSON.stringify(args) } }] };
}

function messageText(message) {
	return typeof message.content === "string" ? message.content : message.content.map((block) => block.text).join("\n");
}

function startFixture() {
	const arrivals = [];
	const requests = [];
	const holdStarted = Promise.withResolvers();
	const holdClosed = Promise.withResolvers();
	let arrivalDeadline;
	const fixture = createServer(async (req, res) => {
		let json = "";
		for await (const chunk of req) json += chunk;
		const body = JSON.parse(json);
		requests.push({ body, auth: req.headers.authorization });
		const last = body.messages.at(-1);
		const user = body.messages.find(({ role }) => role === "user");
		const text = messageText(user);
		if (text === holdPrompt) {
			res.once("close", holdClosed.resolve);
			holdStarted.resolve();
			return;
		}
		const prompt = prompts.find((candidate) => text.includes(candidate));
		if (last.role === "user") {
			arrivals.push({ res, model: body.model, prompt });
			if (arrivals.length === 1) {
				arrivalDeadline = setTimeout(() => {
					const batch = arrivals.splice(0);
					const diagnostic = `Parallel arrivals before deadline: ${batch.map((item) => item.prompt).join(", ")}`;
					for (const item of batch) sendCompletion(item.res, item.model, { content: diagnostic }, "stop");
				}, 3_000).unref();
			}
			if (arrivals.length !== 3) return;
			clearTimeout(arrivalDeadline);
			for (const arrival of arrivals.splice(0).reverse()) {
				if (arrival.prompt === prompts[0]) {
					// The model requests a mutation anyway; the child must reject it.
					sendCompletion(arrival.res, arrival.model, toolCall("write", { path: "fixture.txt", content: "modified" }), "tool_calls");
				} else {
					sendCompletion(arrival.res, arrival.model, toolCall("read", { path: "fixture.txt" }), "tool_calls");
				}
			}
		} else {
			sendCompletion(res, body.model, { content: `${prompt}: ${last.content}` }, "stop");
		}
	});
	fixture.listen(0, "127.0.0.1");
	return { fixture, requests, holdStarted: holdStarted.promise, holdClosed: holdClosed.promise };
}

async function loadTool(pi, cwd, agentDir, name, directory) {
	const extension = fileURLToPath(new URL(`${directory}/index.ts`, extensionsDir));
	const settingsManager = pi.SettingsManager.inMemory();
	const loader = new pi.DefaultResourceLoader({
		cwd, agentDir, settingsManager, additionalExtensionPaths: [extension],
		noExtensions: true, noSkills: true, noPromptTemplates: true, noThemes: true, noContextFiles: true,
	});
	await loader.reload();
	const { extensions, errors } = loader.getExtensions();
	assert.deepEqual(errors, []);
	const tool = extensions.flatMap(({ tools }) => [...tools.values()]).find(({ definition }) => definition.name === name);
	assert.ok(tool, `Pi loaded and registered ${name}`);
	return tool.definition;
}

test("Pi SDK runs three isolated reviewers through a runtime-configured provider", { timeout: 15_000 }, async (t) => {
	assert.ok(process.env.PI_SDK_ENTRY, "set PI_SDK_ENTRY to the installed Pi SDK dist/index.js");
	const pi = await import(pathToFileURL(process.env.PI_SDK_ENTRY).href);
	const root = await mkdtemp(join(tmpdir(), "pi-subagent-fixture-"));
	const cwd = join(root, "workspace");
	const agentDir = join(root, "agent");
	t.after(() => rm(root, { force: true, recursive: true }));
	await Promise.all([mkdir(cwd), mkdir(agentDir)]);
	await writeFile(join(cwd, "fixture.txt"), "original file\n");
	const { fixture, requests, holdStarted, holdClosed } = startFixture();
	t.after(() => { fixture.closeAllConnections(); fixture.close(); });
	await once(fixture, "listening");
	const tool = await loadTool(pi, cwd, agentDir, "subagent", "native-subagents");
	const runtime = await pi.ModelRuntime.create({ modelsPath: join(agentDir, "models.json"), authPath: join(agentDir, "auth.json") });
	const modelRegistry = new pi.ModelRegistry(runtime);
	// Register only in memory, not in models.json or global config.
	modelRegistry.registerProvider("fixture", {
		baseUrl: `http://127.0.0.1:${fixture.address().port}/v1`,
		apiKey: "fixture-key", api: "openai-completions",
		models: ["default", "other/model"].map((id) => ({
			id, name: id, input: ["text"], reasoning: false, contextWindow: 16_000, maxTokens: 2_000,
			cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
		})),
	});
	const model = modelRegistry.find("fixture", "default");
	assert.ok(model);
	const ctx = { cwd, model, modelRegistry, scopedModels: [], mode: "print", hasUI: false };
	const signal = new AbortController().signal;
	const execute = (overrides, args = input) => tool.execute("fixture-call", args, signal, undefined, { ...ctx, ...overrides });

	assert.equal(tool.exposure, "model-only");
	await assert.rejects(execute({ scopedModels: [{ model }] }), /outside/);
	assert.equal(requests.length, 0);

	const terminal = terminalContext(t);
	for (const context of [undefined, terminal]) {
		const result = await execute(context);
		assertReviewBatch(result, requests.splice(0));
	}
	assert.equal(terminal.ui.confirm.mock.callCount(), 0);
	const controller = new AbortController();
	const pending = tool.execute("cancel-fixture", { tasks: [{ prompt: holdPrompt }] }, controller.signal, undefined, {
		...ctx, ...terminal,
	});
	await Promise.race([holdStarted, pending.then(() => assert.fail("Cancellation fixture did not start"))]);
	controller.abort();
	assert.match((await pending).content[0].text, /"status": "cancelled"/);
	await holdClosed;
	assert.equal(terminal.ui.confirm.mock.callCount(), 0);
	assert.equal(await readFile(join(cwd, "fixture.txt"), "utf8"), "original file\n");
	assert.deepEqual(await readdir(cwd), ["fixture.txt"]);
});

function assertReviewBatch(result, requests) {
	const payload = JSON.parse(result.content[0].text.split("\n").slice(1).join("\n"));
	assert.equal(result.isError, false, result.content[0].text);
	assert.equal(requests.length, 6, result.content[0].text);
	assert.equal(result.usage.totalTokens, 90);
	assert.deepEqual(payload.map(({ status, model }) => [status, model]), [
		["ok", "fixture/default"], ["ok", "fixture/other/model"], ["ok", "fixture/default"],
	]);
	assert.match(payload[0].output, /^Review Alpha: .*write/is);
	for (const [index, finding] of payload.entries()) {
		assert.ok(finding.output.startsWith(prompts[index]));
		if (index !== 0) assert.match(finding.output, /original file/);
	}
	for (const { body, auth } of requests) {
		assert.equal(auth, "Bearer fixture-key");
		assert.deepEqual(body.tools.map(({ function: { name } }) => name).sort(), ["find", "grep", "ls", "read"]);
		assert.deepEqual(body.messages.map(({ role }) => role), body.messages.length === 2
			? ["system", "user"] : ["system", "user", "assistant", "tool"]);
		const [user] = body.messages.filter(({ role }) => role === "user");
		assert.ok(messageText(user).includes(diff));
		const included = prompts.filter((prompt) => JSON.stringify(body.messages).includes(prompt));
		assert.equal(included.length, 1);
		assert.equal(body.model, included[0] === prompts[1] ? "other/model" : "default");
	}
}

test("Pi SDK runs workflow phases without confirmation in terminal and print modes", { timeout: 15_000 }, async (t) => {
	assert.ok(process.env.PI_SDK_ENTRY, "set PI_SDK_ENTRY to the installed Pi SDK dist/index.js");
	const pi = await import(pathToFileURL(process.env.PI_SDK_ENTRY).href);
	const root = await mkdtemp(join(tmpdir(), "pi-workflow-fixture-"));
	t.after(() => rm(root, { force: true, recursive: true }));
	const agentDir = join(root, "agent");
	await mkdir(agentDir);
	const previousAgentDir = process.env.PI_CODING_AGENT_DIR;
	process.env.PI_CODING_AGENT_DIR = agentDir;
	t.after(() => {
		if (previousAgentDir === undefined) delete process.env.PI_CODING_AGENT_DIR;
		else process.env.PI_CODING_AGENT_DIR = previousAgentDir;
	});
	const requests = [];
	const holdStarted = Promise.withResolvers();
	const holdClosed = Promise.withResolvers();
	const localInstructions = "This local instruction must never enter a workflow child.";
	await writeFile(join(root, "AGENTS.md"), localInstructions);
	const fixture = createServer(async (req, res) => {
		let json = "";
		for await (const chunk of req) json += chunk;
		const body = JSON.parse(json);
		requests.push(body);
		const prompt = messageText(body.messages.find(({ role }) => role === "user"));
		if (prompt === holdPrompt) {
			res.once("close", holdClosed.resolve);
			holdStarted.resolve();
			return;
		}
		const content = prompt.startsWith("Research") ? "Fixture finding" : "Fixture summary";
		sendCompletion(res, body.model, { content }, "stop");
	});
	t.after(() => { fixture.closeAllConnections(); fixture.close(); });
	fixture.listen(0, "127.0.0.1");
	await once(fixture, "listening");
	await writeFile(join(agentDir, "models.json"), JSON.stringify({ providers: { fixture: {
		baseUrl: `http://127.0.0.1:${fixture.address().port}/v1`, apiKey: "fixture-key", api: "openai-completions",
		models: [{ id: "workflow-model", name: "Workflow fixture" }],
	} } }));
	const runtime = await pi.ModelRuntime.create({ modelsPath: join(agentDir, "models.json"), authPath: join(agentDir, "auth.json") });
	const model = new pi.ModelRegistry(runtime).find("fixture", "workflow-model");
	assert.ok(model);
	const tool = await loadTool(pi, root, agentDir, "workflow", "dynamic-workflows");
	const phases = [{ title: "Research", tasks: ["Research fixture"] }, { title: "Synthesis", tasks: ["Summarize"] }];
	const execute = (ctx, input = phases, signal) => tool.execute("workflow-fixture", { phases: input }, signal, undefined, { cwd: root, ...ctx });
	const headless = { mode: "print", hasUI: false };
	await assert.rejects(execute({ ...headless, model }, []));
	assert.match((await execute(headless)).content[0].text, /Select a model/);
	assert.equal(requests.length, 0);

	const terminal = terminalContext(t);
	for (const ctx of [headless, terminal]) {
		const result = await execute({ ...ctx, model });
		assert.deepEqual(JSON.parse(result.content[0].text).map(({ tasks }) => tasks), [
			[{ output: "Fixture finding" }], [{ output: "Fixture summary" }],
		]);
		assert.equal(requests.length, 2);
		const [research, synthesis] = requests.splice(0);
		for (const body of [research, synthesis]) {
			assert.equal(body.model, "workflow-model");
			assert.ok(!JSON.stringify(body.messages).includes(localInstructions));
			assert.deepEqual(body.tools.map(({ function: { name } }) => name).sort(), ["find", "grep", "ls", "read"]);
		}
		assert.match(messageText(synthesis.messages.find(({ role }) => role === "user")), /Fixture finding/);
	}
	assert.equal(terminal.ui.confirm.mock.callCount(), 0);

	const controller = new AbortController();
	const pending = execute({ ...headless, model }, [{ title: "Hold", tasks: [holdPrompt] }, phases[1]], controller.signal);
	const rejection = assert.rejects(pending, { name: "AbortError" });
	await Promise.race([holdStarted.promise, rejection.then(() => assert.fail("Workflow cancelled before fixture started"))]);
	controller.abort();
	await rejection;
	await holdClosed.promise;
	assert.equal(requests.length, 1);
});
