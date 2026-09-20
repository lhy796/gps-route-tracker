#!/usr/bin/env bash
# Create a project-local Python environment; never install into system Python.
set -euo pipefail
project_dir="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$project_dir"
python_binary=${GPS_PYTHON:-python3}
if ! command -v "$python_binary" >/dev/null; then
  echo "Python 실행 파일을 찾지 못했습니다: $python_binary" >&2
  exit 1
fi
if ! "$python_binary" -c 'import sys; sys.exit(0 if sys.version_info >= (3, 9) else 1)'; then
  echo "Python 3.9 이상이 필요합니다: $python_binary" >&2
  echo '3.9 이상이 별도로 설치돼 있다면 GPS_PYTHON=python3.9 bash scripts/setup-env.sh를 사용하세요.' >&2
  exit 1
fi
if [[ ! -e .venv ]]; then
  if ! "$python_binary" -m venv .venv; then
    echo 'venv 생성 실패. Debian/Pi에서는 python3-venv 설치 여부를 확인하세요.' >&2
    echo '부분 생성된 .venv가 있으면 다른 이름으로 옮긴 후 다시 실행하세요.' >&2
    exit 1
  fi
fi
if [[ ! -x .venv/bin/python ]]; then
  echo '.venv가 유효하지 않습니다. 기존 폴더를 보관한 뒤 다시 생성하세요.' >&2
  exit 1
fi
.venv/bin/python -B - <<'PYTHON'
import sys
if sys.version_info < (3, 9):
    raise SystemExit('Python 3.9 이상이 필요합니다.')
if sys.prefix == sys.base_prefix:
    raise SystemExit('격리된 venv Python이 아닙니다.')
print('가상환경 Python:', sys.executable)
print('Python 버전:', sys.version.split()[0])
PYTHON
echo '준비 완료. 실행: bash scripts/run-web.sh'
