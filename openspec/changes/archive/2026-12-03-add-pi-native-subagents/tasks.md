## 1. Implementation
- [x] 1.1 Register the tool and implement model resolution, confirmation, isolated Pi SDK execution, cancellation, and ordered bounded results.
- [x] 1.2 Add the extension to the installer allowlist and document usage, permissions, and limits in README.

## 2. Verification
- [x] 2.1 Add automated tests for exact selection, approval, bounded concurrency and output, failure isolation, timeout, and cancellation; verify installer linking and preservation.
- [x] 2.2 Verify with an isolated Pi installation or SDK test harness and a local fixture provider that three reviewers see the same diff without sharing messages or gaining mutation tools. Check that tracked files are unchanged and no external agent CLI or task is needed.
- [x] 2.3 Run Node extension tests and the repository quality checklist; self-review and address any findings within three repair rounds. The full qlty lint remains red on an unchanged baseline.
- [x] 2.4 Archive the approved change into the base spec on this branch before merge.
