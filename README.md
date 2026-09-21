# 산책 로그 — 현재 위치, 이동 기록, 추억

라즈베리파이 4와 Mac에서 실행하는 웹 앱입니다. GPS 기록 재생과 현재 기기 위치, 북마크, 촬영 위치별 사진을 제공합니다.

## Python 가상환경에서 실행

Mac과 Pi 모두 프로젝트 전용 `.venv`를 사용합니다. Python 패키지를 시스템에 설치하지 않습니다. 소스·GPS 파일·브라우저 저장소는 기존 위치에 유지되며, venv는 OS나 프로세스를 격리하지 않습니다. 현재 Python 의존성은 표준 라이브러리뿐입니다.

```sh
bash scripts/setup-env.sh
bash scripts/run-web.sh
# GPS 변환도 가상환경 Python으로 실행
.venv/bin/python import_gps.py /path/to/gps-input
# Python 테스트
.venv/bin/python -B -m unittest discover -s tests
```

`run-web.sh`는 `.venv`가 없으면 중단하며 시스템 Python으로 대체 실행하지 않습니다. 직접 명령을 입력할 때는 `source .venv/bin/activate` 후 `python`을 사용하고, 종료 시 `deactivate`합니다. 활성화 없이 위 스크립트를 실행해도 됩니다. `.venv`는 Git에서 제외하며 다른 Mac/Pi로 복사하지 말고 각 장치에서 다시 생성하세요. Debian에서 venv 생성에 실패하면 `sudo apt install python3-venv`로 OS 제공 패키지를 설치한 뒤 재시도합니다.

정상 확인: ` .venv/bin/python -c 'import sys; print(sys.executable); print(sys.prefix != sys.base_prefix)' ` 결과 경로가 이 프로젝트의 `.venv/bin/python`이고 마지막 줄은 `True`입니다. 오류 시 이 출력, 실행 명령, 터미널 오류와 `logs/server.log`를 확인하세요.

## Pi에서 수집, Jetson Nano에서 웹 서버 실행

Raspberry Pi의 C 기록기가 GPS를 파일로 저장하고, Jetson Nano B01(Ubuntu 18.04.6, Python 3.6.9)이 SSH로 파일을 받아 웹 서버에서 제공합니다. 환경 생성, 동기화·서버 실행·검증 방법은 [Jetson 서버 안내](docs/jetson-server.md)를 따르세요. 현재 위치는 웹을 여는 기기의 위치입니다.

## 라즈베리파이 빠른 실행

사용자 장비: Debian 13.3 (trixie) / aarch64 / Python 3.13.5.

```sh
cd ~/gps-route-tracker
git pull --ff-only
bash scripts/setup-pi.sh
bash scripts/run-web.sh
```

Pi 자체 브라우저에서 `http://127.0.0.1:8000`을 엽니다. **다른 컴퓨터에서 보기, 실제 GPS 파일 복사, C 기록기 빌드**는 [라즈베리파이 설정 안내](docs/raspberry-pi.md)를 참고하세요. 개인 GPS 파일은 저장소에 없으므로 pull 후 **이동 기록** 페이지에서 가상 산책을 볼 수 있습니다.

## 화면과 사용 방법

| 페이지 | 주소 | 기능 |
|---|---|---|
| 현재 위치 | `/` | 현재 기기의 위치, 북마크, 선택한 사진의 촬영 위치. 이동 경로는 표시하지 않음 |
| 이동 기록 | `/history.html` | 기존 GPS 기록 선택, 재생, 배속, 진행률, 진단 다운로드 |
| 추억 | `/memories.html` | 사진 선택, 촬영 위치 마크, 장소별 하단 사진 목록, 사진 확대 |
| 설정 | `/settings.html` | 이미지 마크와 북마크 표시를 각각 켜거나 끄기 |

### 이동 경로 종료 조건

현재 **재생 경과 시간이 경로의 전체 재생 시간 이상**이면 완료됩니다(`elapsed >= duration`). 실제 기록은 마지막 유효 좌표까지 재생하면 끝나며, 가상 경로는 정해진 전체 거리를 이동하면 끝납니다. 정지 시간이나 목적지 도착을 감지하는 자동 종료는 없습니다. 10초 넘는 수신 공백과 비정상 점프는 선을 나누는 조건입니다. 재생 완료는 C 기록기를 종료하지 않습니다. C 기록기는 터미널에서 `Ctrl+C`로 종료하세요.

