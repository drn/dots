import type { AgentRow, WorkflowRun } from "./runs.ts";

function detailText(agent: AgentRow): string {
	return [
		`${agent.label} [${agent.status}] · ${agent.model}`,
		`Writes: ${agent.files.length ? agent.files.join(", ") : "none"}`,
		`Prompt: ${agent.prompt}`, `Recent tools: ${agent.activity.join(", ") || "none"}`,
		agent.outcome && `Result: ${agent.outcome}`,
	].filter(Boolean).join("\n");
}

type Choice = { label: string; open: () => void };
type Screen = { title: string; detail?: string; choices?: Choice[] };

export class WorkflowNavigation {
	private run?: WorkflowRun;
	private phase?: string;
	private agent?: AgentRow;
	private showOutcome = false;
	index = 0;
	private readonly runs: () => readonly WorkflowRun[];

	constructor(runs: () => readonly WorkflowRun[]) { this.runs = runs; }

	get canControl() { return Boolean(this.run && !this.run.finished); }
	togglePause() { this.run?.togglePause(); }
	stop() { this.run?.stop(); }
	move(offset: number) { this.index = Math.max(0, this.index + offset); }

	select() {
		const choice = this.screen().choices?.[this.index];
		if (!choice) return;
		choice.open();
		this.index = 0;
	}

	/** True when Escape should close the browser. */
	back() {
		this.index = 0;
		if (this.agent) this.agent = undefined;
		else if (this.showOutcome) this.showOutcome = false;
		else if (this.phase) this.phase = undefined;
		else if (this.run) this.run = undefined;
		else return true;
		return false;
	}

	private phases(run: WorkflowRun): Choice[] {
		const counts = new Map<string, { finished: number; total: number }>();
		for (const agent of run.agents) {
			const count = counts.get(agent.phase) ?? { finished: 0, total: 0 };
			count.total++;
			if (agent.status !== "queued" && agent.status !== "running") count.finished++;
			counts.set(agent.phase, count);
		}
		const choices = [...counts].map(([phase, { finished, total }]) => ({
			label: `${phase} (${finished}/${total})`, open: () => { this.phase = phase; },
		}));
		if (run.outcome) choices.push({ label: "Run outcome", open: () => { this.showOutcome = true; } });
		return choices;
	}

	screen(): Screen {
		const run = this.run;
		if (!run) return { title: "Workflows", choices: this.runs().map((value) => ({
			label: `#${value.id} [${value.status}] ${value.title}`, open: () => { this.run = value; },
		})) };
		const title = `Workflows › #${run.id} ${run.title} [${run.status}]${this.phase ? ` › ${this.phase}` : ""}`;
		if (this.agent) return { title, detail: detailText(this.agent) };
		if (this.showOutcome) return { title, detail: run.outcome ?? "" };
		const choices = this.phase
			? run.agents.filter((agent) => agent.phase === this.phase).map((agent) => ({
				label: `[${agent.status}] ${agent.label} · ${agent.model}`, open: () => { this.agent = agent; },
			}))
			: this.phases(run);
		return { title, choices };
	}
}
