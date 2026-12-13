#!/usr/bin/env bash
# Install the tracked release without touching the local media or old versions.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."
release="courses/machine-learning/index.html"
target="index.html"
if [ ! -f "$release" ]; then
  printf '%s\n' "Release file not found: $release" >&2
  exit 1
fi
if [ -L "$target" ] || { [ -e "$target" ] && [ ! -f "$target" ]; }; then
  printf '%s\n' "Refusing to overwrite a symlink or non-regular index.html" >&2
  exit 1
fi
if [ -f "$target" ] && cmp -s "$release" "$target"; then
  printf '%s\n' 'Machine Learning is already up to date.'
  exit 0
fi
tmp="$(mktemp ./.ml-index.XXXXXX)"
trap 'rm -f "$tmp"' EXIT
cp "$release" "$tmp"
cmp -s "$release" "$tmp"
if [ -f "$target" ]; then
  if [ -L local ] || [ -L local/archive ]; then
    printf '%s\n' 'Refusing to archive through a symlink.' >&2
    exit 1
  fi
  mkdir -p local/archive
  archive="$(mktemp -d "local/archive/$(date +%Y%m%d-%H%M%S)-XXXXXX")"
  cp -p "$target" "$archive/index.html"
  cmp -s "$target" "$archive/index.html"
  printf 'Previous version archived: %s/index.html\n' "$archive"
fi
mv -f "$tmp" "$target"
printf '%s\n' 'Machine Learning updated. Local ML_Package files were not changed.'
