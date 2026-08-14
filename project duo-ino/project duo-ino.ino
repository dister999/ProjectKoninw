#include <WiFi.h>
#include <Firebase_ESP_Client.h>
#include <time.h>
#include <HTTPClient.h>
#include "Zanshin_BME680.h"
#include <SPI.h>
#include <Adafruit_GFX.h>
#include <Adafruit_ST7789.h>

/* ================= CONFIG ================= */
#define WIFI_SSID "A06"
#define WIFI_PASSWORD "12345678"

#define DATABASE_URL "https://airgenius-7741a-default-rtdb.firebaseio.com"
#define DATABASE_SECRET "y9Wh6wHc6F2JndiZNRzyCbI5x2tNf05W84gktVHp"

#define WIFI_STATUS_INTERVAL 3000UL
#define BME_INTERVAL 2000UL

/* ================= TELEGRAM ================= */
#define TG_BOT_TOKEN "8259741944:AAER_svC9Zp5yG1tJw7BViXgJ4SF_qZC0-U"
#define TG_CHAT_ID "7977131874"

long lastUpdateId = 0;
unsigned long lastTelegramPoll = 0;

/* ================= FIREBASE ================= */
FirebaseData fbdo;
FirebaseAuth auth;
FirebaseConfig config;


/* ================= TIMER ================= */
unsigned long lastWiFiStatusSend = 0;
unsigned long lastDataSend = 0;
unsigned long lastBMERead = 0;

/* ================= PMS5003 ================= */
HardwareSerial PMSerial(1);
uint8_t buffer[32];
int pm1_0 = 0, pm2_5 = 0, pm10 = 0;
float vocIndex = 0;

/* ================= BME680 ================= */
BME680_Class BME680;
int32_t t_raw, h_raw, p_raw, g_raw;

float calculateVOC(int32_t gasRaw) {
  const float GAS_CLEAN = 500000.0;
  const float GAS_DIRTY = 50000.0;

  float voc = (GAS_CLEAN - gasRaw) * 500.0 / (GAS_CLEAN - GAS_DIRTY);

  if (voc < 0) voc = 0;
  if (voc > 500) voc = 500;

  return voc;
}

/* ================= TFT ================= */
#define TFT_CS 5
#define TFT_DC 2
#define TFT_RST 4
#define ST77XX_PURPLE 0x780F
Adafruit_ST7789 tft(TFT_CS, TFT_DC, TFT_RST);

int lastPM = -1;
int lastT = -1, lastH = -1, lastG = -1, lastP = -1;

/* ================= LED & BUZZER ================= */
#define LED_RED 26
#define LED_GREEN 27
#define BUZZER_PIN 14

/* ================= MIST RELAY ================= */
#define RELAY_PIN 19

/* ================= WATER LEVEL SENSOR ================= */
#define WATER_SENSOR_PIN 34  // Analog only
#define WATER_THRESHOLD 10   // ปรับตามเซ็นเซอร์
int waterValue = 0;
unsigned long lastWaterCheck = 0;
bool waterAlertSent = false;

/* ================= DIMMER ================= */
#define ZC_PIN 33
#define DIM_PIN 25

#define STEP1_DELAY 7000
#define STEP2_DELAY 5500
#define STEP3_DELAY 3500
#define STEP4_DELAY 1000

volatile bool powerState = false;
volatile int dimDelay = STEP3_DELAY;
int lastFanSpeed = -1;

/* ================= ZERO CROSS ================= */
void IRAM_ATTR zcISR() {
  if (!powerState) return;

  delayMicroseconds(dimDelay);  // หน่วงตามสปีด
  digitalWrite(DIM_PIN, HIGH);  // ยิง TRIAC
  delayMicroseconds(100);
  digitalWrite(DIM_PIN, LOW);
}

/* ================= FAN SPEED ================= */
int speedToDelay(int s) {
  if (s == 1) return STEP1_DELAY;
  if (s == 2) return STEP2_DELAY;
  if (s == 3) return STEP3_DELAY;
  if (s == 4) return STEP4_DELAY;
  return STEP3_DELAY;
}

