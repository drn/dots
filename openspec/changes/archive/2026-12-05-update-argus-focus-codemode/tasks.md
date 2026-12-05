## 1. Implementation

- [x] 1.1 Add an origin-checked codemode renderer using Pi 1.8's public renderer resolver. Derive summary fields from presentation metadata, not script execution.
- [x] 1.2 Cover real Pi result shapes, nested failure despite outer success, partial output, truncation, focus off, native expansion, and resumed chat.
- [x] 1.3 Verify the gain in a real Argus task: focus off showed the script, nested read and output; focus on showed `codemode · 1 call`; Ctrl+O restored all details. Checked against the Argus PTY stream using a disposable task with a session-only trusted preview extension.
- [x] 1.4 Update README, run checks, and archive the change with implementation.
