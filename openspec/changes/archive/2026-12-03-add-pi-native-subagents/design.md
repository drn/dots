## Dispatch interface

One Pi tool, `subagent`, accepts `{ tasks: [{ prompt, model? }], reference? }`. One task uses the same interface as a parallel batch. `model` is the exact `provider/model-id` (split at the first slash, then match the provider and ID exactly); omission inherits the active model. Resolve all requests against the parent's Pi registry, honoring any session model scope, before dispatch. Do not silently fall back to a different model or provider. Reject virtual models because Pi can route their requests to other providers after approval. The optional shared reference lets the parent supply a test diff or review brief as data; it does not pass the parent transcript or any sibling result.

## Runtime

Use a fresh Pi SDK agent-core run per task with Pi's SDK read-only tools and the documented `ctx.modelRegistry.streamSimple` callback for configured routing and request-time auth, including providers registered in the parent. Do not read private registry fields. The shipped subagent example uses child Pi processes; that would rediscover configuration and cannot reliably reuse parent-only registrations. The existing workflow implementation uses separate SDK session runtimes; do not change it in this proposal.

Offer up to three tasks per call, at most three active children, a two-minute batch deadline after approval, up to twelve model turns per child, and bounded input/result sizes. Use sequential Pi scheduling for separate invocations and overlap children inside a single invocation. Cancellation reaches active children and timeout/abort cannot be reported as success. Terminal results are ordered by request, identify the actual requested model, and keep successful siblings alongside failures. Test deadline handling against a stalled request, not just an immediately rejecting mock.

## Trust and scope

Match the existing workflow's interactive terminal confirmation. Show the task briefs and destination models before approval; warn that children can read local files and send content to those providers. Expose only `read`, `grep`, `find`, and `ls` in the parent's working directory context. This is a tool allowlist, not an OS-level filesystem sandbox. Treat task reference, file contents, and child reports as untrusted data. No shell, editing, extension/MCP loading, nested dispatch, persistent child sessions, or separate task/worktree lifecycle. No changes to shared review skills or the existing workflow tool.
