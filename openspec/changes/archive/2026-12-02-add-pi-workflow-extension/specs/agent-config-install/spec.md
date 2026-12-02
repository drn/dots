## ADDED Requirements

### Requirement: Repo-Managed Pi Extensions

The `agents` installer SHALL install explicitly listed, checked-in Pi extensions via individual symlinks in the global Pi extension discovery directory (`$PI_CODING_AGENT_DIR/extensions` or `~/.pi/agent/extensions`). This section SHALL NOT fetch packages, invoke Pi, or modify Pi settings. It SHALL preserve unrelated extensions and warn rather than overwrite a conflicting destination.

#### Scenario: Workflow extension is available to Pi
- **WHEN** `dots install agents` runs against a fresh Pi agent directory, including one selected by `PI_CODING_AGENT_DIR`
- **THEN** the checked-in workflow extension is linked where Pi can load it on startup

#### Scenario: Existing extensions are preserved
- **WHEN** the Pi extension directory contains unrelated entries, an already-correct link, or a conflicting destination
- **THEN** unrelated entries and correct links are unchanged, and conflicting destinations are reported and left untouched

### Requirement: Declarative Pi Dynamic Workflows

The checked-in Pi extension SHALL expose a `workflow` tool for declarative, ordered phases of bounded, concurrent read-only subagent tasks. It SHALL require interactive user approval before dispatch and SHALL NOT evaluate supplied code, enable shell or mutation tools, or recursively load the workflow tool in child sessions.

#### Scenario: Research and synthesis
- **WHEN** the user approves a valid workflow with parallel research tasks followed by synthesis
- **THEN** research tasks run in fresh in-memory sessions with bounded concurrency, and synthesis starts after those tasks finish and receives their bounded results

#### Scenario: Workflow does not dispatch
- **WHEN** a workflow is invalid, exceeds configured limits, is declined, or runs without an interactive approval mechanism
- **THEN** no subagents are dispatched

#### Scenario: Cancellation
- **WHEN** an approved workflow is cancelled
- **THEN** pending tasks do not start and active subagents are asked to abort
