import { existsSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { getPackageDir } from "@earendil-works/pi-coding-agent";
import type { CodemodeSandboxOptions, CodemodeSandbox as Sandbox } from "@earendil-works/pi-codemode";
import type { TSchema } from "typebox";
import { Compile } from "typebox/compile";
import { caps, preview, type AgentRow, type WorkflowRun } from "./runs.ts";

// The sandbox is Pi's QuickJS worker with no tools registered. These functions are
// the only bridge between workflow JavaScript and the host.
const prelude = `
const args = load("args");
let currentPhase = "Work";
const phase = (title) => { currentPhase = title; };
const agent = (prompt, options = {}) => dispatchAgent({ prompt, ...options, phase: currentPhase });
const parallel = (tasks) => Promise.all(tasks.map((task) => task()));
const pipeline = (items, ...stages) => Promise.all(items.map(async (item, i) => {
  let value = item;
  for (const stage of stages) value = await stage(value, item, i);
  return value;
}));
`;

type SandboxConstructor = new (options: CodemodeSandboxOptions) => Sandbox;

async function loadSandbox(): Promise<SandboxConstructor> {
	// The bundled CLI exposes only a fixed list of extension imports. Locate
	// codemode in Pi's own npm installation, not in the untrusted project.
	const require = createRequire(join(getPackageDir(), "package.json"));
	for (const directory of require.resolve.paths("@earendil-works/pi-codemode") ?? []) {
		const entry = join(directory, "@earendil-works/pi-codemode/dist/index.js");
		if (existsSync(entry)) return (await import(pathToFileURL(entry).href)).CodemodeSandbox;
	}
	throw new Error("Script workflows require the npm distribution of Pi 1.8 or later with its codemode runtime.");
}

type Model = { provider: string; id: string; api?: string };
type ModelChoice<M> = { model: M; thinkingLevel?: string };
export type WorkerTask<M> = { row: AgentRow; model: M; responseSchema?: string; validator?: (value: unknown) => boolean };
type RunChild<M> = (task: WorkerTask<M>, signal: AbortSignal) => Promise<string>;

export function modelName(model: Model): string { return `${model.provider}/${model.id}`; }

export function eligibleModels<M extends Model>(available: readonly M[], scoped: readonly ModelChoice<M>[]): M[] {
	const scope = new Set(scoped.map(({ model }) => modelName(model)));
	return available.filter((model) => model.api !== "pi-virtual" && (!scope.size || scope.has(modelName(model))));
}

function strings(value: unknown): Record<string, unknown> {
	if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Expected an object.");
	return value as Record<string, unknown>;
}

function field(value: unknown, name: string, max: number): string {
	if (typeof value !== "string" || !value.trim() || value.length > max) {
		throw new Error(`${name} must be a nonblank string of at most ${max} characters.`);
	}
	return value.trim();
}

function ownedPaths(paths: unknown): string[] {
	if (paths === undefined) return [];
	if (!Array.isArray(paths) || !paths.length || paths.length > 24) throw new Error("files must be a nonempty array of up to 24 relative paths.");
	return paths.map((value) => {
		const path = field(value, "file path", 300);
		if (path.startsWith("/") || /[\x00-\x1f\\]/u.test(path) || path.split("/").includes("..")) {
			throw new Error("Agent file ownership paths must be workspace-relative.");
		}
		return path.split("/").filter((part) => part && part !== ".").join("/") || ".";
	});
}

const schemaKeys = new Set(["type", "properties", "required", "additionalProperties", "items", "enum", "description"]);
const schemaTypes = new Set(["object", "array", "string", "number", "integer", "boolean", "null"]);

function checkSchema(document: Record<string, unknown>, depth = 0) {
	// Host-side validation must not run arbitrary regexps, load references, or
	// recurse through cyclic schemas controlled by the script.
	if (depth > 10 || Object.keys(document).some((key) => !schemaKeys.has(key))) {
		throw new Error("Unsupported agent schema keyword or nesting depth.");
	}
	if (typeof document.type !== "string" || !schemaTypes.has(document.type)) throw new Error("Agent schema needs a supported type.");
	if (document.items !== undefined) checkSchema(strings(document.items), depth + 1);
	if (document.properties !== undefined) {
		for (const property of Object.values(strings(document.properties))) checkSchema(strings(property), depth + 1);
	}
	if (document.additionalProperties !== undefined && typeof document.additionalProperties !== "boolean") {
		throw new Error("Agent schema additionalProperties must be a boolean.");
	}
	if (document.required !== undefined && (!Array.isArray(document.required) || document.required.some((key) => typeof key !== "string"))) {
		throw new Error("Agent schema required must be a list of keys.");
	}
	if (document.enum !== undefined && (!Array.isArray(document.enum) || !document.enum.length || document.enum.some((value) => value !== null && typeof value === "object"))) {
		throw new Error("Agent schema enum must be a nonempty list of scalar values.");
	}
}

function readTask<M extends Model>(input: unknown, active: M | undefined, eligible: ReadonlyMap<string, M>): WorkerTask<M> {
	const { prompt, phase, label, model, schema, files } = strings(input);
	const key = model === undefined && active ? modelName(active) : field(model, "model", 240);
	// An implicit active virtual alias is also rejected: reporting the alias would
	// hide the actual destination and could route outside the user's model scope.
	const selected = eligible.get(key);
	if (!selected) throw new Error(`Model ${JSON.stringify(key)} is unavailable, virtual, or out of scope.`);
	const row: AgentRow = {
		prompt: field(prompt, "prompt", caps.prompt), phase: field(phase, "phase", 80),
		label: label === undefined ? "Agent" : field(label, "label", 80),
		model: key, files: ownedPaths(files), status: "queued", activity: [],
	};
	if (schema === undefined) return { model: selected, row };
	const document = strings(schema);
	const responseSchema = JSON.stringify(document);
	if (responseSchema.length > caps.schema) throw new Error("Agent response schema exceeds the size limit.");
	checkSchema(document);
	const validator = Compile(document as TSchema);
	return { model: selected, row, responseSchema, validator: (value) => validator.Check(value) };
}

function agentResult(task: WorkerTask<Model>, output: string): unknown {
	if (!task.validator) return preview(output);
	if (output.length > caps.result) throw new Error("Structured result exceeds the size limit.");
	let parsed: unknown;
	try { parsed = JSON.parse(output); }
	catch { throw new Error("Agent did not return valid JSON."); }
	if (!task.validator(parsed)) throw new Error("Agent JSON did not match the requested schema.");
	return parsed;
}

type ScriptOptions<M> = {
	run: WorkflowRun;
	source: string;
	args: unknown;
	active: M | undefined;
	models: readonly M[];
	worker: RunChild<M>;
	signal: AbortSignal;
};

export async function runScript<M extends Model>({ run, source, args, active, models, worker, signal }: ScriptOptions<M>) {
	if (!source.trim() || source.length > caps.script) throw new Error("Workflow script must be nonblank and within the size limit.");
	if ((JSON.stringify(args)?.length ?? 0) > caps.args) throw new Error("Workflow args exceed the size limit.");
	const registry = new Map(models.map((model) => [modelName(model), model]));
	let calls = 0;
	const CodemodeSandbox = await loadSandbox();
	const sandbox = new CodemodeSandbox({
		memoryLimitBytes: 32 * 1024 * 1024,
		timeoutMs: caps.timeoutMs,
		globals: [{
			name: "dispatchAgent",
			async execute(input, context) {
				if (++calls > caps.agents) {
					run.stop();
					throw new Error(`Workflow exceeded ${caps.agents} agent calls.`);
				}
				const task = readTask(input, active, registry);
				const jobSignal = AbortSignal.any([signal, context.signal]);
				return run.enqueue(task.row, async () => agentResult(task, await worker(task, jobSignal)));
			},
		}],
	});
	try {
		const result = await sandbox.execute(`${prelude}\n${source}`, { signal, store: { args } });
		if (!result.ok) throw new Error(result.error.message);
		return preview(result.value);
	} finally {
		await sandbox.close();
	}
}
