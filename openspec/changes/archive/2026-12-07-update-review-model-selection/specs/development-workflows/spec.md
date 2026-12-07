## ADDED Requirements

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
