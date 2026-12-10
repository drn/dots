import type { ExtensionAPI, Theme, ToolRenderers, ToolRendererResolver } from "@earendil-works/pi-coding-agent";
import { type Component, type TuiMouseEvent, stripTerminalSequences, truncateToWidth } from "@earendil-works/pi-tui";
import { codemodeLabel, hasOutputNotice, type ToolResultView } from "./codemode-row.ts";

const tools = new Set(["read", "grep", "find", "ls", "bash", "edit", "write", "codemode"]);
const editDetailKeys = new Set(["diff", "patch", "firstChangedLine"]);
const noLines: string[] = [];
const shellNotice = /\b(?:warning|fatal|error):|\[(?:truncated|showing (?:last|lines))\b|\b(?:Command (?:aborted|exited|timed out)|Traceback \(most recent call last\))\b/i;

type RenderContext = Parameters<NonNullable<ToolRenderers["renderCall"]>>[2];

function supportsSummary(name: string, result: ToolResultView): boolean {
	const [block] = result.content;
	if (result.content.length !== 1 || block?.type !== "text" || typeof block.text !== "string") return false;
	if (name === "edit") {
		const details = result.details as Record<string, unknown> | undefined;
		return typeof details?.diff === "string" && Object.keys(details).every((key) => editDetailKeys.has(key));
	}
	// Built-ins use details to report truncation, search limits, and image warnings.
	return result.details === undefined && !hasInlineNotice(name, block.text);
}

function hasInlineNotice(name: string, text: string): boolean {
	if (name === "bash") return hasOutputNotice(text) || shellNotice.test(stripTerminalSequences(text));
	// Read may report a caller-supplied limit without setting details.
	return name === "read" && /\n\n\[\d+ more lines in file\. Use offset=\d+ to continue\.\]$/.test(text.slice(-128));
}

function summaryLabel(name: string, result: ToolResultView, input: unknown): string | undefined {
	if (name === "codemode") return codemodeLabel(result);
	if (!supportsSummary(name, result)) return;
	const args = input && typeof input === "object" ? input as Record<string, unknown> : undefined;
	let target = args?.file_path ?? args?.path;
	if (name === "grep" || name === "find") target = args?.pattern;
	if (name === "bash") target = args?.command;
	if (name === "ls") target ??= ".";
	if (typeof target !== "string") return;
	const label = target.slice(0, 512).toWellFormed().replace(/[\s\p{Cc}\p{Bidi_Control}]+/gu, " ").trim();
	if (label) return label + (target.length > 512 ? "…" : "");
}

// Keep Pi's component and per-tool state intact for the native view, including
// async edit previews. The outer tool row still handles clicking to expand.
export class ToolSlot implements Component {
	private nativeVisible = true;

	get compactVisible(): boolean { return !this.nativeVisible; }

	constructor(readonly native: Component, private readonly display: (width: number) => string[] | undefined) {}

	render(width: number): readonly string[] {
		const lines = this.display(width);
		this.nativeVisible = lines === undefined;
		return lines ?? this.native.render(width);
	}

	invalidate(): void {
		this.native.invalidate();
	}

	handleMouse(event: TuiMouseEvent) {
		return this.nativeVisible ? this.native.handleMouse?.(event) : undefined;
	}
}

function nativeContext(ctx: RenderContext): RenderContext {
	return ctx.lastComponent instanceof ToolSlot ? { ...ctx, lastComponent: ctx.lastComponent.native } : ctx;
}

export function compactLine(name: string, label: string, theme: Theme, padding: number, width: number): string[] {
	const pad = " ".repeat(Math.min(padding, Math.max(0, width - 1)));
	return [pad + truncateToWidth(theme.fg("toolTitle", name) + theme.fg("toolOutput", ` · ${label}`), width - pad.length)];
}

class ToolRow {
	label?: string;
	compactShown = false;

	callView(name: string, theme: Theme, padding: number, show: () => boolean) {
		let cached: { label: string; width: number; lines: string[] } | undefined;
		this.compactShown = false;
		return (width: number) => {
			const label = show() ? this.label : undefined;
			this.compactShown = label !== undefined;
			if (label === undefined) return;
			if (cached?.width !== width || cached.label !== label) {
				cached = { label, width, lines: compactLine(name, label, theme, padding, width) };
			}
			return cached.lines;
		};
	}
}

type NativeRenderers = Required<Pick<ToolRenderers, "renderCall" | "renderResult">> & Pick<ToolRenderers, "renderShell">;

function wrapTool(name: string, native: NativeRenderers, rows: WeakMap<object, ToolRow>, enabled: () => boolean): ToolRenderers {
	return {
		renderShell: native.renderShell,
		renderCall(args, theme, ctx) {
			let row = rows.get(ctx.state);
			if (!row) {
				row = new ToolRow();
				rows.set(ctx.state, row);
			}
			const padding = native.renderShell === "self" ? ctx.outputPad : 0;
			const view = row.callView(name, theme, padding, () => !ctx.expanded && !ctx.isPartial && !ctx.isError && enabled());
			return new ToolSlot(native.renderCall(args, theme, nativeContext(ctx)), view);
		},
		renderResult(result, options, theme, ctx) {
			const row = rows.get(ctx.state);
			const component = native.renderResult(result, options, theme, nativeContext(ctx));
			if (!row) return component;
			const collapsedSuccess = !options.expanded && !options.isPartial && !ctx.isError;
			row.label = collapsedSuccess ? summaryLabel(name, result, ctx.args) : undefined;
			// Suppress the result only if the call actually drew a summary first.
			// HTML export renders the call before it supplies the result, so it stays native.
			return new ToolSlot(component, () => row.compactShown ? noLines : undefined);
		},
	};
}

export function compactToolRenderer(pi: ExtensionAPI, enabled: () => boolean): ToolRendererResolver {
	// Pi owns these per-execution state objects. Weak keys don't retain discarded chat rows.
	const rows = new WeakMap<object, ToolRow>();
	return (name, next) => {
		const native = next();
		if (!tools.has(name) || !native?.renderCall || !native.renderResult) return native;
		if (!pi.getAllTools().some((tool) => tool.name === name && tool.sourceInfo.path === `builtin:${name}`)) return native;
		const { renderCall, renderResult, renderShell } = native;
		return wrapTool(name, { renderCall, renderResult, renderShell }, rows, enabled);
	};
}
