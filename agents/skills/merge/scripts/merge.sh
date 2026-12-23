#!/usr/bin/env bash
set -euo pipefail

# merge.sh — Merge current branch to the default branch via GitHub PR
#
# Usage: merge.sh [--skip-rebase] [--no-wait-checks] [--method <squash|merge|rebase>] [--squash|--merge|--rebase] [--keep-branch] "<title>" "<body>"
#
# Title and body are used for new PRs and squash or merge commits. Existing
# PR metadata and rebased commit messages are preserved.
#
# Without an explicit method, merge.sh probes the repo's allowed methods and
# tries them in preference order (squash → rebase → merge). Pass --method (or
# the matching shorthand) to force a single method — useful when the user
# deliberately split a branch into multiple commits and wants `gh pr merge
# --rebase` to preserve them on master, even on a repo that allows squash.
#
# After a successful squash merge, the worktree is auto-switched to the
# default branch so follow-up work doesn't commit against the now-divergent
# feature branch. Pass --keep-branch to suppress that (or use --method
# rebase/merge, which preserve commits and skip the auto-switch).
#
# Exit codes:
#   0 — success (merge completed or auto-merge enabled)
#   1 — general failure
#   2 — rebase conflict (needs manual resolution)
#   3 — no commits to merge
#   4 — PR blocked (review required / changes requested) and auto-merge unavailable
#   5 — checks failing, unreadable, or still pending after the wait timeout
#
# Before merging, PR checks are awaited (default 1200s, override with
# MERGE_CHECK_TIMEOUT=<seconds>). Required checks gate when configured; otherwise
# every check except MERGE_IGNORE_CHECKS matches gates. Pass --no-wait-checks to
# skip the gate.

COAUTHOR="Co-Authored-By: Claude <noreply@anthropic.com>"

# --- Globals set during execution ---
TARGET=""
BRANCH=""
DEFAULT_BRANCH=""
COMMIT_COUNT=""
PR_NUMBER=""
PR_URL=""
REPO_SLUG=""
ALLOWED_METHODS=()
MERGE_METHOD=""       # full method label including tier suffix, e.g. "squash" or "squash (admin)"
MERGE_METHOD_BASE=""  # bare method name (squash|rebase|merge), without tier suffix
MERGE_STATUS="merged"
MERGE_COMMIT=""
DOTS_SYNCED=""
PR_MERGE_STATE=""
PR_REVIEW_DECISION=""
LAST_GH_ERR=""
MERGE_METHOD_FLAG=""  # input flag (squash|merge|rebase|""); narrows ALLOWED_METHODS when set
KEEP_BRANCH=false     # when true, restore checkout to feature branch after squash merge
WAIT_CHECKS=true      # when false, skip the required-checks gate
CHECK_TIMEOUT="${MERGE_CHECK_TIMEOUT:-1200}"
CHECK_POLL_INTERVAL="${MERGE_CHECK_POLL_INTERVAL:-15}"
CHECK_GRACE="${MERGE_CHECK_GRACE:-60}"                   # seconds to wait for checks to register after PR creation
CHECK_IGNORE_RE="${MERGE_IGNORE_CHECKS:-coderabbit}"     # case-insensitive regex of non-gating check names (all-checks fallback only)

# --- Helpers ---

die() {
  local code="$1"; shift
  echo "Error: $*" >&2
  exit "$code"
}

info() {
  echo ":: $*" >&2
}

# --- Functions ---

determine_target() {
  if git remote | grep -q '^upstream$'; then
    TARGET="upstream"
  else
    TARGET="origin"
  fi
  info "Target remote: $TARGET"
}

