# Change: Add browsable, script-driven Pi dynamic workflows

## Why
The current Pi workflow tool asks for approval and can only run a fixed list of read-only phases. Claude Code-style workflows can discover work at runtime, branch on results, and delegate implementation while the parent session stays usable. Pi should offer that same core behavior, with a way to inspect and control a live run.

## What Changes
- Recognize direct requests using `dynamic workflows`, `workflow`, or `model tiered`, without a launch confirmation. Keep normal tool permissions intact.
- Run bounded workflow scripts with `agent()`, `parallel()`, `pipeline()`, and `phase()`. Agents can return structured results so scripts can discover, filter, and retry work without another coordinator turn.
- Let children edit and test using the parent's permitted built-in coding tools. Support real per-agent model selection against Pi's session-scoped model catalog; leave the separate read-only `subagent` tool unchanged.
- In interactive Pi, run workflows in the background and add a live status indicator and a `/workflows` browser for runs, phases, and agents. Support pause, unpause, and stop within the live session. Headless users can run a workflow synchronously and get its result without a UI.
- Document what is not included: saving scripts as reusable commands, restoring interrupted runs, and Claude-style large-run tuning.

## Impact
- Affected spec: `agent-config-install`
- Affected code: `pi/agent/extensions/dynamic-workflows/`, `pi/agent/tests/`, and `README.md`
- Workflow agents may modify the shared checkout. Stopping a run does not undo changes. The extension does not change Pi's global permissions or tool settings.
