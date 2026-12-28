## Why
Agents have no repeatable way to put screenshots and recordings on a GitHub PR when they cannot use the web attachment uploader.

## What Changes
- Add the `pr-evidence` skill: capture, verify, publish and embed PR media.
- Add `scripts/publish.sh`, which pushes media to a new evidence-only branch without touching the current branch, index or PR diff.

## Impact
- Affected specs: pr-evidence (new)
- Affected code: agents/skills/pr-evidence/, .github/skill-tests/, README.md, AGENTS.md routing table
