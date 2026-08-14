// 1. Firebase Config
const firebaseConfig = {
  apiKey: "AIzaSyDF5tVQ-_pqyLVpC8dVl62isGF9hTAlK7w",
  authDomain: "airgenius-7741a.firebaseapp.com",
  databaseURL: "https://airgenius-7741a-default-rtdb.firebaseio.com",
  projectId: "airgenius-7741a",
  storageBucket: "airgenius-7741a.firebasestorage.app",
  messagingSenderId: "888644678353",
  appId: "1:888644678353:web:87b115917e8569e1db8bf0",
  measurementId: "G-PV454V0WB6",
};
const app = firebase.initializeApp(firebaseConfig);
const database = firebase.database();

// 2. Data Fetch (Loop ใหญ่)
database.ref("parking").on(
  "value",
  (snapshot) => {
    if (!snapshot.exists()) return;
    const data = snapshot.val();

    document.getElementById("Temp-value").textContent =
      data.Temp?.value ?? "N/A";
    document.getElementById("Humid-value").textContent =
      data.Humid?.value ?? "N/A";
    document.getElementById("Pressure-value").textContent =
      data.Pressure?.value ?? "N/A";

    // --- ลบบรรทัด Gas และ VOC ตรงนี้ออกแล้ว เพื่อไม่ให้ตีกับโค้ดข้างล่าง ---

    document.getElementById("PM1-value").textContent = data.PM1?.value ?? "N/A";
    document.getElementById("PM2dot5-value").textContent =
      data.PM2dot5?.value ?? "N/A";
    document.getElementById("PM10-value").textContent =
      data.PM10?.value ?? "N/A";
  },
  (err) => console.error(err),
);


// 3. Hamburger Menu
const menuBtn = document.querySelector(".menu-btn");
const sideMenu = document.querySelector(".side-menu");
const overlay = document.querySelector(".overlay");

menuBtn.addEventListener("click", () => {
  menuBtn.classList.toggle("active");
  sideMenu.classList.toggle("open");
  overlay.classList.toggle("active");
  document.body.classList.toggle("menu-open");
  infoBtn.classList.toggle("active");
});
overlay.addEventListener("click", () => {
  menuBtn.classList.remove("active");
  sideMenu.classList.remove("open");
  overlay.classList.remove("active");
  infoBtn.classList.remove("active");
  document.body.classList.remove("menu-open");
});

const infoBtn = document.querySelector(".info-btn");
const sideInfo = document.querySelector(".side-info");

infoBtn.addEventListener("click", () => {
  menuBtn.classList.toggle("hide");
  sideInfo.classList.toggle("open");
  infoBtn.classList.toggle("active");
  document.body.classList.toggle("info-open");
});

// ... (โค้ดส่วน infoBtn.addEventListener เดิม) ...

// --- ส่วนที่เพิ่มใหม่: ปุ่มปิดกากบาท (×) ---
const closeModalBtn = document.querySelector(".close-modal");

if (closeModalBtn) {
  closeModalBtn.addEventListener("click", () => {
    infoBtn.classList.remove("active");
    // ปิดหน้าต่าง Info
    sideInfo.classList.remove("open");
    // ปิดพื้นหลังดำ
    overlay.classList.remove("active");
    // คืนค่าปุ่มไอคอนตัว i ให้กดได้เหมือนเดิม
    document.body.classList.remove("info-open");
    menuBtn.classList.remove("hide");
  });
}

// แก้ไข Overlay ให้ปิด Modal ด้วย (โค้ดเดิมมีอยู่แล้ว แต่ตรวจสอบให้แน่ใจ)
overlay.addEventListener("click", () => {
  // ... (โค้ดปิดเมนูอื่น ๆ) ...
  sideInfo.classList.remove("open"); // บรรทัดนี้สำคัญ
  overlay.classList.remove("active");
  document.body.classList.remove("info-open");
});

// ESP Status Check
const ESP_TIMEOUT = 8;
const statusEl = document.getElementById("esp-status");

let currentState = null;

database.ref("status/lastSeen").on("value", (snapshot) => {
    lastSeen = snapshot.val();
});

function setStatus(online) {
    if (currentState === online) return;
    currentState = online;

    if (online) {
        statusEl.textContent = "● เชื่อมต่อสำเร็จ";
        statusEl.classList.add("card");
        statusEl.classList.add("online");
        statusEl.classList.remove("offline");
    } else {
        statusEl.textContent = "● ขาดการเชื่อมต่อ";
        statusEl.classList.add("card");
        statusEl.classList.add("offline");
        statusEl.classList.remove("online");
    }
}

setInterval(() => {
    if (!lastSeen) return;

    const now = Math.floor(Date.now() / 1000);
    setStatus(now - lastSeen <= ESP_TIMEOUT);
}, 1000);

// 4. AQI Functions
function pmToAQI(pm) {
  if (pm <= 12) return Math.round((pm / 12) * 50);
  if (pm <= 35.4) return Math.round(((pm - 12.1) / (35.4 - 12.1)) * 50 + 51);
  if (pm <= 55.4) return Math.round(((pm - 35.5) / (55.4 - 35.5)) * 50 + 101);
  if (pm <= 150.4) return Math.round(((pm - 55.5) / (150.4 - 55.5)) * 50 + 151);
  if (pm <= 250.4)
    return Math.round(((pm - 150.5) / (250.4 - 150.5)) * 100 + 201);
  if (pm <= 350.4)
    return Math.round(((pm - 250.5) / (350.4 - 250.5)) * 100 + 301);
  if (pm <= 500.4)
    return Math.round(((pm - 350.5) / (500.4 - 350.5)) * 100 + 401);
  return 500;
}

