# agent-config-install Specification

## Purpose

The `agent-config-install` capability defines `dots install agents` — how the
repository's reusable skills, custom agent types, and hooks are wired into Claude
Code and Codex, and how repo-managed extensions are installed for Pi.

This spec documents the behavior that ships today.
## Requirements
### Requirement: Skill and Agent Symlinking

The `agents` installer SHALL ensure `~/.claude` and `~/.agents` exist, then
soft-link `agents/skills` into both `~/.claude/skills` and `~/.agents/skills`,
soft-link `agents/custom` into `~/.claude/agents`, and soft-link
`agents/AGENTS.md` into `~/.claude/CLAUDE.md`. If a required parent directory
cannot be created, the installer SHALL abort the remaining work.

#### Scenario: Skills linked for both agents

- **WHEN** the `agents` installer runs
- **THEN** `agents/skills` is soft-linked to both `~/.claude/skills` and `~/.agents/skills`

#### Scenario: Custom agents and global instructions linked

- **WHEN** the `agents` installer runs
- **THEN** `agents/custom` is linked to `~/.claude/agents` and `agents/AGENTS.md` is linked to `~/.claude/CLAUDE.md`

### Requirement: Hook Registration

The `agents` installer SHALL register hooks in `~/.claude/settings.json`: a
`PreToolUse` hook matching `Skill` (skill-usage tracking), a `SessionStart` hook
(Argus KB memory injection), and a `PostToolUse` hook matching
`mcp__argus.*__kb_ingest` (KB change tracking). Each hook SHALL invoke its
script under `agents/hooks/` via `bash`. The installer SHALL remove its legacy
`SessionEnd` inbox capture hook if present, while preserving unrelated
`SessionEnd` hooks.

#### Scenario: Skill tracking hook registered

- **WHEN** the `agents` installer runs against settings without the skill-tracking hook
- **THEN** a `PreToolUse` hook with matcher `Skill` running `agents/hooks/track-skill-use.sh` is added

#### Scenario: KB ingest matcher covers Argus server names

- **WHEN** the KB change tracking hook is registered
- **THEN** its `PostToolUse` matcher is `mcp__argus.*__kb_ingest`, covering both legacy and current Argus MCP server names

#### Scenario: Legacy session-end hook removed

- **WHEN** the `agents` installer runs against settings containing its old inbox capture hook and another `SessionEnd` hook
- **THEN** only the inbox capture hook is removed

### Requirement: Idempotent Hook Registration

Hook registration SHALL be idempotent. Matcher-style hooks (`PreToolUse`,
`PostToolUse`) SHALL be deduplicated by their `matcher` value; session-style
hooks (`SessionStart`, `SessionEnd`) SHALL be deduplicated by their inner command
string. A hook already present SHALL NOT be added a second time.

#### Scenario: Re-running does not duplicate hooks

- **WHEN** the `agents` installer runs a second time
- **THEN** no duplicate hook entries are added to `settings.json`

### Requirement: Status Line Registration

The `agents` installer SHALL set `statusLine` in `~/.claude/settings.json` to run
`agents/hooks/statusline.sh` via `bash`, replacing it only when the configured
command differs from the existing one.

#### Scenario: Status line set when absent or different

- **WHEN** the `agents` installer runs and the configured status line command is not already present
- **THEN** `settings.statusLine` is set to the statusline script command

#### Scenario: Status line unchanged when identical

- **WHEN** the `agents` installer runs and `settings.statusLine` already matches the configured command
- **THEN** `settings.json` is left unchanged for the status line

### Requirement: Codex Status Line Limit Configuration
The `agents` installer SHALL configure Codex's native TUI status line in
`$CODEX_HOME/config.toml` (default `~/.codex/config.toml`) to include model,
context remaining, 5-hour usage, and weekly usage items, matching the information
shown by the Claude status line. It SHALL preserve unrelated Codex configuration
and existing status-line items. Codex SHALL render the items using its native
status-line appearance.

#### Scenario: Usage limits and context are configured
- **WHEN** the `agents` installer runs and Codex's status line does not include all configured items
- **THEN** `tui.status_line` includes `model-with-reasoning`, `context-remaining`, `five-hour-limit`, and `weekly-limit`

#### Scenario: Existing Codex configuration is preserved
- **WHEN** the `agents` installer updates the Codex status line
- **THEN** unrelated Codex configuration and existing status-line items remain present