detect_default_branch() {
  REPO_SLUG=$(git remote get-url "$TARGET" | sed 's|.*github.com[:/]||;s|\.git$||')

  # Reject malformed slugs early — anything other than owner/repo (allowing
  # standard GitHub characters) would corrupt later `gh api` and `gh pr merge`
  # calls, since REPO_SLUG is interpolated into URL/argv positions.
  [[ "$REPO_SLUG" =~ ^[A-Za-z0-9._-]+/[A-Za-z0-9._-]+$ ]] \
    || die 1 "Could not parse owner/repo from ${TARGET} remote URL (got: '${REPO_SLUG}')"

  # Primary: ask GitHub API for the actual default branch
  local api_default
  api_default=$(gh api "repos/${REPO_SLUG}" --jq '.default_branch' 2>/dev/null || echo "")
  if [[ -n "$api_default" ]]; then
    DEFAULT_BRANCH="$api_default"
    info "Default branch (from GitHub API): $DEFAULT_BRANCH"
    return 0
  fi

  # Fallback: detect from remote refs
  local ref
  ref=$(git branch -r 2>/dev/null | grep -oE "${TARGET}/(main|master)" | head -1 | sed "s|${TARGET}/||" || echo "")
  if [[ -n "$ref" ]]; then
    DEFAULT_BRANCH="$ref"
    info "Default branch (from remote refs): $DEFAULT_BRANCH"
    return 0
  fi

  # Last resort
  DEFAULT_BRANCH="master"
  info "Default branch (fallback): $DEFAULT_BRANCH"
}

repair_remote_head() {
  local current_head_ref
  current_head_ref=$(git symbolic-ref "refs/remotes/${TARGET}/HEAD" 2>/dev/null | sed "s|refs/remotes/${TARGET}/||" || echo "")
  if [[ -n "$current_head_ref" && "$current_head_ref" != "$DEFAULT_BRANCH" ]]; then
    info "Stale ${TARGET}/HEAD → ${current_head_ref} (expected ${DEFAULT_BRANCH}), repairing..."
    git remote set-head "$TARGET" "$DEFAULT_BRANCH" 2>/dev/null || true
  fi
}

get_branch() {
  BRANCH=$(git branch --show-current)
  [[ -z "$BRANCH" ]] && die 1 "Detached HEAD — cannot merge"
  [[ "$BRANCH" == "master" || "$BRANCH" == "main" ]] && die 1 "Already on $BRANCH — nothing to merge"
  info "Branch: $BRANCH"
}

check_commits() {
  local count
  count=$(git log "${TARGET}/${DEFAULT_BRANCH}..HEAD" --oneline 2>/dev/null | wc -l | tr -d ' ')
  [[ "$count" -eq 0 ]] && die 3 "No commits ahead of ${TARGET}/${DEFAULT_BRANCH} — nothing to merge"
  COMMIT_COUNT="$count"
  info "Commits to merge: $count"
}

do_fetch() {
  info "Fetching ${TARGET}..."
  # --prune: a prior squash-merge on this branch may have triggered GitHub's
  # auto-delete-head-branch setting, leaving a stale local
  # refs/remotes/<target>/<branch>. Without pruning it, do_push's
  # --force-with-lease later rejects with "(stale info)" even though a fresh
  # push would succeed.
  git fetch "$TARGET" --prune
}

do_rebase() {
  info "Rebasing onto ${TARGET}/${DEFAULT_BRANCH}..."
  if ! git rebase "${TARGET}/${DEFAULT_BRANCH}"; then
    echo "REBASE_CONFLICT" >&2
    git diff --name-only --diff-filter=U >&2 || true
    exit 2
  fi
}

do_push() {
  info "Pushing ${BRANCH} to ${TARGET}..."
  git push "$TARGET" "$BRANCH" --force-with-lease
}

