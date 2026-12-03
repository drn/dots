export const caps = {
	recent: 8, agents: 24, concurrent: 3, script: 16_000, args: 8_000,
	prompt: 4_000, result: 8_000, schema: 4_000, timeoutMs: 10 * 60_000,
} as const;

export type AgentRow = {
	phase: string;
	label: string;
	prompt: string;
	model: string;
	files: string[];
	status: "queued" | "running" | "done" | "failed" | "cancelled";
	activity: string[];
	outcome?: string;
};

type Status = "running" | "paused" | "stopping" | "cancelled" | "done" | "failed";
type Job = { row: AgentRow; execute: () => Promise<unknown>; resolve: (value: unknown) => void; reject: (err: unknown) => void };

export function describeError(error: unknown): string {
	return (error instanceof Error ? error.message : String(error)).slice(0, 1000);
}

function overlap(a: string, b: string): boolean {
	if (a === "." || b === ".") return true;
	// Serialize case/Unicode aliases conservatively, including on a default macOS volume.
	const key = (path: string) => path.normalize("NFC").toLowerCase();
	const left = key(a);
	const right = key(b);
	return left === right || left.startsWith(`${right}/`) || right.startsWith(`${left}/`);
}

export class WorkflowRun {
	readonly controller = new AbortController();
	readonly agents: AgentRow[] = [];
	status: Status = "running";
	outcome?: string;
	private pending: Job[] = [];
	private active = new Map<Job, Promise<void>>();
	private sealed = false;
	readonly id: number;
	readonly title: string;
	private readonly changed: () => void;

	constructor(id: number, title: string, changed: () => void) {
		this.id = id;
		this.title = title;
		this.changed = changed;
	}

	get finished() { return this.status === "done" || this.status === "failed" || this.status === "cancelled"; }

	togglePause() {
		if (this.status === "running") this.status = "paused";
		else if (this.status === "paused") this.status = "running";
		else return;
		this.changed();
		this.dispatch();
	}

	stop() {
		if (this.finished || this.status === "stopping") return;
		this.status = "stopping";
		this.seal();
		this.changed();
	}

	enqueue(row: AgentRow, execute: () => Promise<unknown>): Promise<unknown> {
		if (this.sealed) return Promise.reject(new Error("Workflow is ending."));
		if (this.agents.length >= caps.agents) {
			this.stop();
			return Promise.reject(new Error(`Workflow exceeded ${caps.agents} agent calls.`));
		}
		this.agents.push(row);
		return new Promise((resolve, reject) => {
			this.pending.push({ row, execute, resolve, reject });
			this.changed();
			this.dispatch();
		});
	}

	activity(row: AgentRow, name: string) {
		row.activity.push(name);
		if (row.activity.length > 8) row.activity.shift();
		this.changed();
	}

	private canStart(job: Job): boolean {
		return ![...this.active.keys()].some(({ row }) => row.files.some((a) => job.row.files.some((b) => overlap(a, b))));
	}

	private dispatch() {
		while (!this.sealed && this.status === "running" && this.active.size < caps.concurrent) {
			const index = this.pending.findIndex((job) => this.canStart(job));
			if (index < 0) break;
			const [job] = this.pending.splice(index, 1);
			job.row.status = "running";
			this.active.set(job, this.work(job));
			this.changed();
		}
	}

	private async work(job: Job) {
		try {
			// Defer even a synchronous throw until dispatch has registered the job.
			const value = await Promise.resolve().then(job.execute);
			this.controller.signal.throwIfAborted();
			job.row.status = "done";
			job.row.outcome = preview(value);
			job.resolve(value);
		} catch (error) {
			job.row.status = this.controller.signal.aborted ? "cancelled" : "failed";
			job.row.outcome = describeError(error);
			job.reject(error);
		} finally {
			this.active.delete(job);
			this.changed();
			this.dispatch();
		}
	}

	private seal() {
		this.sealed = true;
		this.controller.abort();
		for (const job of this.pending.splice(0)) {
			job.row.status = "cancelled";
			job.reject(new Error("Workflow ended before dispatch."));
		}
	}

	async finish(ok: boolean, value: unknown) {
		if (this.finished) return;
		const stopped = this.status === "stopping";
		if (this.active.size || this.pending.length) {
			this.status = "stopping";
			this.changed();
		}
		this.seal();
		await Promise.allSettled(this.active.values());
		this.status = stopped ? "cancelled" : ok ? "done" : "failed";
		this.outcome = preview(value);
		this.changed();
	}
}

export function preview(value: unknown, limit = caps.result): string {
	const text = typeof value === "string" ? value : JSON.stringify(value) ?? "(no result)";
	return text.length <= limit ? text : `${text.slice(0, limit - 1)}…`;
}
