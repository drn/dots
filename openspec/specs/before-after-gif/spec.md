# before-after-gif Specification

## Purpose
Define how the before-after-gif skill records and composes before/after comparisons.
## Requirements
### Requirement: Both sides are captured identically
The `before-after-gif` skill SHALL record both versions with the same script, viewport and timing, using fake data.

#### Scenario: Recording a UI fix
- **WHEN** the before and after builds are recorded
- **THEN** one script produces both videos

### Requirement: The fix is restored
When the skill reverts source to build the before version, it SHALL restore the change and rebuild, without discarding other work.

#### Scenario: Before build done
- **WHEN** the before recording finishes or fails
- **THEN** the source matches its state before the revert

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

