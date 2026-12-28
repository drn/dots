# pr-evidence Specification

## Purpose
Define how the pr-evidence skill publishes screenshots and recordings to GitHub pull requests.
## Requirements
### Requirement: Attachments are preferred
The `pr-evidence` skill SHALL use an authorized GitHub web attachment when one is available, and SHALL use an evidence branch only otherwise.

#### Scenario: No browser uploader
- **WHEN** the session cannot upload a web attachment
- **THEN** the skill publishes the media on an evidence branch

### Requirement: Publication is approved
The skill SHALL report the destination repository, its visibility and the files, and SHALL get an explicit yes before pushing to a public repository. It SHALL NOT publish sensitive content to a public repository.

#### Scenario: Public fork
- **WHEN** the evidence destination is public
- **THEN** nothing is pushed until the user approves

### Requirement: Evidence publishing leaves the work tree alone
The publish script SHALL create a parentless commit holding only the named media files, without changing HEAD, the index or the working tree.

#### Scenario: Staged work in progress
- **WHEN** the script runs with staged changes
- **THEN** HEAD and the index are unchanged

### Requirement: Existing refs are never overwritten
The publish script SHALL fail without pushing when the evidence branch exists, and SHALL never force-push.

#### Scenario: Occupied branch
- **WHEN** the branch name is already on the remote
- **THEN** the script exits with status 3 and the remote ref is unchanged

### Requirement: Only media is published
The publish script SHALL reject files that are not png, jpg, jpeg, gif, mp4, mov or webm.

#### Scenario: Stray text file
- **WHEN** a non-media file is passed
- **THEN** nothing is pushed

### Requirement: Embeds are verified
The skill SHALL preserve the existing PR body and SHALL verify the published links and the saved body.

#### Scenario: Adding to a described PR
- **WHEN** evidence is added to a PR with a description
- **THEN** the description is kept and the evidence is appended

