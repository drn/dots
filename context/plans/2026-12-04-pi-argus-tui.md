# Plan: A quieter Pi terminal for Argus

- **Date:** 2026-12-04
- **Status:** Approved and implemented in dots; hosted Argus smoke test pending
- **Current phase:** Phase 2 — dogfood in Argus
- **Sources:** [pi-zen](https://github.com/Roshvan/pi-zen/tree/286f10bb8942c7ef097c7a36b55bb47c1c1a8858), [coding-agent-toolkit / pi-slate](https://github.com/GaganSD/coding-agent-toolkit/tree/8940c3b7aca799ad1d0f3c0f371892d9364422ed/pi-slate), Pi 1.8.0 local docs, Argus checkout `4b578cb3`

## Goal

Make Pi easier to read in an Argus split pane. Argus shows which task is open and owns the task lifecycle, diff, files and messages. Pi should show the conversation, what the model is doing now, and anything the user needs to answer or inspect. Ship a small first-party dots extension, not another workspace UI.

## What to borrow

| Source | Borrow | Do not adopt |
| --- | --- | --- |
| [pi-zen](https://github.com/Roshvan/pi-zen#readme) | One switch back to stock Pi, a quiet header, restrained working indicator, and compact successful calls with detail on demand. This is the closer visual reference. | Do not copy the custom editor, markdown/reasoning transformations, group reconstruction, or startup settings ownership. Its startup module writes shared Pi settings and keeps a restore record; independent Argus sessions shouldn't share that state. |
| [pi-slate](https://github.com/GaganSD/coding-agent-toolkit/tree/main/pi-slate) | Independent surfaces, focused vertical layout, and before/after scroll benchmarks. Its compact tool cards are a reference for the first release. | Even with the sidebar hidden, a replacement composer, media protocols, transcript window, and dashboard are unnecessary for a first release. Slate's published numbers are for its macOS PTY fixture, not Argus. The rest of the toolkit is not a TUI dependency. |

Use the projects as design references, not runtime packages. Both are MIT; if code is ever reused, retain its notices. No upstream code or package is needed for this plan.

## Integration and requirements

- **Install from dots.** Add `pi/agent/extensions/argus-focus/index.ts` via the explicit allowlist in `cli/commands/install/agents_pi.go`. The existing owner is `dots install agents`, not `dots install pi` (which handles the CLI, models, and default model settings). Preserve unrelated destination entries; respect `PI_CODING_AGENT_DIR` at install time. Do not redirect Argus's Pi agent directory just to load the extension: Argus's session capture/resume depends on the existing session location.
- **Scope activation.** Auto-activate only when `ctx.mode === "tui"` and the trimmed `ARGUS_TASK_ID` is nonempty. `ctx.hasUI` alone admits RPC. Outside Argus and in print/JSON/RPC, leave Pi unchanged. Inside Argus, `/argus-focus off|on|status` controls the current Pi process only, with no global write; test and document behavior across `/reload`, session switch and process restart. Document a full rollback by removing only the managed link and restarting (rerunning `dots install agents` relinks it). Do not recommend `--no-extensions` as normal rollback: it also disables builtin MCP and other extensions.
- **Quiet the header and working indicator.** Use documented `setHeader` and `setWorkingIndicator` APIs and Pi theme tokens. Replace redundant startup header art with zero rows or a single line if a hint proves useful; keep readable working feedback. Leave the separate startup resource listing native rather than writing `quietStartup` or filtering PTY output. On disable, restore Pi defaults for owned surfaces. If another UI extension owns those surfaces, use one styling extension at a time. Keep the native editor, footer (including `/workflows` progress), keybindings, and prompts.
- **Compact tool rows in chat in v1.** In Pi's collapsed view, render one short line per completed successful built-in `read`, `grep`, `find`, `ls`, `bash`, `edit`, or `write` call when the native result makes success and its target or action unambiguous. Show the tool and a meaningful label, e.g. `read · README.md` or `edit · cli/commands/install/agents_pi.go`. Keep running, failed, cancelled, truncated, warning-bearing, unrecognized, and custom/MCP calls on their native renderers. Pi's existing expand action must show the same native output or diff as stock Pi, including on resumed sessions. No grouping, transcript compaction, context pruning, or data rewriting: this is only how tool rows look in the interactive chat.
- **Keep the terminal readable.** Start with Pi's native `system` theme by default, respect explicit user theme choices, and use semantic colors without full-width backgrounds. Argus advertises `xterm-256color` and `COLORTERM=truecolor`, but those don't prove appearance replies or graphics support. Check native SwiftTerm light/dark and the web xterm.js view; keep a readable ANSI/default-color fallback. No special fonts, mouse capture, inline graphics, separate task badge, or title override.
- **Keep this presentation-only.** No prompt changes, tool registration/execution changes, transcript writes by the extension, Argus RPC or polling, sandbox changes, model configuration, or Hera behavior. Keep commands, approval and trust dialogs, cancellation, error output, and streaming feedback native. Don't hide thinking globally; respect the user's existing settings. Preserve `native-subagents`, `dynamic-workflows`, and the Argus MCP registration.

## Implementation steps

### Phase 1 — Capture stock Pi in Argus

- [ ] Record the Pi version and capture a representative stock task at 60×20 and 100×30, in light and dark on the macOS app, plus a web-terminal smoke check. Include startup, streaming, failure, task switch, and reconnect. Record what Argus already displays and whether Pi's `system` appearance tracks the pane. Use the same prompt and fixture for comparison.
- [ ] Smoke-load an explicit local fixture (`pi -e <path>` in a disposable environment), then test the real managed symlink in an Argus task. Verify that a fresh task and a resumed task get the marker and load the extension, and that the sandbox can read the link target. Argus wiring to check: `internal/agent/agent.go` (spawn env/capture), `internal/agent/backends.go` (Pi launcher, MCP, sandbox), `macos/Sources/Argus/TerminalController.swift` (SwiftTerm), `macos/Sources/Argus/DetailView.swift` (task chrome), `internal/api/static/index.html` (web terminal). No Argus patch by default.

### Phase 2 — Ship the reversible first release

- [x] Implement activation, header, working indicator and the process-local switch in `pi/agent/extensions/argus-focus/index.ts`. Start with Pi 1.8.0 (installed binary and existing CI SDK fixture).
- [x] Implement the in-chat tool renderer using the public `registerToolRenderer` chain. Preserve and delegate to `next()` for native rendering, including expanded mode and focus-off. Confirm supported result shapes per tool instead of inferring success from text; when unsure, render natively. Verify that existing rows update when toggling or expanding and that already-rendered and resumed calls still expand to native detail. No full-transcript scans or per-frame I/O.
- [x] Add the allowlist entry, installer coverage in `cli/commands/install/agents_pi_test.go`, and smoke/render coverage under `pi/agent/tests/` (existing Node/SDK CI job). Update `README.md` with installation, coexistence and rollback. Archive the approved OpenSpec change with the implementation.
- [ ] Dogfood alongside stock Pi on identical task transcripts inside Argus. Ship only if startup and routine tool activity use fewer visible rows, active work and failures are obvious, and expansion, approval, cancellation, native input, workflow progress and resume work unchanged. Compare tool calls/results, model-visible context, and persisted session entries for the same deterministic fixture with styling on and off.

### Phase 3 — Evolve one surface at a time, based on dogfooding

- [ ] Add a palette only if the baseline identifies an actual contrast or background mismatch. Try opt-in theme JSON using Pi's supported theme schema and one-run `--use-theme` preview before proposing distribution. Leave global user settings alone. Re-evaluate a one-row footer only if it preserves context visibility and other extensions' statuses and delivers a measurable win; no sidebar.

## Verification and rollout

| Check | Pass condition |
| --- | --- |
| Mode and lifecycle | Marked TUI starts focused; unmarked TUI and print/JSON/RPC remain stock. Toggling does not clear prompt or scrollback; `/reload`, resume and repeated switches don't duplicate UI or leave stale status. Leaving focus restores native header/indicator on supported configurations. |
| Compatibility | Argus new/resumed tasks keep their task IDs, model, MCP tools and session capture; `/workflows` progress/browser and native-subagent results still work. Native permission/trust prompts, failure details, selection, multiline paste, `Esc` cancellation, and expansion remain accessible. |
| Tool compaction | A successful supported call is one line when collapsed. Native expansion restores the same stock output or diff; failures, warnings, running calls and custom tools keep their native displays. In a deterministic fixture, focus on/off yields identical tool results, model-visible context and saved session contents (ignoring generated IDs/timestamps). |
| Width and theme | Capture stock/focused at 60×20, 100×30 and a 40-column stress test; try resize, reconnect, long paths and CJK/emoji. No wrapping into the composer or unreadable selections/errors on light/dark or terminal palette fallback. |
| Performance | No added background timers, network calls or prompt tokens. Compare startup and scroll/stream behavior to stock in the actual Argus pane, using a repeatable long transcript (up to 3,000 entries for renderer work). Record viewport rows, startup-to-input and p95 frame time where instrumentable, three runs each. Investigate repeatable regressions rather than treating upstream PTY results as Argus data. |
| Rollout | Keep first PR dots-only; start with a sandboxed Argus task and one normal workload, then broaden. Keep observations in the PR or redacted fixtures, not real task transcripts in git. |

### Verification completed

- Pi 1.8.0 PTY smoke: stock at 60×20; focused at 60×20 dark, 100×30 light and 40×20 with the system-theme fallback. Pi discovered the managed symlink, rendered a resumed read, expanded/collapsed with the native key, and applied on/off and reload. The fixture session file was byte-for-byte unchanged.
- SDK tests cover activation and mode gates, restored rows, native expanded output and edit diffs, failure and warning fallback, HTML export, and same-name custom tools. Shell output remains native unless the successful command produced no output; there is no reliable structured warning flag for arbitrary shell text.
- Remaining rollout gate: test from the Argus macOS pane and web terminal, including sandboxed launch/resume, reconnect, and workflow status. A plain PTY does not verify Argus's terminal renderer or sandbox link access.

**Release gate:** Complete the hosted Argus smoke test before broad rollout. If the actual Argus pane still needs an upstream fix (color replies, launch semantics, or terminal input), open a separate Argus issue/PR with a reproducible fixture. Do not grow the dots extension into an Argus patch.

**Estimated scope:** Three phases, seven tasks. Further styling, such as grouping or a custom palette, is optional and needs separate evidence and approval.