### 내 위치, 북마크와 사진

1. **현재 위치 → 내 위치**를 눌러 위치 사용을 허용합니다. Mac에서 열면 Mac의 위치, 휴대폰에서 열면 휴대폰의 위치입니다. Pi에 연결된 GPS 위치가 아닙니다. 권한 전에는 위치를 추정해서 표시하지 않습니다.
2. 지도의 장소를 누르고 이름을 저장하면 북마크가 생깁니다.
3. **추억 → 사진 선택**에서 여러 사진을 고릅니다. 웹에서는 보관함 전체 접근 대신 사용자가 선택한 파일만 읽습니다.
4. 촬영 위치(EXIF GPS)가 있는 사진은 지도에 마크가 생깁니다. 마크를 누르면 하단 목록이, 사진을 누르면 큰 이미지가 열립니다. **이 지역 사진**은 현재 지도 범위의 사진을 표시합니다.
5. 위치 정보가 없는 사진은 **모든 사진 보기**에만 나옵니다. 위치는 임의로 만들지 않습니다. JPEG를 권장하며 PNG/WebP 등은 위치 메타데이터를 읽지 못할 수 있습니다. HEIC는 브라우저의 디코딩 지원에 따라 실패할 수 있습니다. 파일당 최대 25MB, 동일 파일은 중복 저장하지 않습니다.
6. **설정**의 표시 스위치는 현재 위치와 추억 지도에 함께 적용됩니다. 표시를 꺼도 데이터는 보존됩니다.

현재 위치와 사진 가져오기는 **HTTPS 또는 localhost**에서 사용하세요. Pi 서버를 Mac에서 사용할 때는 기존 SSH 터널의 `http://127.0.0.1:8001`로 접속합니다. 사진은 IndexedDB, 북마크·설정은 localStorage에 저장하며 서버에 사진을 전송하지 않습니다. 브라우저·기기·주소·포트가 다르면 별도 저장소입니다. 브라우저 데이터 삭제 시 사라지므로 원본 사진은 보관하세요. 지도 타일 요청은 해당 지역을 OpenStreetMap에 전달합니다.

### 업데이트 및 확인

```sh
git pull --ff-only
bash scripts/setup-env.sh
# 실행 중인 웹 서버 터미널에서 Ctrl+C 후
bash scripts/run-web.sh
```

브라우저를 새로고침한 뒤 네 메뉴 이동, 북마크 저장 후 새로고침, 사진 마크 클릭, 설정 OFF 후 마크 숨김을 확인하세요. 오류 시 실행한 명령·접속 주소·화면 오류와 서버의 `logs/server.log`를 수집하세요. 이동 기록 문제는 해당 페이지의 **진단 로그 다운로드**도 사용하고, 사진 문제는 파일 형식·용량·촬영 위치 포함 여부를 함께 확인하세요. 사진 원본을 로그로 제출할 필요는 없습니다.

## 새 GPS 기록 자동 반영

