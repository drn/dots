import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, rm, symlink, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL, fileURLToPath } from "node:url";
import test from "node:test";

assert.ok(process.env.PI_SDK_ENTRY, "set PI_SDK_ENTRY to the installed Pi SDK dist/index.js");
const sdk = pathToFileURL(process.env.PI_SDK_ENTRY);
const pi = await import(sdk);
// Test Pi's real chat components, including native render caching and click-to-expand.
const { AssistantMessageComponent, ToolExecutionComponent } = pi;
const tuiEntry = createRequire(sdk).resolve("@earendil-works/pi-tui");
const { Container, stripTerminalSequences } = await import(pathToFileURL(tuiEntry));
const { initTheme, theme } = await import(new URL("modes/interactive/theme/theme.js", sdk));
const { createToolHtmlRenderer } = await import(new URL("core/export-html/tool-renderer.js", sdk));
initTheme("dark", false);
const plain = (lines) => lines.map((line) => line.replace(/\u001b\[[\d;]*m/g, "").trim()).filter(Boolean);
const tool = (text, details) => ({ content: [{ type: "text", text }], details });
const extension = fileURLToPath(new URL("../extensions/argus-focus/", import.meta.url));

async function start(t, { task = "fixture", mode = "tui", customTools, reason = "startup", codemode = false, agents = false } = {}) {
	const originalTask = process.env.ARGUS_TASK_ID;
	if (task === null) delete process.env.ARGUS_TASK_ID;
	else process.env.ARGUS_TASK_ID = task;
	t.after(() => {
		if (originalTask === undefined) delete process.env.ARGUS_TASK_ID;
		else process.env.ARGUS_TASK_ID = originalTask;
	});
	const cwd = await mkdtemp(join(tmpdir(), "argus-focus-"));
	t.after(() => rm(cwd, { recursive: true, force: true }));
	const agentDir = join(cwd, "agent");
	await mkdir(join(agentDir, "extensions"), { recursive: true });
	await symlink(extension, join(agentDir, "extensions", "argus-focus"), "dir");
	if (agents) for (const name of ["native-subagents", "dynamic-workflows"]) {
		await symlink(join(extension, "..", name), join(agentDir, "extensions", name), "dir");
	}
	const settingsManager = pi.SettingsManager.inMemory();
	const resourceLoader = new pi.DefaultResourceLoader({
		cwd, agentDir, settingsManager, noSkills: true, noPromptTemplates: true, noContextFiles: true,
		extensionFactories: codemode ? [{ name: "codemode", builtin: codemode === true, factory: pi.createCodemodeExtension({ models: false }) }] : [],
	});
	await resourceLoader.reload();
	assert.deepEqual(resourceLoader.getExtensions().errors, []);
	const { session } = await pi.createAgentSession({
		cwd, agentDir, resourceLoader, settingsManager, customTools,
		sessionManager: pi.SessionManager.inMemory(cwd), sessionStartEvent: { type: "session_start", reason },
	});
	t.after(() => session.dispose());
	const tui = new Container();
	const document = new Container();
	const header = new Container();
	const chat = new Container();
	for (const component of [header, new Container(), chat]) document.addChild(component);
	tui.addChild(document);
	tui.requestRender = () => {};
	const ui = { theme, setHeader: t.mock.fn((factory) => {
		header.clear();
		if (factory) header.addChild(factory(tui, theme));
	}), setWorkingIndicator: t.mock.fn(), notify: t.mock.fn(), requestRender() {} };
	await session.bindExtensions({ uiContext: ui, mode });
	const base = (name) => session.getToolDefinition(name);
	const renderer = (name) => session.extensionRunner.resolveToolRenderers(name, () => base(name));
	const command = () => session.extensionRunner.getCommand("argus-focus");
	const toggle = async (args) => command().handler(args, { mode, hasUI: true, ui });
	const row = (name, args, renderers = renderer(name)) => new ToolExecutionComponent(name, `${name}-fixture`, args, {}, renderers, ui, cwd);
	const mount = (component) => { chat.addChild(component); return component; };
	return { cwd, session, ui, tui, header, chat, mount, base, renderer, command, toggle, row };
}

test("does not register presentation or commands outside marked TUI sessions", async (t) => {
	for (const options of [{ task: null }, { task: "  " }, { mode: "rpc" }, { mode: "print" }, { mode: "json" }]) {
		await t.test(JSON.stringify(options), async (child) => {
			const { ui, command, renderer, base } = await start(child, options);
			assert.equal(ui.setHeader.mock.callCount(), 0);
			assert.equal(ui.setWorkingIndicator.mock.callCount(), 0);
			assert.equal(command(), undefined);
			assert.equal(renderer("read"), base("read"));
		});
	}
});

test("compacts a completed read and restores the existing row without rerunning the tool", async (t) => {
	const { cwd, session, ui, header, base, toggle, row } = await start(t, { reason: "resume" });
	assert.deepEqual(header.render(60), []);
	assert.equal(ui.setWorkingIndicator.mock.calls[0].arguments[0].frames.length, 1);
	const args = { path: "long-東京-😀-fixture.txt" };
	await writeFile(join(cwd, args.path), "CONTENTS\nsecond line\n");
	const result = await base("read").execute("read-fixture", args, undefined, undefined, {});
	session.sessionManager.appendMessage({ ...result, role: "toolResult", toolCallId: "read-fixture", toolName: "read", isError: false, timestamp: 1 });
	const entries = structuredClone(session.sessionManager.getEntries());
	const context = structuredClone(session.sessionManager.buildSessionContext());
	assert.equal(context.messages.at(-1)?.content[0].text, "CONTENTS\nsecond line\n");
	const native = row("read", args, base("read"));
	const focus = row("read", args);
	for (const component of [native, focus]) component.updateResult(result);
	// Stock read already hides contents when collapsed; its caption is still different.
	assert.deepEqual(plain(focus.render(80)), [`read · ${args.path}`]);
	assert.equal(plain(focus.render(12)).length, 1);
	assert.deepEqual(plain(focus.render(80)), [`read · ${args.path}`]);
	for (const component of [native, focus]) component.setExpanded(true);
	assert.deepEqual(focus.render(80), native.render(80));
	assert.ok(plain(focus.render(80)).includes("CONTENTS"));
	for (const component of [native, focus]) component.setExpanded(false);
	await toggle("off");
	assert.equal(ui.setHeader.mock.calls.at(-1).arguments[0], undefined);
	assert.equal(ui.setWorkingIndicator.mock.calls.at(-1).arguments[0], undefined);
	assert.deepEqual(focus.render(80), native.render(80));
	await toggle("status");
	assert.equal(ui.notify.mock.calls.at(-1).arguments[0], "Argus focus: off");
	await toggle("on");
	assert.deepEqual(plain(focus.render(80)), [`read · ${args.path}`]);
	assert.equal(await readFile(join(cwd, args.path), "utf8"), "CONTENTS\nsecond line\n");
	assert.deepEqual(session.sessionManager.getEntries(), entries);
	assert.deepEqual(session.sessionManager.buildSessionContext(), context);
});

test("retains native rendering for partial, failed, warning, truncated, image and shell output", async (t) => {
	const { base, row } = await start(t);
	const cases = [
		["read", { path: "fixture" }, tool("partial"), true],
		["read", { path: "fixture" }, { ...tool("permission denied"), isError: true }],
		["read", { path: "fixture" }, tool("placeholder", { imageUnsupportedByModel: "fixture" })],
		["read", { path: "fixture" }, { content: [{ type: "image", data: "", mimeType: "image/png" }] }],
		["read", { path: "fixture" }, tool("first\n\n[2 more lines in file. Use offset=2 to continue.]")],
		["ls", { path: "." }, tool("first\n\n[1 entries limit reached]", { entryLimitReached: 1 })],
		["bash", { command: "fixture" }, tool("warning: diagnostic with a zero exit status")],
		["bash", { command: "fixture" }, tool("stdout\nfile.py:1: \x1b[33mwarning: diagnostic\x1b[0m")],
		["bash", { command: "fixture" }, tool("raw partial", { truncation: { truncated: true } })],
		["bash", { command: "fixture" }, { ...tool("Command aborted"), isError: true }],
	];
	for (const [name, args, result, partial] of cases) {
		const native = row(name, args, base(name));
		const focus = row(name, args);
		for (const component of [native, focus]) component.updateResult(result, partial);
		assert.deepEqual(focus.render(80), native.render(80), `${name} must stay native for ${result.content[0].text}`);
	}
});

test("an existing compact row shows native notices if its result changes", async (t) => {
	const { base, row } = await start(t);
	const args = { pattern: "query" };
	const focus = row("grep", args);
	focus.updateResult(tool("fixture.txt:1: query"));
	assert.deepEqual(plain(focus.render(80)), ["grep · query"]);

	const native = row("grep", args, base("grep"));
	const limited = tool("fixture.txt:1: query\n\n[1 matches limit reached]", { matchLimitReached: 1 });
	for (const component of [focus, native]) component.updateResult(limited);
	assert.match(plain(native.render(80)).join("\n"), /matches limit reached/);
	assert.deepEqual(focus.render(80), native.render(80));
});

test("collapses supported rows but preserves native expansion for output and diffs", async (t) => {
	const { cwd, base, row } = await start(t);
	await writeFile(join(cwd, "fixture.txt"), "first\nsecond\n");
	const editArgs = { path: "fixture.txt", edits: [{ oldText: "second", newText: "changed" }] };
	const edit = await base("edit").execute("edit-fixture", editArgs, undefined, undefined, {});
	const cases = [
		["grep", { pattern: "first" }, tool("fixture.txt:1: first"), "first"],
		["find", { pattern: "*.txt" }, tool("fixture.txt"), "*.txt"],
		["ls", {}, tool("fixture.txt"), "."],
		["bash", { command: ":" }, tool("(no output)"), ":"],
		["write", { path: "fixture.txt", content: "new file body\nmore lines" }, tool("Successfully wrote fixture.txt"), "fixture.txt"],
		["edit", editArgs, edit, "fixture.txt"],
	];
	for (const [name, args, result, label] of cases) {
		const native = row(name, args, base(name));
		const focus = row(name, args);
		for (const component of [native, focus]) component.updateResult(result);
		assert.deepEqual(plain(focus.render(80)), [`${name} · ${label}`]);
		for (const component of [native, focus]) component.setExpanded(true);
		assert.deepEqual(focus.render(80), native.render(80), `expanded ${name} must match stock Pi`);
	}
	assert.equal(await readFile(join(cwd, "fixture.txt"), "utf8"), "first\nchanged\n");
});

test("reload decorates existing rows rendered before the new session_start", async (t) => {
	const { session, row, toggle } = await start(t);
	const args = { path: "reloaded.txt" };
	await toggle("off");
	let existing;
	await session.reload({ beforeSessionStart() {
		existing = row("read", args);
		existing.updateResult(tool("complete"));
		assert.deepEqual(plain(existing.render(80)), ["read reloaded.txt"]);
	} });
	assert.deepEqual(plain(existing.render(80)), ["read · reloaded.txt"]);
	await toggle("off");
	assert.deepEqual(plain(existing.render(80)), ["read reloaded.txt"]);
});

test("does not change native HTML export of a compacted search tool", async (t) => {
	const { cwd, base, renderer } = await start(t);
	const runExport = (getToolRenderers) => {
		const html = createToolHtmlRenderer({ cwd, theme, getToolRenderers });
		return [html.renderCall("grep-1", "grep", { pattern: "query" }),
			html.renderResult("grep-1", "grep", tool("fixture.txt:1: query").content, undefined, false)];
	};
	const native = runExport(base);
	assert.match(native[1].expanded, /fixture\.txt/);
	assert.deepEqual(runExport(renderer), native);
});

const codemodeHeader = "Script completed\nWall time 0.0 seconds\nOutput:\n";
const nestedCall = { id: "fixture/1", name: "read", args: '{"path":"fixture.txt"}', status: "ok" };
const codeResult = (output, details = { calls: [nestedCall] }) => ({
	content: [{ type: "text", text: codemodeHeader }, ...output], details,
});

test("compacts real Pi Codemode output and restores the script and output in place", async (t) => {
	const { cwd, base, renderer, row, toggle, session, tui, chat, mount } = await start(t, { codemode: true, reason: "resume" });
	assert.equal(session.getAllTools().find(({ name }) => name === "codemode").sourceInfo.path, "builtin:codemode");
	const args = { code: 'const value = "fixture detail";\ntext(value);' };
	const result = await base("codemode").execute("codemode-fixture", args);
	assert.equal(result.content[0].text.split("\n")[0], "Script completed");
	assert.deepEqual(result.details.calls, []);
	const native = row("codemode", args, base("codemode"));
	const focus = mount(row("codemode", args)); // Resumed: mounted before the first frame.
	for (const component of [native, focus]) component.updateResult(result);
	assert.ok(plain(native.render(80)).length > 1);
	assert.equal(tui.render(80).length, 1, "the complete tool row must have no blank lines");
	assert.deepEqual(plain(focus.render(80)), ["codemode · 0 calls"]);
	assert.equal(focus.render(8).length, 1);
	assert.equal(stripTerminalSequences(focus.render(8)[0]).length, 8);
	const adjacent = mount(row("codemode", args));
	adjacent.updateResult(result);
	assert.deepEqual(plain(tui.render(80)), ["codemode · 0 calls", "codemode · 0 calls"]);
	assert.equal(tui.render(80).length, 2);
	chat.removeChild(adjacent);
	assert.equal(focus.handleMouse({ type: "click", button: "left", x: 3, y: 0, width: 80, height: 1 })?.handled, true);
	native.setExpanded(true);
	assert.deepEqual(focus.render(80), native.render(80));
	assert.ok(plain(focus.render(80)).includes("fixture detail"));
	for (const component of [native, focus]) component.setExpanded(false);
	await toggle("off");
	assert.deepEqual(focus.render(80), native.render(80));
	await toggle("on");
	assert.deepEqual(plain(focus.render(80)), ["codemode · 0 calls"]);
	const exportRow = (getToolRenderers) => {
		const html = createToolHtmlRenderer({ cwd, theme, getToolRenderers });
		const call = html.renderCall("codemode-fixture", "codemode", args);
		return [call, html.renderResult("codemode-fixture", "codemode", result.content, result.details, false)];
	};
	const stock = exportRow(base);
	assert.match(stock[1].expanded, /fixture detail/);
	assert.deepEqual(exportRow(renderer), stock);
});

test("summarizes nested Codemode calls only when no output needs attention", async (t) => {
	const { base, row, tui, mount } = await start(t, { codemode: true });
	const args = { code: "text(await tools.read({ path: 'fixture.txt' }));" };
	const native = row("codemode", args, base("codemode"));
	const focus = mount(row("codemode", args));
	tui.render(80);
	const output = [{ type: "text", text: "fixture contents" }];
	focus.updateResult(codeResult(output));
	assert.deepEqual(plain(focus.render(80)), ["codemode · 1 call"]);
	focus.updateResult(codeResult(output, { calls: [nestedCall, { ...nestedCall, id: "fixture/2" }] }));
	assert.deepEqual(plain(focus.render(80)), ["codemode · 2 calls"]);
	const cases = [
		[codeResult(output), true],
		[{ ...codeResult(output), isError: true }],
		...["error", "cancelled", "running"].map((status) => [codeResult(output, { calls: [{ ...nestedCall, status }] })]),
		[codeResult(output, { calls: [nestedCall], fullOutputPath: "/tmp/full" })],
		[codeResult([{ type: "text", text: "Warning: truncated output" }])],
		[codeResult([{ type: "text", text: "output\n\u001b[33mWARN: a diagnostic\u001b[0m" }])],
		[codeResult([{ type: "text", text: "file.py:1: warning: deprecated API" }])],
		[codeResult([{ type: "text", text: "worker traceback follows:\nTraceback (most recent call last):" }])],
		[codeResult([{ type: "text", text: "[Image saved to /tmp/image.png (png)]" }])],
		[codeResult([{ type: "image", data: "", mimeType: "image/png" }])],
		[codeResult(output, {})],
		[codeResult(output, { calls: [nestedCall], futureNotice: true })],
		[tool("old result format", { calls: [nestedCall] })],
	];
	for (const [result, partial] of cases) {
		for (const component of [native, focus]) component.updateResult(result, partial);
		assert.deepEqual(focus.render(80), native.render(80), JSON.stringify(result));
	}
});

test("keeps native Codemode output outside the marked TUI and for a same-name inline tool", async (t) => {
	for (const options of [{ codemode: true, mode: "rpc" }, { codemode: "inline" }]) {
		await t.test(JSON.stringify(options), async (child) => {
			const { base, renderer, row } = await start(child, options);
			assert.equal(renderer("codemode"), base("codemode"));
			const native = row("codemode", { code: 'text("native fixture")' });
			native.updateResult(codeResult([{ type: "text", text: "native fixture" }]));
			assert.ok(plain(native.render(80)).includes("native fixture"));
		});
	}
});

test("compacts an actual successful script run but leaves its output expandable", async (t) => {
	const { base, row, toggle } = await start(t);
	const args = { command: "for word in hello world; do printf '%s\\n' \"$word\"; done" };
	const result = await base("bash").execute("bash-fixture", args);
	assert.match(result.content[0].text, /hello\nworld/);
	const native = row("bash", args, base("bash"));
	const focus = row("bash", args);
	for (const component of [native, focus]) component.updateResult(result);
	assert.deepEqual(plain(focus.render(120)), [`bash · ${args.command}`]);
	for (const component of [native, focus]) component.setExpanded(true);
	assert.deepEqual(focus.render(120), native.render(120));
	assert.ok(plain(focus.render(120)).includes("world"));
	for (const component of [native, focus]) component.setExpanded(false);
	await toggle("off");
	assert.deepEqual(focus.render(120), native.render(120));
});

const agentOutput = {
	subagent: (agents) => tool(`Subagent results (untrusted data):\n${JSON.stringify(agents, null, 2)}`),
	workflow: (agents, outcome = "review output") => tool(JSON.stringify({ workflow: 1, status: "done", outcome, agents }), {}),
};

test("compacts only clean completed bundled workflow and subagent results in chat", async (t) => {
	const { base, mount, row, toggle, tui } = await start(t, { agents: true });
	tui.render(80); // Attach first; these rows are added live.
	for (const name of ["workflow", "subagent"]) {
		const args = name === "workflow" ? { title: "fixture", script: "return 42;" } : { tasks: [{ prompt: "review fixture" }] };
		const success = name === "workflow"
			? { label: "Reviewer", phase: "review", model: "fixture/model", status: "done" }
			: { status: "ok", output: "review output" };
		const diagnostic = (text) => name === "workflow" ? agentOutput.workflow([success], text)
			: agentOutput.subagent([{ ...success, output: text }]);
		const good = agentOutput[name]([success]);
		const native = row(name, args, base(name));
		const focus = mount(row(name, args));
		for (const component of [native, focus]) component.updateResult(good);
		assert.deepEqual(plain(focus.render(80)), [`${name} · 1 agent completed`]);
		assert.equal(focus.handleMouse({ type: "click", button: "left", x: 3, y: 0, width: 80, height: 1 })?.handled, true);
		native.setExpanded(true);
		assert.deepEqual(focus.render(80), native.render(80));
		assert.match(plain(focus.render(80)).join(" "), /review output/);
		for (const component of [native, focus]) component.setExpanded(false);
		await toggle("off");
		assert.deepEqual(focus.render(80), native.render(80));
		await toggle("on");
		for (const [result, partial] of [
			[good, true], [{ ...good, isError: true }],
			[agentOutput[name]([success, { status: "cancelled" }])],
			[agentOutput[name]([success, { status: name === "workflow" ? "failed" : "error" }])],
			[diagnostic("warning: diagnostic")],
			[diagnostic(name === "workflow" ? "clipped…" : "clipped… [truncated]")],
			[tool("unrecognized successful result")],
		]) {
			for (const component of [native, focus]) component.updateResult(result, partial);
			assert.deepEqual(focus.render(80), native.render(80), `${name}: ${result.content[0].text}`);
		}
	}
});

test("preserves same-name third-party tool output", async (t) => {
	const replacement = { ...pi.createReadToolDefinition(process.cwd()), name: "subagent" };
	const { base, row, mount, tui } = await start(t, { customTools: [replacement] });
	const args = { path: "fixture.txt" };
	const native = row("subagent", args, base("subagent"));
	const focus = mount(row("subagent", args));
	tui.render(80);
	for (const component of [native, focus]) component.updateResult(agentOutput.subagent([{ status: "ok", output: "fixture" }]));
	assert.deepEqual(focus.render(80), native.render(80));
});

test("condenses thinking only, including while streaming, and restores native reasoning on focus off", async (t) => {
	const { session, mount, tui, toggle } = await start(t);
	const native = new AssistantMessageComponent();
	const focus = mount(new AssistantMessageComponent(undefined, false, undefined, undefined, 1,
		session.extensionRunner.getMarkdownTransformers()));
	const message = {
		role: "assistant", stopReason: "toolUse", timestamp: 1,
		content: [
			{ type: "thinking", thinking: "Internal deliberation\n\nMany more internal details." },
			{ type: "text", text: "I'll check the output.\n\n```js\nconsole.log(42);\n```" },
			{ type: "toolCall", id: "fixture", name: "bash", arguments: { command: ":" } },
			{ type: "text", text: "This progress update is for you." },
		],
	};
	for (const streaming of [true, false]) {
		for (const component of [native, focus]) component.updateContent(message, streaming);
		const expected = plain(native.render(80)).filter((line) => !/Internal deliberation|Many more internal details/.test(line));
		const focused = plain(tui.render(80));
		assert.ok(focused.includes("Thinking…"));
		assert.deepEqual(focused.filter((line) => line !== "Thinking…"), expected);
		assert.ok(focused.some((line) => line.includes("console.log(42)")));
	}
	await toggle("off");
	assert.deepEqual(tui.render(80), native.render(80));
	await toggle("on");
	assert.ok(plain(tui.render(80)).includes("Thinking…"));
	assert.match(message.content[0].thinking, /Many more internal details/);
});

test("leaves a custom replacement for a built-in untouched", async (t) => {
	const read = pi.createReadToolDefinition(process.cwd());
	const { base, renderer } = await start(t, { customTools: [read] });
	assert.equal(renderer("read"), base("read"));
});
