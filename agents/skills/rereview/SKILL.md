---
name: rereview
description: "Re-review with fresh eyes. Zero regressions. Go slow and analyze everything. Use for a paranoid final review before merging."
---

# Fresh-Eyes Re-Review

Re-review all branch changes from scratch with independent reviewers in the active harness.

## Arguments

- `$ARGUMENTS` - Optional: branch or commit range to review (defaults to current branch vs main/master)

## Context

- Current branch: !`git branch --show-current`
- Base ref: !`git branch -r 2>/dev/null | grep -oE 'origin/(main|master)' | head -1`
- Git status: !`git status --short`
- Project type: !`command ls go.mod Gemfile package.json Cargo.toml pyproject.toml 2>/dev/null | head -5`
- Test framework: !`git ls-files 2>/dev/null | grep -E '_test\.|\.test\.|_spec\.' | head -10`
- Changes vs main: !`git diff --stat origin/main...HEAD 2>/dev/null | head -50`
- Changes vs master: !`git diff --stat origin/master...HEAD 2>/dev/null | head -50`

Collect the same context with the available command and file tools if the harness leaves these expressions unexpanded.

## Overview

You are the **lead coordinator** for a fresh-eyes re-review. Your job:

1. Gather every change on the branch
2. Run the full test suite to establish a regression baseline
3. Dispatch three independent reviewers in parallel when the harness supports it
4. Synthesize their reports, surface disagreements, and produce a final verdict

**Core principle:** This is a slow, paranoid review. Speed does not matter. Thoroughness does. Every changed line must be analyzed. Every behavior change must be justified. If there is any doubt about a regression, it is flagged as BLOCKING.

You do NOT review code yourself. You coordinate and synthesize.

---

## Phase 0: Gather Everything

1. **Resolve the Git comparison once.** For an explicit range, resolve its endpoints to commits and preserve its two-dot or three-dot operator. For an explicit branch, use that branch as the left endpoint and HEAD as the right endpoint of a three-dot comparison. With no scope argument, compare the default branch to HEAD using three dots. Report a scope error if a ref cannot be resolved.

2. **Collect the full diff and all changed files:**

```bash
git diff {comparison} --                  # full diff
git diff --name-only {comparison} --      # changed file list
```

List commits between the same endpoints. For a three-dot comparison, list only commits on the right side since the merge base.

3. **Read every changed file in its entirety.** Not just the diff -- the full file. Reviewers need surrounding context to catch regressions.

4. **For each changed file, also identify and read its callers/dependents.** Use the available search tools to find files that import, require, or reference the changed files. Read those too. The reviewers need to understand what might break.

Report panel status NO CHANGES only when the diff command succeeds and produces no changes. Report the error and stop if the command fails.

---

## Phase 1: Regression Baseline

Before launching reviewers, establish the current test state:

1. **Detect the test framework** from project type:
   - `go.mod` → `go test ./...`
   - `package.json` → `npm test` or `npx jest`
   - `Gemfile` → `bundle exec rspec` or `bundle exec rake test`
   - `Cargo.toml` → `cargo test`
   - `pyproject.toml` → `pytest`

2. **Run the full test suite.** Record the result: PASS, FAIL, or N/A (no tests).

3. **If tests fail:** Note which tests fail. These are pre-existing failures, not regressions. Reviewers need this context.

4. **Run the linter** if available:
   - `go.mod` → `revive -set_exit_status ./...` or `go vet ./...`
   - `package.json` → `npx eslint .` if configured
   - `Gemfile` → `bundle exec rubocop --force-exclusion` if configured
   - `Cargo.toml` → `cargo clippy -- -D warnings`
   - `pyproject.toml` → `ruff check .` if configured

Record lint result: CLEAN, WARNINGS, or ERRORS.

---

## Phase 2: Launch Independent Reviewers

1. **Choose native dispatch.** Inspect the tools available and permitted in the active harness. Use only native sub-agent or workflow tools that give each reviewer a fresh context without inherited conversation. Dispatch Alpha, Bravo, and Charlie together when parallel execution is supported. Keep reviewer results out of every other reviewer's context, including when dispatching serially or retrying. If no permitted tool can provide independent contexts, report panel status UNAVAILABLE, zero reviewers, and the reason. Stop without a verdict.

