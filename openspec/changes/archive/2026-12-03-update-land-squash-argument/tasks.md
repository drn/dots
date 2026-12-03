## 1. Implementation
- [x] 1.1 Document the argument and pass the explicit method through initial and retry merge attempts.
- [x] 1.2 Clarify that `/merge`'s method-selection heuristic applies only when no method was requested.
- [x] 1.3 Update README usage, verify the scenarios and repository quality gates, and archive the change before merge.

The Go and skill checks passed. The full `qlty check` was not green: the same ShellCheck findings and RadarLint errors reproduced on the unchanged baseline.
