#!/usr/bin/env bash
# Read-only diagnostics: does not print GPS coordinates or file contents.
set -u
project_dir="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$project_dir"
printf '\n[OS / CPU]\n'
if [[ -r /etc/os-release ]]; then cat /etc/os-release; fi
uname -sm
printf '\n[Python]\n'
if [[ ! -x .venv/bin/python ]]; then
  echo 'venv 없음: bash scripts/setup-env.sh를 먼저 실행하세요.' >&2
  exit 1
fi
.venv/bin/python -B -c 'import sys; print(sys.version); print(sys.executable); print("venv:", sys.prefix != sys.base_prefix)'
printf '\n[Git]\n'
git rev-parse --short HEAD 2>&1 || true
git status --short
printf '\n[GPS devices]\n'
found=false
for device in /dev/serial/by-id/* /dev/ttyACM* /dev/ttyUSB*; do
  if [[ -e "$device" ]]; then ls -l "$device"; found=true; fi
done
if ! "$found"; then echo 'USB 시리얼 장치가 없습니다.'; fi
printf '\n[GPIO library]\n'
if command -v gpio >/dev/null; then gpio -v 2>&1; else echo 'WiringPi gpio 명령 없음 (웹만 실행할 때는 필요 없음)'; fi
printf '\n[Local server]\n'
.venv/bin/python -B - <<'PY'
import urllib.request
try:
    with urllib.request.urlopen('http://127.0.0.1:8000/api/health', timeout=3) as response:
        print(response.status, response.read(4096).decode())
except Exception as exc:
    print('8000 포트 서버 확인 실패:', exc)
PY
