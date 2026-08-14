// ------------------------- Firebase Config -------------------------
const firebaseConfig = {
  apiKey: "AIzaSyDF5tVQ-_pqyLVpC8dVl62isGF9hTAlK7w",
  authDomain: "airgenius-7741a.firebaseapp.com",
  databaseURL: "https://airgenius-7741a-default-rtdb.firebaseio.com",
  projectId: "airgenius-7741a",
  storageBucket: "airgenius-7741a.firebasestorage.app",
  messagingSenderId: "888644678353",
  appId: "1:888644678353:web:87b115917e8569e1db8bf0",
};
firebase.initializeApp(firebaseConfig);
const database = firebase.database();

// ------------------------- UI Elements -------------------------
const fan = document.getElementById("fan");
const toggleBtn = document.getElementById("toggleBtn");
const speedSlider = document.getElementById("speedSlider");
const modeSwitch = document.getElementById("modeSwitch");
const statusEl = document.getElementById("esp-status");

// ------------------------- Fan State -------------------------
let isOn = false;
let mode = "manual"; // manual or auto
let speed = Number(speedSlider.value); // 10–100

const fanRef = database.ref("fan");
const pmRef = database.ref("parking/PM2dot5/value");

// ------------------------- Hamburger Menu -------------------------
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

// ------------------------- Update Fan -------------------------
function updateFanState() {
  fan.style.animationPlayState = isOn ? "running" : "paused";

  // Mapping slider value (10–100) → animationDuration (ช้าถึงเร็ว)
  const minDuration = 0.15; // รอบเร็วที่สุด
  const maxDuration = 1;   // รอบช้าที่สุด
  const duration = maxDuration - ((speed - 1) / 3) * (maxDuration - minDuration);
  fan.style.animationDuration = `${duration}s`;

  toggleBtn.textContent = isOn ? "เปิด" : "ปิด";
  speedSlider.disabled = mode === "auto";
  modeSwitch.checked = mode === "auto";

  // อัปเดต slider ให้ตรงกับ speed
  speedSlider.value = speed;

  // ------------------------- ปรับสีปุ่ม -------------------------
  if (isOn) {
    toggleBtn.style.backgroundColor = "#4CAF50"; // สีเขียวเมื่อเปิด
    toggleBtn.style.color = "#fff";
  } else {
    toggleBtn.style.backgroundColor = "#f44336"; // สีแดงเมื่อปิด
    toggleBtn.style.color = "#fff";
  }
}

// ------------------------- Manual Controls -------------------------
toggleBtn.addEventListener("click", () => {
  if (mode === "manual") {
    isOn = !isOn;
    updateFanState();
    fanRef.update({ isOn: isOn ? "on" : "off", mode, speed });
  }
});

speedSlider.addEventListener("input", () => {
  if (mode === "manual") {
    speed = Number(speedSlider.value);
    updateFanState();
    fanRef.update({ isOn: isOn ? "on" : "off", mode, speed });
  }
});

// ------------------------- Mode Switch -------------------------
modeSwitch.addEventListener("change", () => {
  mode = modeSwitch.checked ? "auto" : "manual";

  if (mode === "auto") {
    pmRef.once("value").then(snapshot => {
      const pmValue = Number(snapshot.val());
      isOn = pmValue >= 35;
      speed = 4; // รอบสูงสุดใน auto
      updateFanState();
      fanRef.update({ isOn: isOn ? "on" : "off", mode, speed });
    });
  } else {
    updateFanState();
    fanRef.update({ isOn: isOn ? "on" : "off", mode, speed });
  }
});

// ------------------------- Firebase Realtime Updates -------------------------
fanRef.on("value", snapshot => {
  const data = snapshot.val();
  if (!data) return;
  isOn = data.isOn === "on";
  mode = data.mode ?? "manual";
  speed = data.speed ?? Number(speedSlider.value);
  updateFanState();
});

pmRef.on("value", snapshot => {
  if (mode !== "auto") return;
  const pmValue = Number(snapshot.val());
  if (pmValue >= 35) isOn = true;
  else if (pmValue < 30) isOn = false;
  speed = 4; // รอบสูงสุดใน auto
  updateFanState();
  fanRef.update({ isOn: isOn ? "on" : "off", mode, speed });
});

// ------------------------- ESP Status -------------------------
const ESP_TIMEOUT = 8;
let lastSeen = null;
let currentState = null;

database.ref("status/lastSeen").on("value", s => lastSeen = s.val());

function setStatus(online) {
  if (currentState === online) return;
  currentState = online;
  statusEl.textContent = online ? "● เชื่อมต่อสำเร็จ" : "● ขาดการเชื่อมต่อ";
  statusEl.classList.toggle("online", online);
  statusEl.classList.toggle("offline", !online);
}

setInterval(() => {
  if (!lastSeen) return;
  const now = Math.floor(Date.now() / 1000);
  setStatus(now - lastSeen <= ESP_TIMEOUT);
}, 1000);

// ------------------------- Initial load from Firebase -------------------------
fanRef.once("value").then(snapshot => {
  const data = snapshot.val();
  if (data) {
    isOn = data.isOn === "on";
    mode = data.mode ?? "manual";
    speed = data.speed ?? Number(speedSlider.value);
    updateFanState();
  }
});