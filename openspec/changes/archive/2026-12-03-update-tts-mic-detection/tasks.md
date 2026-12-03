## 1. Implementation
- [x] Query CoreAudio's process list and input-running property; handle unsupported queries and transient process changes without losing a positive result from another client.
- [x] Preserve the legacy fallback for unavailable or inconclusive input activity.
- [x] Recheck microphone activity after acquiring the playback lock and document the behavior and fallback in `README.md`.

## 2. Verification
- [x] Test active input, output-only activity, and fallback selection; cover suppression before synthesis and confirm the final check runs under the playback lock.
- [x] Smoke-test live CoreAudio queries with idle input and output-only playback.
- [x] Run the repository quality gates (the Qlty high gate reports pre-existing findings and plugin errors, also reproduced on the unchanged baseline).
- [ ] Manual follow-up: try a call with a non-default external mic; confirm suppression during capture and normal playback after leaving the call.
