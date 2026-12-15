#!/usr/bin/env bash
# The courses a change touches, chosen once for the full rounds before a deploy and the checks on the live site
# after it: written to $RUNNER_TEMP/field-courses.json. The tree and the commit they were chosen against go to
# $GITHUB_OUTPUT, which name the pull request's passed journeys (tools/release-journeys-evidence.mjs).
set -euo pipefail
cd "$(dirname "$0")/.."
base="${FIELD_BASE_COMMIT:-$(git rev-parse HEAD^)}"
if [[ "$base" =~ ^0+$ ]]; then base=$(git rev-parse HEAD^); fi
if ! git cat-file -e "$base^{commit}" 2>/dev/null; then git fetch --depth 1 --no-tags origin "$base"; fi
base=$(git rev-parse "$base^{commit}")
node tools/course-field-evidence.mjs --changed-from "$base" > "$RUNNER_TEMP/field-courses.json"
echo "Courses changed since ${base:0:8}: $(cat "$RUNNER_TEMP/field-courses.json")"
if [ -n "${GITHUB_OUTPUT:-}" ]; then
  echo "base=$base" >> "$GITHUB_OUTPUT"
  echo "tree=$(git rev-parse 'HEAD^{tree}')" >> "$GITHUB_OUTPUT"
fi
