# Change: Remove Pi delegation approval prompts

## Why
Pi's read-only delegation tools currently stop for terminal confirmation on every dispatch, interrupting workflows and blocking non-interactive runs.

## What Changes
- Dispatch valid `subagent` and `workflow` calls without a separate confirmation, with or without a terminal UI.
- Preserve read-only child toolsets, model selection rules, validation, limits, and cancellation. Leave other Pi approval mechanisms untouched.

## Impact
- Affected spec: `agent-config-install`
- Affected code: `pi/agent/extensions/native-subagents/`, `pi/agent/extensions/dynamic-workflows/`, Pi integration tests, and README
- Without the per-call warning, users should know that read-only children can still send local file contents to their model providers.
