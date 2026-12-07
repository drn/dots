---
name: review
description: Review branch changes for security, architecture, and clarity using a reviewer suited to the active harness. Use for reviewing PR changes, code review, or getting feedback on branch changes.
---

# Code Review Panel

Run a comprehensive code review (security, architecture, clarity) against your current changes.

## Arguments

- `$ARGUMENTS` - Optional: branch or commit range to review (defaults to current branch vs main/master)

## Context

- Current branch: !`git branch --show-current 2>/dev/null | head -1`
- Base ref: !`git branch -r 2>/dev/null | grep -oE 'origin/(main|master)' | head -1`
- Changes vs main: !`git diff --stat origin/main...HEAD 2>/dev/null | head -50`
- Changes vs master: !`git diff --stat origin/master...HEAD 2>/dev/null | head -50`

If the harness does not expand dynamic context, gather the same context with the available command tool.

## Phase Protocol

Read the [phase protocol](../_shared/resources/phase-protocol.md) if available. It is not a prerequisite for review.

**Before starting:** Check `.context/phases/` for prior artifacts:
- Read the latest `plan-*.md` for the original intent and decisions — review the diff against plan expectations, flagging deviations.
- Read the latest `build-*.md` for what was built and any notes from the implementer.

**After Step 4 (report):** Write a `review-{ts}.md` artifact to `.context/phases/` (create with `mkdir -p .context/phases`). The **Handoff** section should state: PASS (ready to ship) or FAIL (needs changes, list what), plus any warnings `/pr` should include in the PR description.

## Instructions

You run a code review and produce a consolidated report.

### Step 1: Determine Review Scope

```
IF $ARGUMENTS contains a branch name or commit range:
  Use that as the review scope
ELSE:
  Review current branch changes vs the default branch (main/master)
```

Gather the diff:
```bash
git diff {base}...HEAD        # full diff
git diff {base}...HEAD --name-only  # changed files
```

If there are no changes to review, tell the user and stop.

### Step 2: Read Changed Files

Read the full content of each changed file for context. The reviewer needs to see the code around the changes, not just the diff.

### Step 3: Choose a Reviewer

1. Inspect the active harness for a permitted native tool that can run one independent reviewer. Use a read-only tool or enforce read-only access through its permissions; a briefing instruction alone does not restrict access. When the tool supports model selection, choose a suitable supported model for the diff, honoring explicit user choices and applicable project model preferences. Use the project resolver when required. Do not assume a vendor or tool name.
2. When explicit model selection is unavailable, omit the model override and use the harness default. If a requested or configured model is unavailable, disclose that and use a supported alternative or the default only if the applicable instructions permit it.
3. Give the reviewer the briefing below, including any relevant plan expectations, and wait for its report. If no permitted independent reviewer can run or return a usable report, apply the same briefing inline and label the result **self-review**. If independent review is required by the user or project, mark the handoff **FAIL: independent review unavailable**; self-review does not satisfy that requirement.

```
Review the following code changes for security, architecture, and clarity. Do not edit the worktree.

DIFF:
{full diff}

CHANGED FILES:
{full file contents}

CHECK EACH -- SECURITY:
- Injection flaws (SQL, command, LDAP, XPath)
- Authentication/authorization issues
- Sensitive data exposure (secrets, PII, credentials in code or logs)
- Input validation and sanitization
- XSS potential
- Insecure deserialization
- Vulnerable dependencies added
- Error handling exposing internals
- Missing rate limiting
- Insecure direct object references

CHECK EACH -- ARCHITECTURE:
- Single Responsibility Principle
- Separation of concerns
- Dependency direction (abstractions over concretions)
- Coupling level
- Cohesion
- Consistency with existing codebase patterns
- Error handling strategy
- Extensibility for likely changes
- Circular dependencies

CHECK EACH -- CLARITY:
- Function/method naming clarity
- Variable naming
- Comments where logic is non-obvious
- Public API documentation
- Cyclomatic complexity
- Dead code or unreachable branches
- Magic numbers/strings
- Consistent code style
- Log message quality

Classify each finding as:
- BLOCKING: Must fix before merging
- WARNING: Should fix, real risk
- INFO: Improvement suggestion

Tag each finding with its category: [security], [architecture], or [clarity].
If no issues in a category: explicitly state so.

Output your findings grouped by severity (BLOCKING first, then WARNING, then INFO).
```

### Step 4: Produce Consolidated Report

Consolidate the findings, whether from an independent reviewer or self-review:

```markdown
# Code Review: {branch name}

**Review source:** {independent reviewer and actual model if known, or self-review with reason}
**Independent review:** {completed, or unavailable with reason}
**Handoff:** {PASS if clean and all review requirements were met, otherwise FAIL with findings or unmet requirement}

## Summary
{1-2 sentences: what the changes do and overall assessment}

## Blocking Issues
{Numbered list with category tag, file, line, description -- or "None"}

## Warnings
{Numbered list -- or "None"}

## Suggestions
{Numbered list -- or "None"}

## Verdicts
| Category | Verdict | Key Notes |
|----------|---------|-----------|
| Security | PASS / CONCERNS | {1-line} |
| Architecture | PASS / CONCERNS | {1-line} |
| Clarity | PASS / CONCERNS | {1-line} |

## Files Reviewed
{git diff --stat output}
```

If there are blocking issues, note: "Address the blocking issues before merging."
If clean and all review requirements were met: "Changes look good across all review dimensions." If required independent review was unavailable, report the blocker even if the self-review found no issues.
