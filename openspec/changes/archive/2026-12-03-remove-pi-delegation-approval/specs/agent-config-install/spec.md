## MODIFIED Requirements

### Requirement: Declarative Pi Dynamic Workflows

The checked-in Pi extension SHALL expose a `workflow` tool for declarative, ordered phases of bounded, concurrent read-only subagent tasks. It SHALL dispatch valid workflows without interactive approval or a terminal UI and SHALL NOT evaluate supplied code, enable shell or mutation tools, or recursively load the workflow tool in child sessions.

#### Scenario: Research and synthesis
- **WHEN** a valid workflow with parallel research tasks followed by synthesis is invoked with an active model, including in a non-interactive session
- **THEN** research tasks run without a confirmation prompt in fresh in-memory sessions with bounded concurrency, and synthesis starts after those tasks finish and receives their bounded results

#### Scenario: Workflow does not dispatch
- **WHEN** a workflow is invalid, exceeds configured limits, or has no active model
- **THEN** no subagents are dispatched

#### Scenario: Cancellation
- **WHEN** a workflow is cancelled
- **THEN** pending tasks do not start and active subagents are asked to abort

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
