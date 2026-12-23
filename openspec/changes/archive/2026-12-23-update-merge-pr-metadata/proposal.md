# Preserve existing PR metadata during merge

## Why

The merge script overwrites an open PR's title and description with the proposed merge commit message. This can erase screenshots, videos, and review notes.

## What Changes

- Reuse an open PR with its title and description intact, including when the description is empty.
- Continue using the supplied title and body when creating a PR or writing a squash or merge commit message. Rebase merges preserve the original commit messages.

## Impact

- Affected spec is `merge-safety`.
- Affected files include the merge script, skill instructions, and shell tests. The land skill inherits the behavior through merge.
