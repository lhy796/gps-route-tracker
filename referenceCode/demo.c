#include <wiringPi.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <stdbool.h>
#include <sys/stat.h>   //stat 구조체
#include <fcntl.h>      //파일 생성
#include <time.h>       //시스템 시간 확인
#include <unistd.h>
#include <termios.h>


#define BUFFER_SIZE 1024    //GPS

#define BUTTON_PIN_0 0  // GPIO17 -> WiringPi 0
#define BUTTON_PIN_2 2  // GPIO27 -> WiringPi 2
#define BUTTON_PIN_3 3  // GPIO22 -> WiringPi 3
#define DEBOUNCE_TIME 200

volatile int paused = 0;

/*======GPS=======*/
void log_to_file(const char *sentence);
int set_com_config(int fd, int baudrate, int databits, char parity, int stopbits);
/*================*/

/*======FILE======*/
//bool file_check(char *file_name);
//void file_creat(char *file_name);
bool file_check();
void file_creat();
void file_name_mk();
char file_time_buf[64];
/*================*/

/*=====FOLDER======*/
//bool folder_exist_check(char *folder_name);
//void folder_creat(char *folder_name);
bool folder_exist_check();
void folder_creat();
void folder_mk();
char folder_time_buf[64];
/*=================*/

/*====공통사용======*/
void path_route();
char path_route_str[200];
/*================*/

void pauseProgram(void) {
    paused = 1;
    printf("프로그램 일시정지\n");
}

void resumeProgram(void) {
    paused = 0;
    printf("프로그램 재개\n");
}

int main(void)
{
    //=========GPS 코드===============//
    int fd;
    char buffer[BUFFER_SIZE];

    fd = open("/dev/ttyACM0", O_RDWR | O_NOCTTY | O_NONBLOCK);
    if(fd < 0) {
        perror("open serial port");
        return -1;
    }

    if(set_com_config(fd, 9600, 8, 'N', 1) < 0) {
        perror("set_com_config");
        return -1;
    }
    //===================================//

    bool flag= true;
    folder_mk();    //폴더생성
    file_name_mk(); //파일 생성

    if (wiringPiSetup() == -1) {
        printf("WiringPi 초기화 실패\n");
        return 1;
    }

    pinMode(BUTTON_PIN_0, INPUT);
    pinMode(BUTTON_PIN_2, INPUT);
    pinMode(BUTTON_PIN_3, INPUT);

    pullUpDnControl(BUTTON_PIN_0, PUD_UP);
    pullUpDnControl(BUTTON_PIN_2, PUD_UP);
    pullUpDnControl(BUTTON_PIN_3, PUD_UP);

    // 이전 상태
    int prev_0 = HIGH, prev_2 = HIGH, prev_3 = HIGH;

    // 마지막 눌린 시간
    unsigned long last_0 = 0;
    unsigned long last_2 = 0;
    unsigned long last_3 = 0;

    printf("버튼 상태 확인 시작\n");

    while (1) {

        unsigned long now = millis();

        int state_0 = digitalRead(BUTTON_PIN_0);
        int state_2 = digitalRead(BUTTON_PIN_2);
        int state_3 = digitalRead(BUTTON_PIN_3);

        /* 빨강 버튼(라즈베리파이 종료) */
        if (prev_0 == HIGH && state_0 == LOW) {
            if (now - last_0 > DEBOUNCE_TIME) {
                printf("빨강버튼 눌림\n");
                last_0 = now;
		system("sudo shutdown -h now");
                return 0;
            }
        }

        /* 초록 버튼(기록 재시작) */
        if (prev_2 == HIGH && state_2 == LOW) {
            if (now - last_2 > DEBOUNCE_TIME) {
                printf("초록버튼 눌림\n");
                last_2 = now;
                flag= true;
            }
        }

        /* 회색 버튼(기록 중지) */
        if (prev_3 == HIGH && state_3 == LOW) {
            if (now - last_3 > DEBOUNCE_TIME) {
                printf("회색버튼 눌림\n");
                last_3 = now;
                flag= false;
            }
        }

        // 이전 상태 저장
        prev_0 = state_0;
        prev_2 = state_2;
        prev_3 = state_3;


        //===========GPS==============//
        if(flag){
            int n = read(fd, buffer, sizeof(buffer)-1);
            if(n > 0) {
                buffer[n] = '\0';

                // GPGGA 문장 기록
                char *gga = strstr(buffer, "$GPGGA");
                if(gga) {
                    log_to_file(gga);
                }

                // GPRMC 문장 기록
                char *rmc = strstr(buffer, "$GPRMC");
                if(rmc) {
                    log_to_file(rmc);
                }

            } 
            else if(n == 0) {
                sleep(1); // GPS는 1Hz 업데이트 → 1초 대기
            } 
            else {
                perror("read error");
                break;
            }
        }
        //==========================//


        //delay(10); // 짧은 루프 (권장)
    }

    return 0;
}