#### Scenario: Re-running does not duplicate items
- **WHEN** the `agents` installer runs when all configured items are already present
- **THEN** the Codex configuration is left unchanged

#### Scenario: Custom Codex home is respected
- **WHEN** `CODEX_HOME` points to a custom Codex home directory
- **THEN** status-line items are written to that directory's `config.toml`

### Requirement: Settings File Handling

Settings mutation SHALL read `~/.claude/settings.json`, treat a missing file as
an empty object, preserve existing keys, and write the result back as indented
JSON. When the file does not yet exist, it SHALL be created with mode `0600`;
when it exists, its current mode SHALL be preserved.

#### Scenario: Missing settings file treated as empty

- **WHEN** settings mutation runs and `~/.claude/settings.json` does not exist
- **THEN** mutation proceeds against an empty object and writes a new file with mode 0600

#### Scenario: Existing keys preserved

- **WHEN** settings mutation adds a hook to a file with unrelated keys
- **THEN** the unrelated keys are retained in the written file

### Requirement: Dev-Tool PATH Hook Registration

The `agents` installer SHALL register a `SessionStart` hook running
`agents/hooks/session-start-path.sh` via `bash`, so that go-installed and other
dev-tool binaries resolve by bare name in Claude Code's Bash tool. The hook SHALL
append `export PATH="<dir>:$PATH"` lines to the file named by `$CLAUDE_ENV_FILE`
for each of `$GOBIN` (falling back to `$GOPATH/bin`, then `~/go/bin`),
`~/.cargo/bin`, `~/.asdf/shims`, and `~/.local/bin`. The hook SHALL skip directories that do not
exist, SHALL order entries so `go/bin` is the frontmost PATH entry after the file
is sourced, SHALL be idempotent across repeated SessionStart fires within a
session, and SHALL be a no-op when `$CLAUDE_ENV_FILE` is unset. Registration SHALL
reuse the idempotent session-hook machinery, deduplicating by inner command string
so it coexists with the existing memory hook.

#### Scenario: Dev-tool PATH hook registered

- **WHEN** the `agents` installer runs against settings without the dev-tool PATH hook
- **THEN** a `SessionStart` hook running `agents/hooks/session-start-path.sh` is added, alongside any existing `SessionStart` hooks

#### Scenario: Existing dev-tool dirs prepended

- **WHEN** the hook runs with `$CLAUDE_ENV_FILE` set and `~/go/bin` and `~/.asdf/shims` present but `~/.cargo/bin` absent
- **THEN** the env file gains `export PATH="…/go/bin:$PATH"` and `export PATH="…/.asdf/shims:$PATH"` lines, no `~/.cargo/bin` line, and after sourcing the file `go/bin` is the frontmost PATH entry

#### Scenario: User bin dir prepended behind go/bin

- **WHEN** the hook runs with `$CLAUDE_ENV_FILE` set and `~/.local/bin` present
- **THEN** the env file gains an `export PATH="…/.local/bin:$PATH"` line and, after sourcing, `go/bin` is still the frontmost PATH entry

#### Scenario: Idempotent across repeated fires

- **WHEN** the hook runs twice against the same `$CLAUDE_ENV_FILE`
- **THEN** each dev-tool `export PATH` line appears exactly once

#### Scenario: No env file is a no-op

- **WHEN** the hook runs without `$CLAUDE_ENV_FILE` set
- **THEN** it exits 0 and writes nothing

### Requirement: Scalar Setting Management

The `agents` installer SHALL provide a generic mechanism to ensure a
top-level scalar key in `~/.claude/settings.json` matches a configured value.
The mechanism SHALL set the key when absent, overwrite it when the existing
value differs, and leave `settings.json` unwritten when the existing value
already matches the configured value (compared by JSON-marshaled
representation, so equivalent numeric encodings such as `1095` and `1095.0`
count as matching).

#### Scenario: Key absent is set

- **WHEN** the configured key is not present in `settings.json`
- **THEN** it is added with the configured value

#### Scenario: Drifted value is overwritten

- **WHEN** the configured key is present with a value different from the configured value
- **THEN** `settings.json` is rewritten with the configured value

#### Scenario: Matching value is left untouched

- **WHEN** the configured key already holds a JSON-equal value
- **THEN** `settings.json` is not rewritten

### Requirement: Local Transcript Retention Configuration

The `agents` installer SHALL set `cleanupPeriodDays` to `1095` (3 years) in
`~/.claude/settings.json` using the scalar setting management mechanism, so
local Claude Code session transcript retention is consistently configured on
every machine where `dots install agents` runs.

