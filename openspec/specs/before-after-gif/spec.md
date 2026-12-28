# before-after-gif Specification

## Purpose
Define how the before-after-gif skill records and composes before/after comparisons.
## Requirements
### Requirement: Both sides are captured identically
The `before-after-gif` skill SHALL record both versions with the same script, viewport and timing, using fake data.

#### Scenario: Recording a UI fix
- **WHEN** the before and after builds are recorded
- **THEN** one script produces both videos

### Requirement: The work tree is not modified
The skill SHALL build the before version in a separate git worktree and SHALL NOT revert, stash or reset the user's tree.

#### Scenario: Uncommitted work present
- **WHEN** the before version is recorded
- **THEN** the current tree and its uncommitted changes are unchanged

### Requirement: Labelled composition
The compose script SHALL write an MP4 and a looping GIF with "Before" and "After" labels, side by side for portrait inputs and stacked for landscape inputs, with a layout override.

#### Scenario: Portrait captures
- **WHEN** two portrait videos are given
- **THEN** they appear side by side under their labels

#### Scenario: Desktop captures
- **WHEN** two landscape videos are given
- **THEN** they are stacked, each labelled

### Requirement: Publishing is delegated
The skill SHALL publish only through `pr-evidence`.

#### Scenario: Attaching to a PR
- **WHEN** the GIF is to go on a PR
- **THEN** the `pr-evidence` approval and verification steps apply