ensure_pr() {
  local title="$1" body="$2"
  [[ -z "$REPO_SLUG" ]] && die 1 "REPO_SLUG not set — detect_default_branch must run first"

  local existing
  existing=$(gh pr list --head "$BRANCH" --state open --repo "$REPO_SLUG" --json number,url --jq '.[0]' 2>/dev/null || echo "")

  if [[ -n "$existing" && "$existing" != "null" ]]; then
    PR_NUMBER=$(echo "$existing" | jq -r '.number')
    PR_URL=$(echo "$existing" | jq -r '.url')
    info "Using existing PR #${PR_NUMBER}..."
  else
    info "Creating PR against ${DEFAULT_BRANCH}..."
    PR_URL=$(gh pr create --base "$DEFAULT_BRANCH" --head "$BRANCH" --title "$title" --body "$body" 2>&1 | grep -o 'https://github.com/[^ ]*' | head -1)
    PR_NUMBER=$(echo "$PR_URL" | grep -o '[0-9]*$')
  fi
  # Guard against silent fall-through to gh's "current branch" PR detection if
  # parsing failed — every later gh call would otherwise target the wrong PR.
  [[ -z "$PR_NUMBER" ]] && die 1 "Could not determine PR number (PR_URL=${PR_URL:-<empty>})"
  info "PR: ${PR_URL}"
}

check_pr_state() {
  local json
  json=$(gh pr view "$PR_NUMBER" --repo "$REPO_SLUG" --json mergeStateStatus,reviewDecision 2>/dev/null || echo "")

  if [[ -n "$json" ]]; then
    PR_MERGE_STATE=$(echo "$json" | jq -r '.mergeStateStatus // empty')
    PR_REVIEW_DECISION=$(echo "$json" | jq -r '.reviewDecision // empty')
    info "PR state: ${PR_MERGE_STATE}, review: ${PR_REVIEW_DECISION}"
  fi
}

# Print "<state> <pending> <failing>" for the PR's checks. State is "required"
# (GitHub-required checks exist), "all" (none required, so every PR check not
# matching CHECK_IGNORE_RE counts), "none" (no checks registered yet), or
# "error" (gh failed; never read as zero checks).
read_check_counts() {
  local out="" state=required err_file
  err_file=$(mktemp)
  if ! out=$(gh pr checks "$PR_NUMBER" --repo "$REPO_SLUG" --required --json bucket,name 2>"$err_file"); then
    if grep -qiE 'no required checks' "$err_file"; then
      out="[]"
    else
      rm -f "$err_file"; echo "error 0 0"; return 0
    fi
  fi
  if [[ "$(echo "$out" | jq 'length' 2>/dev/null)" == "0" ]]; then
    state=all
    if ! out=$(gh pr checks "$PR_NUMBER" --repo "$REPO_SLUG" --json bucket,name 2>"$err_file"); then
      if grep -qiE 'no checks reported' "$err_file"; then
        out="[]"
      else
        rm -f "$err_file"; echo "error 0 0"; return 0
      fi
    fi
    out=$(echo "$out" | jq -c --arg re "$CHECK_IGNORE_RE" '[.[] | select((.name // "") | test($re; "i") | not)]' 2>/dev/null) || out=""
  fi
  rm -f "$err_file"
  [[ -n "$out" ]] || { echo "error 0 0"; return 0; }
  [[ "$(echo "$out" | jq 'length')" == "0" ]] && state=none
  echo "$state $(echo "$out" | jq '[.[] | select(.bucket == "pending")] | length') $(echo "$out" | jq '[.[] | select(.bucket == "fail" or .bucket == "cancel")] | length')"
}

