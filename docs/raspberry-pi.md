# Raspberry Pi 실행 안내

대상은 사용자 장비에서 확인한 **Debian GNU/Linux 13.3 (trixie), aarch64, Python 3.13.5**입니다. 설치 스크립트는 기본 명령과 Python 표준 라이브러리를 사용합니다. 이 저장소를 작성한 Mac에서 스크립트·테스트를 검사했으며, Pi에서 직접 실행한 결과는 아직 확인하지 않았습니다.

## 1. 코드 받기

이미 복제한 저장소라면 Pi에서:

```sh
cd ~/gps-route-tracker
git status --short
git pull --ff-only
bash scripts/setup-pi.sh
```

변경 파일이 있다면 먼저 보관/커밋하고 pull하세요. 처음이라면 이 비공개 저장소에 접근 가능한 GitHub SSH 인증을 준비한 뒤:

```sh
cd ~
git clone git@github.com:lhy796/gps-route-tracker.git
cd gps-route-tracker
bash scripts/setup-pi.sh
```

**정상:** 환경 정보, Python 테스트 `OK`, `웹 준비 완료`가 나옵니다. 웹 실행에는 WiringPi, Node.js, pip, 가상환경이 필요 없습니다. Debian의 시스템 Python에 pip 패키지를 설치하지 않습니다. `setup-pi.sh`는 환경과 코드를 검사하고, `--with-gps`를 지정한 경우에만 C 실행 파일도 빌드합니다. OS 패키지나 권한을 자동 변경하지 않습니다.

Git/Python이 설치되지 않은 경우에만:

```sh
sudo apt update
sudo apt install -y git python3
```

## 2. 웹 실행

### Pi에 연결된 모니터에서 보기

```sh
bash scripts/run-web.sh
```

Pi 브라우저에서 `http://127.0.0.1:8000`을 엽니다. GPS 파일을 넣기 전에는 가상 산책이 표시됩니다. `Ctrl+C`로 종료합니다.

### Mac에서 SSH 터널로 보기

Pi에서 위 서버를 켠 채, Mac의 별도 터미널에서 다음 명령을 실행합니다. `PI_USER`, `PI_IP`는 실제 Pi 사용자 이름과 주소로 바꾸세요.

```sh
ssh -N -L 8001:127.0.0.1:8000 PI_USER@PI_IP
```