function updateAQI(aqi) {
  const arrow = document.getElementById("aqi-arrow");
  const label = document.getElementById("aqi-label");
  const aqiText = document.getElementById("aqi-text");
  const bar = document.getElementById("aqi-bar");

  if (!arrow || !bar) return; // ป้องกัน Error ถ้าหา element ไม่เจอ

  aqiText.textContent = "คุณภาพอากาศ (AQI): " + aqi;

  const barWidth = bar.offsetWidth;
  const positionPx = (aqi / 500) * barWidth;

  const segments = [
    { start: 0, end: 10, color: "#00ffddff", text: "ดีมาก" },
    { start: 10, end: 20, color: "#8fff6dff", text: "ดี" },
    { start: 20, end: 30, color: "#ffed47ff", text: "เริ่มมีฝุ่น" },
    { start: 30, end: 50, color: "#ff3a3a", text: "มีฝุ่นค่อมข้างมาก" },
    { start: 50, end: 90, color: "#c20078ff", text: "มีฝุ่นมาก" },
    { start: 90, end: 100, color: "#a100c2", text: "อันตราย" },
  ];

  let segmentColor = "#ffffff";
  let segmentText = "";
  const positionPercent = (positionPx / barWidth) * 100;
  for (let seg of segments) {
    if (positionPercent >= seg.start && positionPercent < seg.end) {
      segmentColor = seg.color;
      segmentText = seg.text;
      break;
    }
  }

  arrow.style.left = `${positionPx - 12}px`;
  arrow.style.color = segmentColor;
  label.style.left = `${positionPx + 12}px`;
  label.style.color = segmentColor;
  label.textContent = segmentText;
}


database
  .ref("parking/Temp/value")
  .on(
    "value",
    (snapshot) =>
      (document.getElementById("Temp-value").textContent =
        snapshot.val() ?? "N/A"),
  );
database
  .ref("parking/Humid/value")
  .on(
    "value",
    (snapshot) =>
      (document.getElementById("Humid-value").textContent =
        snapshot.val() ?? "N/A"),
  );
database
  .ref("parking/Pressure/value")
  .on(
    "value",
    (snapshot) =>
      (document.getElementById("Pressure-value").textContent =
        snapshot.val() ?? "N/A"),
  );
database
  .ref("parking/PM1/value")
  .on(
    "value",
    (snapshot) =>
      (document.getElementById("PM1-value").textContent =
        snapshot.val() ?? "N/A"),
  );
database
  .ref("parking/PM10/value")
  .on(
    "value",
    (snapshot) =>
      (document.getElementById("PM10-value").textContent =
        snapshot.val() ?? "N/A"),
  );

// PM2.5 + AQI Logic
database.ref("parking/PM2dot5/value").on("value", (snapshot) => {
  const val = snapshot.val();
  document.getElementById("PM2dot5-value").textContent = val ?? "N/A";
  if (val != null) updateAQI(pmToAQI(val));
});

// Water Logic
database.ref("parking/Water/value").on("value", (snapshot) => {
  const waterValue = snapshot.val();
  const valueEl = document.getElementById("Perfume-value");
  const waveEl = document.getElementById("Perfume-wave");
  const alertEl = document.getElementById("Perfume-alert");

  let waterPercent = waterValue < 10 ? 20 : 80;
  valueEl.innerText = waterPercent + "%";
  waveEl.style.top = 100 - waterPercent + "%";

  if (waterValue < 10) {
    alertEl.innerText = "🚨 น้ำใกล้หมด!";
    alertEl.className = "perfume-alert alert-low";
    waveEl.style.backgroundColor = "#ff5252";
  } else {
    alertEl.innerText = "✅ น้ำปกติ";
    alertEl.className = "perfume-alert alert-normal";
    waveEl.style.backgroundColor = "#4caf50";
  }
});

// ==========================================
// ส่วนจัดการค่า Gas และ VOC (Logic ใหม่ที่ถูกต้อง)
// ==========================================

// 1. ตัวแปรเก็บค่าล่าสุด (State)
let latestGas = "N/A";
let latestVoc = "N/A";

// 2. อ้างอิง Element จาก HTML
const gasDisplayElement = document.getElementById("Gas-value");
const gasSelectElement = document.getElementById("cars");

// 3. ฟังก์ชันอัปเดตหน้าจอ (Controller)
function renderGasDisplay() {
  const selectedMode = gasSelectElement.value; // ค่าจะเป็น "gas" หรือ "voc"

  if (selectedMode === "voc") {
    gasDisplayElement.textContent = latestVoc;
  } else {
    gasDisplayElement.textContent = latestGas;
  }
}

// 4. Event Listener: เมื่อมีการเลือก Dropdown เปลี่ยนค่า
gasSelectElement.addEventListener("change", () => {
  renderGasDisplay();
});

// 5. Firebase Listener: รับค่า Gas (เก็บลงตัวแปร แล้วเรียก render)
database.ref("parking/Gas/value").on("value", (snapshot) => {
  const val = snapshot.val();
  latestGas = val ?? "N/A";
  renderGasDisplay();
});

// 6. Firebase Listener: รับค่า VOC (เก็บลงตัวแปร แล้วเรียก render)
database.ref("parking/VOC/value").on("value", (snapshot) => {
  const val = snapshot.val();
  latestVoc = val ?? "N/A";
  renderGasDisplay();
});
