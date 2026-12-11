async function init() {
  const grid = document.getElementById("grid");

  if (!grid) {
    console.error("Elemen #grid tidak ditemukan");
    return;
  }

  grid.innerHTML = "";

  // URL: /stream/:id/preview
  const pathParts = window.location.pathname.split("/");
  const streamId = pathParts[2];

  if (!streamId) {
    console.error("Streaming ID tidak ditemukan");
    return;
  }

  try {
    const res = await fetch(
      `/api/stream/${streamId}/cameras?time=${Date.now()}`,
      { cache: "no-store" },
    );

    if (!res.ok) {
      throw new Error("Gagal mengambil data kamera");
    }

    const response = await res.json();

    // Mendukung API yang mengembalikan array langsung
    // maupun object { cameras: [...] }
    const cams = Array.isArray(response) ? response : response.cameras || [];

    if (cams.length === 0) {
      grid.innerHTML = "<p>Tidak ada kamera dalam streaming ini.</p>";
      return;
    }

    cams.forEach((cam) => {
      // SQLite menggunakan cameraid
      const cameraId = cam.cameraid ?? cam.id;

      if (!cameraId) {
        console.error("Camera ID tidak ditemukan:", cam);
        return;
      }

      // Normalisasi ID agar kode lama tetap bisa digunakan
      cam.id = cameraId;

      const card = document.createElement("div");
      card.className = "cam";

      card.innerHTML = `
        <div class="cam-card">

          <div class="cam-header">
            <span class="esp-status" id="esp-status-${cameraId}">
              ⚪ Unknown
            </span>
          </div>

          <div class="canvas-wrap">

            <iframe
              id="frame-${cameraId}"
              src=""
              allow="autoplay; fullscreen"
              style="width:100%; height:100%; border:none;">
            </iframe>

            <div class="loading-overlay" id="loading-${cameraId}">
              Loading video...
            </div>

            <div class="rec-indicator" id="rec-${cameraId}"
              style="display:none;">
              REC
            </div>

            <div class="live-indicator" id="live-${cameraId}"
              style="display:none;">
              📡 LIVE - ${cam.name || `Camera ${cameraId}`}
            </div>

          </div>

          <div class="actions">

            <button id="btn-preview-${cameraId}">
              <i class="bi bi-play-fill"></i> ON CAM
            </button>

            <button id="btn-stop-${cameraId}" disabled>
              <i class="bi bi-stop-circle-fill"></i> OFF CAM
            </button>

            <button id="btn-rec-${cameraId}" disabled>
              <i class="bi bi-record-circle-fill"></i> Rec
            </button>

            <button id="btn-stoprec-${cameraId}" disabled>
              <i class="bi bi-stop-circle"></i> Stop
            </button>

            <button id="btn-espon-${cameraId}" disabled>
              🔌 POMPA ON
            </button>

            <button id="btn-espoff-${cameraId}" disabled>
              ⚡ POMPA OFF
            </button>

          </div>
        </div>
      `;

      grid.appendChild(card);

      setupCamera(cam, card);
    });
  } catch (error) {
    console.error("Gagal memuat kamera:", error);
    grid.innerHTML = "<p>Gagal memuat daftar kamera.</p>";
  }
}

// ========================================
// UPDATE STATUS ESP
// ========================================

async function updateESPStatus(cam) {
  const cameraId = cam.id;

  const el = document.getElementById(`esp-status-${cameraId}`);
  const btnOn = document.getElementById(`btn-espon-${cameraId}`);
  const btnOff = document.getElementById(`btn-espoff-${cameraId}`);

  if (!el || !btnOn || !btnOff) return;

  if (!cam.ip_esp) {
    el.innerHTML = "⚪ ESP IP belum diatur";
    btnOn.disabled = true;
    btnOff.disabled = true;
    return;
  }

  try {
    const res = await fetch(
      `/api/esp/status?ip=${encodeURIComponent(cam.ip_esp)}`,
    );

    if (!res.ok) {
      throw new Error("ESP tidak merespons");
    }

    const data = await res.json();

    if (data.relay === "on") {
      el.innerHTML = "🟢 POMPA SANYO ON";

      btnOn.disabled = true;
      btnOff.disabled = false;
    } else if (data.relay === "off") {
      el.innerHTML = "⚫ POMPA SANYO OFF";

      btnOn.disabled = false;
      btnOff.disabled = true;
    } else {
      el.innerHTML = "🔴 SOCKET HANGUP";

      btnOn.disabled = true;
      btnOff.disabled = true;
    }
  } catch (error) {
    el.innerHTML = "🔴 SOCKET HANGUP";

    btnOn.disabled = true;
    btnOff.disabled = true;

    console.error(`ESP Camera ${cameraId}:`, error);
  }
}

// ========================================
// SETUP CAMERA
// ========================================

