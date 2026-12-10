import assert from "node:assert/strict";
import test from "node:test";
import { workflowIntent } from "../extensions/dynamic-workflows/intent.ts";
import { WorkflowNavigation } from "../extensions/dynamic-workflows/navigation.ts";
import { caps, WorkflowRun } from "../extensions/dynamic-workflows/runs.ts";

const row = (label, files = []) => ({
	phase: "Build", label, prompt: label, model: "fixture/model", files, status: "queued", activity: [],
});

function worker(run, task, started, gates) {
	return run.enqueue(task, async () => {
		started.push(task.label);
		const gate = Promise.withResolvers();
		gates.set(task.label, gate);
		return gate.promise;
	});
}

const tick = () => new Promise((resolve) => setImmediate(resolve));

test("recognizes dynamic workflows anywhere and keeps short triggers explicit", () => {
	for (const prompt of [
		"workflow", "Dynamic Workflows: check docs", "Please use a workflow to map this", "Run the workflow for these files",
		"run via dynamic workflows", "Please run via dynamic workflows to verify the fix", "Run via dynamic workflows: verify the fix",
		"Run via dynamic workflows. Verify the fix.", "add the remaining items using dynamic workflows",
		"Use DYNAMIC WORKFLOWS after checking the diff.", "explain dynamic workflows", 'Use "dynamic workflows" here.',
		"Can I run via dynamic workflows?", '"run via dynamic workflows"',
	]) {
		assert.equal(workflowIntent(prompt), "workflow", prompt);
	}
	for (const prompt of [
		"model tiered", "Model tiered: check the diff", "Run a model-tiered workflow to test",
		"Model tiered: fix this with dynamic workflows", "Run a model-tiered dynamic workflow to test",
	]) {
		assert.equal(workflowIntent(prompt), "tiered", prompt);
	}
	for (const prompt of [
		"What is a workflow?", "`workflow`: this is a quote", "workflowish", "workflow examples?",
		"Try biodynamic workflows", "Try dynamic workflows2", "Try prédynamic workflows", "Try dynamic workflowsé", "approved",
	]) {
		assert.equal(workflowIntent(prompt), undefined, prompt);
	}
});

test("overlapping writers wait, disjoint writers can run, and pause blocks new dispatch", async () => {
	const run = new WorkflowRun(1, "fixture", () => {});
	const gates = new Map();
	const started = [];
	const jobs = [row("parent", ["pkg/A"]), row("child", ["pkg/a/test"]), row("other", ["pkg/b"]), row("inspect"), row("final")]
		.map((task) => worker(run, task, started, gates));
	await tick();
	assert.deepEqual(started, ["parent", "other", "inspect"]);
	run.togglePause();
	gates.get("parent").resolve("done parent");
	gates.get("other").resolve("done other");
	await tick();
	assert.deepEqual(started, ["parent", "other", "inspect"]);
	assert.equal(run.status, "paused");
	run.togglePause();
	await tick();
	assert.deepEqual(started, ["parent", "other", "inspect", "child", "final"]);
	for (const gate of gates.values()) gate.resolve("done");
	await Promise.all(jobs);
	await run.finish(true, { result: "ok" });
	assert.equal(run.status, "done");
	assert.equal(run.outcome, '{"result":"ok"}');
});

test("stop cancels queued work and stays stopping while active work drains", async () => {
	const run = new WorkflowRun(2, "fixture", () => {});
	const gates = new Map();
	const started = [];
	const settled = Promise.allSettled(Array.from({ length: caps.concurrent + 1 }, (_, i) => worker(run, row(String(i)), started, gates)));
	await tick();
	run.stop();
	assert.equal(run.controller.signal.aborted, true);
	const finish = run.finish(false, "cancelled");
	assert.equal(run.status, "stopping");
	assert.equal(run.agents.at(-1).status, "cancelled");
	for (const gate of gates.values()) gate.resolve("late output");
	await finish;
	assert.equal(run.status, "cancelled");
	assert.ok((await settled).every(({ status }) => status === "rejected"));
	assert.equal(started.length, caps.concurrent);
});

test("run enforces a total agent admission cap even while paused", async () => {
	const run = new WorkflowRun(3, "fixture", () => {});
	run.togglePause();
	const jobs = Array.from({ length: caps.agents }, (_, index) => run.enqueue(row(String(index)), () => assert.fail("dispatched")));
	const settled = Promise.allSettled(jobs);
	await assert.rejects(run.enqueue(row("overflow"), () => assert.fail("dispatched")), /exceeded/);
	assert.equal(run.agents.length, caps.agents);
	assert.ok((await settled).every(({ status }) => status === "rejected"));
});

test("workflow browser drills down, shows live tool activity, and returns to run list without stopping it", async () => {
	const run = new WorkflowRun(3, "Migration", () => {});
	const task = row("Write fixture", ["fixture.txt"]);
	const gate = Promise.withResolvers();
	const pending = run.enqueue(task, () => gate.promise);
	const navigation = new WorkflowNavigation(() => [run]);
	assert.match(navigation.screen().choices[0].label, /Migration/);
	navigation.select();
	assert.match(navigation.screen().choices[0].label, /Build \(0\/1\)/);
	navigation.select();
	assert.match(navigation.screen().choices[0].label, /running.*fixture\/model/);
	navigation.select();
	run.activity(task, "edit");
	assert.match(navigation.screen().detail, /Recent tools: edit/);
	navigation.togglePause();
	assert.equal(run.status, "paused");
	navigation.togglePause();
	assert.equal(navigation.back(), false);
	assert.equal(navigation.back(), false);
	assert.equal(navigation.back(), false);
	assert.equal(navigation.back(), true);
	assert.equal(run.status, "running");
	gate.resolve("updated");
	await pending;
	await run.finish(true, "finished migration");
	navigation.select();
	navigation.move(1);
	navigation.select();
	assert.equal(navigation.screen().detail, "finished migration");
});
