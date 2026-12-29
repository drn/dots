# external-review Specification

## Purpose
Define how a PR is handed to a separate Argus task on a different model for review, how findings return, and when that task completes.
## Requirements
### Requirement: Reviewer selection
The external-review skill SHALL launch the reviewer as a separate Argus task. An explicit
backend or model argument SHALL be honored; without one, a Claude caller SHALL get a Codex
reviewer and a Codex caller SHALL get a Claude reviewer. Antigravity and all other callers SHALL get a Claude reviewer.

#### Scenario: Default from Claude
- **WHEN** a Claude session invokes the skill with only a PR
- **THEN** the reviewer task is created on the Codex backend

#### Scenario: Default from another harness
- **WHEN** an Antigravity or other non-Claude, non-Codex session invokes the skill with only a PR
- **THEN** the reviewer task is created on the Claude backend

#### Scenario: Reviewer cannot be launched
- **WHEN** the requested backend or model is unavailable, or the session is not an Argus task
- **THEN** the skill reports why and does not substitute an in-session review

### Requirement: Findings return to the caller
The reviewer SHALL review the given PR without modifying it, posting to it, or executing its
code, SHALL NOT write the PR's files into a worktree, and SHALL send its findings to the calling
task by Argus task message.

#### Scenario: Review finishes
- **WHEN** the reviewer completes its review
- **THEN** it sends the findings to the caller and waits without marking itself complete

### Requirement: Caller-controlled completion
The reviewer SHALL mark its own task complete only after its report is sent and the caller
sends a done message. The caller SHALL send that message once it has no further questions.

#### Scenario: Follow-up before done
- **WHEN** the caller asks a follow-up question
- **THEN** the reviewer answers and keeps waiting

#### Scenario: Done
- **WHEN** the reviewer receives the done message from the calling task
- **THEN** it marks its own task complete

