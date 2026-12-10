export type WorkflowIntent = "workflow" | "tiered";

/** Match the full keyword anywhere; keep short and tiered forms explicit. */
export function workflowIntent(text: string): WorkflowIntent | undefined {
	const input = text.trim().replace(/^please[ ,]+/i, "");
	if (/^model[- ]tiered(?:\s+(?:dynamic\s+)?workflows?)?(?:\s*[:—]|\s*$)/i.test(input)) return "tiered";
	if (/^(?:dynamic\s+)?workflows?(?:\s*[:—]|\s*$)/i.test(input)) return "workflow";
	const direct = /^(?:run\s+via|use|run|start)\s+(?:an?\s+|the\s+)?(?:(model[- ]tiered)\s+)?(?:dynamic\s+)?workflows?(?:\s+(?:to|for|on)\b|\s*[:—]|\.(?:\s|$)|$)/i.exec(input);
	if (direct) return direct[1] ? "tiered" : "workflow";
	return /(?<![\p{L}\p{M}\p{N}\p{Pc}])dynamic\s+workflows(?![\p{L}\p{M}\p{N}\p{Pc}])/iu.test(input) ? "workflow" : undefined;
}
