import type { ExtensionCommandContext } from "@earendil-works/pi-coding-agent";
import { matchesKey, truncateToWidth, wrapTextWithAnsi } from "@earendil-works/pi-tui";
import { WorkflowNavigation } from "./navigation.ts";
import type { WorkflowRun } from "./runs.ts";

function display(value: string) {
	// Model and tool text is untrusted. Do not render terminal control sequences.
	return value.replace(/[\u0000-\u0009\u000b-\u001f\u007f-\u009f]/gu, " ");
}

function renderRows(nav: WorkflowNavigation, width: number, height: number) {
	const { title, detail, choices } = nav.screen();
	const rows = detail === undefined ? (choices ?? []).map(({ label }) => label) : wrapTextWithAnsi(display(detail), width);
	nav.index = Math.min(nav.index, Math.max(0, rows.length - 1));
	const first = Math.max(0, nav.index - height + 1);
	const body = rows.slice(first, first + height).map((row, i) => {
		const pointer = detail === undefined && first + i === nav.index ? "> " : "  ";
		return truncateToWidth(pointer + display(row).replaceAll("\n", " "), width);
	});
	const hints = `↑↓ move · Enter open · Esc back${nav.canControl ? " · p pause/unpause · x stop" : ""}`;
	return { title: truncateToWidth(display(title).replaceAll("\n", " "), width), body, hints: truncateToWidth(hints, width) };
}

export async function browse(
	ctx: ExtensionCommandContext, runs: () => readonly WorkflowRun[], onChange: (render: () => void) => () => void,
) {
	if (ctx.mode !== "tui" || !ctx.hasUI) return;
	let unsubscribe: (() => void) | undefined;
	try {
		await ctx.ui.custom<void>((tui, theme, keys, done) => {
			const nav = new WorkflowNavigation(runs);
			unsubscribe = onChange(() => tui.requestRender());
			return {
				invalidate() {},
				render(width) {
					const height = Math.max(1, Math.min(16, tui.terminal.rows - 4));
					const { title, body, hints } = renderRows(nav, width, height);
					return [theme.fg("accent", title), ...body, theme.fg("dim", hints)];
				},
				handleInput(data) {
					if (keys.matches(data, "tui.select.cancel") || matchesKey(data, "left")) {
						if (nav.back()) { done(); return; }
					} else if (keys.matches(data, "tui.select.confirm") || matchesKey(data, "right")) nav.select();
					else if (keys.matches(data, "tui.select.up")) nav.move(-1);
					else if (keys.matches(data, "tui.select.down")) nav.move(1);
					else if (data === "p") nav.togglePause();
					else if (data === "x") nav.stop();
					tui.requestRender();
				},
			};
		});
	} finally {
		unsubscribe?.();
	}
}
