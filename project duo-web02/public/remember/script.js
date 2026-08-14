// ==========================================
// 1. CONFIGURATION & SETUP
// ==========================================
// Config ตามที่คุณให้มาล่าสุด (saharat014)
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

// Initialize Firebase
if (!firebase.apps.length) firebase.initializeApp(firebaseConfig);
const db = firebase.database();

// DOM Elements
const els = {
    tbody: document.getElementById("pm-body"),
    start: document.getElementById('start-date'),
    end: document.getElementById('end-date'),
    status: document.getElementById("esp-status"),
    menuBtn: document.querySelector(".menu-btn"),
    sideMenu: document.querySelector(".side-menu"),
    overlay: document.querySelector(".overlay"),
    chartCtx: document.getElementById('dailyChart').getContext('2d')
};

// Sensor Configuration
// ตั้งค่า Keys ให้ตรงกับ Import.json ทั้งแบบ Realtime (parking) และ History (daily_log)
const SENSOR_METADATA = {
    PM1: { label: 'PM1', color: '#f63bceff', bg: '#30022220', keys: ['PM1', 'pm1'] },
    PM25: { label: 'PM2.5', color: '#ef4444', bg: '#ef444420', keys: ['PM2dot5', 'PM2.5', 'pm25'] }, // ตรงนี้สำคัญ PM2dot5
    PM10: { label: 'PM10', color: '#3b82f6', bg: '#3b82f620', keys: ['PM10', 'pm10'] },
    VOC: { label: 'VOC', color: '#3bf679ff', bg: '#023d1620', keys: ['Voc', 'voc', 'VOC'] },
    humid: { label: 'Humid', color: '#7c9104ff', bg: '#ef444420', keys: ['humid', 'Humid', 'Humidity'] },
    pressure: { label: 'Pressure', color: '#553ce6ff', bg: '#8959e2c9', keys: ['pressure', 'Pressure'], hidden: true },
    temp: { label: 'Temp', color: '#000000ff', bg: '#c5c5c520', keys: ['temp', 'Temp', 'Temperature'] }
};

const SENSOR_KEYS = Object.keys(SENSOR_METADATA);
let todayDate = new Date().toISOString().split("T")[0];

// State Management
let dailyData = SENSOR_KEYS.reduce((acc, k) => ({ ...acc, [k]: [] }), {});
let fullHistory = { labels: [], datasets: SENSOR_KEYS.map(() => []) };

// ==========================================
// 2. CHART INITIALIZATION
// ==========================================
const myChart = new Chart(els.chartCtx, {
    type: 'line',
    data: {
        labels: [],
        datasets: SENSOR_KEYS.map(key => ({
            label: SENSOR_METADATA[key].label,
            borderColor: SENSOR_METADATA[key].color,
            backgroundColor: SENSOR_METADATA[key].bg,
            data: [],
            borderWidth: 2, tension: 0.3, pointRadius: 3,
            hidden: SENSOR_METADATA[key].hidden || false
        }))
    },
    options: {
        responsive: true,
        maintainAspectRatio: false, // ป้องกันกราฟแบนในมือถือ
        plugins: {
            legend: { position: 'top' },
            title: { display: true, text: 'สถิติคุณภาพอากาศ' }
        },
        scales: { y: { beginAtZero: true } }
    }
});

// ==========================================
// 3. UTILITY FUNCTIONS
// ==========================================
const avg = arr => {
    // กรองค่า NaN หรือ null ออกก่อนคำนวณ
    const validData = arr?.filter(v => v !== null && !isNaN(v));
    if (!validData || !validData.length) return null;
    return (validData.reduce((a, b) => +a + +b, 0) / validData.length).toFixed(1);
};

const extractValue = (sourceObj, possibleKeys) => {
    for (let k of possibleKeys) {
        const val = sourceObj[k];
        if (val !== undefined && val !== null) {
            // เช็คว่าเป็น Object { value: ... } หรือไม่
            let raw = (typeof val === 'object' && 'value' in val) ? val.value : val;

            // แปลงเป็นตัวเลข และป้องกันค่า "N/A"
            let num = Number(raw);
            return isNaN(num) ? null : num;
        }
    }
    return null;
};

