## 1. Implementation

- [x] 1.1 Add focused summaries for eligible Bash, bundled workflow, and bundled subagent results, including mixed-outcome and diagnostic fallbacks.
- [x] 1.2 Condense thinking in the focused view and restore the native presentation on focus off without mutating messages or settings.
- [x] 1.3 Remove the outer padding and spacer for eligible collapsed Codemode rows without changing native row layouts or click-to-expand behavior.
- [x] 1.4 Update the Argus Focus documentation in `README.md`.

## 2. Verification and archive

- [x] 2.1 Test actual TUI row height and native restoration for expansion, focus off, and ineligible output; cover adjacent content, narrow terminals, and resumed rows.
- [x] 2.2 Test shell and bundled agent results, running and error cases, thinking, and unchanged streaming and completed assistant text, including fenced code.
- [x] 2.3 Run the repository quality gates and archive the OpenSpec change before merge.
