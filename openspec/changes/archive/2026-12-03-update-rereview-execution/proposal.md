# Use the active harness for fresh-eyes reviews

## Why

The shared rereview skills assume Claude-specific tools and require Sonnet for every reviewer. This prevents the same workflow from running in harnesses that expose different models or delegation tools.

## What changes

- Let the coordinator select supported reviewer models in the active harness, honoring applicable user and project preferences and using the harness default when model selection is unavailable.
- Keep reviewer dispatch and synthesis in the active harness. Send the same briefing to three independent contexts and dispatch them in parallel when supported.
- Report missing native delegation or incomplete reviewer coverage explicitly. Require a complete panel before the loop can treat a review round as clean.
- Let the loop load and follow the rereview skill through the active harness, carrying forward the review scope and accepted limits.

## Impact

- Affected specification is `development-workflows`.
- Affected files are the two shared skill entrypoints and their README entries.
