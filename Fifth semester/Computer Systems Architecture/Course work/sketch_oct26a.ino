const int trig1 = 2,  echo1 = 3,  check1 = 8;
const int trig2 = 4,  echo2 = 5,  check2 = 9;
const int trig3 = 6,  echo3 = 7,  check3 = 10;

const int ledRed = 11;
const int ledYellow = 12;
const int ledGreen = 13;
const int ledBlue = A0;
const int buzzer = A1;

const int DIST_CRITICAL   = 40;
const int DIST_WARNING    = 60;
const int DIST_MAX_VALID  = 150;
const int HYSTERESIS      = 5;
const int ERROR_THRESHOLD = 5;
const int TILT_THRESHOLD  = 20;       
const int LINEAR_TOL      = 10;       
const unsigned long HOLD_MS = 3000;   

int buf1[5], buf2[5], buf3[5];
int bufIdx = 0;

unsigned long lastMeasureTime = 0;
unsigned long lastBlinkTime   = 0;
const int measureInterval = 200;
const int blinkInterval   = 300;

bool ledState = false;
int systemState = 0;
int errorCounter = 0;

int lastGoodDist = 0;
unsigned long lastGoodTime = 0;

bool isValid(int d) { 
  return d > 0 && d < DIST_MAX_VALID; 
}

int median3(int a, int b, int c) {
  return max(min(a, b), min(max(a, b), c));
}

int fuseSensors(int m1, int m2, int m3, unsigned long now, bool &tilt, byte &ign) {
  int d[3] = {m1, m2, m3};
  int idx[3], n = 0;
  for (int i = 0; i < 3; i++) if (isValid(d[i])) idx[n++] = i;

  tilt = false;
  ign = 0;
  if (n == 0) { lastGoodDist = 0; return 0; }

  int result;

  if (n == 3) {
    int mn = min(m1, min(m2, m3));
    int mx = max(m1, max(m2, m3));

    if (mx - mn <= TILT_THRESHOLD) {
      result = (m1 + 2 * m2 + m3) / 4;
    }
    else if (abs(m1 - m3) > TILT_THRESHOLD && abs(2 * m2 - (m1 + m3)) <= 2 * LINEAR_TOL) {
      tilt = true;
      result = m2; 
    }
    else {
      int med = median3(m1, m2, m3);
      int s = 0, c = 0;
      for (int i = 0; i < 3; i++) {
        if (abs(d[i] - med) <= TILT_THRESHOLD) { 
          s += d[i]; 
          c++; 
        } else {
          ign |= (1 << i); 
        }
      }
      result = s / c; 
    }
  }
  else if (n == 2) {
    int a = d[idx[0]], b = d[idx[1]];
    if (abs(a - b) <= TILT_THRESHOLD) {
      result = (a + b) / 2;
    } else {
      int keep;
      if (lastGoodDist > 0) {
        keep = (abs(a - lastGoodDist) <= abs(b - lastGoodDist)) ? 0 : 1;
      } else {
        keep = (a >= b) ? 0 : 1; 
      }
      ign |= (1 << idx[1 - keep]);
      result = d[idx[keep]];
    }
  }
  else {
    result = d[idx[0]];
    if (lastGoodDist > 0 && abs(result - lastGoodDist) > TILT_THRESHOLD && (now - lastGoodTime < HOLD_MS)) {
      ign |= (1 << idx[0]);
      return lastGoodDist; 
    }
  }

  lastGoodDist = result;
  lastGoodTime = now;
  return result;
}

int classifyState(int dist, bool tilt) {
  int crit = DIST_CRITICAL + (systemState == 3 ? HYSTERESIS : 0);
  int warn = DIST_WARNING  + ((systemState == 2 || systemState == 3) ? HYSTERESIS : 0);

  if (dist < crit) return 3;       
  if (tilt)        return 6;       
  if (dist < warn) return 2;       
  return 1;                        
}

void setup() {
  Serial.begin(9600);

  pinMode(trig1, OUTPUT); pinMode(echo1, INPUT);
  pinMode(trig2, OUTPUT); pinMode(echo2, INPUT);
  pinMode(trig3, OUTPUT); pinMode(echo3, INPUT);

  pinMode(check1, INPUT_PULLUP);
  pinMode(check2, INPUT_PULLUP);
  pinMode(check3, INPUT_PULLUP);

  pinMode(ledRed,    OUTPUT);
  pinMode(ledYellow, OUTPUT);
  pinMode(ledGreen,  OUTPUT);
  pinMode(ledBlue,   OUTPUT);
  pinMode(buzzer,    OUTPUT);

  digitalWrite(ledRed,    HIGH);
  digitalWrite(ledYellow, HIGH);
  digitalWrite(ledGreen,  HIGH);
  digitalWrite(ledBlue,   HIGH);

  for (int i = 0; i < 5; i++) {
    buf1[i] = 50; buf2[i] = 50; buf3[i] = 50;
  }

  systemState = 0;
  for (int i = 0; i < 4; i++) {
    digitalWrite(ledBlue, LOW);
    delay(250);
    digitalWrite(ledBlue, HIGH);
    delay(250);
  }
  systemState = 1;
  lastGoodTime = millis();
}

