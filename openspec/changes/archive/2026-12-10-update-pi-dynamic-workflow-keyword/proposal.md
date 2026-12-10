# Change: Trigger Pi workflows by keyword

## Why
Pi rejects clear requests like `Add the remaining items using dynamic workflows` because the launcher requires one of a few sentence openers.

## What Changes
- Treat any mention of `dynamic workflows` in the current user message as the trigger, including mid-sentence and at the end. Do not ask for launch confirmation or rephrasing.
- Use the established task when available; ask what to run when no task is available.
- Keep explicit short and tiered triggers, user-input provenance, and existing tool permissions.

## Impact
- Affected spec: `agent-config-install`.
- Affected code: Pi workflow extension, unit and integration tests, and README.
