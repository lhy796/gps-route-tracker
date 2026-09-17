#define main demo_main
#include "../referenceCode/demo.c"
#undef main
#include <assert.h>

static size_t sentence(char *out, size_t size, const char *body) {
    unsigned char sum = 0;
    for (const char *p = body; *p; ++p) sum ^= (unsigned char)*p;
    int n = snprintf(out, size, "$%s*%02X\r\n", body, sum);
    assert(n > 0 && (size_t)n < size);
    return (size_t)n;
}

/* Advance the clock for legacy parser tests without real waiting. */
static int consume(NmeaParser *parser, const char *data, size_t length, int output) {
    static uint64_t tick = 0;
    tick += RECORD_INTERVAL_MS;
    return consume_at(parser, data, length, output, tick);
}

static void test_interval(void) {
    char line[128], invalid[128];
    size_t n = sentence(line, sizeof(line), "GPRMC,123520,A,4807.038,N,01131.000,E,0,0,230394,,,A");
    FILE *file = tmpfile(); assert(file);
    int fd = fileno(file);
    NmeaParser parser = {0};
    assert(consume_at(&parser, line, n, fd, 0) == 0);
    assert(consume_at(&parser, line, n, fd, 4999) == 0);
    assert(lseek(fd, 0, SEEK_END) == (off_t)(n - 1));
    strcpy(invalid, line); invalid[1] = 'X';
    assert(consume_at(&parser, invalid, n, fd, 5000) == 0);
    assert(consume_at(&parser, line, n, fd, 5000) == 0);
    assert(consume_at(&parser, line, n, fd, 5000) == 0);
    assert(lseek(fd, 0, SEEK_END) == (off_t)(2 * (n - 1)));
    /* A partially received sentence is timed at completion. */
    assert(consume_at(&parser, line, 10, fd, 9999) == 0);
    assert(consume_at(&parser, line + 10, n - 10, fd, 10000) == 0);
    assert(lseek(fd, 0, SEEK_END) == (off_t)(3 * (n - 1)));
    /* GGA is not suppressed by a just-recorded RMC. */
    size_t g = sentence(line, sizeof(line), "GPGGA,123520,4807.038,N,01131.000,E,1,08,0.9,0,M,0,M,,");
    assert(consume_at(&parser, line, g, fd, 10000) == 0);
    assert(lseek(fd, 0, SEEK_END) == (off_t)(3 * (n - 1) + g - 1));
    fclose(file);
}

int main(void) {
    test_interval();
    char a[128], b[128], bad[128], data[4096];
    size_t an = sentence(a, sizeof(a), "GPGGA,123519,4807.038,N,01131.000,E,1,08,0.9,545.4,M,46.9,M,,");
    size_t bn = sentence(b, sizeof(b), "GNRMC,123520,A,4807.038,N,01131.000,E,0,0,230394,,,A");
    assert(valid_sentence(a, an - 2));
    /* Published standard GGA example checksum. */
    assert(strstr(a, "*47\r\n") != NULL);
    FILE *file = tmpfile(); assert(file);
    int fd = fileno(file);
    NmeaParser parser = {0};
    /* Every possible chunk boundary must produce exactly one complete line. */
    for (size_t split = 0; split <= an; ++split) {
        assert(consume(&parser, a, split, fd) == 0);
        assert(consume(&parser, a + split, an - split, fd) == 0);
    }
    off_t expected = (off_t)((an + 1) * (an - 1));
    assert(lseek(fd, 0, SEEK_END) == expected);
    memcpy(data, a, an); memcpy(data + an, b, bn);
    assert(consume(&parser, data, an + bn, fd) == 0);
    expected += (off_t)(an + bn - 2);
    assert(lseek(fd, 0, SEEK_END) == expected);
    strcpy(bad, a); bad[an - 3] = bad[an - 3] == '0' ? '1' : '0';
    assert(consume(&parser, bad, an, fd) == 0);
    size_t other = sentence(bad, sizeof(bad), "GPGSV,1,1,00");
    assert(consume(&parser, bad, other, fd) == 0);
    assert(lseek(fd, 0, SEEK_END) == expected);
    memset(data, 'X', sizeof(data)); data[sizeof(data) - 1] = '\n';
    assert(consume(&parser, data, sizeof(data), fd) == 0);
    assert(consume(&parser, b, bn, fd) == 0);
    expected += (off_t)(bn - 1);
    assert(lseek(fd, 0, SEEK_END) == expected);
    memcpy(bad, a, an); bad[10] = '\0';
    assert(consume(&parser, bad, an, fd) == 0);
    assert(lseek(fd, 0, SEEK_END) == expected);
    assert(consume(&parser, a, an, -1) == -1);
    assert(set_com_config(fd) == -1); /* Ordinary files aren't serial devices. */
    fclose(file);

    char temp[] = "/tmp/gps-demo-test-XXXXXX";
    assert(mkdtemp(temp));
    int cwd = open(".", O_RDONLY); assert(cwd >= 0);
    assert(chdir(temp) == 0);
    assert(symlink("/tmp", "gps-logs") == 0);
    assert(create_log() == -1); /* Must not follow an attacker-controlled directory. */
    assert(unlink("gps-logs") == 0);
    assert(mkdir("gps-logs", 0700) == 0);
    assert(chmod("gps-logs", 0777) == 0);
    assert(create_log() == -1); /* Shared writable directories rejected. */
    assert(chmod("gps-logs", 0700) == 0);
    int first = create_log(), second = create_log();
    assert(first >= 0 && second >= 0);
    struct stat s1, s2;
    assert(fstat(first, &s1) == 0 && fstat(second, &s2) == 0);
    assert(s1.st_ino != s2.st_ino);
    assert((s1.st_mode & 0777) == 0600);
    close(first); close(second);
    assert(fchdir(cwd) == 0); close(cwd);
    printf("PASS: chunking, checksums, talker IDs, overflow, malformed bytes, I/O errors, symlinks, permissions, unique files\nTest artifacts: %s\n", temp);
    return 0;
}