const updateChart = (labels, datasetsData, title) => {
    myChart.data.labels = labels;
    myChart.data.datasets.forEach((ds, i) => ds.data = datasetsData[i]);
    if (title) myChart.options.plugins.title.text = title;
    myChart.update();
};

const getDatesInRange = (startDate, endDate) => {
    const dates = [];
    const current = new Date(startDate);
    const end = new Date(endDate);
    while (current <= end) {
        dates.push(new Date(current).toISOString().split('T')[0]);
        current.setDate(current.getDate() + 1);
    }
    return dates;
};

// ==========================================
// 4. CORE LOGIC (Process & Save)
// ==========================================
function filterByDateRange() {
    const s = els.start.value;
    const e = els.end.value;

    if (!s || !e) return alert("กรุณาเลือกวันเริ่มต้นและวันสิ้นสุด");
    if (s > e) return alert("วันเริ่มต้น ต้องน้อยกว่า วันสิ้นสุด");

    const rangeLabels = getDatesInRange(s, e);
    const rangeDatasets = SENSOR_KEYS.map(() => []);

    rangeLabels.forEach(date => {
        const historyIndex = fullHistory.labels.indexOf(date);

        if (historyIndex !== -1) {
            fullHistory.datasets.forEach((ds, i) => rangeDatasets[i].push(ds[historyIndex]));
        } else if (date === todayDate) {
            SENSOR_KEYS.forEach((key, i) => {
                rangeDatasets[i].push(avg(dailyData[key]));
            });
        } else {
            rangeDatasets.forEach(ds => ds.push(null));
        }
    });

    if (!rangeDatasets.some(ds => ds.some(val => val !== null))) {
        return alert("ไม่พบข้อมูลในช่วงวันที่เลือก");
    }

    updateChart(rangeLabels, rangeDatasets, `ข้อมูลวันที่ ${s} ถึง ${e}`);
}

function resetGraph() {
    let allLabels = [...fullHistory.labels];
    let allData = fullHistory.datasets.map(ds => [...ds]);

    if (allLabels.at(-1) !== todayDate) {
        allLabels.push(todayDate);
        SENSOR_KEYS.forEach((key, i) => allData[i].push(avg(dailyData[key])));
    }

    els.start.value = "";
    els.end.value = "";
    updateChart(allLabels, allData, `สถิติทั้งหมด (${allLabels.length} วันล่าสุด)`);
}

function saveDailyLog(date, dataSrc) {
    const hasData = Object.values(dataSrc).some(arr => arr.some(v => v !== null));
    if (!hasData) return;

    const log = { date, timestamp: Date.now() };
    SENSOR_KEYS.forEach(key => {
        log[key.toLowerCase()] = avg(dataSrc[key]) || 0;
    });

    // ตรวจสอบก่อนว่ามีข้อมูลของวันนี้ใน Firebase หรือยัง
    db.ref("daily_log/" + date).once("value", (snapshot) => {
        if (!snapshot.exists()) {
            // ใช้ update แทน set เพื่อไม่ให้ลบข้อมูลเดิม
            db.ref("daily_log/" + date).update(log);
            console.log(`บันทึกข้อมูลวันที่ ${date} เรียบร้อย`);
        } else {
            console.log(`ข้อมูลวันที่ ${date} มีอยู่แล้ว ไม่บันทึกซ้ำ`);
        }
    });

    // อัพเดต UI เหมือนเดิม
    if (!fullHistory.labels.includes(date)) {
        fullHistory.labels.push(date);
        SENSOR_KEYS.forEach((key, i) => fullHistory.datasets[i].push(log[key.toLowerCase()]));
        appendLogRow(date, log);
    }
}

// ==========================================
// 5. UI UPDATES
// ==========================================
const generateCells = (dataObj) => {
    const getValue = (key) => {
        let val;
        if (Array.isArray(dataObj[key])) val = avg(dataObj[key]);
        else val = dataObj[key] || dataObj[key.toLowerCase()];
        return val !== undefined && val !== null ? val : "-";
    };
    return SENSOR_KEYS.map(key => `<td>${getValue(key)}</td>`).join('');
};

function showTodayRow() {
    let tr = document.getElementById("row-today");
    if (!tr) {
        tr = document.createElement("tr");
        tr.id = "row-today";
        tr.className = "today";
        els.tbody.prepend(tr);
    }
    tr.innerHTML = `<td>${todayDate} (วันนี้)</td>` + generateCells(dailyData);
}

