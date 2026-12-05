import type { ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";
import { compactToolRenderer } from "./tool-rows.ts";

const emptyHeader = { render: () => [], invalidate() {} };

export default function (pi: ExtensionAPI): void {
	if (!process.env.ARGUS_TASK_ID?.trim()) return;

	let interactive: boolean | undefined;
	let enabled = true;
	let registeredCommand = false;
	if (typeof pi.registerToolRenderer === "function") {
		// On reload, Pi builds chat rows before session_start, then renders them after it.
		const resolve = compactToolRenderer(pi, () => interactive === true && enabled);
		pi.registerToolRenderer((name, next) => interactive === false ? next() : resolve(name, next));
	}
	const isTui = (ctx: ExtensionContext) => ctx.mode === "tui" && ctx.hasUI;
	const apply = (ctx: ExtensionContext) => {
		if (typeof ctx.ui.setHeader === "function") ctx.ui.setHeader(enabled ? () => emptyHeader : undefined);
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
				} else if (action !== "status") {
					commandCtx.ui.notify("Usage: /argus-focus on | off | status", "warning");
					return;
				}
				commandCtx.ui.notify(`Argus focus: ${enabled ? "on" : "off"}`, "info");
			},
		});
	});
}
