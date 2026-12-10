import type { CodemodeToolDetails } from "@earendil-works/pi-coding-agent";
import { stripTerminalSequences } from "@earendil-works/pi-tui";

export type ToolResultView = { content: readonly { type: string; text?: string }[]; details?: unknown };

// Pi 1.8 emits this header as its own block, including on resume.
const completedHeader = /^Script completed\nWall time \d+(?:\.\d+)? seconds\nOutput:\n$/;
// Failed spills and some image notices aren't represented in the result metadata.
const outputNotice = /^\s*\[?(?:warn(?:ing)?|error|fatal)\b|^\s*\[(?:Image\b|Full output:|Could not save the full output:)|^\s*Note: models\.generateImages\(/im;
const inlineNotice = /\b(?:warning|fatal|error):|\[(?:truncated|showing (?:last|lines))\b|\bCommand (?:aborted|exited|timed out)\b|\bTraceback \(most recent call last\):/i;

export function hasOutputNotice(text: string): boolean {
	const output = stripTerminalSequences(text);
	return outputNotice.test(output) || inlineNotice.test(output);
}

export function codemodeLabel(result: ToolResultView): string | undefined {
	const details = result.details as Partial<CodemodeToolDetails> | undefined;
	if (!Array.isArray(details?.calls) || Object.keys(details).some((key) => key !== "calls")) return;
	if (!details.calls.every((call) => call?.status === "ok" && call.error === undefined)) return;
	const [header, ...output] = result.content;
	if (header?.type !== "text" || !completedHeader.test(header.text ?? "")) return;
	if (output.some((block) => block.type !== "text" || typeof block.text !== "string" || hasOutputNotice(block.text))) return;
	const count = details.calls.length;
	return `${count} ${count === 1 ? "call" : "calls"}`;
}
