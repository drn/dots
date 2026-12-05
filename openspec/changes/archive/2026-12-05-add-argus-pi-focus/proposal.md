# Change: Add an Argus-focused Pi terminal extension

## Why

Argus already provides task navigation and review surfaces. Pi needs a quieter terminal inside that workspace without hiding work, prompts, or failures.

## What Changes

- Add a first-party presentation extension for interactive Pi sessions launched by Argus.
- Use the existing `dots install agents` Pi allowlist and provide a process-local return to native Pi presentation.
- Quiet the header and working indicator and compact routine successful tool rows in the interactive chat. Native expansion reveals the same output or diff; failures and unsupported calls keep their native rendering.
- Keep the composer, footer, tool execution, model context, and saved transcript unchanged. Custom palettes and tool grouping are out of scope.

## Impact

- Affected spec: `agent-config-install`.
- Affected code: `pi/agent/extensions/argus-focus/`, `cli/commands/install/agents_pi.go`, corresponding tests, and `README.md`.
- No new runtime dependencies or required changes in Argus.
- [Design review and rollout plan](../../../../context/plans/2026-12-04-pi-argus-tui.md).
