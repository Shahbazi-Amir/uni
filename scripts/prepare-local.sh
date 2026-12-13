#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."
mkdir -p local
for dir in books notes notes2 personal podcasts slides syllabus sources exercises exams solutions questions figures labs; do
  mkdir -p "ML_Package/$dir"
done
printf '%s\n' 'Local folders ready. Existing files were not moved or overwritten.'
git status --short --ignored -- ML_Package index.html local 2>/dev/null || true
