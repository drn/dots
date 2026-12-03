# Change: Detect active TTS inputs independently of the default microphone

## Why
TTS only checks the macOS default input. A call can capture from an external microphone selected in the app while macOS still defaults to a different input.

## What Changes
- Use CoreAudio client input activity rather than device names or the system default to detect capture. Do not open or record from microphones.
- Preserve the current default-input check as a best-effort fallback when the client input query is unavailable or inconclusive.
- Check both before synthesis and immediately before starting playback, after acquiring the playback lock. Do not interrupt playback already in progress.

## Impact
- Affected specs: `cli-utilities`
- Affected code: `cmd/tts/mic_darwin.go`, `cmd/tts/root.go`, TTS tests, and `README.md`
