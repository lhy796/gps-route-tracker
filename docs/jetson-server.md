# Jetson Nano B01을 웹 서버로 사용하기

구성: **Raspberry Pi 4 + GPS + C 기록기 → Pi의 `gps-logs/` → SSH/rsync → Jetson Nano의 `gps-logs/` → Jetson의 Python 웹 서버 → Mac/휴대폰 브라우저**. Pi와 Jetson은 각각 같은 Git 저장소를 갖지만 `.venv`와 개인 GPS 데이터는 GitHub로 옮기지 않습니다. 서버 역할은 Jetson으로 이동하고, Pi는 C 기록기만 실행합니다. C 프로그램을 시작할 때 저장소 루트가 현재 작업 디렉터리여야 합니다.

## 1. Jetson 환경 확인

Jetson 터미널에서 다음 결과를 먼저 확인하세요.

```sh
cat /etc/os-release
uname -m
python3 --version
command -v rsync
```

확인된 Jetson 환경은 **Ubuntu 18.04.6 / aarch64 / Python 3.6.9**입니다. 서버와 GPS 변환기의 Python 3.6 호환 코드를 사용하도록 저장소를 갱신했습니다. 시스템 Python은 바꾸지 않고 Jetson의 `python3`로 프로젝트 전용 `.venv`를 만듭니다. 별도 `pip` 패키지는 필요 없습니다. Python 3.6은 공식 지원이 종료됐으므로 이 구성은 집 내부망의 데모용으로 제한하고 인터넷에 공개하지 마세요. 장기 운영에는 Jetson에서 지원되는 새 Python 런타임이나 다른 서버 OS가 필요합니다.

## 2. Jetson에서 코드 준비

비공개 저장소 접근 권한이 있는 Jetson에서:

```sh
git clone git@github.com:lhy796/gps-route-tracker.git ~/gps-route-tracker
cd ~/gps-route-tracker
bash scripts/setup-env.sh
.venv/bin/python --version
```

정상: `.venv/bin/python --version`에 `Python 3.6.9`가 표시되고 `setup-env.sh`에서 `가상환경 Python:` 경로가 나옵니다. 가상환경 생성 중 `ensurepip` 또는 `venv` 오류가 나면 Jetson에서 `sudo apt install python3-venv`를 실행한 뒤 부분 생성된 `.venv`를 다른 이름으로 보관하고 재시도하세요. 저장소에 OS 패키지를 자동 설치하는 스크립트는 없습니다.

이미 복제한 저장소라면 `cd ~/gps-route-tracker` 후 `git pull --ff-only`와 `bash scripts/setup-env.sh`를 실행하세요. `.venv`는 Mac/Pi에서 복사하지 말고 Jetson에서 새로 만듭니다. 기록을 Jetson의 저장소에 복사할 때는 `data/recordings.json`이나 `gps-logs/`를 Git에 추가하지 마세요.

## 3. Pi에서 GPS 수집

Pi 저장소 루트에서 기존 C 기록기를 실행합니다. 웹 서버는 Pi에서 실행할 필요가 없습니다.

```sh
cd ~/gps-route-tracker
./referenceCode/gps-demo /dev/ttyS0
```

기록은 GGA/RMC 각각 약 5초 간격으로 `gps-logs/날짜/*.nmea`에 쌓입니다. 종료는 `Ctrl+C`입니다. 이전 기록은 Pi에 남으며, 연결이 잠시 끊겨도 수집은 계속할 수 있습니다.

## 4. Jetson에서 Pi 기록 가져오기

Jetson에서 Pi로 SSH가 연결되고, 두 장치에 `rsync`가 있어야 합니다. 다음 `PI_USER@PI_HOST`를 실제 Pi 계정과 호스트/IP로 바꾸세요. Pi의 `~/gps-route-tracker`에 기록이 있다고 가정합니다.

```sh
cd ~/gps-route-tracker
ssh PI_USER@PI_HOST 'ls -ld ~/gps-route-tracker/gps-logs'
bash scripts/sync-from-pi.sh PI_USER@PI_HOST
find gps-logs -type f -name '*.nmea' -print
```

정상: Pi에 있던 NMEA 파일이 Jetson의 `gps-logs/날짜/`에 나타납니다. `sync-from-pi.sh`는 Pi에서 읽어오는 **1회 실행**입니다. 이후 다시 실행하면 변경된 파일을 갱신합니다. 동기화 중 웹 서버가 읽는 파일을 직접 덮어쓰지 않으며, 연결 실패나 원본 삭제가 Jetson 복사본을 지우지 않습니다. 완료되지 않은 현재 기록도 다음 실행 때 다시 복사됩니다. 오류 시 `ssh`와 `rsync`의 터미널 메시지, Pi/Jetson 양쪽 파일 경로를 확인하세요. 개인 GPS 원문을 오류 보고에 붙일 필요는 없습니다.

반복 동기화는 SSH 키 로그인 확인 후 Jetson의 별도 터미널에서 시작할 수 있습니다. 종료는 `Ctrl+C`입니다.

```sh
cd ~/gps-route-tracker
while true; do
  bash scripts/sync-from-pi.sh PI_USER@PI_HOST
  sleep 10
done
```

Pi와 Jetson이 통신하지 못하는 동안 Pi에 기록이 쌓이고, 재연결 뒤 다음 동기화에서 가져옵니다. 따라서 이것은 **파일 기반 준실시간 반영**이며, 브라우저가 GPS 장치를 즉시 따라가는 실시간 모드는 아닙니다.

## 5. Jetson에서 웹 서버 시작

Jetson의 로컬 터미널 또는 SSH 터널로만 볼 경우:

```sh
cd ~/gps-route-tracker
bash scripts/run-web.sh
```

Mac의 별도 터미널에서 Jetson 서버를 로컬 포트 8001에 연결하고 `http://127.0.0.1:8001/history.html`을 엽니다.

```sh
ssh -N -L 8001:127.0.0.1:8000 JETSON_USER@JETSON_HOST
```

같은 신뢰 가능한 내부망에서 직접 접속하려면 Jetson에서 다음 옵션으로 실행하고 `http://JETSON_IP:8000/history.html`을 엽니다.

```sh
bash scripts/run-web.sh --host 0.0.0.0 --allow-recordings-lan
```

이 서버에는 로그인 기능이 없으므로 `--allow-recordings-lan`을 켜면 해당 네트워크에서 GPS 기록 API를 읽을 수 있습니다. 인터넷에 포트를 공개하지 마세요. 현재 위치 버튼은 **웹을 여는 기기**의 위치를 사용하며 Pi GPS의 실시간 좌표가 아닙니다. 사진·북마크·설정은 접속한 브라우저에 저장됩니다. 일반 HTTP LAN 주소에서는 브라우저 위치 권한이 제한될 수 있으므로 Mac에서는 위 SSH 터널의 localhost 주소를 사용하세요.

정상: `/api/health`가 HTTP 200, 이동 기록 목록에 동기화한 파일이 나타납니다. 유효한 RMC 위치가 2개 미만인 파일은 아직 목록에 나타나지 않습니다. 파일 변경은 서버가 5초마다 확인하고 브라우저도 5초마다 확인합니다. 오류 시 `tail -n 80 logs/server.log`, 동기화 명령 출력, Jetson의 Python 버전을 확인하세요.
