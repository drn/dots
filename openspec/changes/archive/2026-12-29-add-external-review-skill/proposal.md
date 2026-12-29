## Why
A review by the same model that wrote a change shares its blind spots. There is no skill that
hands a PR to a separate Argus task on a different model and brings the findings back.

## What Changes
- Add the `/external-review` skill: spawns an Argus task on another backend to review a PR.
- Default reviewer is Codex for a Claude caller and Claude for a Codex caller (Claude for
  Antigravity and any other caller); a backend or model argument overrides it.
- The reviewer reports over Argus task messages, stays available for follow-ups, and marks
  itself complete once the caller says it is done.
- Update README skill table and counts, and the trigger routing table in AGENTS.md.

## Impact
- Affected specs: `external-review` (new)
- Affected code: `agents/skills/external-review/SKILL.md`, `README.md`, `AGENTS.md`