/* ================= PMS READ ================= */
bool readPM25() {
  while (PMSerial.available()) {
    static uint8_t idx = 0;
    uint8_t b = PMSerial.read();

    if (idx == 0 && b != 0x42) continue;
    if (idx == 1 && b != 0x4D) {
      idx = 0;
      continue;
    }

    buffer[idx++] = b;

    if (idx == 32) {
      idx = 0;
      uint16_t sum = 0;
      for (int i = 0; i < 30; i++) sum += buffer[i];
      uint16_t chk = (buffer[30] << 8) | buffer[31];
      if (sum != chk) return false;

      pm1_0 = (buffer[10] << 8) | buffer[11];
      pm2_5 = (buffer[12] << 8) | buffer[13];
      pm10 = (buffer[14] << 8) | buffer[15];
      return true;
    }
  }
  return false;
}

void handleTelegramBot() {
  if (WiFi.status() != WL_CONNECTED) return;
  if (millis() - lastTelegramPoll < 2000) return;  // poll ทุก 2 วิ
  lastTelegramPoll = millis();

  HTTPClient http;
  String url = "https://api.telegram.org/bot" + String(TG_BOT_TOKEN) + "/getUpdates?offset=" + String(lastUpdateId + 1);

  http.begin(url);
  int httpCode = http.GET();
  if (httpCode != 200) {
    http.end();
    return;
  }

  String payload = http.getString();
  http.end();

  // ===== หา update_id =====
  int idPos = payload.lastIndexOf("\"update_id\":");
  if (idPos == -1) return;
  lastUpdateId = payload.substring(idPos + 12).toInt();

  // ===== หา text =====
  int textPos = payload.lastIndexOf("\"text\":\"");
  if (textPos == -1) return;

  int start = textPos + 8;
  int end = payload.indexOf("\"", start);
  String cmd = payload.substring(start, end);
  cmd.toLowerCase();

  processTelegramCommand(cmd);
}

/* ================= TFT ================= */
void drawStaticUI() {
  tft.fillScreen(ST77XX_BLACK);
  tft.setTextSize(3);
  tft.setTextColor(ST77XX_WHITE);
  tft.setCursor(10, 10);
  tft.println("PM2.5");
}

void updateUI(int pm, int t, int h, int g, int p) {
  if (pm != lastPM) {
    tft.fillRect(0, 60, 150, 100, ST77XX_BLACK);
    tft.setTextSize(8);
    tft.setTextColor(pm >= 35 ? ST77XX_RED : ST77XX_GREEN);
    tft.setCursor(5, 60);

    // ===== PM2.5 ไม่มีจุด =====
    if (pm >= 1000) {
      tft.printf("%dk", pm / 1000);  // 1000→1k, 2500→2k
    } else {
      tft.print(pm);
    }

    lastPM = pm;
  }

  if (t != lastT || h != lastH || p != lastP) {
    tft.fillRect(160, 0, 160, 160, ST77XX_BLACK);
    tft.setTextSize(3);

    tft.setCursor(155, 10);
    tft.setTextColor(ST77XX_ORANGE);
    tft.printf("T:%dC", t);
    tft.setCursor(155, 50);
    tft.setTextColor(ST77XX_CYAN);
    tft.printf("H:%d%%", h);
    tft.setCursor(155, 90);
    tft.setTextColor(ST77XX_YELLOW);
    tft.printf("VOC:%d", (int)vocIndex);
    tft.setCursor(155, 130);
    tft.setTextColor(ST77XX_MAGENTA);
    tft.printf("P:%dhPa", p);

    lastT = t;
    lastH = h;
    lastG = g;
    lastP = p;
  }
}

