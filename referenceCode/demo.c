#define _POSIX_C_SOURCE 200809L
#include <wiringPi.h>
#include <errno.h>
#include <fcntl.h>
#include <poll.h>
#include <signal.h>
#include <stdbool.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/stat.h>
#include <sys/wait.h>
#include <termios.h>
#include <time.h>
#include <unistd.h>

#define BUFFER_SIZE 1024
#define BUTTON_PIN_0 0 /* GPIO17: shutdown */
#define BUTTON_PIN_2 2 /* GPIO27: resume */
#define BUTTON_PIN_3 3 /* GPIO22: pause */
#define DEBOUNCE_TIME 200U
#define RECORD_INTERVAL_MS UINT64_C(5000)

static volatile sig_atomic_t stopping = 0;
static void stop_handler(int signal_number) {
    (void)signal_number;
    stopping = 1;
}

typedef struct {
    char line[BUFFER_SIZE];
    size_t length;
    bool dropping;
    bool recorded[2]; /* Independent GGA/RMC cadence; preserve both sentence types. */
    uint64_t last_recorded_ms[2];
} NmeaParser;

static int hex_value(unsigned char c) {
    if (c >= '0' && c <= '9') return c - '0';
    if (c >= 'A' && c <= 'F') return c - 'A' + 10;
    if (c >= 'a' && c <= 'f') return c - 'a' + 10;
    return -1;
}

/* Log complete GGA/RMC sentences only. Checksum validity is NOT a GPS fix. */
static bool valid_sentence(const char *s, size_t n) {
    if (n < 10 || s[0] != '$' || s[1] < 'A' || s[1] > 'Z' ||
        s[2] < 'A' || s[2] > 'Z' || s[6] != ',' ||
        (memcmp(s + 3, "GGA", 3) && memcmp(s + 3, "RMC", 3)) ||
        s[n - 3] != '*') return false;
    unsigned char checksum = 0;
    for (size_t i = 1; i < n - 3; ++i) {
        unsigned char c = (unsigned char)s[i];
        if (c < 32 || c > 126 || c == '*' || c == '$') return false;
        checksum ^= c;
    }
    int a = hex_value((unsigned char)s[n - 2]);
    int b = hex_value((unsigned char)s[n - 1]);
    return a >= 0 && b >= 0 && checksum == (unsigned char)((a << 4) | b);
}

static int write_all(int fd, const char *data, size_t length) {
    while (length) {
        ssize_t n = write(fd, data, length);
        if (n < 0 && errno == EINTR) continue;
        if (n <= 0) { if (n == 0) errno = EIO; return -1; }
        data += n;
        length -= (size_t)n;
    }
    return 0;
}

static int consume_at(NmeaParser *parser, const char *data, size_t length, int output, uint64_t now_ms) {
    for (size_t i = 0; i < length; ++i) {
        unsigned char c = (unsigned char)data[i];
        if (c == '\n') {
            size_t n = parser->length;
            if (n && parser->line[n - 1] == '\r') --n;
            if (!parser->dropping && valid_sentence(parser->line, n)) {
                size_t kind = memcmp(parser->line + 3, "GGA", 3) == 0 ? 0 : 1;
                if (!parser->recorded[kind] ||
                    (now_ms >= parser->last_recorded_ms[kind] &&
                     now_ms - parser->last_recorded_ms[kind] >= RECORD_INTERVAL_MS)) {
                    parser->line[n++] = '\n';
                    if (write_all(output, parser->line, n) < 0) return -1;
                    parser->recorded[kind] = true;
                    parser->last_recorded_ms[kind] = now_ms;
                }
            }
            parser->length = 0;
            parser->dropping = false;
        } else if (!parser->dropping) {
            if (parser->length == sizeof(parser->line) - 1) {
                parser->dropping = true; /* Discard entire oversized line. */
            } else {
                parser->line[parser->length++] = (char)c;
            }
        }
    }
    return 0;
}

