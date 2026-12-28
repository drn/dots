## Why
Side-by-side before/after GIFs make UI fixes easy to review, but the recipe for recording and composing them is manual.

## What Changes
- Add a `before-after-gif` skill: record both versions with one script, compose, verify, then hand off publishing to `pr-evidence`
- Add a compose script: two videos in, labelled MP4 and GIF out

## Impact
- Affected specs: before-after-gif (new)
- Affected code: `agents/skills/before-after-gif/`, `.github/skill-tests/`, `README.md`, `CLAUDE.md` routing table
