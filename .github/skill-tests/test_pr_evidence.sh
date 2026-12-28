#!/usr/bin/env bash
source "$(dirname "$0")/harness.sh"

PUBLISH="$SCRIPTS_DIR/pr-evidence/scripts/publish.sh"

_setup() {
  make_test_repo >/dev/null
  BARE=$(add_test_remote "fork")
  git config remote.fork.url "git@github.com:octo/demo.git"
  git config "url.$BARE.insteadOf" "git@github.com:octo/demo.git"
  MEDIA=$(mktemp -d)
  _TMPDIRS+=("$MEDIA")
  printf 'png-bytes' >"$MEDIA/shot.png"
}

test_publishes_only_media_and_leaves_repo_alone() {
  _setup
  echo staged >staged.txt
  git add staged.txt
  local head status out commit
  head=$(git rev-parse HEAD)
  status=$(git status --porcelain)

  out=$("$PUBLISH" --remote fork --branch evidence/a "$MEDIA/shot.png")
  commit=$(head -1 <<<"$out")

  assert_eq "$(git --git-dir="$BARE" rev-parse refs/heads/evidence/a)" "$commit" "ref points at commit"
  assert_eq "$(git --git-dir="$BARE" ls-tree --name-only "$commit")" "shot.png" "tree holds only media"
  assert_eq "$(git --git-dir="$BARE" rev-list --count "$commit")" "1" "commit has no parent"
  assert_eq "$(git rev-parse HEAD)" "$head" "HEAD unchanged"
  assert_eq "$(git status --porcelain)" "$status" "index unchanged"
  assert_contains "$out" "https://raw.githubusercontent.com/octo/demo/$commit/shot.png" "raw url"
  assert_contains "$out" "https://github.com/octo/demo/blob/$commit/shot.png?raw=true" "blob url"
}

test_occupied_branch_is_not_overwritten() {
  _setup
  "$PUBLISH" --remote fork --branch evidence/a "$MEDIA/shot.png" >/dev/null
  local before
  before=$(git --git-dir="$BARE" rev-parse refs/heads/evidence/a)
  printf 'other' >"$MEDIA/other.png"

  capture "$PUBLISH" --remote fork --branch evidence/a "$MEDIA/other.png"

  assert_eq "$_CAPTURED_EXIT" "3" "exit 3 for occupied ref"
  assert_eq "$(git --git-dir="$BARE" rev-parse refs/heads/evidence/a)" "$before" "ref unchanged"
}

test_rejects_non_media() {
  _setup
  echo "TOKEN=fake" >"$MEDIA/.env"

  capture "$PUBLISH" --remote fork --branch evidence/a "$MEDIA/shot.png" "$MEDIA/.env"

  assert_eq "$_CAPTURED_EXIT" "1" "exit 1 for non-media"
  assert_eq "$(git --git-dir="$BARE" for-each-ref refs/heads/evidence)" "" "nothing pushed"
}

run_tests
