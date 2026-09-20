#!/usr/bin/env bash
# Run on the web-server machine (Jetson) to pull Pi GPS files over SSH.
set -euo pipefail
if [[ $# -ne 1 ]]; then
  echo '사용법: bash scripts/sync-from-pi.sh PI_USER@PI_HOST' >&2
  exit 2
fi
pi_target=$1
if [[ ! $pi_target =~ ^[A-Za-z_][A-Za-z0-9_.-]*@[A-Za-z0-9][A-Za-z0-9.-]*$ ]]; then
  echo 'PI_USER@PI_HOST 형식이 필요합니다. 주소에 경로나 옵션을 넣지 마세요.' >&2
  exit 2
fi
if ! command -v rsync >/dev/null; then
  echo 'rsync가 필요합니다. Jetson에서 rsync 설치 여부를 확인하세요.' >&2
  exit 1
fi
project_dir="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$project_dir"
umask 077
mkdir -p gps-logs
# No --delete: connection failures and source cleanup never erase local copies.
# No --inplace: completed transfers become visible to the web server together.
rsync -rt --delay-updates -e ssh -- \
  "$pi_target:~/gps-route-tracker/gps-logs/" \
  ./gps-logs/
echo 'Pi GPS 기록 동기화 완료. 서버는 최대 5초 안에 변경을 확인합니다.'
