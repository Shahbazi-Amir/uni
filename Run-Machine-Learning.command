#!/bin/bash
set -e
cd "$(dirname "$0")"
if [ ! -f index.html ] || [ ! -d ML_Package ]; then
  printf '%s\n' 'Missing local index.html or ML_Package. Keep both beside this launcher.'
  read -r -p 'Press Enter to close. ' _
  exit 1
fi
open index.html
