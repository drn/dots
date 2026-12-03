## 1. Dynamic workflow runtime
- [x] 1.1 Wire direct keyword invocation; remove the workflow-only launch confirmation.
- [x] 1.2 Implement isolated scripts with `agent()`, `parallel()`, `pipeline()`, and `phase()`, structured results, and execution budgets.
- [x] 1.3 Forward child coding tools through Pi's permission-checked foreground tool pipeline.
- [x] 1.4 Validate per-agent model selection against session scope and show models in results and progress.

## 2. Background runs and browser
- [x] 2.1 Build a session-owned run registry and a synchronous/headless path.
- [x] 2.2 Add live status and browse run, phase, and agent details for the current session, with pause, unpause, and stop.
- [ ] 2.3 Obtain and verify a supported Pi SDK executor for detached tools; check denied writes, unique call identities across intervening turns, and cancellation on session replacement.
- [ ] 2.4 Return interactive launch receipts without blocking the parent when the safe detached executor is available; test completion delivery and isolation from other sessions.

## 3. Verification and docs
- [ ] 3.1 Test data-dependent dispatch, schema validation, model errors, execution limits, denied tools, partial writes on cancellation, and live browser navigation.
- [ ] 3.2 Document invocation, controls, limitations, and future work in `README.md`; run project checks.
- [ ] 3.3 Archive the change into the base spec before merge.