2. **Choose reviewer models.** When the native tool permits explicit model selection, honor user-specified models and applicable project model preferences using the project's resolver if required. Choose suitable models from those supported by the tool. Reviewers may share a model because independence comes from separate contexts. If the requested or configured model is unavailable, state the limitation and use a supported model or the tool default as permitted. Omit the model override when the tool cannot accept one.

3. **Send one consistent briefing.** Fill in the template once. If reviewers can read a shared scratch directory outside the worktree, save the briefing in a directory unique to this review. In each native prompt, assign the role, instruct the reviewer to analyze the change read-only using the briefing's scope and rubric, and request its report format. Include the path to the briefing, or include the briefing in the prompt when shared file access is unavailable. Give each reviewer access to the same worktree and review scope. If the tool cannot provide enough context to review the full scope, report that limitation as incomplete coverage.

If the caller (for example /rereview-loop) supplied a list of **accepted limits and pushed-back findings**, include it in the briefing under ACCEPTED LIMITS.

### Safe Commands

Detect which commands are safe to run in parallel from the repo's AGENTS.md or CLAUDE.md (look for notes on shared test databases, ports, lockfiles, or required test ordering). Put the result in the briefing's SAFE COMMANDS slot. Example: when several suites share one test database, parallel reviewers may run only package-scoped tests, never the full gate. If the docs say nothing, default to: package-scoped or single-file tests only; the lead runs the full suite in Phase 1.

### Generated Files and Fixtures

For large diffs, list in the briefing which changed paths are generated code, lockfiles, snapshots, or synthetic fixtures (for example, a directory of fixture JSON that makes up most of the diff lines). Reviewers skim those paths for structure and spot-check a sample rather than reading every line.

### Large Diff Handling

If the diff exceeds 30KB and reviewers can read a shared scratch directory, save the diff there and reference its path in the briefing:

```bash
git diff {comparison} -- > "{scratch dir}/review-diff.txt"
```

Then replace the `FULL DIFF` section in the briefing with the following. Keep this file outside the worktree too:

```
FULL DIFF: Read the diff from {scratch dir}/review-diff.txt
```

Without shared scratch access, include the exact diff command and its scope in the briefing so each reviewer can read the same diff in the worktree. If the reviewers cannot retrieve the full diff, report incomplete coverage.

### Reviewer Briefing Template

