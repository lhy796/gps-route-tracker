#ifndef TEST_WIRING_PI_H
#define TEST_WIRING_PI_H
/* Test-only GPIO replacements. Never link these into the Pi executable. */
#define INPUT 0
#define PUD_UP 2
#define HIGH 1
#define LOW 0
static inline int wiringPiSetup(void) { return 0; }
static inline void pinMode(int pin, int mode) { (void)pin; (void)mode; }
static inline void pullUpDnControl(int pin, int mode) { (void)pin; (void)mode; }
static inline int digitalRead(int pin) { (void)pin; return HIGH; }
static inline unsigned int millis(void) { return 0; }
static inline void delay(unsigned int ms) { (void)ms; }
#endif
