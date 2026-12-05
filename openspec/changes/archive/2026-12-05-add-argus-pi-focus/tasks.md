## 1. Baseline

- [x] 1.1 Compare stock and focused Pi 1.8.0 in an isolated PTY, including narrow panes, theme variants and resume.

## 2. Implement and verify

- [x] 2.1 Add the Argus-only TUI profile and process-local control using documented Pi interfaces.
- [x] 2.2 Add the reviewed extension directory to the non-overwriting installer allowlist and test default and overridden agent directories, reinstall, and conflicts.
- [x] 2.3 Compact supported successful tool rows in collapsed chat; delegate running, failed, unsupported and expanded tool calls to their native renderers.
- [x] 2.4 Test activation, toggling, expansion and fallback; compare tool results, model-visible context and persisted session entries with focus on and off.
- [x] 2.5 Document activation, coexistence, and rollback; run the repo quality gate. Repo-wide Qlty still reports baseline findings and analyzer errors.

The remaining hosted Argus dogfood checks (sandboxed discovery/resume, appearance, input, workflows, and reconnect) are tracked as a rollout gate in the implementation plan.
