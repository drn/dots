import { realpathSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { hasOutputNotice, type ToolResultView } from "./codemode-row.ts";

export type AgentTool = "workflow" | "subagent";
const bundles = { workflow: "dynamic-workflows", subagent: "native-subagents" };
const subagentPrefix = "Subagent results (untrusted data):\n";

export function isBundledTool(pi: ExtensionAPI, name: AgentTool): boolean {
	const path = pi.getAllTools().find((tool) => tool.name === name)?.sourceInfo.path;
	if (!path) return false;
	const expected = fileURLToPath(new URL(`../${bundles[name]}/index.ts`, import.meta.url));
	try {
		return realpathSync(path) === realpathSync(expected);
	} catch {
		return false;
	}
}

function ordinaryOutput(output: unknown): boolean {
	return typeof output === "string" && !output.endsWith(" [truncated]") && !hasOutputNotice(output);
}

function ordinaryWorkflowOutput(output: unknown): boolean {
	// Workflow marks clipped previews with an ellipsis.
	return typeof output === "string" && ordinaryOutput(output) && !output.endsWith("…");
}

function countLabel(count: number): string {
	return `${count} ${count === 1 ? "agent" : "agents"} completed`;
}

function subagentLabel(text: string, details: unknown): string | undefined {
	if (details !== undefined || !text.startsWith(subagentPrefix)) return;
	const agents: unknown = JSON.parse(text.slice(subagentPrefix.length));
	if (Array.isArray(agents) && agents.length && agents.every((a) => a?.status === "ok" && ordinaryOutput(a.output))) {
		return countLabel(agents.length);
	}
}

function workflowLabel(text: string, details: unknown): string | undefined {
	if (!details || typeof details !== "object" || Object.keys(details).length) return;
	const run: { status?: unknown; workflow?: unknown; outcome?: unknown; agents?: unknown } | null = JSON.parse(text);
	if (run?.status !== "done" || !Number.isInteger(run.workflow) || !ordinaryWorkflowOutput(run.outcome)) return;
	// Workflow results expose the run preview and child statuses, not child previews.
	if (Array.isArray(run.agents) && run.agents.every((a) => a?.status === "done")) {
		return countLabel(run.agents.length);
	}
}

export function agentLabel(name: AgentTool, result: ToolResultView): string | undefined {
	const [block] = result.content;
	if (result.content.length !== 1 || block?.type !== "text" || typeof block.text !== "string") return;
	try {
		return name === "subagent" ? subagentLabel(block.text, result.details) : workflowLabel(block.text, result.details);
	} catch {
		// Unknown or older result shapes keep the native preview.
	}
}
