## MODIFIED Requirements

### Requirement: Status-Line and UI Renderers

`tmux-status` SHALL render tmux status-bar segments by position
(`left`/`center`/`right`/`center-current`), scaling detail to the provided width.
`tts` SHALL speak provided text aloud, defaulting to a local Kokoro TTS engine
with an optional `--remote` OpenAI mode. Both modes SHALL skip synthesis when
macOS reports active CoreAudio input and SHALL recheck before starting playback
after acquiring the playback lock. Input detection SHALL include capture from
non-default devices without opening or recording from any device. When client input
activity cannot be determined, TTS SHALL fall back to the existing best-effort
system-default-input check.

#### Scenario: Width-responsive tmux status

- **WHEN** `tmux-status left <width>` runs with a narrow width
- **THEN** it renders a reduced-detail status segment

#### Scenario: TTS skips while mic active

- **WHEN** `tts <text>` runs while a call app is capturing from an external microphone that is not the macOS default input
- **THEN** it does not synthesize or play audio

#### Scenario: Capture starts before playback

- **WHEN** capture starts during synthesis or while waiting for the playback lock and remains active when playback would start
- **THEN** TTS does not start playback

#### Scenario: Output-only audio does not suppress TTS

- **WHEN** CoreAudio reports output activity but no active input streams
- **THEN** the microphone guard does not block TTS

#### Scenario: Client input activity cannot be determined

- **WHEN** the CoreAudio client input query is unavailable or inconclusive
- **THEN** TTS uses the existing best-effort check for the default input device