# Fail closed on PR checks: refuse on failing ones, wait (up to CHECK_TIMEOUT)
# on pending ones, on gh errors, and (up to CHECK_GRACE) on checks that have not
# registered yet. Runs before do_merge, so the --admin tier never sees red CI.
wait_for_checks() {
  [[ "$WAIT_CHECKS" == true ]] || return 0

  local waited=0 state pending failing grace="$CHECK_GRACE"
  [[ "$grace" -gt "$CHECK_TIMEOUT" ]] && grace="$CHECK_TIMEOUT"
  while true; do
    read -r state pending failing <<<"$(read_check_counts)"
    [[ "$failing" -gt 0 ]] && die 5 "PR #${PR_NUMBER} has ${failing} failing check(s) — fix them before merging (or pass --no-wait-checks to skip this gate)"

    case "$state" in
      error)
        if [[ "$waited" -ge "$CHECK_TIMEOUT" ]]; then
          die 5 "Could not read checks for PR #${PR_NUMBER} after ${CHECK_TIMEOUT}s (gh error) — re-run /merge, or pass --no-wait-checks to skip this gate"
        fi
        info "Could not read checks for PR #${PR_NUMBER} (gh error); retrying (~${waited}s of ${CHECK_TIMEOUT}s)..." ;;
      none)
        if [[ "$waited" -ge "$grace" ]]; then
          info "No checks reported for PR #${PR_NUMBER} after ${waited}s; proceeding"
          return 0
        fi
        info "No checks registered yet for PR #${PR_NUMBER} (~${waited}s of ${grace}s grace)..." ;;
      *)
        [[ "$pending" -eq 0 ]] && return 0
        if [[ "$waited" -ge "$CHECK_TIMEOUT" ]]; then
          die 5 "PR #${PR_NUMBER} still has ${pending} pending check(s) after ${CHECK_TIMEOUT}s — wait for them and re-run /merge"
        fi
        info "Waiting on ${pending} pending ${state} check(s) (~${waited}s of ${CHECK_TIMEOUT}s; gh call time not counted)..." ;;
    esac
    sleep "$CHECK_POLL_INTERVAL"
    waited=$((waited + CHECK_POLL_INTERVAL))
  done
}

detect_allowed_methods() {
  [[ -z "$REPO_SLUG" ]] && die 1 "REPO_SLUG not set — detect_default_branch must run first"

  # Probe repo settings as TSV (squash<TAB>rebase<TAB>merge), each "true" or "false".
  # Preference order: squash → rebase → merge-commit.
  local probe
  probe=$(gh api "repos/${REPO_SLUG}" \
    --jq '[.allow_squash_merge,.allow_rebase_merge,.allow_merge_commit] | @tsv' \
    2>/dev/null || echo "")

  ALLOWED_METHODS=()
  if [[ -n "$probe" ]]; then
    local squash rebase merge_commit
    IFS=$'\t' read -r squash rebase merge_commit <<<"$probe"
    [[ "$squash"       == "true" ]] && ALLOWED_METHODS+=("squash")
    [[ "$rebase"       == "true" ]] && ALLOWED_METHODS+=("rebase")
    [[ "$merge_commit" == "true" ]] && ALLOWED_METHODS+=("merge")
  fi

  if [[ ${#ALLOWED_METHODS[@]} -eq 0 ]]; then
    # Probe failed or returned nothing — try every method in preference order.
    ALLOWED_METHODS=(squash rebase merge)
    info "Allowed merge methods unknown; will try: ${ALLOWED_METHODS[*]}"
  else
    info "Allowed merge methods: ${ALLOWED_METHODS[*]}"
  fi
}

_gh_merge() {
  # Run `gh pr merge` for the given method, optionally with --admin or --auto.
  # Returns gh's exit code; on failure, stderr is captured into LAST_GH_ERR so
  # the terminal die can surface the underlying error instead of silently
  # exhausting all methods × tiers.
  # --subject/--body apply to squash and merge-commit only; rebase keeps the
  # original commits and rejects those flags.
  local method="$1" extra="$2" title="$3" body="$4"

  local flag
  case "$method" in
    squash) flag="--squash" ;;
    rebase) flag="--rebase" ;;
    merge)  flag="--merge"  ;;
    *) return 99 ;;
  esac

  local args=("$PR_NUMBER" --repo "$REPO_SLUG" "$flag")
  [[ -n "$extra" ]] && args+=("$extra")
  [[ "$method" != "rebase" ]] && args+=(--subject "$title" --body "$body")

  local err_file rc
  err_file=$(mktemp)
  if gh pr merge "${args[@]}" 2>"$err_file"; then
    rc=0
    # --admin bypasses branch protection (required reviewers, status checks).
    # Make the bypass visible so it never happens silently.
    [[ "$extra" == "--admin" ]] && info "WARNING: merged via --admin (branch protection bypassed)"
  else
    rc=$?
    LAST_GH_ERR=$(cat "$err_file")
  fi
  rm -f "$err_file"
  return "$rc"
}