#### Scenario: Retention period configured

- **WHEN** the `agents` installer runs against settings without `cleanupPeriodDays`
- **THEN** `cleanupPeriodDays` is set to `1095`

#### Scenario: Re-running is idempotent

- **WHEN** the `agents` installer runs again with `cleanupPeriodDays` already `1095`
- **THEN** `settings.json` is left unchanged for that key

### Requirement: Skills Do Not Duplicate Argus Built-ins

The repository's `agents/skills/` SHALL NOT ship a skill whose behavior is already
provided identically by a skill built into argus. In particular, the Argus task
lifecycle skills are provided by the built-in `argus-archive` and `argus-complete`,
and local scheduling by the built-in `argus-schedule`.

#### Scenario: Task lifecycle and scheduling skills come from argus
- **WHEN** `dots install agents` links `agents/skills`
- **THEN** no `archive`, `complete`, or `argus-schedule` skill is installed from this repository

### Requirement: Repo-Managed Pi Extensions

The `agents` installer SHALL install explicitly listed, checked-in Pi extensions via individual symlinks in the global Pi extension discovery directory (`$PI_CODING_AGENT_DIR/extensions` or `~/.pi/agent/extensions`). This section SHALL NOT fetch packages, invoke Pi, or modify Pi settings. It SHALL preserve unrelated extensions and warn rather than overwrite a conflicting destination.

#### Scenario: Workflow extension is available to Pi
- **WHEN** `dots install agents` runs against a fresh Pi agent directory, including one selected by `PI_CODING_AGENT_DIR`
- **THEN** the checked-in workflow extension is linked where Pi can load it on startup

#### Scenario: Existing extensions are preserved
- **WHEN** the Pi extension directory contains unrelated entries, an already-correct link, or a conflicting destination
- **THEN** unrelated entries and correct links are unchanged, and conflicting destinations are reported and left untouched

### Requirement: Native Pi Subagents

The agents installer SHALL link the repo-managed native subagent extension using the existing Pi extension allowlist. The extension SHALL register a `subagent` tool for one to three independent read-only tasks, with optional shared reference data and optional exact `provider/model-id` selection per task. It SHALL dispatch valid tasks without interactive approval or a terminal UI. It SHALL use the calling Pi model registry, honor the calling session's model scope, and use the active model for tasks without an explicit selection.

#### Scenario: Independent parallel review
- **WHEN** the tool is called with three valid reviewer tasks and the same reference diff, including in a non-interactive session
- **THEN** the tasks run concurrently without a confirmation prompt in separate in-memory Pi agent contexts with that reference
- **AND** each child sees neither the parent's transcript nor sibling results
- **AND** each child exposes only `read`, `grep`, `find`, and `ls`, with no shell, mutation, MCP, extension loading, or recursive dispatch
- **AND** the parent receives separate bounded results in input order without a separate CLI login, task, or worktree

#### Scenario: Dispatch requires valid inputs and models
- **WHEN** a request is invalid or specifies an unavailable, virtual, or out-of-scope model
- **THEN** no child runs and no different provider or model is substituted

#### Scenario: Failure, deadline, and cancellation
- **WHEN** a child fails, the batch reaches its two-minute deadline, or the parent cancels
- **THEN** unsuccessful tasks report failure, timeout, or cancellation, as applicable, without erasing results from siblings that already completed
- **AND** deadline or cancellation signals reach unfinished children

### Requirement: Pi Dynamic Workflows

The checked-in Pi extension SHALL expose a `workflow` tool that executes bounded model-written scripts with `agent()`, `parallel()`, `pipeline()`, and `phase()`. Scripts SHALL be able to use earlier agent results to schedule later work, including consuming schema-validated structured results. Scripts SHALL NOT have direct shell, filesystem, network, module loading, or general Pi tool access.

A case-insensitive whole-phrase mention of `dynamic workflows` anywhere in the current direct user message SHALL request the `workflow` tool, regardless of sentence position, punctuation, or whether the phrase is quoted. The extension SHALL NOT require a specific opener, slash command, or workflow launch confirmation. When no executable task is available from the message or conversation, the coordinator SHALL ask what to run instead of launching agents. The short `workflow` and `model tiered` forms SHALL retain their explicit-invocation behavior; explicit `model tiered` takes precedence when both forms match. Children SHALL run in fresh in-memory contexts in the calling checkout and may use the parent's enabled built-in coding tools subject to the parent's tool permission checks. Children SHALL NOT inherit custom tools, extensions, or recursive workflow dispatch. The coordinator SHALL keep concurrent writers on disjoint files and serialize overlapping work.