/* ================= ALERT ================= */
void alertControl(int pm25) {
  static bool alertSent = false;
  static bool buzzerOn = false;
  static unsigned long buzzerStart = 0;

  if (pm25 >= 35) {
    digitalWrite(LED_RED, HIGH);
    digitalWrite(LED_GREEN, LOW);

    // ===== SEND ONLY ONCE (WAIT WIFI) =====
    if (!alertSent && WiFi.status() == WL_CONNECTED) {
      sendTelegram("😷 PM2.5 เกินลิมิต");
      alertSent = true;

      // buzzer ครั้งเดียว
      digitalWrite(BUZZER_PIN, HIGH);
      buzzerStart = millis();
      buzzerOn = true;
    }
  } else if (pm25 <= 30) {
    alertSent = false;
  } else {
    digitalWrite(LED_RED, LOW);
    digitalWrite(LED_GREEN, HIGH);
  }

  // ===== BUZZER OFF AFTER 1s =====
  if (buzzerOn && millis() - buzzerStart >= 1000) {
    digitalWrite(BUZZER_PIN, LOW);
    buzzerOn = false;
  }
}

int readWaterADC() {
  int sum = 0;
  for (int i = 0; i < 5; i++) {
    sum += analogRead(WATER_SENSOR_PIN);
    delay(2);
  }
  return sum / 5;
}

void handleWaterRelay() {
  if (millis() - lastWaterCheck < 500) return;
  lastWaterCheck = millis();
  waterValue = readWaterADC();

  if (Firebase.ready()) {
    Firebase.RTDB.setInt(&fbdo, "parking/Water/value", waterValue);
  }

  if (waterValue < WATER_THRESHOLD) {
    // 🚫 น้ำหมด → ปิดพ่นหมอก
    digitalWrite(RELAY_PIN, LOW);

    // 📲 แจ้ง Telegram ครั้งเดียว
    if (!waterAlertSent && WiFi.status() == WL_CONNECTED) {
      sendTelegram("🚨 น้ำหมดแล้ว!\nระบบปิดพ่นหมอกอัตโนมัติ");
      waterAlertSent = true;
    }

  } else {
    digitalWrite(RELAY_PIN, HIGH);
    // ✅ น้ำปกติ
    waterAlertSent = false;  // reset เมื่อเติมน้ำ
  }
}

String urlEncode(const String &s) {
  String encoded = "";
  char c;
  char code0;
  char code1;

  for (int i = 0; i < s.length(); i++) {
    c = s.charAt(i);
    if (isalnum(c)) {
      encoded += c;
    } else {
      code1 = (c & 0xf) + '0';
      if ((c & 0xf) > 9) code1 = (c & 0xf) - 10 + 'A';
      c = (c >> 4) & 0xf;
      code0 = c + '0';
      if (c > 9) code0 = c - 10 + 'A';
      encoded += '%';
      encoded += code0;
      encoded += code1;
    }
  }
  return encoded;
}

void sendTelegram(String msg) {
  if (WiFi.status() != WL_CONNECTED) return;

  HTTPClient http;
  String url = "https://api.telegram.org/bot" + String(TG_BOT_TOKEN) + "/sendMessage?chat_id=" + String(TG_CHAT_ID) + "&text=" + urlEncode(msg);  // <<< สำคัญ

  http.begin(url);
  http.GET();
  http.end();
}


/* ================= WIFI ================= */
void checkWiFi() {
  static unsigned long lastTry = 0;

  if (WiFi.status() != WL_CONNECTED) {
    if (millis() - lastTry > 5000) {  // พัก 5 วิ
      lastTry = millis();
      WiFi.disconnect();
      WiFi.begin(WIFI_SSID, WIFI_PASSWORD);
    }
  }
}

/* ================= WIFI STATUS ================= */
void updateWiFiStatus() {
  if (millis() - lastWiFiStatusSend < WIFI_STATUS_INTERVAL) return;
  lastWiFiStatusSend = millis();

  bool ok = (WiFi.status() == WL_CONNECTED);
  Firebase.RTDB.setBool(&fbdo, "status/wifi", ok);
  if (ok) Firebase.RTDB.setInt(&fbdo, "status/lastSeen", time(nullptr));
}