/* Resolve directories through descriptors; never follow a substituted symlink. */
static int private_directory(int parent, const char *name) {
    if (mkdirat(parent, name, 0700) < 0 && errno != EEXIST) return -1;
    int fd = openat(parent, name, O_RDONLY | O_DIRECTORY | O_NOFOLLOW | O_CLOEXEC);
    if (fd < 0) return -1;
    struct stat st;
    if (fstat(fd, &st) < 0) {
        int saved = errno; close(fd); errno = saved; return -1;
    }
    if (!S_ISDIR(st.st_mode) || st.st_uid != geteuid() || (st.st_mode & 0077)) {
        close(fd); errno = EACCES; return -1;
    }
    return fd;
}

static int create_log(void) {
    time_t now = time(NULL);
    struct tm local;
    char day[16], stamp[32], name[80];
    if (now == (time_t)-1 || !localtime_r(&now, &local) ||
        !strftime(day, sizeof(day), "%Y%m%d", &local) ||
        !strftime(stamp, sizeof(stamp), "%Y%m%d_%H%M%S", &local)) {
        errno = EINVAL; return -1;
    }
    int root = private_directory(AT_FDCWD, "gps-logs");
    if (root < 0) return -1;
    int dir = private_directory(root, day);
    int saved = errno;
    close(root);
    if (dir < 0) { errno = saved; return -1; }
    int fd = -1;
    for (unsigned int i = 0; i < 100; ++i) {
        int count = snprintf(name, sizeof(name), "%s_%ld_%u.nmea", stamp, (long)getpid(), i);
        if (count < 0 || (size_t)count >= sizeof(name)) { errno = ENAMETOOLONG; break; }
        fd = openat(dir, name, O_WRONLY | O_CREAT | O_EXCL | O_NOFOLLOW | O_CLOEXEC, 0600);
        if (fd >= 0 || errno != EEXIST) break;
    }
    saved = errno;
    close(dir);
    errno = saved;
    if (fd >= 0) printf("기록 파일: gps-logs/%s/%s\n", day, name);
    return fd;
}

static int set_com_config(int fd) {
    struct termios config;
    if (tcgetattr(fd, &config) < 0) return -1;
    config.c_iflag = IGNPAR;
    config.c_oflag = 0;
    config.c_lflag = 0;
    config.c_cflag = CS8 | CLOCAL | CREAD;
    config.c_cc[VMIN] = 0;
    config.c_cc[VTIME] = 0;
    if (cfsetispeed(&config, B9600) < 0 || cfsetospeed(&config, B9600) < 0 ||
        tcsetattr(fd, TCSANOW, &config) < 0 || tcflush(fd, TCIFLUSH) < 0) return -1;
    return 0;
}

static int shutdown_machine(void) {
    /* No shell, no PATH lookup, no interactive password prompt. */
    pid_t pid = fork();
    if (pid < 0) return -1;
    if (pid == 0) {
        char *const args[] = {"sudo", "-n", "/sbin/shutdown", "-h", "now", NULL};
        char *const environment[] = {"PATH=/usr/sbin:/usr/bin:/sbin:/bin", "LANG=C", NULL};
        execve("/usr/bin/sudo", args, environment);
        _exit(127);
    }
    int status;
    while (waitpid(pid, &status, 0) < 0) { if (errno != EINTR) return -1; }
    if (!WIFEXITED(status) || WEXITSTATUS(status) != 0) { errno = EPERM; return -1; }
    return 0;
}

