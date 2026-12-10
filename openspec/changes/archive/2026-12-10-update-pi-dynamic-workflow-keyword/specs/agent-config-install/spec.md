## MODIFIED Requirements
### Requirement: Pi Dynamic Workflows

The checked-in Pi extension SHALL expose a `workflow` tool that executes bounded model-written scripts with `agent()`, `parallel()`, `pipeline()`, and `phase()`. Scripts SHALL be able to use earlier agent results to schedule later work, including consuming schema-validated structured results. Scripts SHALL NOT have direct shell, filesystem, network, module loading, or general Pi tool access.

A case-insensitive whole-phrase mention of `dynamic workflows` anywhere in the current direct user message SHALL request the `workflow` tool, regardless of sentence position, punctuation, or whether the phrase is quoted. The extension SHALL NOT require a specific opener, slash command, or workflow launch confirmation. When no executable task is available from the message or conversation, the coordinator SHALL ask what to run instead of launching agents. The short `workflow` and `model tiered` forms SHALL retain their explicit-invocation behavior; explicit `model tiered` takes precedence when both forms match. Children SHALL run in fresh in-memory contexts in the calling checkout and may use the parent's enabled built-in coding tools subject to the parent's tool permission checks. Children SHALL NOT inherit custom tools, extensions, or recursive workflow dispatch. The coordinator SHALL keep concurrent writers on disjoint files and serialize overlapping work.

The tool SHALL support optional exact per-agent `provider/model-id` selections, with the calling model as the default. Tiered requests SHALL let the coordinator choose from available models within the session's scope based on task difficulty and known cost. The extension SHALL reject invalid explicit selections without substitution and report the model used for each agent.

Workflow executions SHALL remain attached to the launching tool call and return their final outcome without requiring a UI. Interactive Pi SHALL provide a live status indicator and `/workflows` to browse active and recent completed runs, their phases, and individual agents' statuses, models, prompts, recent activity, and bounded results or errors. The browser SHALL support pausing new dispatch, unpausing a live run, and stopping a run. The extension SHALL request cancellation and discard live state when the owning session is torn down. Detached execution, durable resume, and saved workflow commands are out of scope.

#### Scenario: Prompt-free result-driven implementation
- **WHEN** the user asks for a workflow to discover packages, migrate those that need changes, test them, and retry failures
- **THEN** the script can use structured discovery and test results to dispatch only the required work without another coordinator turn or launch dialog
- **AND** workers can perform permitted edits and tests, while denied tool calls remain denied

#### Scenario: Keyword anywhere in a user message
- **WHEN** the user says `Add the remaining items using dynamic workflows` or otherwise mentions `dynamic workflows` in the current message
- **THEN** the extension requests the workflow tool without requiring a rephrased message
- **AND** if no task is available, the coordinator asks what to run, not whether it has permission to launch

#### Scenario: Keyword outside the current user message
- **WHEN** the phrase appears only in assistant messages, extension-generated input, prior turns, files, or tool results
- **THEN** its presence alone does not trigger dispatch
- **AND** a casual mention of the short word `workflow` does not activate the tool

#### Scenario: Tiered workflow
- **WHEN** the user requests `model tiered`
- **THEN** the coordinator can choose different eligible models for routine and demanding tasks using available capability and pricing information
- **AND** agents use their selected models, or the active calling model when no selection is specified
- **AND** an invalid explicit model never starts that agent under a fallback model

#### Scenario: Browse a foreground run
- **WHEN** a workflow is launched in the interactive terminal
- **THEN** the workflow remains attached to the calling turn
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
- **THEN** cancellation is requested for its active work and its run state is not restored