웹 서버와 C 기록기를 같은 저장소 루트에서 실행하면 `gps-logs/날짜/*.nmea`를 자동으로 읽습니다. 기록 후 **변환 명령이나 서버 재시작 없이** **이동 기록** 페이지 상단 목록에서 새 파일을 선택하세요. 서버와 웹은 각각 5초 간격으로 확인합니다(파일 변환 시간 별도). 유효 좌표가 최소 2개 필요합니다. 선택한 파일에 기록이 추가되면 재생 상태를 유지하며 경로를 갱신합니다. [상세 사용법](docs/raspberry-pi.md#서버를-켜둔-채-새-기록-자동-반영).

## GPS 텍스트 파일 일괄 변환

Python 3.6 이상만 있으면 되고 추가 패키지는 필요 없습니다. `import_gps.py` 파일 하나만 다른 폴더로 복사해서 사용해도 됩니다. 원본은 수정하지 않습니다.

```sh
# 지정한 폴더의 .txt / .nmea / .log 변환
.venv/bin/python import_gps.py ~/gps-input

# 하위 폴더까지 모두 변환
.venv/bin/python import_gps.py ~/gps-input --recursive

# Mac에서 변환한 뒤 Pi로 옮길 JSON 생성
.venv/bin/python import_gps.py '/Users/limhoeyeong/Desktop/gpsData' -r -o ~/Desktop/recordings.json

# 여러 파일·폴더를 한 번에 지정
.venv/bin/python import_gps.py ~/gps-input ~/other-gps/file.txt -r
```

- 결과: 기본 `data/recordings.json`에 파일별 기록을 묶어서 저장합니다. `-o`로 원하는 경로를 지정할 수 있습니다.
- 폴더 검색은 `.txt`, `.nmea`, `.log` 확장자를 대소문자 구분 없이 인식합니다. 개별 파일은 확장자와 관계없이 지정할 수 있습니다.
- 같은 입력 파일을 여러 번 지정해도 한 번만 처리하며, 하위 폴더의 같은 이름 파일은 경로로 구분합니다.
- 체크섬과 위치 상태가 정상인 GP/GN RMC를 변환합니다. 유효 위치가 2개 미만이거나 읽기에 실패한 파일은 건너뛰고 오류를 출력합니다. GGA만 들어 있는 파일은 이 변환기의 대상이 아닙니다.
- 기존 결과에 누적하지 않고 **이번에 지정한 파일 목록으로 교체**합니다. 기존 출력이 있으면 같은 폴더에 `recordings.json.backup-*.bak` 형태로 백업합니다.
- 모든 파일이 실패하면 기존 결과를 보존합니다. 일부만 성공하면 성공한 파일만 저장하고 종료 코드 2를 반환합니다. 전체 성공은 0, 전체 실패/저장 실패는 1입니다.
- 임시 파일 작성이 끝난 뒤 결과를 교체하므로 실행 중인 웹 서버가 작성 중인 JSON을 읽지 않습니다. 결과 파일과 백업은 소유자만 읽고 쓸 수 있도록 생성합니다.
- Pi에 가져갈 때는 결과를 `~/gps-route-tracker/data/recordings.json`으로 복사하세요. 최신 서버는 자동으로 갱신합니다. 원본 또는 결과를 GitHub에 올릴 필요는 없습니다.

## 로컬 GPS 파일 재생 데모

현재 앱은 가상 산책과 실제 NMEA 기록 재생을 모두 지원합니다. 아래 이전 1단계 설명은 가상 모드 기준입니다.

```sh
.venv/bin/python import_gps.py /path/to/first.txt /path/to/second.txt
bash scripts/run-web.sh
```

이번 버전으로 처음 업데이트할 때만 서버를 재시작하고 브라우저를 새로고침하세요. 이후 기록 변경은 자동 반영됩니다. `http://127.0.0.1:8000/history.html` 상단에서 파일을 선택합니다. 실제 기록은 기본 300배속이며 슬라이더로 원하는 시점에 이동할 수 있습니다. 화면 시각은 한국시간입니다.

- RMC의 유효 상태, 체크섬, 좌표 범위, 날짜를 검사하고 같은 초의 중복을 제거합니다.
- 10초 초과 수신 공백과 구간 평균 속도 70m/s 초과 점프는 경로를 나눕니다. 이것은 이상치 분리용 기준이지 실제 이동 수단을 판단하는 기준이 아닙니다.
- 구간 사이 공백은 재생상 1초로 압축하고, 해당 구간을 선으로 연결하거나 거리에 더하지 않습니다. 화면 누적 시간은 이 압축된 재생 시간이며 기록 시각과 다릅니다.
- 이동 거리는 GPS 좌표 간 거리 합산으로, 정지 중 흔들림 등의 영향을 받을 수 있습니다.
- 실제 기록과 가상 모드 모두 OpenStreetMap 배경 지도를 표시합니다. 지도와 Leaflet 라이브러리 로딩에는 인터넷이 필요합니다. 표시 지역의 타일 요청은 OpenStreetMap으로 전달되며, GPS 원본 파일 자체는 업로드하지 않습니다.
- 변환 결과 `data/recordings.json`은 Git에서 제외되고 원본은 수정하지 않습니다. 기록이 있을 때는 기본적으로 로컬 주소만 허용하며, LAN 공유는 `--allow-recordings-lan`을 명시해야 합니다. 진단 다운로드에는 좌표를 넣지 않습니다.
- C 기록기가 저장한 NMEA 파일을 자동으로 읽습니다. 현재 위치 페이지는 브라우저 기기의 위치를 사용하며 Pi GPS의 실시간 위치 API와는 별개입니다.

## 이동 기록 페이지 기능

- 서울숲 주변의 **가상 좌표**를 따라 움직이는 현재 위치 표시
- 예정 경로와 이동한 경로, 위도·경도, 누적 거리, 가상 시간, 진행률
- 자동 시작(20배속), 일시정지/재생, 처음부터, 1·5·20·60배속
- 전체 경로 보기, 위치 따라가기(지도를 직접 끌면 해제)
- 오류 안내, 브라우저 진단 JSON 다운로드, 서버 파일 로그

실제 산책로를 조사한 경로가 아닙니다. 이동 기록 페이지는 브라우저 위치 권한을 요청하지 않습니다. 이 단계의 경로 상태는 메모리에만 있으며 새로고침하면 초기화됩니다. 백그라운드 탭에서는 재생을 멈춥니다. 재생 배속은 가상 시간의 흐름을 바꾸고 보행 속도 자체는 1.4 m/s로 유지합니다.

## 프로젝트 구상도

### 이동 기록 재생 구조

Python 서버가 웹 파일, 변환된 GPS 기록과 예시 좌표를 제공하고, **브라우저가 재생 위치와 거리를 계산**합니다. 서버는 `gps-logs`의 NMEA와 `data/recordings.json` 변경을 확인합니다.

```mermaid
flowchart LR
    subgraph Host["Mac 또는 Raspberry Pi 4"]
        Server["Python 서버 · server.py"]
        Route["가상 경로 좌표 · /api/route"]
        Assets["HTML / CSS / JavaScript"]
        Health["상태 확인 · /api/health"]
        Server --> Route
        Server --> Assets
        Server --> Health
    end
    subgraph Client["컴퓨터 또는 휴대폰 브라우저"]
        Simulation["simulation.mjs · 위치와 거리 계산"]
        View["app.js + Leaflet · 지도와 재생 조작"]
        Diagnostics["진단 JSON 다운로드"]
        Simulation --> View
        View --> Diagnostics
    end
    Assets --> View
    Route --> Simulation
    CDN["unpkg.com · Leaflet 라이브러리"] --> View
    OSM["OpenStreetMap · 지도 배경"] --> View
```

브라우저 탭마다 재생 상태가 독립적이며, 새로고침하면 초기화됩니다. 서버 접근 기록은 `logs/server.log`, 화면의 재생·오류 기록은 다운로드한 진단 JSON에서 확인합니다.

### 다음 단계 — 실제 이동 경로 기록기 구상

아래는 **향후 확장할 구조**입니다. 현재는 C 기록기 → NMEA 파일 → 서버 자동 반영 방식이며, 별도 실시간 위치 API와 SQLite 저장은 향후 계획입니다.

```mermaid
flowchart LR
    GPS["USB GPS"] -->|"위치 데이터"| Reader
    subgraph Pi["Raspberry Pi 4 · 8GB"]
        Reader["GPS 수신 모듈"] --> Validate["수신 상태와 좌표 검증"]
        Validate --> API["현재 위치 API"]
        Validate --> DB[("SQLite · 시각과 경로 저장")]
        DB --> History["날짜별 경로 조회 API"]
    end
    API --> Browser["웹 지도 · 현재 위치와 기록 조회"]
    History --> Browser
    Camera["선택 확장: Jetson Nano + 카메라"] -.->|"사진과 촬영 시각"| DB
```

| 단계 | 목표 | 완료 기준 | 현재 상태 |
|---|---|---|---|
| 1 | 가상 GPS 지도 | 이동·일시정지·초기화·완료 표시 | Mac에서 확인 완료 |
| 2 | 라즈베리파이에서 웹 실행 | 같은 네트워크의 다른 기기에서 지도 접속 | 실기 확인 예정 |
| 3 | USB GPS 수신 | 실제 좌표 표시, 미수신·연결 끊김 구분 | 예정 |
| 4 | 이동 기록 저장 | 재시작 후에도 날짜별 경로 조회 | 예정 |
| 5 | 사진과 위치 연결 | 지도에서 촬영 위치와 사진 조회 | 선택 확장 |

## CI/CD 구상

**CI(지속적 통합)**는 코드를 올릴 때 자동으로 검사하는 과정이고, **CD(지속적 전달·배포)**는 검증한 코드를 실행 장치에 반영하는 과정입니다.

**현재는 GitHub 코드 저장과 로컬 검증만 구성되어 있습니다.** GitHub Actions 워크플로, 자동 배포, 라즈베리파이 서비스 등록은 아직 없습니다. 아래 흐름은 앞으로 적용할 계획이며, 저장소에 푸시하는 것만으로 라즈베리파이가 업데이트되지는 않습니다.

```mermaid
flowchart TD
    Edit["로컬에서 기능 수정"] --> Push["작업 브랜치에 커밋과 푸시"]
    Push --> PR["Pull Request 생성"]
    PR --> CI["예정: GitHub Actions에서 자동 검사"]
    CI --> Python["Python 문법 검사"]
    CI --> Node["가상 GPS 계산 테스트"]
    CI --> HTTP["서버 시작과 API 응답 검사"]
    Python --> Result{"모든 검사 통과?"}
    Node --> Result
    HTTP --> Result
    Result -->|"실패"| Fix["실패 로그 확인 후 수정"]
    Fix --> Push
    Result -->|"통과"| Review["변경 내용 확인 후 main 병합"]
    Review --> Deploy["초기 운영: Pi에서 수동 업데이트"]
    Deploy --> Check["서버 재시작 후 health와 지도 확인"]
    Check -->|"정상"| Done["업데이트 완료"]
    Check -->|"오류"| Rollback["이전 정상 버전으로 복구"]
```

### CI에서 확인할 항목

| 검사 | 실행 방법 | 검증 범위 |
|---|---|---|
| Python 문법 | `python3 -m py_compile server.py` | 서버 코드의 문법 오류 |
| 가상 GPS 계산 | `node --test tests/simulation.test.mjs` | 거리 계산, 구간 이동, 완료, 초기화, 잘못된 입력 |
| 서버 응답 | 서버 실행 후 `/api/health`, `/api/route` 요청 | HTTP 200, 상태 값과 좌표 형식 — 자동 검사 추가 예정 |
| 지도 화면 | 브라우저에서 재생·일시정지·초기화 확인 | 현재는 수동 확인, 이후 브라우저 자동 검사 검토 |

Node.js는 계산 테스트에만 필요하고, 앱 서버는 Python으로 실행합니다. CI가 통과해도 USB GPS 수신과 Pi에서의 동작은 실제 장비에서 별도로 확인해야 합니다.

### CD 초기 운영 — 라즈베리파이에서 수동 업데이트

먼저 Pi에 이 비공개 저장소를 읽을 수 있는 GitHub 인증을 설정하고, 기존 파일 복사 폴더가 아닌 **Git으로 복제한 폴더**를 준비해야 합니다. SSH 인증을 설정한 Pi에서 최초 한 번 실행합니다.

```sh
cd ~
git clone git@github.com:lhy796/gps-route-tracker.git
cd gps-route-tracker
```

`~/gps-route-tracker`가 이미 있다면 덮어쓰지 말고 기존 폴더가 이 저장소의 복제본인지 확인하거나 다른 이름으로 복제하세요. 다음 명령은 변경 사항이 없는 `main` 브랜치의 복제본에서 실행하는 수동 배포 절차입니다.

1. 실행 중인 서버를 `Ctrl+C`로 종료합니다.
2. 현재 커밋을 기록한 뒤 코드를 업데이트합니다.

   ```sh
   cd ~/gps-route-tracker
   git status --short
   git switch main
   git rev-parse HEAD
   git pull --ff-only origin main
   python3 -m py_compile server.py
   bash scripts/run-web.sh --host 0.0.0.0
   ```

   `git status --short`에 변경 파일이 나오면 먼저 보관하거나 커밋하세요. 업데이트나 검사가 실패하면 다음 명령으로 넘어가지 말고 오류를 해결합니다.

3. 다른 터미널에서 확인하고, 브라우저에서도 지도 동작을 점검합니다.

   ```sh
   curl -i http://127.0.0.1:8000/api/health
   tail -n 80 logs/server.log
   ```

4. 새 버전에 문제가 있으면 서버를 종료하고, 기록해 둔 이전 커밋으로 임시 복구합니다. 아래 `PREVIOUS_COMMIT`을 실제 커밋 해시로 바꾸세요.

   ```sh
   git switch --detach PREVIOUS_COMMIT
   bash scripts/run-web.sh --host 0.0.0.0
   ```

   수정된 버전을 받을 때는 서버 종료 후 `git switch main`과 업데이트 절차를 다시 실행합니다. 이 복구 절차는 현재 코드에 대한 것이며, 향후 DB 구조를 변경할 때는 데이터 백업과 복구 계획도 필요합니다.

### 자동 배포 확장 조건

Pi의 수동 실행과 GPS 수신이 안정화된 다음, 서비스 자동 시작·재시작과 CI 통과 버전 배포를 구성합니다. 그때 Pi에 접근할 네트워크 경로, 배포 인증, 배포 후 상태 확인, 실패 시 복구 절차를 함께 설정합니다. 배포 인증 정보는 저장소 코드에 넣지 않습니다.

## 1. 준비 확인

Python 3.6 이상과 최신 브라우저가 필요합니다. 별도 pip/npm 설치는 없습니다. 브라우저가 Leaflet과 지도 배경을 내려받으므로 인터넷 연결이 필요합니다.

### 실행 명령 — 현재 Mac

```sh
cd '/Users/limhoeyeong/Documents/ChatGPT/개인 프로젝트/gps-route-tracker'
python3 --version
```

**정상:** `Python 3.6` 이상 버전이 표시됩니다.

**오류 시 수집:** 실행한 명령과 터미널의 오류 전문. `python3`가 없으면 Python 설치가 먼저 필요합니다.

## 2. 서버 실행

위 폴더에서 실행합니다.

```sh
bash scripts/run-web.sh
```

**정상:** `GPS demo: http://127.0.0.1:8000 · mode=simulation` 로그가 나타나고 터미널이 실행 상태로 남습니다. 브라우저에서 <http://127.0.0.1:8000>을 엽니다. 종료는 터미널에서 `Ctrl+C`입니다.

**오류 시 수집:** `logs/server.log` 마지막 80줄을 가져옵니다.

```sh
tail -n 80 logs/server.log
```

포트 충돌(`Address already in use`)이라면 다른 포트로 실행하고 주소도 바꿉니다.

```sh
bash scripts/run-web.sh --port 8001
```

접속 주소: <http://127.0.0.1:8001>

## 3. 지도 동작 확인

**실행:** 2단계 서버를 계속 켜 두고 브라우저에서 확인합니다.

1. `가상 GPS 모드`, 서울숲 주변 지도, 점선 경로가 보입니다.
2. 파란 위치 표시가 움직이며 초록 경로와 이동 거리가 늘어납니다.
3. `일시정지`를 누르고 3초 기다립니다. 시간·거리·좌표가 변하지 않아야 합니다.
4. `재생`을 누르면 이어서 움직입니다.
5. `60배`를 고르면 더 빨라집니다. 시간이 끝나면 `산책 완료`, 진행률 `100%`가 됩니다.
6. `처음부터`를 누르면 `0 m`, `00:00`, `0%`, `일시정지`로 돌아갑니다. `재생`을 눌러 시작합니다.
7. 지도를 끌면 따라가기가 해제됩니다. `전체 경로 보기`로 전체를 다시 표시할 수 있습니다.
8. 창을 좁히면 지도 아래로 정보 패널이 내려갑니다.

**오류 시 수집:** 화면 아래 `진단 로그 다운로드`를 눌러 JSON을 저장합니다. `logs/server.log`와 함께 전달해 주세요. 초기 지도 로딩이 실패해도 진단 버튼은 사용할 수 있습니다.

추가로 API 상태를 확인하려면 **다른 터미널**에서 실행합니다. 포트를 변경했다면 아래 주소도 변경합니다.

```sh
curl -i http://127.0.0.1:8000/api/health
curl -i http://127.0.0.1:8000/api/route
```

**정상:** 두 요청 모두 HTTP `200`. health는 `status: ok`, `mode: simulation`, route는 좌표 배열을 반환합니다.

| 증상 | 확인할 부분 | 가져올 로그 |
|---|---|---|
| 사이트에 연결할 수 없음 | 서버 터미널이 살아 있는지, 주소와 포트가 맞는지 | 시작 오류 전문, health 명령 출력 |
| 지도 라이브러리 오류 | `unpkg.com` 접속, 인터넷 연결 | 진단 JSON, 브라우저 Console 오류 |
| 경로는 보이는데 배경이 비어 있음 | `tile.openstreetmap.org` 접속 | 진단 JSON의 tileFailures, Network 실패 요청 |
| 위치가 멈춤 | 일시정지·산책 완료 여부, 탭이 화면에 보이는지 | 진단 JSON |
| 경로 API 오류 | health 및 route 요청 결과 | curl 출력, server.log |

브라우저 개발자 도구는 Chrome 기준 Mac `⌥⌘I`, Linux/Windows `Ctrl+Shift+I`입니다. **Console**의 빨간 오류와 **Network**에서 실패한 요청의 주소·상태 코드를 복사하면 됩니다.

## 4. 라즈베리파이에서 실행

먼저 `gps-route-tracker` 폴더 전체를 라즈베리파이의 홈 폴더로 복사합니다. USB 저장장치나 기존 SSH 연결을 사용하면 됩니다. 아래 명령은 복사 후 **라즈베리파이 터미널에서** 실행합니다.

```sh
cd ~/gps-route-tracker
python3 --version
bash scripts/run-web.sh --host 0.0.0.0
```

`--host 0.0.0.0`은 같은 네트워크의 다른 기기에서도 접속하도록 합니다. 주소창에 `0.0.0.0`을 입력하는 것은 아닙니다. 가정 내 신뢰하는 네트워크에서 쓰는 개발 서버입니다.

다른 라즈베리파이 터미널에서 주소를 확인합니다.

```sh
hostname -I
```

**정상:** 같은 Wi-Fi의 컴퓨터/휴대폰에서 `http://라즈베리파이의-IP:8000`으로 접속하면 같은 웹 앱이 열립니다. 예를 들어 IP가 `192.168.0.25`라면 `http://192.168.0.25:8000`입니다. 탭마다 독립적인 시뮬레이션입니다.

**오류 시 수집:** Pi의 `logs/server.log`, `hostname -I` 출력, 접속한 주소, Pi 자체에서 실행한 다음 결과를 전달합니다.

```sh
curl -i http://127.0.0.1:8000/api/health
```

Pi 자체에서는 정상인데 외부 기기만 실패하면 같은 네트워크인지, 게스트 Wi-Fi 기기 격리나 방화벽이 있는지 확인합니다.

## 파일 구성과 다음 단계

```text
server.py                 로컬 웹 서버, /api/health, /api/route
public/index.html         한국어 지도 화면
public/style.css          데스크톱·모바일 스타일
public/app.js             지도와 재생 조작, 진단 로그
public/simulation.mjs     거리 계산과 가상 좌표 이동
tests/simulation.test.mjs 시뮬레이션 핵심 계산 테스트(개발자용)
logs/server.log           실행 시 자동 생성되는 서버 로그
```

로그 파일은 약 1MB마다 교체하며 이전 파일 2개까지 보관합니다. 서버는 `public`의 앱 파일과 두 API만 제공합니다.

**다음 단계 완료 조건:** 이 화면을 라즈베리파이에서 열고 재생/일시정지/초기화가 동작하는 것을 확인한 뒤 USB GPS 입력을 추가합니다. 현재는 실제 GPS 읽기, DB 저장, 날짜별 기록 조회를 구현하지 않았습니다.

지도 구현 참고: [Leaflet 공식 시작 안내](https://leafletjs.com/examples/quick-start/), [OpenStreetMap 타일 사용 정책](https://operations.osmfoundation.org/policies/tiles/). Leaflet 1.9.4를 고정하고 무결성 검증을 사용합니다. 지도 저작자 표기를 유지하며 타일 일괄 다운로드는 하지 않습니다.

### 개발자용 계산 검증(선택)

앱 실행에는 Node.js가 필요 없습니다. Node.js가 설치된 개발 환경에서만 다음 테스트를 실행할 수 있습니다.

```sh
node --test tests/simulation.test.mjs
```

### 이번 구현에서 확인한 범위

- Mac 로컬 서버의 health API 정상 응답
- 실제 브라우저에서 지도 배경 로딩, 이동, 일시정지 상태 유지, 초기화, 60배속 재생 확인
- 좁은 화면에서 정보 패널이 지도 아래로 배치되는 것 확인
- 거리 계산·구간 이동·완료·초기화·잘못된 입력 테스트 4개 통과
- 라즈베리파이 실기 실행과 USB GPS 입력은 아직 검증하지 않음