do_merge() {
  local title="$1" body="$2"
  local method

  info "Merging PR #${PR_NUMBER}..."

  # If review is blocking the merge, skip plain merge and try admin/auto.
  if [[ "$PR_REVIEW_DECISION" == "REVIEW_REQUIRED" || "$PR_REVIEW_DECISION" == "CHANGES_REQUESTED" ]]; then
    local reason="review required"
    [[ "$PR_REVIEW_DECISION" == "CHANGES_REQUESTED" ]] && reason="changes requested"
    info "PR blocked (${reason}) — trying admin merge..."

    for method in "${ALLOWED_METHODS[@]}"; do
      if _gh_merge "$method" "--admin" "$title" "$body"; then
        MERGE_METHOD="${method} (admin)"
        MERGE_METHOD_BASE="$method"
        return 0
      fi
    done

    # Capture the admin tier's real error NOW, before the auto-merge tier
    # overwrites LAST_GH_ERR. The admin failure is the actionable one: an
    # operator who holds repo admin most often hits a *pending required status
    # check* here, not a permissions problem — `gh pr merge --admin` refuses to
    # merge until required checks resolve, even for an admin. Surfacing it stops
    # the die-4 path from misreporting "no admin" when the cause is elsewhere.
    local admin_err="$LAST_GH_ERR"
    if [[ -n "$admin_err" ]]; then
      info "Admin merge failed: ${admin_err}"
    fi
    info "Enabling auto-merge..."

    for method in "${ALLOWED_METHODS[@]}"; do
      if _gh_merge "$method" "--auto" "$title" "$body"; then
        MERGE_METHOD="${method} (auto-merge)"
        MERGE_METHOD_BASE="$method"
        MERGE_STATUS="auto-merge enabled (${reason})"
        return 0
      fi
    done

    die 4 "PR #${PR_NUMBER} is blocked (${reason}); admin merge and auto-merge both failed.
  admin merge error: ${admin_err:-<none captured>}
  auto-merge error:  ${LAST_GH_ERR:-<none captured>}
  If a required status check is still pending, that is the likely cause — an admin merge is refused until required checks resolve, so wait for them and re-run /merge. If you genuinely lack admin on this repo, ask a reviewer to approve."
  fi

  # Tier 1: plain merge with each allowed method (preferred order).
  for method in "${ALLOWED_METHODS[@]}"; do
    if _gh_merge "$method" "" "$title" "$body"; then
      MERGE_METHOD="$method"
      MERGE_METHOD_BASE="$method"
      return 0
    fi
  done

  info "Plain merge failed, trying admin merge..."

  # Tier 2: --admin (bypasses branch protection if the user has admin).
  for method in "${ALLOWED_METHODS[@]}"; do
    if _gh_merge "$method" "--admin" "$title" "$body"; then
      MERGE_METHOD="${method} (admin)"
      MERGE_METHOD_BASE="$method"
      return 0
    fi
  done

  info "Admin merge failed, trying auto-merge..."

  # Tier 3: --auto (queues the merge for when checks pass).
  for method in "${ALLOWED_METHODS[@]}"; do
    if _gh_merge "$method" "--auto" "$title" "$body"; then
      MERGE_METHOD="${method} (auto-merge)"
      MERGE_METHOD_BASE="$method"
      MERGE_STATUS="auto-merge enabled"
      return 0
    fi
  done

  die 1 "All merge strategies failed for PR #${PR_NUMBER} (tried: ${ALLOWED_METHODS[*]})${LAST_GH_ERR:+
  Last gh error: ${LAST_GH_ERR}}"
}

fetch_merge_commit() {
  if [[ "$MERGE_STATUS" != "merged" ]]; then
    return 0  # no merge commit yet for auto-merge
  fi

  # gh's mergeCommit JSON carries only the oid for PRs (messageHeadline comes
  # back null), so fetch the headline from the commits API.
  local oid headline
  oid=$(gh pr view "$PR_NUMBER" --repo "$REPO_SLUG" --json mergeCommit \
    --jq '.mergeCommit.oid // empty' 2>/dev/null || echo "")
  [[ -z "$oid" ]] && return 0
  headline=$(gh api "repos/${REPO_SLUG}/commits/${oid}" \
    --jq '.commit.message | split("\n")[0]' 2>/dev/null || echo "")
  MERGE_COMMIT=$(format_merge_commit "$oid" "$headline")
}

