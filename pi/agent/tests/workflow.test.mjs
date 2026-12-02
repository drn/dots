import assert from "node:assert/strict";
import test from "node:test";
import { limits, runWorkflow, validatePhases } from "../extensions/dynamic-workflows/runtime.ts";

const phase = (...tasks) => ({ title: "Research", tasks });
const noProgress = () => {};

function gate() {
	let open;
	const ready = new Promise((resolve) => { open = resolve; });
	return { open, ready };
}

test("validates the whole plan, including the total across phases", () => {
	const full = Array(limits.tasks).fill("inspect");
	assert.equal(validatePhases([phase(...full)]), limits.tasks);
	for (const invalid of [
		[], [phase()], [phase("  ")], [phase("x".repeat(limits.prompt + 1))],
		[{ title: " ", tasks: ["inspect"] }],
		[phase(...full), phase("synthesize")], Array(limits.phases + 1).fill(phase("inspect")),
	]) {
		assert.throws(() => validatePhases(invalid));
	}
});

test("caps concurrency, preserves input order, and hands bounded results to the next phase", async () => {
	const first = gate();
	const rest = gate();
	const fourthStarted = gate();
	const started = [];
	const progress = [];
	const task = async (prompt) => {
		started.push(prompt);
		if (prompt === "one") await first.ready;
		if (prompt === "two" || prompt === "three") await rest.ready;
		if (prompt === "four") fourthStarted.open();
		if (prompt === "two") throw new Error("model error");
		if (prompt === "three") return "X".repeat(limits.result * 2);
		return prompt.startsWith("synthesize") ? "summary" : prompt;
	};
	const pending = runWorkflow(
		[phase("one", "two", "three", "four"), { title: "Summary", tasks: ["synthesize"] }],
		task, new AbortController().signal, (index) => progress.push(index),
	);
	try {
		assert.deepEqual(started, ["one", "two", "three"]);
		first.open();
		await fourthStarted.ready;
		assert.deepEqual(started, ["one", "two", "three", "four"]);
		assert.deepEqual(progress, [0]);
	} finally {
		first.open();
		rest.open();
	}
	const [research, summary] = await pending;
	assert.deepEqual(progress, [0, 1]);
	assert.deepEqual(research.tasks.slice(0, 2), [{ output: "one" }, { error: "model error" }]);
	assert.equal(research.tasks[2].output.length, limits.result);
	assert.match(research.tasks[2].output, /\[truncated\]$/);
	assert.deepEqual(research.tasks[3], { output: "four" });
	assert.match(started.at(-1), /^synthesize\n\nPrevious phase results/);
	assert.ok(started.at(-1).endsWith(JSON.stringify([research])));
	assert.deepEqual(summary.tasks, [{ output: "summary" }]);
});

test("cancellation reaches active tasks and leaves queued tasks and later phases unstarted", async () => {
	const controller = new AbortController();
	const started = [];
	const aborted = [];
	const pending = runWorkflow([phase("a", "b", "c", "d"), phase("later")], (prompt, signal) => {
		started.push(prompt);
		return new Promise((_, reject) => signal.addEventListener("abort", () => {
			aborted.push(prompt);
			reject(signal.reason);
		}, { once: true }));
	}, controller.signal, noProgress);
	controller.abort();
	await assert.rejects(pending, { name: "AbortError" });
	assert.deepEqual(started, ["a", "b", "c"]);
	assert.deepEqual(aborted, started);
});
