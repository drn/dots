# Change: Let the reviewing agent choose the model

## Why
The former `/ship` skill is now `/land`. Its review phase calls `/review`, which hardcodes a Claude Sonnet Task. That prevents the coordinating agent from choosing a suitable reviewer on other models or harnesses.

## What Changes
- Keep `/land`'s fresh review phase, but let `/review` choose a reviewer model supported by the active harness, subject to user and project preferences.
- Use the harness default when explicit model selection is unavailable. If no permitted reviewer can run, perform the same review inline and report it as self-review.
- Preserve the review rubric, findings handoff, and merge safeguards.

## Impact
- Affected specs: development-workflows
- Affected skills: review and land
- Affected docs: README.md