# Format "<short-oid> <headline>"; omit the headline when it is empty or "null".
format_merge_commit() {
  local oid="$1" headline="${2:-}"
  [[ "$headline" == "null" ]] && headline=""
  echo "${oid:0:7}${headline:+ $headline}"
}

update_local_master() {
  # MERGE_COMMIT is already set by fetch_merge_commit (called before this)
  if [[ "$MERGE_STATUS" != "merged" ]]; then
    return 0  # skip for auto-merge (not yet merged)
  fi

  info "Updating local ${DEFAULT_BRANCH}..."

  # Squash collapses the feature branch's commits into one new commit on the
  # default branch, leaving the feature branch divergent. Any follow-up work in
  # this worktree would commit against a stale base. Auto-switch to the default
  # branch unless the user explicitly opted out with --keep-branch, or used a
  # non-squash method (rebase/merge preserve commits, so the branch may still
  # be useful for stacked-PR or chained-work flows). MERGE_METHOD_BASE is set
  # by do_merge() to the bare method name (squash|rebase|merge), independent
  # of the tier suffix used in MERGE_METHOD.
  local auto_switch=false
  if [[ "$KEEP_BRANCH" == false && "$MERGE_METHOD_BASE" == "squash" ]]; then
    auto_switch=true
  fi

  if git checkout "$DEFAULT_BRANCH" 2>/dev/null; then
    git pull "$TARGET" "$DEFAULT_BRANCH"
    if [[ "$auto_switch" == true ]]; then
      info "Worktree now on ${DEFAULT_BRANCH} ('${BRANCH}' was squashed and is now divergent)."
    else
      git checkout "$BRANCH" 2>/dev/null || true
      info "NOTE: worktree is still on '${BRANCH}' (now divergent from ${DEFAULT_BRANCH})."
      info "      Run 'git checkout ${DEFAULT_BRANCH}' before continuing work in this worktree,"
      info "      or 'git reset --hard ${TARGET}/${DEFAULT_BRANCH}' to reuse this branch name."
    fi
  else
    # Checkout failed: typically because no local ref for $DEFAULT_BRANCH exists
    # yet, or master is checked out in another worktree. Both share this branch.
    local worktree_path
    worktree_path=$(git worktree list | grep "\[${DEFAULT_BRANCH}\]" | awk '{print $1}' || echo "")
    if [[ -n "$worktree_path" ]]; then
      info "Pulling ${DEFAULT_BRANCH} in worktree: ${worktree_path}"
      git -C "$worktree_path" pull "$TARGET" "$DEFAULT_BRANCH" 2>/dev/null || true
    fi
    if [[ "$auto_switch" == true ]]; then
      # Fall back to a detached HEAD at the new remote tip: it leaves the
      # divergent feature branch without needing the default branch's name.
      if git fetch "$TARGET" "$DEFAULT_BRANCH" 2>/dev/null \
        && git checkout --detach "${TARGET}/${DEFAULT_BRANCH}" 2>/dev/null; then
        info "Worktree now detached at ${TARGET}/${DEFAULT_BRANCH}${worktree_path:+ (${DEFAULT_BRANCH} is checked out in worktree '${worktree_path}')}; '${BRANCH}' was squashed and is now divergent."
        info "      Run 'git checkout -b <new-branch>' before committing new work."
      else
        info "NOTE: could not auto-switch this worktree to ${DEFAULT_BRANCH} — still on '${BRANCH}' (now divergent)."
        if [[ -n "$worktree_path" ]]; then
          info "      ${DEFAULT_BRANCH} is checked out in worktree '${worktree_path}'."
        fi
        info "      Options: 'git checkout --detach ${TARGET}/${DEFAULT_BRANCH}' (leave the branch, keep it as-is),"
        info "      or 'git reset --hard ${TARGET}/${DEFAULT_BRANCH}' (discards '${BRANCH}' commits, reuses the branch name; only safe after the merge landed)."
      fi
    fi
  fi
}

