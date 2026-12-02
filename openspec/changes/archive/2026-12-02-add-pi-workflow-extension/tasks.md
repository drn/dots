## 1. Installer
- [x] Add the Pi extensions section and repo-owned extension entries.
- [x] Test initial installation, idempotency, collision handling, and agent-directory override without invoking Pi or a package manager.

## 2. Dynamic workflow extension
- [x] Add declarative validation, bounded phase scheduling, cancellation, and read-only child sessions.
- [x] Test validation, phase ordering, limits, cancellation, and child tool configuration without live model calls.
- [x] Smoke-test extension discovery with an isolated Pi agent directory.

## 3. Documentation and verification
- [x] Update `README.md` with usage and security limits.
- [x] Add the Node unit tests to CI.
- [x] Run repository checks and archive the change in the same PR.