int main(int argc, char **argv) {
    if (argc > 2) { fprintf(stderr, "사용법: %s [GPS 장치 경로]\n", argv[0]); return EXIT_FAILURE; }
    struct sigaction action = {0};
    action.sa_handler = stop_handler;
    sigemptyset(&action.sa_mask);
    if (sigaction(SIGINT, &action, NULL) < 0 || sigaction(SIGTERM, &action, NULL) < 0) {
        perror("sigaction"); return EXIT_FAILURE;
    }
    int serial = -1, output = -1, result = EXIT_FAILURE;
    bool recording = true, shutdown_requested = false;
    NmeaParser parser = {0};
    serial = open(argc == 2 ? argv[1] : "/dev/ttyACM0", O_RDWR | O_NOCTTY | O_NONBLOCK | O_CLOEXEC);
    if (serial < 0) { perror("GPS 장치 열기"); goto cleanup; }
    if (set_com_config(serial) < 0) { perror("GPS 9600 8N1 설정"); goto cleanup; }
    if (wiringPiSetup() == -1) { fprintf(stderr, "WiringPi 초기화 실패\n"); goto cleanup; }
    output = create_log();
    if (output < 0) { perror("안전한 로그 생성"); goto cleanup; }
    const int pins[] = {BUTTON_PIN_0, BUTTON_PIN_2, BUTTON_PIN_3};
    int stable[3], candidate[3];
    uint32_t changed[3];
    for (size_t i = 0; i < 3; ++i) {
        pinMode(pins[i], INPUT); pullUpDnControl(pins[i], PUD_UP);
        stable[i] = candidate[i] = digitalRead(pins[i]);
        changed[i] = (uint32_t)millis();
    }
    printf("저장 간격: 5초 (GGA/RMC 각각, 최초 문장은 즉시 저장)\n");
    result = EXIT_SUCCESS;
    while (!stopping) {
        uint32_t now = (uint32_t)millis();
        for (size_t i = 0; i < 3; ++i) {
            int state = digitalRead(pins[i]);
            if (state != candidate[i]) { candidate[i] = state; changed[i] = now; }
            if (state == stable[i] || (uint32_t)(now - changed[i]) < DEBOUNCE_TIME) continue;
            stable[i] = state;
            if (state != LOW) continue;
            if (i == 0) { shutdown_requested = true; stopping = 1; break; }
            /* Discard queued/partial data at both pause and resume boundaries. */
            parser.length = 0;
            parser.dropping = false; /* Keep the interval across pause/resume. */
            if (tcflush(serial, TCIFLUSH) < 0) { perror("GPS 입력 비우기"); result = EXIT_FAILURE; stopping = 1; break; }
            recording = i == 1;
            if (!recording && fsync(output) < 0) { perror("기록 동기화"); result = EXIT_FAILURE; stopping = 1; break; }
            printf("%s\n", recording ? "기록 재개" : "기록 일시정지");
        }
        if (stopping) break;
        struct pollfd event = {.fd = serial, .events = POLLIN};
        int ready = poll(&event, 1, 0);
        if (ready < 0 && errno == EINTR) continue;
        if (ready < 0 || (event.revents & (POLLERR | POLLHUP | POLLNVAL))) {
            fprintf(stderr, "GPS 연결 오류: 장치와 케이블을 확인하세요.\n"); result = EXIT_FAILURE; break;
        }
        if (event.revents & POLLIN) {
            char buffer[BUFFER_SIZE];
            ssize_t count = read(serial, buffer, sizeof(buffer));
            if (count > 0) {
                /* Drain serial input even while paused; do not save stale points. */
                if (recording) {
                    struct timespec now_time;
                    if (clock_gettime(CLOCK_MONOTONIC, &now_time) < 0) {
                        perror("기록 간격 시계"); result = EXIT_FAILURE; break;
                    }
                    uint64_t now_ms = (uint64_t)now_time.tv_sec * UINT64_C(1000) +
                                      (uint64_t)now_time.tv_nsec / UINT64_C(1000000);
                    if (consume_at(&parser, buffer, (size_t)count, output, now_ms) < 0) {
                        perror("GPS 로그 쓰기"); result = EXIT_FAILURE; break;
                    }
                }
            } else if (count < 0 && errno != EAGAIN && errno != EWOULDBLOCK && errno != EINTR) {
                perror("GPS 읽기"); result = EXIT_FAILURE; break;
            }
        }
        delay(10); /* Bounded CPU use, including pause and no-data states. */
    }
cleanup:
    if (output >= 0) {
        if (fsync(output) < 0) { perror("로그 동기화"); result = EXIT_FAILURE; }
        if (close(output) < 0) { perror("로그 닫기"); result = EXIT_FAILURE; }
    }
    if (serial >= 0 && close(serial) < 0) { perror("GPS 닫기"); result = EXIT_FAILURE; }
    if (shutdown_requested && result == EXIT_SUCCESS && shutdown_machine() < 0) {
        perror("종료 요청 실패: sudo 비대화형 권한과 종료 명령 경로 확인"); result = EXIT_FAILURE;
    }
    return result;
}
