#!/usr/bin/env sh
# Verify every commit in the push range has a good signature (GPG/SSH).
# stdin: husky/git pre-push lines: <local_ref> <local_sha> <remote_ref> <remote_sha>

set -e

zero=0000000000000000000000000000000000000000
failed=0

verify_commits() {
  for commit in "$@"; do
    [ -z "$commit" ] && continue
    if ! git verify-commit "$commit" >/dev/null 2>&1; then
      echo "pre-push: unsigned or invalid signature on $commit"
      git log -1 --oneline "$commit" || true
      failed=1
    fi
  done
}

verify_range() {
  # shellcheck disable=SC2046
  verify_commits $(git rev-list "$1")
}

while read -r local_ref local_sha remote_ref remote_sha; do
  [ -z "$local_sha" ] && continue
  if [ "$local_sha" = "$zero" ]; then
    continue
  fi
  if [ "$remote_sha" = "$zero" ]; then
    if git rev-parse --verify origin/main >/dev/null 2>&1; then
      verify_range "origin/main..$local_sha"
    elif git rev-parse --verify origin/master >/dev/null 2>&1; then
      verify_range "origin/master..$local_sha"
    else
      # New remote / first push: only commits not already on any origin ref
      # shellcheck disable=SC2046
      verify_commits $(git rev-list "$local_sha" --not --remotes=origin 2>/dev/null)
    fi
  else
    verify_range "$remote_sha..$local_sha"
  fi
done

if [ "$failed" -ne 0 ]; then
  echo "pre-push: push blocked — sign commits (git commit -S) and keep commit.gpgsign=true"
  exit 1
fi
