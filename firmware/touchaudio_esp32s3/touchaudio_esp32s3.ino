#include <Arduino.h>
#include <cstdio>
#include <cstring>

// Connect this GPIO to IN on the powered vibration module.
constexpr uint8_t MOTOR_PIN = 5;
constexpr uint32_t PWM_FREQUENCY = 240;
constexpr uint32_t DOUBLE_GAP_MS = 40;
constexpr uint32_t MAX_PULSE_MS = 1000;

enum class Pattern { Click, Buzz, Ramp, Double };

char command[64];
size_t commandLength = 0;
bool commandOverflow = false;
bool pwmReady = false;
uint32_t pulseStarted = 0;
uint32_t pulseDuration = 0;
unsigned pulseDuty = 0;
unsigned motorDuty = 0;
Pattern activePattern = Pattern::Click;

void setMotorDuty(unsigned duty) {
  if (duty == motorDuty) return;
  ledcWrite(MOTOR_PIN, duty);
  motorDuty = duty;
}

void updateMotor() {
  if (pulseDuration == 0) return;

  const uint32_t elapsed = millis() - pulseStarted;
  const uint32_t total = pulseDuration
      + (activePattern == Pattern::Double ? DOUBLE_GAP_MS : 0);
  if (elapsed >= total) {
    setMotorDuty(0);
    pulseDuration = 0;
    return;
  }

  unsigned duty = pulseDuty;
  if (activePattern == Pattern::Double) {
    const uint32_t gapStart = pulseDuration / 2;
    if (elapsed >= gapStart && elapsed < gapStart + DOUBLE_GAP_MS) duty = 0;
  } else if (activePattern == Pattern::Ramp) {
    const unsigned startDuty = pulseDuty / 3;
    duty = startDuty + (pulseDuty - startDuty) * (elapsed + 1) / pulseDuration;
  }
  setMotorDuty(duty);
}

void handleCommand(const char* line) {
  if (strcmp(line, "PING") == 0 || strcmp(line, "STATUS") == 0) {
    if (pwmReady) Serial.printf("READY TOUCHAUDIO_ESP32S3 GPIO:%u\n", static_cast<unsigned>(MOTOR_PIN));
    else Serial.println("ERR PWM_INIT");
    return;
  }
  if (!pwmReady) {
    Serial.println("ERR PWM_INIT");
    return;
  }

  unsigned duty = 0;
  unsigned duration = 0;
  char pattern[7];
  int consumed = 0;
  if (sscanf(line, "PWM:%3u;DUR:%4u;PAT:%6[A-Z]%n", &duty, &duration, pattern, &consumed) != 3
      || consumed == 0 || line[consumed] != '\0' || duty > 255
      || duration == 0 || duration > MAX_PULSE_MS) {
    Serial.println("ERR INVALID_COMMAND");
    return;
  }

  Pattern nextPattern;
  if (strcmp(pattern, "CLICK") == 0) nextPattern = Pattern::Click;
  else if (strcmp(pattern, "BUZZ") == 0) nextPattern = Pattern::Buzz;
  else if (strcmp(pattern, "RAMP") == 0) nextPattern = Pattern::Ramp;
  else if (strcmp(pattern, "DOUBLE") == 0 && duration >= 2) nextPattern = Pattern::Double;
  else {
    Serial.println("ERR INVALID_PATTERN");
    return;
  }

  pulseDuty = duty;
  pulseDuration = duration;
  pulseStarted = millis();
  activePattern = nextPattern;
  updateMotor();
  Serial.printf("ACK <HAPTIC_SYN_OK> pat:%s pwm:%u dur:%ums\n", pattern, duty, duration);
}

void setup() {
  pinMode(MOTOR_PIN, OUTPUT);
  digitalWrite(MOTOR_PIN, LOW);
  Serial.begin(115200);
#if ARDUINO_USB_MODE && ARDUINO_USB_CDC_ON_BOOT
  // Do not delay motor timing when the host stops reading telemetry.
  Serial.setTxTimeoutMs(0);
#endif
  pwmReady = ledcAttach(MOTOR_PIN, PWM_FREQUENCY, 8);
  if (pwmReady) ledcWrite(MOTOR_PIN, 0);
}

void loop() {
  updateMotor();
  for (int count = 0; count < 64 && Serial.available() > 0; ++count) {
    const char byte = static_cast<char>(Serial.read());
    if (byte == '\n') {
      if (commandOverflow) Serial.println("ERR COMMAND_TOO_LONG");
      else if (commandLength > 0) {
        if (command[commandLength - 1] == '\r') --commandLength;
        command[commandLength] = '\0';
        if (commandLength > 0) handleCommand(command);
      }
      commandLength = 0;
      commandOverflow = false;
    } else if (byte == '\0' || commandLength == sizeof(command) - 1) {
      commandOverflow = true;
    } else if (!commandOverflow) {
      command[commandLength++] = byte;
    }
  }
  delay(1);
}
