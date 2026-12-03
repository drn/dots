# Change: Support an explicit squash merge in `/land`

## Why
`/land` already accepts `skip-improve`, but offers no documented way to request a squash merge explicitly. The default merge workflow prefers squash but can choose another method or ask whether to preserve commits.

## What Changes
- Accept `squash` as a standalone argument to `/land`, optionally alongside `skip-improve`.
- Pass `--method squash` to the existing merge workflow on every attempt, without changing merge safety gates or rewriting feature-branch commits to squash them.
- Preserve existing behavior when `squash` is omitted.

## Impact
- Affected specs: development-workflows
- Affected files: `agents/skills/land/SKILL.md`, `agents/skills/merge/SKILL.md`, `README.md`
