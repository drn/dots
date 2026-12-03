## ADDED Requirements
### Requirement: Explicit squash merge for land
The land skill SHALL accept `squash` as a standalone argument, alone or alongside `skip-improve`. It SHALL pass `--method squash` to the merge workflow on the initial attempt and on retries without bypassing merge safety gates. The requested method SHALL override the default method-selection heuristic and SHALL NOT fall back to a different method or trigger a local squash of the feature branch.

#### Scenario: Explicit squash with multiple commits
- **WHEN** the user invokes `/land squash` on a branch with multiple commits
- **THEN** the pipeline requests a squash merge without asking the user to choose a method
- **AND** a successful merge lands the PR as one commit on the base branch

#### Scenario: Squash cannot proceed
- **WHEN** the user requests squash and that method is unavailable or the merge is blocked
- **THEN** the workflow reports the blocker if it cannot complete the squash merge
- **AND** it does not fall back to another merge method

#### Scenario: Squash combined with skip-improve
- **WHEN** the user invokes `/land squash skip-improve` or `/land skip-improve squash`
- **THEN** the pipeline skips the improvement phases and requests a squash merge

#### Scenario: No squash argument
- **WHEN** the invocation does not include `squash` as a standalone argument
- **THEN** the existing merge-method selection behavior is unchanged