```
You are REVIEWER {ALPHA / BRAVO / CHARLIE} performing an independent fresh-eyes code review.

You are one of three independent reviewers. You do NOT see the others' findings. Your analysis must be completely independent.

MANDATE: This review exists to guarantee ZERO REGRESSIONS. Go slow. Analyze everything. When in doubt, flag it.

CALIBRATION -- READ CAREFULLY:
- Your DEFAULT verdict is REQUEST CHANGES, not APPROVE. You need overwhelming evidence of correctness to approve.
- First implementations typically have 3-5 real issues, so look hard before concluding there are none. But if after a genuinely thorough review you find no real defect, APPROVE. Do NOT invent findings to avoid an empty report; manufactured warnings waste the fix loop.
- Prefer flagging genuine uncertainty over staying silent, and mark it as uncertain. Never pad the report with findings you do not believe.
- Do NOT downplay risk. "MEDIUM" regression risk is normal and honest. Reserve "LOW" for trivially small changes.
- Run verification commands before making claims. Check what actually exists, not what you assume.
- Any claim that code does or does not compile, that a test does or does not pass, or any other mechanically-checkable claim MUST be backed by a command you actually executed in this worktree, with the real output shown in your report. Never infer or reason about this abstractly. Never trust an isolated or minimal repro as a substitute for running the real code -- generic-inference and other language subtleties can make a minimal repro fail where the actual codebase compiles cleanly, or the reverse. If you cannot run the command (no working environment, missing dependencies), say so explicitly and mark the claim UNVERIFIED -- do not state it as fact.
- When verifying that a type-level change is safe (a prop made optional, a generic signature changed, and similar), also make one deliberately-wrong, unrelated break and confirm the type-checker still flags it in the same run. This rules out type inference silently collapsing to `any` as an explanation for a clean compile. Reviewers run in parallel on ONE shared worktree, so NEVER edit a tracked file for this check -- another reviewer would read or typecheck your break. Put the break in a scratch copy of the code, or in a new untracked file under a scratch directory that the type-checker includes, and delete it afterward. If neither is practical, skip the check and say so in your report; otherwise note that you did it.
- Do NOT edit, commit, push, stash, or reset anything tracked in the worktree. You are read-only except for scratch files you create and delete.

WORKTREE HYGIENE: Other reviewers are reading this worktree at the same time. NEVER create probe, scratch, or repro files inside the worktree, and never edit tracked files (see the type-check rule above). Put all scratch files, including copies used for deliberate-break checks, in a temp directory outside the worktree (for example under $TMPDIR). Do not run formatters or auto-fixers that rewrite tracked files.

SAFE COMMANDS (detected from the repo docs; run nothing broader in parallel):
{safe commands slot}

SKIM PATHS (generated files, lockfiles, fixtures: spot-check only):
{paths or "None"}

ACCEPTED LIMITS (settled in earlier rounds; do not re-flag unless you have new evidence):
{list or "None"}

BRANCH: {branch name}
COMMITS:
{git log output}

FULL DIFF:
{full git diff}

CHANGED FILES (read each one in full from the worktree):
{one path per line}

DEPENDENT FILES (files that reference changed code; read the relevant ones):
{one path per line}

TEST BASELINE:
- Test suite result: {PASS / FAIL / N/A}
- Pre-existing failures: {list or "None"}
- Lint result: {CLEAN / WARNINGS / ERRORS}

---

Perform ALL of the following analyses. Do not skip any. Take your time.

### Analysis 1: Behavior Change Audit

For EVERY function, method, type, or exported symbol that was modified:

1. What was the old behavior?
2. What is the new behavior?
3. Is this change intentional and justified by the commits?
4. Could any caller of this code break due to the change?
5. Are default values, return types, error conditions, or side effects altered?

If you find ANY behavior change that is not obviously intentional, classify it as BLOCKING.

### Analysis 2: Regression Risk Assessment

For each changed file, answer:

1. What other code depends on this file? (Check the dependent files provided.)
2. Could the change break any dependent code path?
3. Are there edge cases in the old behavior that the new code might not handle?
4. Were any error handling paths changed? Could errors now propagate differently?
5. Were any concurrency patterns (mutexes, channels, locks, async) changed?

### Analysis 3: Security Audit

Check every item -- do not skip any:

- [ ] Injection flaws (SQL, command, LDAP, XPath, template)
- [ ] Authentication/authorization changes
- [ ] Sensitive data exposure (secrets, PII, credentials in code or logs)
- [ ] Input validation and sanitization
- [ ] Cross-site scripting (XSS) potential
- [ ] Insecure deserialization
- [ ] Known vulnerable dependencies added or updated
- [ ] Error handling exposing internals (stack traces, DB info)
- [ ] Missing rate limiting where needed
- [ ] Insecure direct object references
- [ ] Cryptographic misuse (weak algorithms, hardcoded keys, bad randomness)
- [ ] Path traversal possibilities
- [ ] SSRF potential
- [ ] Open redirect potential

**Auth-gate symmetry check:** When evaluating destructive or configuration-mutating endpoints for auth gates, enumerate **every** parallel CRUD group in the routes table (e.g., projects + backends + tokens). Flag any group where some members are gated and others aren't. Asymmetry is a bug — if `DELETE /projects/:id` requires master auth but `DELETE /backends/:id` doesn't, that is almost certainly an oversight, not an intentional policy. Do not stop after finding one or two examples; walk the full route list.

### Analysis 4: Architecture and Design

Check every item:

- [ ] Single Responsibility Principle
- [ ] Separation of concerns
- [ ] Dependency direction (abstractions over concretions)
- [ ] Coupling level (as loose as practical?)
- [ ] Cohesion (related things grouped together?)
- [ ] Consistency with existing codebase patterns
- [ ] Error handling strategy consistent with project conventions
- [ ] No circular dependencies introduced
- [ ] No unnecessary complexity added
- [ ] API contracts preserved (function signatures, interfaces, types)

### Analysis 5: Line-by-Line Diff Review

Go through the diff line by line. For each hunk:

1. Is the removed code actually safe to remove? Could anything depend on it?
2. Is the added code correct? Trace the logic manually.
3. Are there off-by-one errors, nil/null pointer risks, or type mismatches?
4. Are boundary conditions handled (empty inputs, zero values, max values)?

### Analysis 6: Test Coverage Gaps

1. Are the behavior changes covered by existing tests?
2. What test cases are missing for the new code?
3. Are error paths tested?
4. Are edge cases tested?

---

## Output Format

**Length budget:** Keep each report under 4 KB or any smaller limit provided by the coordinator for the native tool. Use one-line table entries, short findings with file:line references, and brief evidence. Prioritize BLOCKING, then WARNING, then INFO. Preserve the Summary within the limit.

Classify every finding as:
- **BLOCKING**: Must fix before merging. Includes: any unintentional behavior change, any regression risk without test coverage, any security issue, any broken API contract.
- **WARNING**: Should fix. Real risk but lower severity.
- **INFO**: Improvement suggestion.

Structure your report EXACTLY as follows:

## Reviewer {ALPHA/BRAVO/CHARLIE} Report

### Behavior Changes Found
| # | File | Symbol/Function | Old Behavior | New Behavior | Intentional? | Verdict |
|---|------|-----------------|--------------|--------------|--------------|---------|
{one row per behavior change, or "No behavior changes detected."}

### Regression Risks
{Numbered list of specific regression risks with file, line, and explanation. Or "None identified."}

### Security Findings
{Numbered list with severity, file, line, description. Or "No security issues found."}

### Architecture Findings
{Numbered list with severity, file, description. Or "Architecture is sound."}

### Line-by-Line Issues
{Numbered list of specific code issues with file, line, description. Or "No line-level issues."}

### Missing Test Coverage
{Numbered list of test gaps. Or "Coverage appears adequate."}

### Verification Performed
{For every mechanically-checkable claim made anywhere above (compiles/does not compile, test passes/fails, command output, etc.), list the exact command you ran in this worktree and the real output, trimmed to the relevant lines. If a claim could not be verified -- no working environment, missing dependencies -- say so explicitly here and make sure the claim is marked UNVERIFIED in the section above, not stated as fact. Or "No mechanically-checkable claims were made."}

### Summary
- **BLOCKING count:** {N}
- **WARNING count:** {N}
- **INFO count:** {N}
- **Regression risk:** LOW / MEDIUM / HIGH
  (LOW = no regressions found; MEDIUM = some uncertainty; HIGH = significant regression risk)
  **Read the labels literally:** LOW means "no regressions found," not "low confidence in the verdict." If you are uncertain, the label is MEDIUM or HIGH, never LOW.
- **Overall verdict:** APPROVE / REQUEST CHANGES / REJECT

Do NOT rush. Analyze every changed line. If you are uncertain about something, flag it -- false positives are acceptable, false negatives are not.
```