function setupCamera(cam, card) {
  const cameraId = cam.id;

  const frame = card.querySelector(`#frame-${cameraId}`);
  const loader = card.querySelector(`#loading-${cameraId}`);
  const liveIndicator = card.querySelector(`#live-${cameraId}`);
  const recIndicator = card.querySelector(`#rec-${cameraId}`);

  const btnPreview = card.querySelector(`#btn-preview-${cameraId}`);
  const btnStop = card.querySelector(`#btn-stop-${cameraId}`);
  const btnRec = card.querySelector(`#btn-rec-${cameraId}`);
  const btnStopRec = card.querySelector(`#btn-stoprec-${cameraId}`);
  const btnEspOn = card.querySelector(`#btn-espon-${cameraId}`);
  const btnEspOff = card.querySelector(`#btn-espoff-${cameraId}`);

  let isRecording = false;
  let recBlink = false;

  // URL MediaMTX
  const streamUrl = `http://${location.hostname}:8889/cam${cameraId}`;

  // ========================================
  // STATUS ESP
  // ========================================

  updateESPStatus(cam);

  const espInterval = setInterval(() => {
    updateESPStatus(cam);
  }, 2000);

  // ========================================
  // BLINK RECORDING
  // ========================================

  const recInterval = setInterval(() => {
    if (!isRecording || !recIndicator) return;

    recBlink = !recBlink;
    recIndicator.style.opacity = recBlink ? "1" : "0.3";
  }, 500);

  // ========================================
  // START CAMERA
  // ========================================

  async function startCam() {
    loader.style.display = "flex";

    frame.src = streamUrl;

    liveIndicator.style.display = "flex";

    btnPreview.disabled = true;
    btnStop.disabled = false;
    btnRec.disabled = false;

    btnEspOn.disabled = false;
    btnEspOff.disabled = true;

    // Matikan pompa saat kamera dinyalakan
    if (cam.ip_esp) {
      try {
        await fetch(`/api/esp/off?ip=${encodeURIComponent(cam.ip_esp)}`);

        await updateESPStatus(cam);
      } catch (error) {
        console.error("Gagal mematikan pompa:", error);
      }
    }

    // Sembunyikan loading setelah beberapa detik
    setTimeout(() => {
      loader.style.display = "none";
    }, 2000);
  }

  // ========================================
  // STOP CAMERA
  // ========================================

  function stopCam() {
    frame.src = "";

    loader.style.display = "none";
    liveIndicator.style.display = "none";

    btnPreview.disabled = false;
    btnStop.disabled = true;

    btnRec.disabled = true;

    // Jika masih merekam, tombol Stop Recording tetap aktif
    btnStopRec.disabled = !isRecording;

    btnEspOn.disabled = true;
    btnEspOff.disabled = true;
  }

  // ========================================
  // START RECORDING
  // ========================================

  async function startRecording() {
    try {
      const res = await fetch(`/start-record/${cameraId}`);

      if (!res.ok) {
        throw new Error("Gagal memulai recording");
      }

      isRecording = true;

      recIndicator.style.display = "flex";

      liveIndicator.style.display = "none";

      btnRec.disabled = true;
      btnStopRec.disabled = false;
    } catch (error) {
      console.error(error);

      Swal.fire({
        icon: "error",
        title: "Recording gagal dimulai",
      });
    }
  }

  // ========================================
  // STOP RECORDING
  // ========================================

  async function stopRecording() {
    try {
      const res = await fetch(`/stop-record/${cameraId}`);

      if (!res.ok) {
        throw new Error("Gagal menghentikan recording");
      }

      isRecording = false;

      recIndicator.style.display = "none";
      recIndicator.style.opacity = "1";

      if (frame.src && frame.src !== "about:blank") {
        liveIndicator.style.display = "flex";
      }

      btnRec.disabled = !frame.src;
      btnStopRec.disabled = true;

      Swal.fire({
        icon: "info",
        title: "Recording stopped",
        timer: 1300,
        showConfirmButton: false,
      });
    } catch (error) {
      console.error(error);

      Swal.fire({
        icon: "error",
        title: "Gagal menghentikan recording",
      });
    }
  }

  // ========================================
  // POMPA ON
  // ========================================

  async function pumpOn() {
    try {
      const res = await fetch(
        `/api/esp/on?ip=${encodeURIComponent(cam.ip_esp)}`,
      );

      if (!res.ok) {
        throw new Error("Gagal menyalakan pompa");
      }

      await updateESPStatus(cam);

      Swal.fire({
        icon: "success",
        title: "SANYO ON",
        timer: 1000,
        showConfirmButton: false,
      });
    } catch (error) {
      console.error(error);

      Swal.fire({
        icon: "error",
        title: "Gagal menyalakan pompa",
      });
    }
  }

  // ========================================
  // POMPA OFF
  // ========================================

  async function pumpOff() {
    try {
      const res = await fetch(
        `/api/esp/off?ip=${encodeURIComponent(cam.ip_esp)}`,
      );

      if (!res.ok) {
        throw new Error("Gagal mematikan pompa");
      }

      await updateESPStatus(cam);

      Swal.fire({
        icon: "warning",
        title: "SANYO OFF",
        timer: 1000,
        showConfirmButton: false,
      });
    } catch (error) {
      console.error(error);

      Swal.fire({
        icon: "error",
        title: "Gagal mematikan pompa",
      });
    }
  }

  // ========================================
  // EVENT LISTENERS
  // ========================================

  btnPreview.addEventListener("click", startCam);
  btnStop.addEventListener("click", stopCam);

  btnRec.addEventListener("click", startRecording);
  btnStopRec.addEventListener("click", stopRecording);

  btnEspOn.addEventListener("click", pumpOn);
  btnEspOff.addEventListener("click", pumpOff);

  // Bersihkan interval jika card dihapus
  card.addEventListener("remove", () => {
    clearInterval(espInterval);
    clearInterval(recInterval);
  });
}

// ========================================
// INIT
// ========================================

init();