String buildFanStatusMessage(String mode, bool power, int speed) {
  String msg = "🌀 สถานะพัดลม\n";
  msg += "• โหมด: ";
  msg += (mode == "auto") ? "อัตโนมัติ\n" : "แมนนวล\n";
  msg += "• สถานะ: ";
  msg += power ? "เปิด\n" : "ปิด\n";
  msg += "• ความเร็วระดับ: ";
  msg += String(speed);
  return msg;
}

/* ================= FAN ================= */
void handleFan() {
  static String lastIsOn = "";
  static int lastSpeed = 1;
  static String lastMode = "";
  static unsigned long lastPoll = 0;

  if (millis() - lastPoll < 2000) return;
  lastPoll = millis();

  if (WiFi.status() != WL_CONNECTED) return;
  if (!Firebase.ready()) return;

  // ===== ใช้ค่าเดิมเป็น default =====
  String isOn = lastIsOn;
  int speed = lastSpeed;
  String mode = lastMode;

  if (Firebase.RTDB.getString(&fbdo, "fan/isOn"))
    isOn = fbdo.stringData();

  if (Firebase.RTDB.getInt(&fbdo, "fan/speed"))
    speed = fbdo.intData();

  if (Firebase.RTDB.getString(&fbdo, "fan/mode"))
    mode = fbdo.stringData();

  bool changed =
    (isOn != lastIsOn) || (speed != lastSpeed) || (mode != lastMode);


  static bool autoOn = false;

  if (mode == "auto") {
    if (pm2_5 >= 35) autoOn = true;
    else if (pm2_5 < 30) autoOn = false;

    powerState = autoOn;
    if (powerState) dimDelay = speedToDelay(4);
  } else {
    powerState = (isOn == "on");
    if (powerState) dimDelay = speedToDelay(speed);
  }

  if (changed) {
    sendTelegram(buildFanStatusMessage(mode, powerState, speed));
    lastIsOn = isOn;
    lastSpeed = speed;
    lastMode = mode;
  }
}

void processTelegramCommand(String cmd) {
  String msg = "📊 สถานะระบบ\n";

  bool any = false;

  if (cmd.indexOf("/pm1") >= 0) {
    msg += "• PM1.0: " + String(pm1_0) + " µg/m³\n";
    any = true;
  }
  if (cmd.indexOf("/pm25") >= 0) {
    msg += "• PM2.5: " + String(pm2_5) + " µg/m³\n";
    any = true;
  }
  if (cmd.indexOf("/pm10") >= 0) {
    msg += "• PM10: " + String(pm10) + " µg/m³\n";
    any = true;
  }
  if (cmd.indexOf("/temp") >= 0) {
    msg += "• อุณหภูมิ: " + String(t_raw / 100) + " °C\n";
    any = true;
  }
  if (cmd.indexOf("/humid") >= 0) {
    msg += "• ความชื้น: " + String(h_raw / 1000) + " %\n";
    any = true;
  }
  if (cmd.indexOf("/pressure") >= 0) {
    msg += "• ความดัน: " + String(p_raw / 100) + " hPa\n";
    any = true;
  }
  if (cmd.indexOf("/gas") >= 0) {
    msg += "• Gas: " + String(g_raw / 1000) + " kΩ\n";
    any = true;
  }
  if (cmd.indexOf("/voc") >= 0) {
    msg += "• VOC: " + String((int)vocIndex) + " \n";
    any = true;
  }

  if (cmd.indexOf("/fan") >= 0) {
    if (!Firebase.ready()) return;

    Firebase.RTDB.getString(&fbdo, "fan/mode");
    String mode = fbdo.stringData();

    Firebase.RTDB.getString(&fbdo, "fan/isOn");
    bool power = (fbdo.stringData() == "on");

    Firebase.RTDB.getInt(&fbdo, "fan/speed");
    int speed = fbdo.intData();

    sendTelegram(buildFanStatusMessage(mode, power, speed));
    return;
  }

  // ===== ALL =====
  if (cmd.indexOf("/all") >= 0) {
    msg =
      "📊 สถานะทั้งหมด\n"
      "• PM1.0: "
      + String(pm1_0) + "\n"
                        "• PM2.5: "
      + String(pm2_5) + "\n"
                        "• PM10: "
      + String(pm10) + "\n"
                       "• Temp: "
      + String(t_raw / 100) + " °C\n"
                              "• Humid: "
      + String(h_raw / 1000) + " %\n"
                               "• Pressure: "
      + String(p_raw / 100) + " hPa\n"
                              "• Gas: "
      + String(g_raw / 1000) + " kΩ\n"
                               "• VOC: "
      + String((int)vocIndex) + " \n";
    any = true;
  }

  if (!any) {
    msg =
      "❓ คำสั่งที่ใช้ได้\n"
      "/pm1 /pm25 /pm10\n"
      "/temp /humid /pressure /gas\n"
      "/fan /voc\n"
      "/all";
  }

  sendTelegram(msg);
}

