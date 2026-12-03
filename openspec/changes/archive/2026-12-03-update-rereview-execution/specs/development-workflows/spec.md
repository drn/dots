## ADDED Requirements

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
