## ADDED Requirements

### Requirement: Native Pi Subagents

The agents installer SHALL link the repo-managed native subagent extension using the existing Pi extension allowlist. The extension SHALL register a `subagent` tool for one to three independent read-only tasks, with optional shared reference data and optional exact `provider/model-id` selection per task. It SHALL use the calling Pi model registry, honor the calling session's model scope, and use the active model for tasks without an explicit selection.

#### Scenario: Independent parallel review
- **WHEN** the user approves three reviewer tasks with the same reference diff
- **THEN** the tasks run concurrently in separate in-memory Pi agent contexts with that reference
- **AND** each child sees neither the parent's transcript nor sibling results
- **AND** each child exposes only `read`, `grep`, `find`, and `ls`, with no shell, mutation, MCP, extension loading, or recursive dispatch
- **AND** the parent receives separate bounded results in input order without a separate CLI login, task, or worktree

#### Scenario: Dispatch requires valid inputs and approval
- **WHEN** a request is invalid, specifies an unavailable, virtual, or out-of-scope model, is unapproved, or lacks interactive terminal confirmation
- **THEN** no child runs and no different provider or model is substituted

#### Scenario: Failure, deadline, and cancellation
- **WHEN** a child fails, the batch reaches its two-minute deadline, or the parent cancels
- **THEN** unsuccessful tasks report failure, timeout, or cancellation, as applicable, without erasing results from siblings that already completed
- **AND** deadline or cancellation signals reach unfinished children