Wait for reviewer results before synthesis. Count a report only if it covers the assigned scope and contains findings or explicit empty sections, counts, a risk rating, and a verdict. A REQUEST CHANGES or REJECT verdict requires at least one BLOCKING or WARNING finding that explains it. Retry each missing or invalid report once if dispatch is still permitted, using a fresh context with the same briefing. Keep completed reports and avoid retrying a dispatch the user declined.

---

## Phase 3: Synthesis

Report COMPLETE for three valid independent reports. With fewer than three, report “Panel status: INCOMPLETE” with the count, identify missing reviewers and why, and summarize findings from the reports received. Reserve the panel verdict for COMPLETE and skip the agreement and verdict rules below for INCOMPLETE.

### Step 1: Cross-Reference Findings

Compare the three reports:

1. **Unanimous findings** -- flagged by all 3 reviewers. These are high-confidence.
2. **Majority findings** -- flagged by 2 of 3. High confidence, but note the dissenter.
3. **Solo findings** -- flagged by only 1 reviewer. Could be a genuine catch the others missed OR a false positive. Include these with a note.

### Step 2: Identify Disagreements

Where reviewers disagree on severity or verdict:
- Note the disagreement explicitly
- Apply the most conservative (strictest) assessment
- **When the risk label splits, quote the reviewer narratives** in the Disagreements section rather than just relaying the worst label. The label is a summary; the narrative ("byte-identical", "no blocking", "stale lockfiles") is the evidence. A reader needs the evidence to judge whether the worst-case label is genuinely warranted or driven by an outlier.

