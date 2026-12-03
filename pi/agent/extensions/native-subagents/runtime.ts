export const limits = { tasks: 3, prompt: 2_000, model: 240, reference: 24_000, result: 4_000, timeoutMs: 120_000 } as const;

type Model = { provider: string; id: string; api?: string };
type Request = { tasks: { prompt: string; model?: string }[]; reference?: string };
type Task<M> = { prompt: string; model: M };
type Outcome = { status: "ok"; output: string } | { status: "error" | "cancelled" | "timeout"; error: string };

export function modelName(model: Model): string {
	return `${model.provider}/${model.id}`;
}

function findModel<M extends Model>(key: string, active: M | undefined, available: M[]): M | undefined {
	const separator = key.indexOf("/");
	if (separator <= 0 || separator === key.length - 1) return undefined;
	const provider = active?.provider ?? key.slice(0, separator);
	const id = active?.id ?? key.slice(separator + 1);
	const selected = available.find((model) => model.provider === provider && model.id === id);
	return selected && (active ?? selected);
}

export function resolveTasks<M extends Model>(
	{ tasks, reference }: Request, active: M | undefined, available: M[], scoped: readonly { model: M }[],
): Task<M>[] {
	if (tasks.length < 1 || tasks.length > limits.tasks || (reference?.length ?? 0) > limits.reference) {
		throw new Error("Invalid subagent task count or reference length.");
	}
	return tasks.map(({ prompt, model }, index) => {
		if (!prompt.trim() || prompt.length > limits.prompt) {
			throw new Error(`Task ${index + 1} needs a nonblank prompt of at most ${limits.prompt} characters.`);
		}
		const key = model ?? (active && modelName(active));
		if (!key || key.length > limits.model) throw new Error(`Task ${index + 1} needs a valid model.`);
		const target = findModel(key, model === undefined ? active : undefined, available);
		if (!target || !inScope(target, scoped)) {
			throw new Error(`Task ${index + 1}: model ${JSON.stringify(key)} is unavailable or outside the session's model scope.`);
		}
		if (target.api === "pi-virtual") {
			throw new Error(`Task ${index + 1}: select a concrete model; virtual models can route to other providers.`);
		}
		return { prompt, model: target };
	});
}

function inScope(target: Model, scoped: readonly { model: Model }[]): boolean {
	return scoped.length === 0 || scoped.some(({ model }) => model.provider === target.provider && model.id === target.id);
}

export function truncate(text: string, limit: number, suffix = "… [truncated]"): string {
	if (text.length <= limit) return text;
	return text.slice(0, limit - suffix.length).replace(/[\uD800-\uDBFF]$/u, "") + suffix;
}

type Run<M> = (task: Task<M>, signal: AbortSignal) => Promise<string>;

async function taskOutcome<M>(task: Task<M>, run: Run<M>, signal: AbortSignal): Promise<Outcome> {
	try {
		const output = await run(task, signal);
		return output.trim()
			? { status: "ok", output: truncate(output, limits.result) }
			: { status: "error", error: "Subagent returned no text." };
	} catch (error) {
		return { status: "error", error: truncate(error instanceof Error ? error.message : String(error), limits.result) };
	}
}

async function runTask<M>(
	task: Task<M>, run: Run<M>,
	signal: AbortSignal, deadline: AbortSignal,
): Promise<Outcome> {
	const stopped = (): Outcome => deadline.aborted && signal.reason === deadline.reason
		? { status: "timeout", error: "Subagent batch deadline reached." }
		: { status: "cancelled", error: "Subagent batch cancelled." };
	if (signal.aborted) return stopped();

	let onAbort: () => void = () => {};
	const interrupted = new Promise<Outcome>((resolve) => {
		onAbort = () => resolve(stopped());
		signal.addEventListener("abort", onAbort, { once: true });
	});
	try {
		// A provider may be slow to acknowledge abort. Don't hold the parent tool open for it.
		const outcome = await Promise.race([interrupted, taskOutcome(task, run, signal)]);
		return signal.aborted ? stopped() : outcome;
	} finally {
		signal.removeEventListener("abort", onAbort);
	}
}

export async function runBatch<M extends Model>(
	tasks: Task<M>[], run: Run<M>,
	deadline: AbortSignal, parentSignal?: AbortSignal,
) {
	const signal = parentSignal ? AbortSignal.any([parentSignal, deadline]) : deadline;
	return Promise.all(tasks.map(async (task, index) => ({
		task: index + 1,
		model: modelName(task.model),
		...await runTask(task, run, signal, deadline),
	})));
}