sync_dots() {
  if [[ "${REPO_SLUG:-}" != */dots ]]; then
    return 0
  fi

  local dots_home="$HOME/.dots"
  [[ ! -d "$dots_home" ]] && return 0

  # ~/.dots uses the same default branch as the current repo (always drn/dots)
  info "Syncing ~/.dots..."
  git -C "$dots_home" fetch origin
  git -C "$dots_home" reset --hard "origin/${DEFAULT_BRANCH}"
  DOTS_SYNCED=$(git -C "$dots_home" log -1 --oneline)
}

print_summary() {
  echo ""
  echo "status:   ${MERGE_STATUS}"
  echo "method:   ${MERGE_METHOD}"
  echo "pr:       ${PR_URL}"
  echo "branch:   ${BRANCH} → ${DEFAULT_BRANCH}"
  echo "commits:  ${COMMIT_COUNT}"
  if [[ -n "${MERGE_COMMIT:-}" ]]; then echo "commit:   ${MERGE_COMMIT}"; fi
  if [[ -n "${DOTS_SYNCED:-}" ]]; then echo "~/.dots:  synced → ${DOTS_SYNCED}"; fi
}

# --- Main ---

main() {
  local skip_rebase=false

  # Parse flags
  while [[ "${1:-}" == --* ]]; do
    case "$1" in
      --skip-rebase) skip_rebase=true; shift ;;
      --no-wait-checks) WAIT_CHECKS=false; shift ;;
      --squash)      MERGE_METHOD_FLAG="squash"; shift ;;
      --merge)       MERGE_METHOD_FLAG="merge";  shift ;;
      --rebase)      MERGE_METHOD_FLAG="rebase"; shift ;;
      --method)      MERGE_METHOD_FLAG="${2:?--method requires squash|merge|rebase}"; shift 2 ;;
      --keep-branch) KEEP_BRANCH=true; shift ;;
      *)             die 1 "Unknown flag: $1 — usage: merge.sh [--skip-rebase] [--no-wait-checks] [--method <squash|merge|rebase>] [--squash|--merge|--rebase] [--keep-branch] \"<title>\" \"<body>\"" ;;
    esac
  done

  case "$MERGE_METHOD_FLAG" in
    ""|squash|merge|rebase) ;;
    *) die 1 "Invalid --method '${MERGE_METHOD_FLAG}' — must be squash, merge, or rebase" ;;
  esac

  local title="${1:?Usage: merge.sh [--skip-rebase] [--no-wait-checks] [--keep-branch] [--method <squash|merge|rebase>] \"<title>\" \"<body>\"}"
  local body="${2:-}"

  # Append co-author line
  if [[ -n "$body" ]]; then
    body="${body}

${COAUTHOR}"
  else
    body="${COAUTHOR}"
  fi

  determine_target
  get_branch
  do_fetch
  detect_default_branch
  repair_remote_head
  check_commits

  if [[ "$skip_rebase" == false ]]; then
    do_rebase
  fi

  do_push
  ensure_pr "$title" "$body"
  check_pr_state
  detect_allowed_methods
  if [[ -n "$MERGE_METHOD_FLAG" ]]; then
    # User-forced method: narrow the strategy list to just this one. We
    # intentionally do NOT cross-check against the probe — if the user asked
    # for `--method rebase` on a squash-only repo, let gh produce the actual
    # error rather than guessing from a possibly stale probe.
    info "Method override: using only ${MERGE_METHOD_FLAG} (skipping probe-based fallback)"
    ALLOWED_METHODS=("$MERGE_METHOD_FLAG")
  fi
  wait_for_checks
  do_merge "$title" "$body"
  fetch_merge_commit       # must precede update_local_master (uses GitHub API, not local state)
  update_local_master
  sync_dots
  print_summary
}

main "$@"
