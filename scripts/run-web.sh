#!/usr/bin/env bash
set -euo pipefail
project_dir="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$project_dir"
if [[ ! -x .venv/bin/python ]]; then
  echo '먼저 bash scripts/setup-env.sh를 실행하세요.' >&2
  exit 1
fi
exec .venv/bin/python -B server.py "$@"
