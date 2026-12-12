#!/usr/bin/env sh
# Fail unless this repo will GPG/SSH-sign commits (commit.gpgsign or explicit agent -S workflow).
# Does not modify git config.

set -e

gpgsign="$(git config --bool commit.gpgsign 2>/dev/null || true)"
if [ "$gpgsign" = "true" ]; then
  exit 0
fi

echo "commit-msg: signed commits are required."
echo "Enable locally (once): git config commit.gpgsign true"
echo "Agents must still pass -S on every git commit / rebase that creates commits."
exit 1
