#!/bin/bash
set -e
cd "$(dirname "$0")"
bash scripts/install-ml.sh
if [ ! -d ML_Package ]; then
  printf '%s\n' 'ML_Package is missing. Local PDF and audio files are not included in the repository.'
fi
open index.html
