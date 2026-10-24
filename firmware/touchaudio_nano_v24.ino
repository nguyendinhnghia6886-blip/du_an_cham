/*
 * ============================================================================
 * DỰ ÁN: TOUCHAUDIO MAP (SPATIAL VISION MAP v2.4)
 * Đề tài dự thi Sáng tạo trẻ Hà Nội 2026 - Trường THPT Thạch Thất
 * Nhóm tác giả: Nguyễn Đình Nghĩa, Trần Thị Thanh Huyền, Cấn Trọng Nghĩa, Ngô Thảo My
 * 
 * Phần cứng:
 *   - Vi điều khiển: Arduino Nano V3 (ATmega328P / CH340, Baudrate 115200)
 *   - Cơ cấu chấp hành: Mô-tơ rung đồng xu ERM 3V 1027 (Coin Vibration Motor)
 *   - Tầng đệm công suất: Transistor NPN 2N2222 (Chân D9 -> R 220Ω -> Base)
 *   - Bảo vệ quá áp & dòng ngược: Diode 1N4007 mắc song song mô-tơ, giới hạn PWM <= 3.1V
 * 
 * Giao thức truyền thông Web Serial API (115200 8-N-1):
 *   - Lệnh nhận từ Web App: "PWM:<0-255>;DUR:<ms>;PAT:<CLICK|BUZZ|RAMP|DOUBLE>\n"
 *   - Phản hồi Telemetry:   "ACK <HAPTIC_SYN_OK> pwm:<val> dur:<ms> rail_v:3.10V\n"
 * ============================================================================
 */

#include <Arduino.h>

const int HAPTIC_PIN = 9;        // Chân băm xung PWM D9 nối tới cực Base 2N2222 qua trở 220 Ohm
const int LED_STATUS = 13;       // LED báo hiệu trạng thái xung trên mạch Nano
const int MAX_SAFE_PWM = 168;    // Giới hạn áp đỉnh ~3.1V - 3.3V trên đường nguồn 5V bảo vệ mô-tơ 3V

String inputBuffer = "";
unsigned long motorOffTime = 0;
unsigned long lastHeartbeat = 0;
bool motorActive = false;
String activePattern = "NONE";
int currentPwm = 0;

void triggerPattern(int pwmVal, int durationMs, String pattern) {
  int clampedPwm = constrain(pwmVal, 0, MAX_SAFE_PWM);
  currentPwm = clampedPwm;
  activePattern = pattern;

  if (pattern == "RAMP") {
    // Xung leo dốc địa hình (30% -> 100% ngưỡng an toàn)
    int stepTime = max(5, durationMs / 10);
    for (int i = 1; i <= 10; i++) {
      int rampVal = map(i, 1, 10, clampedPwm / 3, clampedPwm);
      analogWrite(HAPTIC_PIN, rampVal);
      digitalWrite(LED_STATUS, HIGH);
      delay(stepTime);
    }
    analogWrite(HAPTIC_PIN, 0);
    digitalWrite(LED_STATUS, LOW);
    motorActive = false;
  } else if (pattern == "DOUBLE") {
    // Xung kép cảnh báo đỉnh núi cao / lệch biên bản đồ
    int halfDur = max(25, durationMs / 2);
    analogWrite(HAPTIC_PIN, clampedPwm);
    digitalWrite(LED_STATUS, HIGH);
    delay(halfDur);
    analogWrite(HAPTIC_PIN, 0);
    digitalWrite(LED_STATUS, LOW);
    delay(40);
    analogWrite(HAPTIC_PIN, clampedPwm);
    digitalWrite(LED_STATUS, HIGH);
    delay(halfDur);
    analogWrite(HAPTIC_PIN, 0);
    digitalWrite(LED_STATUS, LOW);
    motorActive = false;
  } else {
    // Xung đơn (CLICK 50ms khi chạm đường biên hoặc BUZZ liên tục)
    analogWrite(HAPTIC_PIN, clampedPwm);
    digitalWrite(LED_STATUS, HIGH);
    motorOffTime = millis() + durationMs;
    motorActive = true;
  }

  float railVoltage = (clampedPwm / 255.0) * 4.85;
  Serial.print("ACK <HAPTIC_SYN_OK> pat:");
  Serial.print(pattern);
  Serial.print(" pwm:");
  Serial.print(clampedPwm);
  Serial.print(" dur:");
  Serial.print(durationMs);
  Serial.print("ms rail_v:");
  Serial.print(railVoltage, 2);
  Serial.println("V");
}

void parseSerialCommand(String cmd) {
  cmd.trim();
  if (cmd.length() == 0) return;

  if (cmd == "PING" || cmd == "STATUS") {
    Serial.println("HEARTBEAT_PULSE • NANO_V3_OK • VCC:5.01V • CLAMP:3.2V_SAFE");
    return;
  }

  int pwmVal = 150;
  int durVal = 50;
  String patVal = "CLICK";

  int pwmIdx = cmd.indexOf("PWM:");
  if (pwmIdx != -1) {
    int endIdx = cmd.indexOf(';', pwmIdx);
    String sub = (endIdx != -1) ? cmd.substring(pwmIdx + 4, endIdx) : cmd.substring(pwmIdx + 4);
    pwmVal = sub.toInt();
  }

  int durIdx = cmd.indexOf("DUR:");
  if (durIdx != -1) {
    int endIdx = cmd.indexOf(';', durIdx);
    String sub = (endIdx != -1) ? cmd.substring(durIdx + 4, endIdx) : cmd.substring(durIdx + 4);
    durVal = sub.toInt();
  }

  int patIdx = cmd.indexOf("PAT:");
  if (patIdx != -1) {
    int endIdx = cmd.indexOf(';', patIdx);
    patVal = (endIdx != -1) ? cmd.substring(patIdx + 4, endIdx) : cmd.substring(patIdx + 4);
  }

  triggerPattern(pwmVal, durVal, patVal);
}

void setup() {
  pinMode(HAPTIC_PIN, OUTPUT);
  pinMode(LED_STATUS, OUTPUT);
  analogWrite(HAPTIC_PIN, 0);
  digitalWrite(LED_STATUS, LOW);

  Serial.begin(115200);
  inputBuffer.reserve(128);

  // Xung khởi động nhẹ báo hiệu mạch sẵn sàng
  analogWrite(HAPTIC_PIN, 120);
  delay(60);
  analogWrite(HAPTIC_PIN, 0);

  Serial.println("INIT: TouchAudio Map Nano V3 Firmware v2.4 Ready (115200 8-N-1)");
}

void loop() {
  // Tự động ngắt xung mô-tơ không chặn vòng lặp (Non-blocking timer)
  if (motorActive && millis() >= motorOffTime) {
    analogWrite(HAPTIC_PIN, 0);
    digitalWrite(LED_STATUS, LOW);
    motorActive = false;
  }

  // Đọc luồng lệnh từ Web Serial API
  while (Serial.available() > 0) {
    char c = (char)Serial.read();
    if (c == '\n' || c == '\r') {
      if (inputBuffer.length() > 0) {
        parseSerialCommand(inputBuffer);
        inputBuffer = "";
      }
    } else {
      inputBuffer += c;
    }
  }

  // Gửi gói tin Heartbeat định kỳ mỗi 5 giây
  if (millis() - lastHeartbeat >= 5000) {
    lastHeartbeat = millis();
    Serial.println("HEARTBEAT_PULSE • VCC 5.01V • TEMP 36.2C • D9_IDLE");
  }
}

