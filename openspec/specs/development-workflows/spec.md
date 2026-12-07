# development-workflows Specification

## Purpose
Define portable development and rereview workflows. The dev and orchestrate skills
can continue in one session when native delegation is unavailable. A complete rereview
panel requires three independent reviewer reports.
## Requirements
### Requirement: Capability-based execution
The dev and orchestrate skills SHALL select execution using delegation tools actually
available and permitted in the active harness and project. Neither skill SHALL require
Claude Teams, a Claude-specific environment variable, Workflow, or a particular model vendor.
Neither skill SHALL prompt users to enable experimental Teams as a prerequisite.

#### Scenario: Native delegation is available
- **WHEN** the harness exposes a permitted native delegation tool
- **THEN** the skill uses that tool with scoped responsibilities and file ownership
- **AND** tools prohibited by project instructions are not used

#### Scenario: Delegation is unavailable
- **WHEN** no permitted delegation tool is available
- **THEN** the skill announces single-agent execution briefly and continues in the current session
- **AND** it does not stop to request harness configuration or experimental Teams enablement

### Requirement: Equivalent single-agent development cycle
In single-agent mode, both skills SHALL execute planning, implementation, verification,
review, and bounded repair sequentially in the current session. Applicable approval gates,
dependency ordering, and project verification requirements SHALL remain in effect.
Review SHALL be reported as self-review rather than independent review when no independent
agent ran.

#### Scenario: Dev without subagents
- **WHEN** dev runs in a harness with only file and command tools
- **THEN** the session obtains required plan approval, implements, tests, self-reviews, and reports results

#### Scenario: Orchestrate without Workflow
- **WHEN** orchestrate runs without the Workflow tool
- **THEN** it uses another permitted native delegation tool if available
- **AND** otherwise executes work items inline in dependency order with bounded repair and final whole-tree verification

### Requirement: Optional backend-specific optimizations
Both skills SHALL treat model selection, team messaging, Workflow scripting, and dynamic
context expansion as optional capabilities. They SHALL use configured model mappings where
supported and SHALL retain the available session/default model when explicit selection is
unsupported. They SHALL use portable references and gather equivalent context with available
tools when dynamic expansion is unsupported.

#### Scenario: Non-Claude model or no model selector
- **WHEN** the active backend does not expose Claude model names or explicit model selection
- **THEN** work proceeds with supported configured models or the available session/default model
- **AND** the skill does not request unavailable Claude models or claim that tiering occurred

#### Scenario: Harness does not expand dynamic context
- **WHEN** context commands are not automatically expanded
- **THEN** the skill collects relevant context with the available command and file tools

### Requirement: Safe fallback after delegation failure
Both skills SHALL inspect completed results and partial edits before falling back after
delegation becomes unavailable. They SHALL continue only unfinished work, avoid duplicating
active writers, and report incomplete work and verification failures honestly.

#### Scenario: Delegation fails after partial progress
- **WHEN** delegation fails after a work item has made changes
- **THEN** the session reconciles those changes and ensures no delegate is still writing before continuing inline
- **AND** it reports the fallback and any remaining blockers without relaunching completed work blindly

### Requirement: Native rereview orchestration
The rereview and rereview-loop skills SHALL orchestrate through the active harness. The coordinator SHALL select supported reviewer models, honor applicable user and project preferences when supported, and use the harness default when explicit selection is unavailable. The rereview skill SHALL use permitted native delegation, supply an equivalent briefing in independent reviewer contexts, and dispatch three reviewers in parallel when supported. The coordinator SHALL synthesize the reports in the active session.

#### Scenario: Native delegation with non-Sonnet models
- **WHEN** the active harness supports independent reviewer contexts and offers models other than Sonnet
- **THEN** the coordinator uses supported models and honors applicable preferences without requiring a specific model or external CLI login
- **AND** the coordinator uses parallel dispatch when permitted and collects reviewers' reports before synthesis

#### Scenario: Native delegation without model selection
- **WHEN** the active harness supports independent reviewer contexts and provides no permitted model selector
- **THEN** the coordinator dispatches reviewers using the harness default

#### Scenario: Loop round in a harness without a skill invocation tool
- **WHEN** rereview-loop runs in a harness that can read the rereview skill without a dedicated invocation tool
- **THEN** it follows the rereview skill in the active session with the same scope and current accepted limits

### Requirement: Accurate rereview coverage
The rereview skill SHALL identify unavailable native delegation and report the actual number of valid independent reviewer reports. It SHALL avoid external harness fallback and reserve panel approval for a complete panel. The rereview-loop skill SHALL check panel completion before using finding counts to determine whether a round is clean.

#### Scenario: No native delegation is available
- **WHEN** the active harness lacks a permitted way to dispatch independent reviewers
- **THEN** the skill reports the limitation without invoking an external harness or claiming panel approval
- **AND** rereview-loop exits through its normal cleanup path with a non-clean status if reviewable changes remain

#### Scenario: Some reviewers fail to report
- **WHEN** independent reviewer reports are missing or invalid after bounded recovery
- **THEN** the coordinator reports available findings with the actual reviewer coverage
- **AND** rereview-loop avoids treating an incomplete round with zero findings as clean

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

### Requirement: Agent-selected branch reviewer
The `/review` skill SHALL let the coordinating agent select a suitable model from the reviewer models available and permitted in the active harness, honoring applicable user and project preferences. It SHALL NOT require a specific model, vendor, or Claude-specific dispatch tool. The `/land` skill SHALL still run a fresh review of the current branch and use its findings before proceeding, without imposing its own reviewer model.

#### Scenario: Non-Claude reviewer is available
- **WHEN** `/review` runs directly or as part of `/land` and the harness offers a permitted non-Claude reviewer model
- **THEN** the coordinating agent can select that model using an available read-only review dispatch path without needing a Claude reviewer

#### Scenario: The reviewer tool has no model selector
- **WHEN** reviewer delegation is available but the harness does not expose explicit model selection
- **THEN** `/review` dispatches with the harness default

#### Scenario: No delegated reviewer can run
- **WHEN** no permitted delegated reviewer is available
- **THEN** `/review` applies the same rubric inline, labels it self-review, and produces the same findings handoff without claiming independent coverage
- **AND** any independent review explicitly required by the user or project remains required

