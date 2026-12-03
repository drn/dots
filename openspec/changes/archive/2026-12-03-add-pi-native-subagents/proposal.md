# Change: Add native Pi subagents

## Why
Pi's repo-managed workflow tool is designed for phased research. Independent code review needs a direct way to dispatch separate reviewers, optionally on different configured Pi models, and get their results without a second CLI login.

## What Changes
- Add a `subagent` tool for one read-only task or a small parallel batch, with exact per-task model selection and separate results.
- Link the extension through the existing Pi installer allowlist. Leave `workflow` unchanged.

## Impact
- Affected specs: `agent-config-install`.
- Affected code: `pi/agent/extensions/native-subagents/`, `pi/agent/tests/`, `cli/commands/install/agents_pi*.go`, and `README.md`.