/* ================= SETUP ================= */
void setup() {
  Serial.begin(115200);

  WiFi.setSleep(false);
  WiFi.setAutoReconnect(true);
  WiFi.begin(WIFI_SSID, WIFI_PASSWORD);

  config.database_url = DATABASE_URL;
  config.signer.tokens.legacy_token = DATABASE_SECRET;
  Firebase.begin(&config, &auth);
  Firebase.reconnectWiFi(true);

  PMSerial.begin(9600, SERIAL_8N1, 16, 17);

  BME680.begin(I2C_STANDARD_MODE);
  BME680.setOversampling(TemperatureSensor, Oversample8);
  BME680.setOversampling(HumiditySensor, Oversample2);
  BME680.setOversampling(PressureSensor, Oversample4);
  BME680.setGas(320, 150);

  pinMode(LED_RED, OUTPUT);
  pinMode(LED_GREEN, OUTPUT);
  pinMode(BUZZER_PIN, OUTPUT);
  pinMode(ZC_PIN, INPUT_PULLUP);
  pinMode(DIM_PIN, OUTPUT);
  attachInterrupt(digitalPinToInterrupt(ZC_PIN), zcISR, RISING);

  tft.init(170, 320);
  tft.setRotation(1);
  drawStaticUI();

  pinMode(RELAY_PIN, OUTPUT);
  pinMode(WATER_SENSOR_PIN, INPUT);  // GPIO34 input only

  configTime(0, 0, "pool.ntp.org");
  Serial.println("🔥 ESP32 FINAL PRO READY 🔥");

  WiFi.setSleep(false);

  Serial.print("Reset reason: ");
  Serial.println(esp_reset_reason());
}

/* ================= LOOP ================= */
void loop() {
  checkWiFi();
  updateWiFiStatus();
  handleFan();
  handleTelegramBot();
  handleWaterRelay();

  readPM25();

  unsigned long now = millis();
  if (now - lastBMERead >= BME_INTERVAL) {
    lastBMERead = now;
    BME680.getSensorData(t_raw, h_raw, p_raw, g_raw);
    vocIndex = calculateVOC(g_raw);
  }

  int t = t_raw / 100;
  int h = h_raw / 1000;
  int p = p_raw / 100;
  int g = g_raw / 1000;

  updateUI(pm2_5, t, h, g, p);
  alertControl(pm2_5);

  if (Firebase.ready() && millis() - lastDataSend > 5000) {
    lastDataSend = millis();
    Firebase.RTDB.setInt(&fbdo, "parking/PM1/value", pm1_0);
    Firebase.RTDB.setInt(&fbdo, "parking/PM2dot5/value", pm2_5);
    Firebase.RTDB.setInt(&fbdo, "parking/PM10/value", pm10);
    Firebase.RTDB.setInt(&fbdo, "parking/Temp/value", t);
    Firebase.RTDB.setInt(&fbdo, "parking/Humid/value", h);
    Firebase.RTDB.setInt(&fbdo, "parking/Pressure/value", p);
    Firebase.RTDB.setInt(&fbdo, "parking/Gas/value", g);
    Firebase.RTDB.setInt(&fbdo, "parking/VOC/value", (int)vocIndex);
  }

  yield();
  delay(1);
}
