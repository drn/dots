import type { Theme } from "@earendil-works/pi-coding-agent";
import { type Component, type Container, type TUI, truncateToWidth } from "@earendil-works/pi-tui";
import { agentLabel, type AgentTool } from "./agent-rows.ts";
import type { ToolResultView } from "./codemode-row.ts";
import { compactLine, ToolSlot } from "./tool-rows.ts";

// Pi 1.8/1.9 expose tool slots, but not the row shell or generic tool fallback as
// extension hooks. Touch only rows in this TUI; if the layout changes, leave it native.
type ToolRow = Component & {
	toolName: string;
	callRendererComponent?: Component;
	result?: ToolResultView & { isError?: boolean };
	isPartial: boolean;
	expanded: boolean;
	setExpanded(expanded: boolean): void;
};

function asToolRow(child: Component): ToolRow | undefined {
	const row = child as Partial<ToolRow>;
	if (typeof row.toolName === "string" && typeof row.isPartial === "boolean"
		&& typeof row.expanded === "boolean" && typeof row.setExpanded === "function") return row as ToolRow;
}

function asContainer(component: Component | undefined): Container | undefined {
	const candidate = component as Partial<Container> | undefined;
	if (Array.isArray(candidate?.children) && typeof candidate.addChild === "function") return candidate as Container;
}

// In both regular and fullscreen Pi the document is also mounted as a top-level child.
function chatAtHeader(tui: TUI, anchor: Component): Container | undefined {
	for (const child of asContainer(tui)?.children ?? []) {
		const document = asContainer(child);
		if (document?.children.length !== 3) continue;
		const [header, , chat] = document.children;
		if (asContainer(header)?.children.includes(anchor)) return asContainer(chat);
	}
}

function tightenCodemode(row: ToolRow) {
	const render = row.render;
	const mouse = row.handleMouse;
	let compact: { native: readonly string[]; offset: number; width: number; summary: readonly string[] } | undefined;
	row.render = function (width) {
		const lines = render.call(this, width);
		const call = this.callRendererComponent;
		// Box shell: one outer spacer, one top pad, summary, one bottom pad.
		// Self shell: one outer spacer and summary. Unknown shapes stay native.
		const offset = lines.length === 4 ? 2 : lines.length === 2 ? 1 : undefined;
		if (!(call instanceof ToolSlot && call.compactVisible) || offset === undefined) {
			compact = undefined;
			return lines;
		}
		if (compact?.native !== lines || compact.width !== width) {
			compact = { native: lines, offset, width, summary: [truncateToWidth(lines[offset], width)] };
		}
		return compact.summary;
	};
	row.handleMouse = function (event) {
		if (!compact) return mouse?.call(this, event);
		return mouse?.call(this, { ...event, y: event.y + compact.offset, height: compact.native.length });
	};
}

function agentSummary(name: AgentTool, theme: Theme) {
	let cached: { result: ToolResultView; label?: string; rendered?: { width: number; lines: string[] } } | undefined;
	return {
		invalidate() {
			if (cached) cached.rendered = undefined;
		},
		render(row: ToolRow, width: number): string[] | undefined {
			if (row.isPartial || row.expanded) return;
			const { result } = row;
			if (!result || result.isError) return;
			if (cached?.result !== result) cached = { result, label: agentLabel(name, result) };
			if (cached.label === undefined) return;
			if (cached.rendered?.width !== width) {
				cached.rendered = { width, lines: compactLine(name, cached.label, theme, 1, width) };
			}
			return cached.rendered.lines;
		},
	};
}

function compactAgent(row: ToolRow, name: AgentTool, tui: TUI, theme: Theme, enabled: () => boolean) {
	const render = row.render;
	const mouse = row.handleMouse;
	const invalidate = row.invalidate;
	const summary = agentSummary(name, theme);
	let compactShown = false;
	row.invalidate = function () {
		summary.invalidate();
		invalidate.call(this);
	};
	row.render = function (width) {
		const lines = enabled() ? summary.render(this, width) : undefined;
		compactShown = lines !== undefined;
		return lines ?? render.call(this, width);
	};
	row.handleMouse = function (event) {
		if (!compactShown || !enabled()) return mouse?.call(this, event);
		if (event.type !== "click" || event.button !== "left") return undefined;
		this.setExpanded(true);
		tui.requestRender();
		return { handled: true };
	};
}

export function attachChatLayout(tui: TUI, anchor: Component, theme: Theme, enabled: () => boolean,
	isBundled: (name: AgentTool) => boolean): (() => void) | undefined {
	const chat = chatAtHeader(tui, anchor);
	if (!chat) return;
	let attached = true;
	const active = () => attached && enabled();
	const addChild = chat.addChild;
	const decorated = new WeakSet<Component>();
	const decorate = (child: Component) => {
		if (decorated.has(child)) return;
		const row = asToolRow(child);
		if (!row) return;
		decorated.add(child);
		const name = row.toolName;
		if (name === "codemode") tightenCodemode(row);
		if ((name === "workflow" || name === "subagent") && isBundled(name)) compactAgent(row, name, tui, theme, active);
	};
	for (const child of chat.children) decorate(child);
	const patchedAddChild: Container["addChild"] = function (this: Container, child) {
		decorate(child);
		addChild.call(this, child);
	};
	chat.addChild = patchedAddChild;
	return () => {
		attached = false;
		if (chat.addChild === patchedAddChild) chat.addChild = addChild;
	};
}
