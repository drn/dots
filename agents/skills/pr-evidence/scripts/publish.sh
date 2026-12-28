#!/usr/bin/env bash
# Push media files to a new evidence-only branch without touching HEAD, the index or the work tree.
# Usage: publish.sh --remote NAME --branch NAME [--repo OWNER/NAME] FILE...
# Prints the commit SHA, then one "name raw-url blob-url" line per file (tab separated).
set -euo pipefail

die() {
  echo "error: $1" >&2
  exit "${2:-1}"
}

github_slug() {
  local url slug
  for url in "$(git remote get-url --push "$1")" \
    "$(git config --get "remote.$1.pushurl" || git config --get "remote.$1.url")"; do
    slug=$(sed -nE 's#^(git@github\.com:|ssh://git@github\.com/|https://([^@/]*@)?github\.com/)([^/]+/[^/]+)/?$#\3#p' <<<"$url")
    if [ -n "$slug" ]; then
      echo "${slug%.git}"
      return 0
    fi
  done
  return 1
}

main() {
  local remote="" branch="" repo=""
  while [ $# -gt 0 ]; do
    case "$1" in
      --remote) remote="${2:-}" && shift 2 ;;
      --branch) branch="${2:-}" && shift 2 ;;
      --repo) repo="${2:-}" && shift 2 ;;
      -*) die "unknown option $1" 2 ;;
      *) break ;;
    esac
  done
  [ -n "$remote" ] && [ -n "$branch" ] && [ $# -gt 0 ] ||
    die "usage: publish.sh --remote NAME --branch NAME [--repo OWNER/NAME] FILE..." 2
  git check-ref-format "refs/heads/$branch" || die "invalid branch name: $branch" 2

  local file name names=() entries=""
  for file in "$@"; do
    [ -s "$file" ] || die "missing or empty file: $file"
    name=$(basename "$file")
    [[ "$name" =~ ^[A-Za-z0-9._-]+\.(png|jpg|jpeg|gif|mp4|mov|webm)$ ]] ||
      die "not a media file with a URL-safe name: $name"
    [[ " ${names[*]-} " != *" $name "* ]] || die "duplicate file name: $name"
    names+=("$name")
  done

  [ -n "$repo" ] || repo=$(github_slug "$remote") ||
    die "cannot read a GitHub repo from remote $remote; pass --repo OWNER/NAME"

  local push_url existing
  push_url=$(git remote get-url --push "$remote")
  existing=$(git ls-remote "$push_url" "refs/heads/$branch") || die "cannot reach remote $remote"
  [ -z "$existing" ] || die "branch $branch already exists on $remote; pick another name" 3

  local blob tree commit
  for file in "$@"; do
    blob=$(git hash-object -w --no-filters -- "$file")
    entries+="100644 blob ${blob}"$'\t'"$(basename "$file")"$'\n'
  done
  tree=$(printf '%s' "$entries" | git mktree)
  commit=$(git commit-tree "$tree" -m "Add PR evidence")

  git push --quiet "$remote" "${commit}:refs/heads/${branch}" >&2 || die "push to $remote failed"

  echo "$commit"
  for name in "${names[@]}"; do
    printf '%s\thttps://raw.githubusercontent.com/%s/%s/%s\thttps://github.com/%s/blob/%s/%s?raw=true\n' \
      "$name" "$repo" "$commit" "$name" "$repo" "$commit" "$name"
  done
}

main "$@"