int set_com_config(int fd, int baudrate, int databits, char parity, int stopbits) {
    struct termios newtio;
    memset(&newtio, 0, sizeof(newtio));

    cfsetispeed(&newtio, B9600);
    cfsetospeed(&newtio, B9600);

    newtio.c_cflag |= CLOCAL | CREAD;
    newtio.c_cflag &= ~CSIZE;

    switch(databits) {
        case 7: newtio.c_cflag |= CS7; break;
        case 8: newtio.c_cflag |= CS8; break;
        default: return -1;
    }

    switch(parity) {
        case 'N': newtio.c_cflag &= ~PARENB; break;
        case 'O': newtio.c_cflag |= (PARENB | PARODD); break;
        case 'E': newtio.c_cflag |= PARENB; newtio.c_cflag &= ~PARODD; break;
        default: return -1;
    }

    if(stopbits == 1) newtio.c_cflag &= ~CSTOPB;
    else if(stopbits == 2) newtio.c_cflag |= CSTOPB;

    newtio.c_iflag = IGNPAR;
    newtio.c_oflag = 0;
    newtio.c_lflag = 0;

    tcflush(fd, TCIFLUSH);
    tcsetattr(fd, TCSANOW, &newtio);

    return 0;
}

void log_to_file(const char *sentence) {
    printf("기록\n");
    FILE *fp = fopen(path_route_str, "a");  // append 모드
    if (fp == NULL) {
        perror("txt 열기 실패");
        return;
    }
    fprintf(fp, "%s\n", sentence);
    fclose(fp);
}


/*파일 존재 유무 확인*/
bool file_check(){
    struct stat buffer;
    return (stat(path_route_str, &buffer)==0);
}

/*파일 생성 create*/
void file_creat(){
    int fd= creat(path_route_str, 0666);    //0644 == rwx,r,r
    
    if(fd== -1){
        perror("file_create");
        return;
    }

    close(fd);
}

/*파일명 반환*/
void file_name_mk(){
    //땜빵용 로직 변경 필수 "./%Y%m%d/%Y%m%d_%H%M%S.txt"해당 경로 변경하면 될 듯
    folder_mk();
    //============================

    //char file_time_buf[64];
    time_t now = time(NULL);        // 현재 시간
    struct tm *t = localtime(&now); // 구조체로 변환
    //struct tm *t2 = localtime(&now); // 구조체로 변환

    // 시스템 시간을 문자열로 변환해서 file_time_buf 저장
    //strftime(file_time_buf, sizeof(file_time_buf), "./%Y%m%d", t2);
    strftime(file_time_buf, sizeof(file_time_buf), "%Y%m%d_%H%M%S.txt", t);
    path_route();

    // 파일 존재 여부 확인
    if (file_check()) {
        printf("이미 존재하는 파일: %s\n", file_time_buf);
    } else {
        printf("새 파일 이름: %s\n", file_time_buf);
        file_creat();
    }

    //file_check(char *file_time_buf);
}

void folder_mk(){
    //char folder_time_buf[64];
    time_t now = time(NULL);        // 현재 시간
    struct tm *t = localtime(&now); // 구조체로 변환

    strftime(folder_time_buf, sizeof(folder_time_buf), "./%Y%m%d", t);


    // 파일 존재 여부 확인
    if (folder_exist_check()) {
        printf("이미 존재하는 폴더: %s\n", folder_time_buf);
    } else {
        printf("새 폴더 이름: %s\n", folder_time_buf);
        folder_creat();
    }
}

bool folder_exist_check(){
    struct stat buffer;
    return (stat(folder_time_buf, &buffer)==0);
}

void folder_creat(){
    int fd= mkdir(folder_time_buf, 0755);    //0644 == rwx,r,r
    
    if(fd== -1){
        perror("folder_create");
        return;
    }
}

void path_route(){
    memset(path_route_str,0,200);
    snprintf(path_route_str, sizeof(path_route_str), "%s/%s", folder_time_buf, file_time_buf);
    printf("결과: %s\n", path_route_str);
}

