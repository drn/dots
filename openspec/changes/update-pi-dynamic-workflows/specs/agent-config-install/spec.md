## RENAMED Requirements

- FROM: `### Requirement: Declarative Pi Dynamic Workflows`
- TO: `### Requirement: Pi Dynamic Workflows`

## MODIFIED Requirements

### Requirement: Pi Dynamic Workflows

The checked-in Pi extension SHALL expose a `workflow` tool that executes bounded model-written scripts with `agent()`, `parallel()`, `pipeline()`, and `phase()`. Scripts SHALL be able to use earlier agent results to schedule later work, including consuming schema-validated structured results. Scripts SHALL NOT have direct shell, filesystem, network, module loading, or general Pi tool access.

Direct user requests using the case-insensitive whole-word triggers `dynamic workflows`, `workflow`, or `model tiered` SHALL request this tool without a slash command or a workflow launch confirmation. Children SHALL run in fresh in-memory contexts in the calling checkout and may use the parent's enabled built-in coding tools subject to the parent's tool permission checks. Children SHALL NOT inherit custom tools, extensions, or recursive workflow dispatch. The coordinator SHALL keep concurrent writers on disjoint files and serialize overlapping work.

The tool SHALL support optional exact per-agent `provider/model-id` selections, with the calling model as the default. Tiered requests SHALL let the coordinator choose from available models within the session's scope based on task difficulty and known cost. The extension SHALL reject invalid explicit selections without substitution and report the model used for each agent.

Interactive launches SHALL return a run ID promptly and continue in the owning session's background. The extension SHALL deliver a final outcome to that session and provide a synchronous noninteractive path without dialogs. Interactive Pi SHALL provide a live status indicator and `/workflows` to browse active and recent completed runs, their phases, and individual agents' statuses, models, prompts, recent activity, and bounded results or errors. The browser SHALL support pausing new dispatch, unpausing a live run, and stopping a run. The extension SHALL cancel and discard live state when the owning session is torn down. Durable resume and saved workflow commands are not required.

#### Scenario: Prompt-free result-driven implementation
- **WHEN** the user asks for a workflow to discover packages, migrate those that need changes, test them, and retry failures
- **THEN** the script can use structured discovery and test results to dispatch only the required work without another coordinator turn or launch dialog
- **AND** workers can perform permitted edits and tests, while denied tool calls remain denied

#### Scenario: Incidental keyword
- **WHEN** the keywords appear only in a question about workflows, a quoted example, a file, or a tool result
- **THEN** their presence alone does not trigger dispatch

#### Scenario: Tiered workflow
- **WHEN** the user requests `model tiered`
- **THEN** the coordinator can choose different eligible models for routine and demanding tasks using available capability and pricing information
- **AND** agents use their selected models, or the active calling model when no selection is specified
- **AND** an invalid explicit model never starts that agent under a fallback model

#### Scenario: Browse a background run
- **WHEN** a workflow is launched in the interactive terminal
- **THEN** the user can continue interacting with Pi before it finishes
- **AND** the user can open and close `/workflows` without interrupting it, drill down to an individual agent, and inspect the final outcome after it finishes

#### Scenario: Pause and stop a live run
- **WHEN** the user pauses or stops a run from the browser
- **THEN** pause leaves active agents running but starts no new agents until unpaused
- **AND** stop cancels pending work and requests active agents to abort without undoing edits already made

#### Scenario: Headless run
- **WHEN** a noninteractive session runs a workflow
- **THEN** its result is returned without requiring a UI

#### Scenario: Session teardown
- **WHEN** the owning interactive session is closed, replaced, or reloaded
- **THEN** its background work is cancelled and its run state is not restored