// แก้ไขฟังก์ชันนี้ (อยู่ที่ส่วนที่ 5. UI UPDATES)
function appendLogRow(date, logData) {
    // เช็คว่ามีแถวนี้อยู่แล้วหรือยัง
    if (document.getElementById(`row-${date}`)) return;

    const tr = document.createElement("tr");
    tr.id = `row-${date}`;
    tr.innerHTML = `<td>${date}</td>` + generateCells(logData);

    const todayRow = document.getElementById("row-today");

    if (todayRow) {
        // กรณีมีแถว "วันนี้" อยู่แล้ว: ให้แทรกข้อมูลใหม่ต่อท้ายแถว "วันนี้" ทันที
        // (ผลลัพธ์: วันนี้ -> วันที่ใหม่สุด -> วันที่เก่าลงไปเรื่อยๆ)
        els.tbody.insertBefore(tr, todayRow.nextSibling);
    } else {
        // กรณีโหลดครั้งแรก (ยังไม่มีแถววันนี้): ให้ใส่ไว้บนสุดเสมอ
        // (พอลูปทำงานจาก เก่า->ใหม่ การ Prepend จะทำให้ "ใหม่สุด" อยู่บน)
        els.tbody.prepend(tr);
    }
}

// ==========================================
// 6. FIREBASE LISTENERS
// ==========================================
db.ref("daily_log").limitToLast(30).once("value").then(snap => {
    fullHistory = { labels: [], datasets: SENSOR_KEYS.map(() => []) }; 
    
    if (snap.exists()) {
        const logs = snap.val();
        Object.keys(logs).sort().forEach(date => {
            fullHistory.labels.push(date);
            const l = logs[date];
            SENSOR_KEYS.forEach((key, i) => {
                let val = l[key.toLowerCase()];
                if (val === "N/A") val = null;
                fullHistory.datasets[i].push(val || null);
            });
            if (date !== todayDate) appendLogRow(date, l);
        });
    }

    // ตรวจสอบว่าวันนี้มีข้อมูลใน Firebase หรือยัง
    db.ref("daily_log/" + todayDate).once("value", (snapshot) => {
        if (!snapshot.exists() && Object.values(dailyData).some(arr => arr.length > 0)) {
            // ถ้ายังไม่มีและมีข้อมูลรายวัน ให้บันทึก
            saveDailyLog(todayDate, dailyData);
        }
    });
    
    showTodayRow();
    resetGraph(); 
});

db.ref("parking").on("value", snap => {
    if (!snap.exists()) return;
    const d = snap.val();
    const now = new Date().toISOString().split("T")[0];

    if (now !== todayDate) {
        saveDailyLog(todayDate, dailyData);
        dailyData = SENSOR_KEYS.reduce((acc, k) => ({ ...acc, [k]: [] }), {});
        todayDate = now;
        localStorage.setItem("todayDate", todayDate);
        document.getElementById("row-today")?.remove();
    }

    SENSOR_KEYS.forEach(key => {
        // ใช้ metadata.keys ในการค้นหา (เช่น PM2dot5)
        const val = extractValue(d, SENSOR_METADATA[key].keys);
        if (val !== null) dailyData[key].push(val);
    });

    showTodayRow();
    localStorage.setItem("dailyData", JSON.stringify(dailyData));
});

// ==========================================
// 7. MENU & STATUS LOGIC
// ==========================================
// Hamburger Menu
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

const ESP_TIMEOUT = 8;
const statusEl = document.getElementById("esp-status");

let currentState = null;
let lastSeen = null;

db.ref("status/lastSeen").on("value", (snapshot) => {
    lastSeen = snapshot.val();
});

function setStatus(online) {
    if (currentState === online) return;
    currentState = online;

    if (online) {
        statusEl.textContent = "● เชื่อมต่อสำเร็จ";
        statusEl.classList.add("online");
        statusEl.classList.remove("offline");
    } else {
        statusEl.textContent = "● ขาดการเชื่อมต่อ";
        statusEl.classList.add("offline");
        statusEl.classList.remove("online");
    }
}

setInterval(() => {
    if (!lastSeen) return;
    const now = Math.floor(Date.now() / 1000);
    setStatus(now - lastSeen <= ESP_TIMEOUT);
}, 1000);