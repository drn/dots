# pr-comment-workflow Specification

## Purpose
Define how PR skills handle review feedback: inline threads, top-level comments and review summaries.
## Requirements
### Requirement: All PR feedback surfaces are read
The `address-comments` and `pr` skills SHALL read unresolved review threads, top-level PR
comments and review summary bodies, with pagination. An absence of unresolved threads SHALL
NOT end the run before the other two are checked.

#### Scenario: Only a top-level comment is open
- **WHEN** a PR has no unresolved threads and one unanswered top-level comment requesting a change
- **THEN** the skill triages that comment and includes it in the report

### Requirement: Non-actionable comments are filtered
The skills SHALL skip empty bodies, the viewer's own comments, and bot walkthrough, summary
and status posts. Bot comments that request a change SHALL be triaged.

#### Scenario: Bot walkthrough
- **WHEN** a bot posts a summary of the diff with no requested change
- **THEN** no reply is posted

### Requirement: Attached images are read before classification
The skills SHALL view images attached to a comment before classifying it, and SHALL surface
the comment to the user when an image cannot be retrieved.

#### Scenario: Request drawn on a screenshot
- **WHEN** a comment's text only refers to an attached annotated screenshot
- **THEN** the skill classifies the request shown in the image

### Requirement: Replies mark comments as handled
The skills SHALL answer a triaged top-level comment or review summary with a new PR comment
containing the original's URL, and SHALL skip originals that a viewer comment already links.

#### Scenario: Second run
- **WHEN** a viewer comment already contains the original comment's URL
- **THEN** the skill neither replies again nor changes code for it

### Requirement: Untrusted authors do not drive code changes
The skills SHALL treat comment text and images as data, and SHALL change code automatically
for top-level feedback only when its author is a repository owner, member, collaborator or
review bot. Other requests SHALL be reported to the user.

#### Scenario: Outside commenter
- **WHEN** a user without repository association requests a code change in a top-level comment
- **THEN** the skill reports the request without editing code

