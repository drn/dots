# Design

## Invocation and execution
Recognize direct, case-insensitive requests such as “Workflow: migrate these packages” and “Model tiered: migrate and verify these packages.” A bare keyword can use the task already established in the conversation. Incidental mentions, quoted examples, and content from files or tool results do not opt into dispatch. Noninteractive sessions do not need a UI: they wait for the bounded result, so print/JSON callers need not stay alive after the tool call returns.

Run model-written JavaScript in a bounded isolated runtime, not in the Pi process's Node context. Expose only the orchestration API and JSON inputs. The script has no direct shell, filesystem, network, module loading, or Pi tooling access. `agent()` returns a result or a failure; the optional output schema makes it possible to branch on validated data. `parallel()` and `pipeline()` reuse the same shared scheduler; `phase()` labels progress rather than predeclaring the task graph. Set conservative ceilings on parallelism, total agent starts (including retries), output size, script execution, and run lifetime. Validate dynamic inputs before their affected calls start rather than promising to statically validate every future branch.

## Child tools and models
Each child gets a fresh in-memory context and the calling checkout. Forward only the parent's enabled, permitted built-in coding tools through a path that preserves Pi validation and permission hooks. Do not expose MCP, extensions, or recursive dispatch. Verify this with real Pi SDK integration tests, including a denied write in a detached run. A background tool bridge must remain valid after the launch tool returns and must not attach a worker's actions to an unrelated foreground turn. If the available Pi APIs cannot preserve those invariants, resolve the integration before enabling detached writes; do not fall back to a child shell or direct writes that bypass parent checks.

### Pi SDK integration blocker

Pi 1.8.0's public `ctx.executeTool()` is a nested-call API scoped to a model-issued tool call. A local SDK probe retained that context after returning a launch receipt, then attempted one write after launch and one after an unrelated turn. Both reached Pi's permission hook, but both were assigned `launch-fixture/1`: Pi had discarded the original nested-call scope and recreated it. Neither result can be appended to the already-returned launch call's nested record. The SDK does not document a session-owned tool executor with stable detached call identity and provenance. Do not rely on retaining the launch context as the detached bridge. Full background write support needs a supported session-owned executor that keeps validation, permission hooks, unique call identity, and cancellation after the launch tool returns.

The SDK addition should create a tool executor bound to an owning session and a unique background run ID. Each invocation needs its own tool-call ID and explicit run provenance; it must recheck the current callable tools and permission hooks, use a run-specific abort signal, and invalidate itself on owner teardown. It must report to the run rather than borrow the foreground assistant message or try to amend an already-finalized tool result. Verification needs at least one allowed write and one denied write after an intervening turn, plus owner shutdown while work is active.

The foreground implementation deliberately keeps the launch call open while agents execute. It uses Pi's supported nested-call path, including the parent's tool hooks and transcript records, and still exposes its state through `/workflows`.

Concurrent writers must have disjoint file ownership. Serialize overlapping work, including between concurrent workflow runs or the foreground session; make active writers and their scopes visible to the coordinator. This is not OS isolation, and stopping work does not roll back edits.

In tiered mode, offer eligible exact `provider/model-id` values and known pricing. Let the coordinator choose lower-cost capable models for routine work and stronger ones for analysis or review. Unknown pricing is not zero. Honor session model scope and reject invalid explicit selections without fallback; report the selected model for each task. Do not hardcode model families or require a provider.

## Live runs and browser
Keep a session-owned, bounded in-memory registry with stable run IDs, cancellation signals, phase/agent state, and bounded logs and results. Return the run ID promptly from an interactive launch; the owner session stays responsive. Post one completion or failure report back to the owning session, without treating worker output as user input. Cancel work and discard the registry on session teardown or replacement, including reload. Do not publish late results into a different session.

Expose an unobtrusive live status indicator and a `/workflows` browser for active and recent finished runs. Drill into phase counts and agent details (prompt, model, status, recent tool activity, result/error). Opening or closing the browser does not control execution. Pause stops new dispatch while active agents finish; unpause continues the same live run. Stop cancels queued and active work and exposes stopping state until active workers have exited. Do not automatically restart a stopped or failed writer.

## Potential future improvements
- **Reusable workflow scripts and durable resume:** save workflows as commands; persist run state and reuse completed results after an interruption without blindly replaying writes. Live pause/unpause is not durable resume.
- **Large-run tuning:** model-aware prompt-cache optimization, usage-limit waiting/recovery, and larger configurable fan-outs. Start with conservative resource limits instead.
