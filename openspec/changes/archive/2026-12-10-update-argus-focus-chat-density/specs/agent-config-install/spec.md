## MODIFIED Requirements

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

## ADDED Requirements

### Requirement: Argus Pi Internal Agent Output Compaction

Argus Focus SHALL condense assistant thinking into a short indicator in focused chat without altering the original thinking content. It SHALL leave all normal assistant text unchanged, regardless of whether it is streamed, appears before or between tool calls, or is part of a final reply. The extension SHALL NOT collapse code fences in normal assistant text, change user messages, or suppress native errors or prompts.

#### Scenario: Keep the conversation visible during tool use

- **WHEN** an assistant turn has thinking, user-facing text, and a tool call
- **THEN** thinking does not render as a full block in the focused view
- **AND** the assistant text, including any code examples, renders normally

#### Scenario: Restore native thinking presentation

- **WHEN** the user turns focus off
- **THEN** thinking is rendered according to the user's existing Pi preference without changing that preference, the model context, or the saved session