void loop() {
  unsigned long now = millis();

  if (now - lastMeasureTime >= measureInterval) {
    lastMeasureTime = now;

    int d1 = readSensor(trig1, echo1);
    delay(30);
    int d2 = readSensor(trig2, echo2);
    delay(30);
    int d3 = readSensor(trig3, echo3);

    buf1[bufIdx] = d1;
    buf2[bufIdx] = d2;
    buf3[bufIdx] = d3;
    bufIdx = (bufIdx + 1) % 5;

    int m1 = getMedian(buf1);
    int m2 = getMedian(buf2);
    int m3 = getMedian(buf3);

    bool isHardwareError =
        (digitalRead(check1) == HIGH && m1 == 0) ||
        (digitalRead(check2) == HIGH && m2 == 0) ||
        (digitalRead(check3) == HIGH && m3 == 0);

    if (isHardwareError) {
      errorCounter++;
      if (errorCounter >= ERROR_THRESHOLD && systemState != 4) {
        systemState = 4;
        Serial.println("ERROR CONFIRMED: Sensor disconnected!");
      }
    } else {
      errorCounter = 0;

      bool tilt;
      byte ign;
      int dist = fuseSensors(m1, m2, m3, now, tilt, ign);

      if (dist == 0) {
        systemState = 5;
        Serial.println("State: NO OBJECT (Blue)");
      } else {
        systemState = classifyState(dist, tilt);

        Serial.print("L/C/R: ");
        Serial.print(m1); Serial.print("/");
        Serial.print(m2); Serial.print("/");
        Serial.print(m3);
        Serial.print(" | Dist: "); Serial.print(dist);
        Serial.print(" | Ignored(mask): "); Serial.print(ign, BIN);
        Serial.print(" | State: "); 
        if (systemState == 1) Serial.println("NORMAL (Green)");
        else if (systemState == 2) Serial.println("WARNING (Yellow)");
        else if (systemState == 3) Serial.println("CRITICAL (Red)");
        else if (systemState == 5) Serial.println("NO OBJECT (Blue)");
        else if (systemState == 6) Serial.println("TILT/TURN (Yellow Blink)");
      }
    }
  }

  updateIndication(now);
}

int readSensor(int tPin, int ePin) {
  digitalWrite(tPin, LOW);
  delayMicroseconds(2);
  digitalWrite(tPin, HIGH);
  delayMicroseconds(10);
  digitalWrite(tPin, LOW);

  long duration = pulseIn(ePin, HIGH, 20000);
  if (duration == 0) return 0;
  return duration / 58;
}

int getMedian(int* arr) {
  int temp[5];
  for (int i = 0; i < 5; i++) temp[i] = arr[i];

  for (int i = 0; i < 4; i++) {
    for (int j = 0; j < 4 - i; j++) {
      if (temp[j] > temp[j + 1]) {
        int t = temp[j];
        temp[j] = temp[j + 1];
        temp[j + 1] = t;
      }
    }
  }
  return temp[2];
}

void updateIndication(unsigned long now) {
  digitalWrite(ledRed,    HIGH);
  digitalWrite(ledYellow, HIGH);
  digitalWrite(ledGreen,  HIGH);
  digitalWrite(ledBlue,   HIGH);
  noTone(buzzer);

  switch (systemState) {
    case 0: 
      if (now - lastBlinkTime > blinkInterval) {
        ledState = !ledState;
        lastBlinkTime = now;
      }
      digitalWrite(ledBlue, ledState ? LOW : HIGH);
      break;
    case 1: 
      digitalWrite(ledGreen, LOW);
      break;
    case 2: 
      digitalWrite(ledYellow, LOW);
      break;
    case 3: 
      if (now - lastBlinkTime > 450) {
        ledState = !ledState;
        lastBlinkTime = now;
      }
      digitalWrite(ledRed, ledState ? LOW : HIGH);
      if (ledState) tone(buzzer, 2000, 100);
      break;
    case 4: 
      if (now - lastBlinkTime > 1200) {
        ledState = !ledState;
        lastBlinkTime = now;
      }
      digitalWrite(ledRed, ledState ? LOW : HIGH);
      if (ledState) tone(buzzer, 500, 200);
      break;
    case 5: 
      digitalWrite(ledBlue, LOW);
      break;
    case 6: 
      if (now - lastBlinkTime > 600) {
        ledState = !ledState;
        lastBlinkTime = now;
      }
      digitalWrite(ledYellow, ledState ? LOW : HIGH);
      break;
  }
}