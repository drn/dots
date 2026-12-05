# Change: Compact Pi codemode output in Argus Focus

## Why

Argus Focus is active in a real Argus Pi session, but the session's tool results were all `codemode`. The first release deliberately leaves this tool native. Pi already hides routine read output in its collapsed view, so the startup and spinner changes alone do little for day-to-day chat density.

## What Changes

- Collapse a finished, successful Pi built-in codemode block to one in-chat summary line (for example, `codemode · 3 calls · 1.2s`).
- Keep native expanded detail and preserve running calls, warnings, truncation, failed/cancelled nested calls, and image output. Fall back to native rendering for unknown result shapes.
- No changes to codemode execution, arguments, results, model context, saved sessions, or exports. Do not change the shell preview policy in this change.

## Impact

- Affected spec: `agent-config-install`.
- Affected code: `pi/agent/extensions/argus-focus`, Pi renderer tests, and README.