Mac에서 `http://127.0.0.1:8001`을 엽니다. Mac에서 기존 8000 데모가 실행 중이어도 충돌하지 않습니다. 터널 터미널과 Pi 서버를 모두 유지해야 합니다. SSH가 설정되어 있어야 하며 [Raspberry Pi 원격 접속 문서](https://www.raspberrypi.com/documentation/computers/remote-access.html)를 참고하세요.

### 같은 Wi-Fi의 휴대폰/컴퓨터에서 직접 보기

가상 데이터만 있을 때:

```sh
bash scripts/run-web.sh --host 0.0.0.0
```

개인 기록도 같은 LAN에 제공하려면 다음 옵션을 명시합니다. 별도 로그인이 없는 개발 서버이므로 접근 가능한 기기에서 기록을 읽을 수 있습니다. 신뢰하는 LAN에서만 사용하고 인터넷으로 포트 포워딩하지 마세요.

```sh
bash scripts/run-web.sh --host 0.0.0.0 --allow-recordings-lan
```

다른 Pi 터미널에서 `hostname -I`로 주소를 확인하고, 다른 기기에서 `http://PI_IP:8000`으로 접속합니다. **다른 기기의 127.0.0.1은 Pi 주소가 아닙니다.**

## 3. 기존 실제 GPS 파일을 가져와 재생

개인 GPS 파일과 `data/recordings.json`은 GitHub에 없으므로 **pull만으로는 실제 경로가 나오지 않습니다.**

Pi에서 먼저 저장 폴더를 만듭니다.

```sh
mkdir -p ~/gps-input
chmod 700 ~/gps-input
```

Mac 터미널에서 원본 파일을 Pi로 복사합니다. 아래 사용자 이름과 주소를 바꾸세요. 실제 파일 전송은 이 명령을 실행할 때 이루어집니다.

```sh
scp '/Users/limhoeyeong/Desktop/gpsData/20260119_100709.txt' '/Users/limhoeyeong/Desktop/gpsData/20260119_223824.txt' PI_USER@PI_IP:~/gps-input/
```

Pi에서 웹 서버를 종료하고 변환 후 다시 실행합니다.

```sh
cd ~/gps-route-tracker
python3 import_gps.py ~/gps-input/20260119_100709.txt ~/gps-input/20260119_223824.txt
bash scripts/run-web.sh
```

LAN 직접 접속 방식을 쓸 때는 2단계의 LAN 옵션으로 실행하세요. 브라우저를 새로고침하면 두 파일을 선택할 수 있습니다. 변환 명령은 전달한 파일 목록으로 재생 목록을 교체합니다. 서버는 시작 시 목록을 읽으므로 변환 후 재시작이 필요합니다.

**정상:** 첫 파일 31,625개, 두 번째 21,465개의 좌표가 표시됩니다. 지도 배경과 Leaflet 로딩은 브라우저의 인터넷 연결이 필요합니다. GPS 원본 파일은 OpenStreetMap으로 업로드하지 않으며, 화면에 표시하는 지도 지역에 대한 요청만 전달됩니다.

## 4. C GPS 기록기도 실행하려면 (선택)

C 기록기는 별도 프로그램입니다. 실시간 좌표를 웹으로 보내는 기능은 아직 연결하지 않았습니다. 현재 흐름은 **C로 기록 → 기록기 종료 → NMEA 파일 변환 → 웹 서버 재시작 → 재생**입니다.

컴파일 도구가 없을 때:

```sh
sudo apt update
sudo apt install -y build-essential
```

WiringPi 헤더와 라이브러리가 필요합니다. [유지보수 중인 WiringPi 공식 저장소](https://github.com/WiringPi/WiringPi)의 설치 안내를 따라 **ARM64용**으로 설치하세요. 현재 사용 중인 OS의 패키지 제공 여부를 확인하지 않았으므로 오래된 WiringPi 설치 명령을 자동 실행하지 않습니다.

설치 후 Pi에서:

```sh
cd ~/gps-route-tracker
bash scripts/setup-pi.sh --with-gps
ls -l /dev/serial/by-id/
./referenceCode/gps-demo /dev/ttyACM0
```

실제 장치가 `/dev/ttyUSB0`이면 경로를 바꾸고, 가능하면 `/dev/serial/by-id/`의 고정 경로를 사용하세요. 기본 통신은 9600/8N1입니다. `Permission denied`면 장치 소유 그룹과 사용자 그룹을 확인하세요. 시리얼 장치 그룹이 `dialout`인 경우에만 다음을 실행하고 로그아웃 후 다시 로그인합니다.

```sh
ls -l /dev/ttyACM0
id
sudo usermod -aG dialout "$USER"
```

GPIO 접근 권한도 별도로 필요할 수 있습니다. 빌드 성공이 USB/GPIO 동작까지 보장하지는 않습니다. 같은 GPS를 gpsd 등 다른 프로세스와 동시에 읽지 마세요. 빨강 버튼은 실제 시스템 종료 요청을 하므로 자세한 버튼·권한 설명은 [C 데모 안내](../referenceCode/README.md)를 먼저 확인하세요.

기록을 마친 뒤 생성된 실제 파일 경로를 넣어 변환합니다.

```sh
python3 import_gps.py gps-logs/YYYYMMDD/실제파일명.nmea
bash scripts/run-web.sh
```

## 5. 오류 시 전달할 내용

저장소 루트에서:

```sh
bash scripts/check-pi.sh
```

OS/CPU, Python, Git 상태, USB 시리얼 장치, WiringPi, 8000 포트 서버 상태를 확인합니다. GPS 좌표나 원본 파일 내용을 출력하지 않습니다. 여기에 실패한 명령의 오류 전문과 필요하면 다음 로그를 함께 보내주세요.

```sh
tail -n 80 logs/server.log
```

- 웹 서버가 켜지지 않음: 시작 오류 확인. 포트 충돌이면 `bash scripts/run-web.sh --port 8001`로 실행하고 접속 주소도 바꿉니다.
- 지도 배경만 비어 있음: 브라우저의 인터넷 연결 확인.
- 가상 산책만 보임: 데이터 변환 여부와 서버 재시작 확인.
- Mac/휴대폰에서만 접속 실패: SSH 터널 또는 LAN 실행 옵션, 동일 네트워크 여부 확인.
- C 빌드 실패: 컴파일러 오류와 `gpio -v` 출력 전달.

자동 부팅 실행, 자동 배포, 실제 GPS와 웹의 실시간 연동은 이번 설정에 포함하지 않습니다.
