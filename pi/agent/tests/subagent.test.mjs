import assert from "node:assert/strict";
import test from "node:test";
import { limits, resolveTasks, runBatch } from "../extensions/native-subagents/runtime.ts";

const active = { provider: "parent", id: "default" };
const other = { provider: "fixture", id: "other/model" };
const models = [active, other];
const tasks = ["one", "two", "three"].map((prompt) => ({ prompt, model: active }));

function gate() {
	return Promise.withResolvers();
}

test("resolves exact models, including slash-qualified IDs, and honors scope", () => {
	const request = { tasks: [{ prompt: "a" }, { prompt: "b", model: "fixture/other/model" }] };
	const ambiguous = { provider: "fixture/other", id: "model" };
	assert.deepEqual(resolveTasks(request, active, [...models, ambiguous], []), [
		{ prompt: "a", model: active }, { prompt: "b", model: other },
	]);
	assert.deepEqual(resolveTasks({ tasks: [request.tasks[1]] }, undefined, models, [{ model: other }]), [
		{ prompt: "b", model: other },
	]);
	assert.throws(() => resolveTasks(request, active, [...models, ambiguous], [{ model: active }, { model: ambiguous }]), /Task 2.*outside/);
	assert.throws(() => resolveTasks(request, active, [active], []), /Task 2.*unavailable/);
	assert.throws(() => resolveTasks(request, undefined, models, []), /Task 1.*valid model/);
	for (const model of ["other/model", "fixture/other", "fixture/OTHER/model", " fixture/other/model"]) {
		assert.throws(() => resolveTasks({ tasks: [{ prompt: "a", model }] }, active, models, []), /unavailable/);
	}
});

test("rejects virtual models that could route to a different provider", () => {
	const virtual = { provider: "fixture", id: "routing", api: "pi-virtual" };
	assert.throws(() => resolveTasks({ tasks: [{ prompt: "review" }] }, virtual, [virtual], []), /virtual models/);
	assert.throws(() => resolveTasks({ tasks: [{ prompt: "review", model: "fixture/routing" }] }, active, [active, virtual], []), /virtual models/);
});

test("rejects blank prompts, oversized input, and out-of-range task counts", () => {
	for (const request of [
		{ tasks: [] }, { tasks: Array(limits.tasks + 1).fill({ prompt: "a" }) },
		{ tasks: [{ prompt: "\u2003\t" }] }, { tasks: [{ prompt: "x".repeat(limits.prompt + 1) }] },
		{ tasks: [{ prompt: "a", model: "x".repeat(limits.model + 1) }] },
		{ tasks: [{ prompt: "a" }], reference: "x".repeat(limits.reference + 1) },
	]) {
		assert.throws(() => resolveTasks(request, active, models, []));
	}
});

test("starts all three tasks together and returns bounded independent outcomes in input order", async () => {
	const pending = tasks.map(gate);
	const started = [];
	const batch = runBatch(tasks, ({ prompt }) => {
		started.push(prompt);
		return pending[started.length - 1].promise;
	}, new AbortController().signal);
	assert.deepEqual(started, ["one", "two", "three"]);
	pending[2].resolve("🎉".repeat(limits.result));
	pending[1].reject(new Error("Fixture failed"));
	pending[0].resolve("first answer");
	const [first, second, third] = await batch;
	assert.deepEqual(first, { task: 1, model: "parent/default", status: "ok", output: "first answer" });
	assert.deepEqual(second, { task: 2, model: "parent/default", status: "error", error: "Fixture failed" });
	assert.equal(third.task, 3);
	assert.ok(third.output.length <= limits.result);
	assert.match(third.output, /🎉… \[truncated\]$/u);
	assert.ok(third.output.isWellFormed());
});

for (const expected of ["timeout", "cancelled"]) {
	test(`${expected} interrupts unfinished tasks without discarding completed results`, { timeout: 1_000 }, async () => {
		const parent = new AbortController();
		const deadline = new AbortController();
		const aborted = [];
		const batch = runBatch(tasks, ({ prompt }, signal) => {
			if (prompt === "one") return Promise.resolve("completed");
			signal.addEventListener("abort", () => aborted.push(prompt), { once: true });
			// Some transports don't settle promptly on abort.
			return new Promise(() => {});
		}, deadline.signal, parent.signal);
		await new Promise(setImmediate);
		(expected === "timeout" ? deadline : parent).abort();
		const results = await batch;
		assert.deepEqual(aborted, ["two", "three"]);
		assert.equal(results[0].output, "completed");
		assert.deepEqual(results.map(({ status }) => status), ["ok", expected, expected]);
	});
}

test("pre-cancelled work never starts and blank child output is a failure", async () => {
	const deadline = new AbortController().signal;
	let starts = 0;
	const results = await runBatch(tasks, async () => { starts++; return "unexpected"; }, deadline, AbortSignal.abort());
	assert.equal(starts, 0);
	assert.ok(results.every(({ status }) => status === "cancelled"));
	const [blank] = await runBatch(tasks.slice(0, 1), async () => "  ", deadline);
	assert.equal(blank.status, "error");
});
