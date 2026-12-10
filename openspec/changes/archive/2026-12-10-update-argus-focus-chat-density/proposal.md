# Change: Tighten Argus Focus chat density

## Why

In focused Pi chat, a Codemode summary still takes up extra terminal rows because Pi adds spacing outside the summary renderer. Successful shell runs with output and internal agent activity can also push the conversation off screen.

## What Changes

- Make an eligible Codemode summary occupy exactly one terminal row, with no blank rows contributed by the tool row itself.
- Summarize completed successful agent-invoked shell runs, including arbitrary scripts run via Pi's Bash tool, and routine output from the bundled workflow and subagent tools. Keep native details inspectable, and keep failures, actionable diagnostics, and active progress visible.
- Condense assistant thinking without collapsing assistant messages intended for the user. Preserve all assistant prose and code blocks, including progress messages sent before or between tool calls. User-entered shell commands and third-party extension messages are out of scope.
- Keep the change local to Argus Focus presentation; do not change execution, saved messages, exports, or persistent settings.

## Impact

- Affected spec: `agent-config-install`.
- Affected code: `pi/agent/extensions/argus-focus/`, Pi renderer tests, and `README.md`.
- Pi 1.8 adds spacing at the outer tool component, not just inside Codemode's renderer. Verify the complete TUI row and keep any compatibility handling local to the Argus TUI; do not globally redefine spacing or patch the installed Pi package.
