## 1. Dynamic workflow runtime
- [ ] 1.1 Wire direct keyword invocation; remove the workflow-only launch confirmation.
- [ ] 1.2 Implement isolated scripts with `agent()`, `parallel()`, `pipeline()`, and `phase()`, structured results, and execution budgets.
- [ ] 1.3 Implement permission-preserving child coding tools and verify detached tool calls against the real Pi SDK.
- [ ] 1.4 Validate per-agent model selection against session scope and show models in results and progress.

## 2. Background runs and browser
- [ ] 2.1 Build a session-owned run registry and return interactive launch receipts without blocking the parent; retain a synchronous headless path.
- [ ] 2.2 Show live status and add `/workflows` run, phase, and agent views, including finished runs for the current session.
- [ ] 2.3 Add pause, unpause, and stop; test shutdown/reload cleanup, completion delivery, and isolation from other sessions.

## 3. Verification and docs
- [ ] 3.1 Test data-dependent dispatch, schema validation, model errors, execution limits, denied tools, partial writes on cancellation, and live browser navigation.
- [ ] 3.2 Document invocation, controls, limitations, and future work in `README.md`; run project checks.
- [ ] 3.3 Archive the change into the base spec before merge.
