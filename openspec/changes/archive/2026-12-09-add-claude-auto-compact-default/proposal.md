# Change: Default Claude Code auto-compaction to off

## Why
`dots install agents` currently leaves Claude Code auto-compaction enabled by default on installs without an explicit preference.

## What Changes
- Set `autoCompactEnabled` to `false` in Claude Code user settings only when the key is absent.
- Preserve existing preferences, including an explicit `true`.

## Impact
- Affected specs: `agent-config-install`
- Affected files: `cli/commands/install/agents.go`, `cli/commands/install/agents_test.go`, `README.md`
