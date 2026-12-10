import type { ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";
import type { TUI } from "@earendil-works/pi-tui";
import { isBundledTool } from "./agent-rows.ts";
import { attachChatLayout } from "./chat-layout.ts";
import { compactToolRenderer } from "./tool-rows.ts";

export default function (pi: ExtensionAPI): void {
	if (!process.env.ARGUS_TASK_ID?.trim()) return;

	let interactive: boolean | undefined;
	let enabled = true;
	let registeredCommand = false;
	let tui: TUI | undefined;
	let detachLayout: (() => void) | undefined;
	const focused = () => interactive === true && enabled;
	if (typeof pi.registerToolRenderer === "function") {
		// On reload, Pi builds chat rows before session_start, then renders them after it.
		const resolve = compactToolRenderer(pi, focused);
		pi.registerToolRenderer((name, next) => interactive === false ? next() : resolve(name, next));
	}
	pi.registerMarkdownTransformer?.((markdown) => focused() && markdown.trim() ? "Thinking…" : markdown,
		{ messageTypes: ["assistant-thinking"] });
	pi.on("session_shutdown", () => {
		interactive = false;
		detachLayout?.();
		detachLayout = undefined;
		tui = undefined;
	});
	const isTui = (ctx: ExtensionContext) => ctx.mode === "tui" && ctx.hasUI;
	const apply = (ctx: ExtensionContext) => {
		ctx.ui.setHeader?.(enabled ? (view, theme) => {
			tui = view;
			const header = {
				render: () => {
					detachLayout ??= attachChatLayout(view, header, theme, focused, (name) => isBundledTool(pi, name));
					return [];
				},
				invalidate() {},
			};
			return header;
		} : undefined);
		if (typeof ctx.ui.setWorkingIndicator === "function") {
			ctx.ui.setWorkingIndicator(enabled ? { frames: [ctx.ui.theme.fg("accent", "·")] } : undefined);
		}
	};

	pi.on("session_start", (_event, ctx) => {
		interactive = isTui(ctx);
		if (!interactive) return;
		apply(ctx);
		if (registeredCommand) return;
		registeredCommand = true;
		pi.registerCommand("argus-focus", {
			description: "Use compact Argus chat or restore native Pi (on | off | status)",
			handler: async (args, commandCtx) => {
				if (!isTui(commandCtx)) return;
				const action = args.trim().toLowerCase() || "status";
				if (action === "on" || action === "off") {
					enabled = action === "on";
					apply(commandCtx);
					tui?.invalidate(); // Markdown caches its transformed render at each width.
				} else if (action !== "status") {
					commandCtx.ui.notify("Usage: /argus-focus on | off | status", "warning");
					return;
				}
				commandCtx.ui.notify(`Argus focus: ${enabled ? "on" : "off"}`, "info");
			},
		});
	});
}