The tool SHALL support optional exact per-agent `provider/model-id` selections, with the calling model as the default. Tiered requests SHALL let the coordinator choose from available models within the session's scope based on task difficulty and known cost. The extension SHALL reject invalid explicit selections without substitution and report the model used for each agent.

Workflow executions SHALL remain attached to the launching tool call and return their final outcome without requiring a UI. Interactive Pi SHALL provide a live status indicator and `/workflows` to browse active and recent completed runs, their phases, and individual agents' statuses, models, prompts, recent activity, and bounded results or errors. The browser SHALL support pausing new dispatch, unpausing a live run, and stopping a run. The extension SHALL request cancellation and discard live state when the owning session is torn down. Detached execution, durable resume, and saved workflow commands are out of scope.

#### Scenario: Prompt-free result-driven implementation
- **WHEN** the user asks for a workflow to discover packages, migrate those that need changes, test them, and retry failures
- **THEN** the script can use structured discovery and test results to dispatch only the required work without another coordinator turn or launch dialog
- **AND** workers can perform permitted edits and tests, while denied tool calls remain denied

#### Scenario: Keyword anywhere in a user message
- **WHEN** the user says `Add the remaining items using dynamic workflows` or otherwise mentions `dynamic workflows` in the current message
- **THEN** the extension requests the workflow tool without requiring a rephrased message
- **AND** if no task is available, the coordinator asks what to run, not whether it has permission to launch

#### Scenario: Keyword outside the current user message
- **WHEN** the phrase appears only in assistant messages, extension-generated input, prior turns, files, or tool results
- **THEN** its presence alone does not trigger dispatch
- **AND** a casual mention of the short word `workflow` does not activate the tool

#### Scenario: Tiered workflow
- **WHEN** the user requests `model tiered`
- **THEN** the coordinator can choose different eligible models for routine and demanding tasks using available capability and pricing information
- **AND** agents use their selected models, or the active calling model when no selection is specified
- **AND** an invalid explicit model never starts that agent under a fallback model

#### Scenario: Browse a foreground run
- **WHEN** a workflow is launched in the interactive terminal
- **THEN** the workflow remains attached to the calling turn
- **AND** the user can open and close `/workflows` without interrupting it, drill down to an individual agent, and inspect the final outcome after it finishes

#### Scenario: Pause and stop a live run
- **WHEN** the user pauses or stops a run from the browser
- **THEN** pause leaves active agents running but starts no new agents until unpaused
- **AND** stop cancels pending work and requests active agents to abort without undoing edits already made

#### Scenario: Headless run
- **WHEN** a noninteractive session runs a workflow
- **THEN** its result is returned without requiring a UI

#### Scenario: Session teardown
- **WHEN** the owning interactive session is closed, replaced, or reloaded
- **THEN** cancellation is requested for its active work and its run state is not restored

### Requirement: Argus Pi Focus Profile

The agents installer SHALL link the checked-in `argus-focus` Pi extension using the existing Pi extension allowlist. The extension SHALL activate its presentation only in TUI mode with a nonempty trimmed `ARGUS_TASK_ID`. It SHALL reduce visual noise in the Pi header and working indicator without removing visible working feedback. It SHALL leave the native editor, footer, and prompts intact and SHALL NOT change model requests, tool execution or results, model-visible context, saved transcripts, or persistent Pi settings.

#### Scenario: Focused Pi in an Argus task

- **WHEN** an interactive Pi task launched or resumed by Argus loads the installed extension
- **THEN** Pi uses a quieter header and working indicator while native prompts, errors and existing workflow status remain visible

#### Scenario: Standalone and non-TUI sessions retain native UI behavior

- **WHEN** Pi runs without an Argus task marker, or in print, JSON or RPC mode even with that marker
- **THEN** the extension does not alter presentation or session behavior

#### Scenario: Return to native presentation

- **WHEN** a user runs `/argus-focus off` in an Argus Pi TUI using the focus profile
- **THEN** the extension restores native rendering of the surfaces it owns without restarting or writing persistent preferences
- **AND** `/argus-focus on` re-enables the profile and `/argus-focus status` reports the current state

### Requirement: Argus Pi In-Chat Tool Compaction

