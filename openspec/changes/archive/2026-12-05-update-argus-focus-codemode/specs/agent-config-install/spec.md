## ADDED Requirements

### Requirement: Argus Pi Codemode Chat Compaction

Argus Focus SHALL render a one-line summary of the built-in Pi `codemode` tool in collapsed interactive chat when the result is complete, successful, recognized, and contains no warnings, truncation, non-text output, or failed or cancelled nested calls. The summary SHALL identify the tool and SHALL include the nested call count when available. Native expansion and focus-off rendering SHALL preserve the same script, nested calls and output as stock Pi. The renderer SHALL NOT alter tool execution, results, model context, saved sessions, or exports.

#### Scenario: Visible improvement for a routine Codemode turn

- **WHEN** a successful eligible Codemode block appears in an Argus Pi task with focus on and tool output collapsed
- **THEN** the code preview, nested call list and result preview are replaced by one summary line
- **AND** invoking Pi's normal expansion action shows the native detail again

#### Scenario: Actionable output stays visible

- **WHEN** a Codemode call is still running, a nested call fails or is cancelled, or the output is truncated, includes warnings or images, or has an unrecognized shape
- **THEN** the existing native renderer is used in both collapsed and expanded modes
