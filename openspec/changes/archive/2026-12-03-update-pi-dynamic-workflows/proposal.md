# Change: Add browsable, script-driven Pi dynamic workflows

## Why
The current Pi workflow tool asks for approval and can only run a fixed list of read-only phases. Claude Code-style workflows can discover work at runtime, branch on results, and delegate implementation. Pi should offer that core behavior, with a way to inspect and control a live run.

## What Changes
- Recognize direct requests using `dynamic workflows`, `workflow`, or `model tiered`, without a launch confirmation. Keep normal tool permissions intact.
- Run bounded workflow scripts with `agent()`, `parallel()`, `pipeline()`, and `phase()`. Agents can return structured results so scripts can discover, filter, and retry work without another coordinator turn.
- Let children edit and test using the parent's permitted built-in coding tools. Support real per-agent model selection against Pi's session-scoped model catalog; leave the separate read-only `subagent` tool unchanged.
- Run in the foreground in both interactive and headless Pi. In interactive Pi, provide a live status indicator and a `/workflows` browser for runs, phases, and agents, with pause, unpause, and stop controls.
- Defer true background execution pending a supported Pi SDK bridge, plus reusable scripts, durable resume, and large-run tuning.

## Impact
- Affected spec: `agent-config-install`
- Affected code: `pi/agent/extensions/dynamic-workflows/`, `pi/agent/tests/`, and `README.md`
- Workflow agents may modify the shared checkout. Stopping a run does not undo changes. The extension does not change Pi's global permissions or tool settings.
