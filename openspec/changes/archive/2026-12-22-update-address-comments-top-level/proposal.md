# Change: Handle top-level PR comments in address-comments

## Why
`/address-comments` reads only inline review threads. It can report zero open threads
while a reviewer's top-level comment or review summary still asks for a change.

## What Changes
- Fetch conversation-tab comments and review summary bodies along with inline threads.
- Skip the viewer's own comments and bot walkthrough, summary and status posts.
- View attached images before classifying.
- Triage the rest like threads; answer each with a new PR comment linking the original.
- Treat a viewer comment containing that link as "already handled" on re-runs.
- Change code only for comments from repo members, collaborators or review bots;
  report other authors' requests to the user instead.
- Run the top-level pass even when there are no unresolved threads.
- Give `/pr` step 4c the same coverage, keeping its confirm-before-posting gate.

## Impact
- Affected specs: `pr-comment-workflow` (new)
- Affected code: `agents/skills/address-comments/SKILL.md`, `agents/skills/pr/SKILL.md`, `README.md`
