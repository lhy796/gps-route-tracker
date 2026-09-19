#!/usr/bin/env bash
set -euo pipefail
project_dir="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$project_dir"
with_gps=false
case "${1:-}" in
  '') ;;
  --with-gps) with_gps=true ;;
  *) echo '사용법: bash scripts/setup-pi.sh [--with-gps]' >&2; exit 2 ;;
esac
if (( $# > 1 )); then echo '인자가 너무 많습니다.' >&2; exit 2; fi
if ! command -v python3 >/dev/null; then
  echo 'Python 필요: sudo apt update && sudo apt install -y python3' >&2
  exit 1
fi
bash scripts/setup-env.sh
.venv/bin/python -B - <<'PY'
import platform, sys
if sys.version_info < (3, 9):
    raise SystemExit('Python 3.9 이상이 필요합니다. OS/Python 버전을 확인하세요.')
print('환경:', platform.system(), platform.machine(), '| Python', platform.python_version())
PY
mkdir -p logs
.venv/bin/python -B -m unittest discover -s tests -p 'test_*.py'
if "$with_gps"; then
  if [[ "$(uname -s)" != Linux ]]; then
    echo 'C GPS 장비 빌드는 Raspberry Pi Linux에서 실행하세요.' >&2; exit 1
  fi
  if ! command -v cc >/dev/null; then
    echo '컴파일러 필요: sudo apt install -y build-essential' >&2; exit 1
  fi
  if ! cc -std=c11 -Wall -Wextra -Werror -pedantic referenceCode/demo.c -o referenceCode/gps-demo -lwiringPi; then
    echo 'C 빌드 실패. WiringPi 설치/호환성을 확인하세요: docs/raspberry-pi.md' >&2
    exit 1
  fi
  echo 'C 기록기 빌드 완료. 실행: ./referenceCode/gps-demo /dev/ttyACM0'
fi
echo '웹 준비 완료. 실행: bash scripts/run-web.sh'
echo 'pip/npm 설치는 필요 없습니다. GPS 실시간 수신과 웹 화면은 아직 연결되지 않았습니다.'
