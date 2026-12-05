## ADDED Requirements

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

In focused TUI mode, the extension SHALL display one-line summaries for completed successful built-in `read`, `grep`, `find`, `ls`, `bash`, `edit`, and `write` calls in Pi's collapsed tool view when success and the summary can be determined from recognized native result shapes. It SHALL use native rendering for running, failed, cancelled, warning-bearing, truncated, custom, and unsupported calls. Because shell output is not structured by warning severity, `bash` output SHALL remain native when a command produces output. It SHALL NOT group calls or discard details.

#### Scenario: Inspect a compact tool row

- **WHEN** an eligible tool call appears in collapsed chat, including in a resumed session
- **THEN** the row shows the tool name and a concise target or action in one line
- **AND** Pi's normal expansion action shows the same native output or diff as it would with the profile off

#### Scenario: Preserve actionable tool output

- **WHEN** a tool call is running, fails, is cancelled, has warnings or truncation, or is not an eligible built-in result
- **THEN** the extension delegates to the existing renderer without suppressing its content

#### Scenario: Rendering does not alter tool data

- **WHEN** the same deterministic tool sequence runs with the focus profile on and off
- **THEN** tool calls and results, model-visible context, and persisted session entries are equivalent apart from generated identifiers and timestamps