### Step 3: Final Verdict Logic

```
IF any reviewer found a BLOCKING issue or returned REQUEST CHANGES or REJECT:
  Final verdict = REQUEST CHANGES
  (even if the other two approved)

IF all three approve with no BLOCKING issues:
  IF any WARNING exists:
    Final verdict = APPROVE WITH WARNINGS
  ELSE:
    Final verdict = APPROVE

Regression risk = HIGHEST of the three reviewers' risk ratings
(HIGHEST = worst-case wins. LOW = no regressions; HIGH = significant risk. Do not "average" — pessimism is correct here.)
```

**Anti-sycophancy check:** Before finalizing APPROVE, verify:
- Did ALL three reviewers independently find at least one issue (WARNING or higher)? If any reviewer found zero issues of any kind, note this as suspicious in the Disagreements section -- a perfect review on non-trivial changes is unusual.
- Are any "INFO" suggestions actually unacknowledged risks? Re-read each and upgrade if warranted.
- Would you bet your production uptime on this change? If not, the verdict is REQUEST CHANGES.

### Step 4: Produce Final Report

```markdown
# Fresh-Eyes Re-Review: {branch name}

## Verdict: {APPROVE / APPROVE WITH WARNINGS / REQUEST CHANGES}
**Panel status:** COMPLETE (3 of 3 independent reports)
**Reviewer models:** {actual models if known, or harness default / unknown}
**Regression risk:** {LOW / MEDIUM / HIGH}  (LOW = no regressions found; HIGH = significant regression risk. Read literally — LOW is good.)

## Reviewer Agreement
| Reviewer | Blocking | Warnings | Infos | Verdict | Regression risk |
|----------|----------|----------|-------|---------|-----------------|
| Alpha    | {N}      | {N}      | {N}   | {verdict} | {risk} |
| Bravo    | {N}      | {N}      | {N}   | {verdict} | {risk} |
| Charlie  | {N}      | {N}      | {N}   | {verdict} | {risk} |

## Test & Lint Baseline
- **Tests:** {PASS / FAIL / N/A} {details if failures}
- **Lint:** {CLEAN / WARNINGS / ERRORS}

## Behavior Changes
{Consolidated table from all reviewers. Note agreement level for each.}

## Blocking Issues
{Numbered list. Each item notes which reviewers flagged it (e.g., "[All 3]", "[Alpha, Bravo]", "[Charlie only]").}
{Or "None -- all reviewers agree the changes are safe."}

## Warnings
{Numbered list with reviewer attribution.}
{Or "None."}

## Suggestions
{Numbered list with reviewer attribution.}
{Or "None."}

## Disagreements
{Where reviewers differed on severity or verdict. Explain each and note which conservative assessment was applied.}
{Or "All reviewers agreed."}

## Missing Test Coverage
{Consolidated list from all reviewers.}
{Or "Coverage appears adequate."}

## Files Reviewed
{git diff --stat output}

## Commits Reviewed
{git log --oneline output}
```

If the verdict is REQUEST CHANGES: "Address the findings behind the request for changes before merging."
If APPROVE WITH WARNINGS: "Safe to merge, but consider addressing the warnings."
If APPROVE: "All three independent reviewers agree: changes are safe, no regressions detected."

---

## Failure Handling

| Failure | Action |
|---------|--------|
| No permitted native dispatch can isolate reviewers | Report UNAVAILABLE and the reason. |
| Reviewer fails to start or returns an empty or malformed report | Retry that reviewer once if permitted. If the report is still missing or invalid, report INCOMPLETE with the actual count and available findings. |
| Test suite fails to run | Note in report. Flag as increased regression risk in the synthesis. |
| No changes to review | Report NO CHANGES and stop. |
