## ADDED Requirements

### Requirement: Preserve Existing Pull Request Metadata

The merge skill SHALL preserve the title and description of an existing open PR, including an empty description. If there is no open PR, the skill SHALL use the supplied title and body to create one. A squash or merge commit SHALL use the supplied title and body for its commit message. A rebase merge SHALL preserve the original commits' messages.

#### Scenario: Existing PR has a description
- **WHEN** the branch has an open PR with a description
- **THEN** the skill reuses the PR with its title and description intact

#### Scenario: Existing PR has an empty description
- **WHEN** the branch has an open PR with an empty description
- **THEN** the PR retains its title and empty description

#### Scenario: No open PR exists
- **WHEN** the branch has no open PR
- **THEN** the skill creates a PR using the supplied title and body

#### Scenario: Squash or merge commit
- **WHEN** the skill uses the squash or merge method
- **THEN** the supplied title and body are used as the commit message with the existing co-author trailer

#### Scenario: Rebase merge
- **WHEN** the skill uses the rebase method
- **THEN** the merge request omits commit message overrides