In focused TUI mode, the extension SHALL display one-line summaries for completed successful built-in `read`, `grep`, `find`, `ls`, `bash`, `edit`, and `write` calls and the bundled `workflow` and `subagent` tools in Pi's collapsed tool view when the result is recognized and eligible. Successful Bash calls with ordinary text output SHALL be eligible, including calls that run arbitrary scripts. It SHALL use native rendering for running, failed, cancelled, warning-bearing, truncated, non-text, and unsupported results, including bundled agent runs with any failed or cancelled child reported by the tool. For unstructured Bash output, it SHALL preserve recognizable diagnostic text and fall back to native rendering when the result shape is unknown. It SHALL NOT group calls or discard details.

#### Scenario: Inspect a compact tool row

- **WHEN** an eligible tool call appears in collapsed chat, including in a resumed session
- **THEN** the row shows the tool name and a concise target, action, or outcome in one line
- **AND** Pi's normal expansion action shows the same native output or diff as it would with the profile off

#### Scenario: Quiet ordinary script and agent results

- **WHEN** the assistant's Bash call completes successfully with ordinary text output, or a bundled agent tool finishes successfully with no reported child failures or cancellations
- **THEN** focused collapsed chat shows a summary rather than the output preview

#### Scenario: Preserve actionable tool output

- **WHEN** a tool call is running, fails, is cancelled, has recognizable warnings or truncation, or is not an eligible result
- **THEN** the extension delegates to the existing renderer without suppressing its content

#### Scenario: Rendering does not alter tool data

- **WHEN** the same deterministic tool sequence runs with the focus profile on and off
- **THEN** tool calls and results, model-visible context, and persisted session entries are equivalent apart from generated identifiers and timestamps

### Requirement: Argus Pi Codemode Chat Compaction

Argus Focus SHALL render a one-line summary of the built-in Pi `codemode` tool in collapsed interactive chat when the result is complete, successful, recognized, and contains no warnings, truncation, non-text output, or failed or cancelled nested calls. The summary SHALL identify the tool and SHALL include the nested call count when available. The collapsed tool component SHALL occupy exactly one terminal row, without its own blank rows above or below the summary. Native expansion and focus-off rendering SHALL preserve the same script, nested calls and output as stock Pi. The renderer SHALL NOT alter tool execution, results, model context, saved sessions, or exports.

#### Scenario: Visible improvement for a routine Codemode turn

- **WHEN** a successful eligible Codemode block appears in an Argus Pi task with focus on and tool output collapsed
- **THEN** the code preview, nested call list and result preview are replaced by one width-bounded summary row with no surrounding blank rows contributed by the tool component
- **AND** invoking Pi's normal expansion action shows the native detail and spacing again

#### Scenario: Actionable output stays visible

- **WHEN** a Codemode call is still running, a nested call fails or is cancelled, or the output is truncated, includes warnings or images, or has an unrecognized shape
- **THEN** the existing native renderer is used in both collapsed and expanded modes

### Requirement: Claude Code Auto-Compaction Default

The `agents` installer SHALL set `autoCompactEnabled` to the JSON boolean `false` in `~/.claude/settings.json` only when the key is absent. It SHALL preserve unrelated settings and SHALL NOT overwrite any existing value for the key.

#### Scenario: Auto-compaction preference is absent
- **WHEN** `dots install agents` runs without a settings file or with a settings file that lacks `autoCompactEnabled`
- **THEN** the settings file contains `"autoCompactEnabled": false` and any unrelated settings are preserved by this defaulting operation

#### Scenario: Auto-compaction preference already exists
- **WHEN** `dots install agents` runs with `autoCompactEnabled` already present, including an explicit `true` or `false`
- **THEN** the defaulting operation leaves the setting unchanged and does not rewrite the file

### Requirement: Argus Pi Internal Agent Output Compaction

Argus Focus SHALL condense assistant thinking into a short indicator in focused chat without altering the original thinking content. It SHALL leave all normal assistant text unchanged, regardless of whether it is streamed, appears before or between tool calls, or is part of a final reply. The extension SHALL NOT collapse code fences in normal assistant text, change user messages, or suppress native errors or prompts.

#### Scenario: Keep the conversation visible during tool use

- **WHEN** an assistant turn has thinking, user-facing text, and a tool call
- **THEN** thinking does not render as a full block in the focused view
- **AND** the assistant text, including any code examples, renders normally

#### Scenario: Restore native thinking presentation

- **WHEN** the user turns focus off
- **THEN** thinking is rendered according to the user's existing Pi preference without changing that preference, the model context, or the saved session
