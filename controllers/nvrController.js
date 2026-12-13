import onvif from "node-onvif";
import db from "../database/sqlite.js";

// STATUS SCAN NVR PER USER
const nvrScanStatus = new Map();

// ======================================
// DETEKSI MEREK NVR
// ======================================
const detectNVRBrand = (manufacturer = "", model = "", name = "") => {
  const identity = `${manufacturer} ${model} ${name}`.toLowerCase();

  if (identity.includes("dahua")) {
    return "Dahua";
  }

  if (identity.includes("hikvision") || identity.includes("hik vision")) {
    return "Hikvision";
  }

  return "Unknown";
};

// ======================================
// CEK APAKAH PERANGKAT NVR
// ======================================
const isNVRDevice = (manufacturer, model, name) => {
  const identity = `${manufacturer} ${model} ${name}`.toLowerCase();

  return (
    identity.includes("nvr") ||
    identity.includes("network video recorder") ||
    identity.includes("dahua") ||
    identity.includes("hikvision")
  );
};

// ======================================
// UPDATE STATUS SCAN
// ======================================
const updateScanStatus = (username, data) => {
  const current = nvrScanStatus.get(username) || {};

  nvrScanStatus.set(username, {
    ...current,
    ...data,
  });
};

// ======================================
// SIMPAN ATAU UPDATE NVR
// ======================================
const saveNVR = (data) => {
  const existing = db
    .prepare(
      `
      SELECT nvrid
      FROM nvrs
      WHERE userid = ?
        AND ip = ?
    `,
    )
    .get(data.userid, data.ip);

  if (existing) {
    db.prepare(
      `
      UPDATE nvrs
      SET
        name = ?,
        brand = ?,
        port = ?,
        rtsp_port = ?,
        model = ?,
        firmwareVersion = ?,
        serialNumber = ?
      WHERE nvrid = ?
    `,
    ).run(
      data.name,
      data.brand,
      data.port,
      "554",
      data.model,
      data.firmwareVersion,
      data.serialNumber,
      existing.nvrid,
    );

    return {
      nvrid: existing.nvrid,
      updated: true,
    };
  }

  db.prepare(
    `
    INSERT INTO nvrs (
      userid,
      name,
      brand,
      ip,
      port,
      rtsp_port,
      model,
      firmwareVersion,
      serialNumber
    )
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `,
  ).run(
    data.userid,
    data.name,
    data.brand,
    data.ip,
    data.port,
    "554",
    data.model,
    data.firmwareVersion,
    data.serialNumber,
  );

  // Ambil ID TEXT yang dibuat oleh SQLite
  const inserted = db
    .prepare(
      `
      SELECT nvrid
      FROM nvrs
      WHERE userid = ?
        AND ip = ?
    `,
    )
    .get(data.userid, data.ip);

  return {
    nvrid: inserted.nvrid,
    updated: false,
  };
};

// ======================================
// PROSES SCAN DI BACKGROUND
// ======================================
const executeNVRScan = async (userId, username) => {
  let savedCount = 0;
  let updatedCount = 0;
  let skippedCount = 0;

  try {
    // ======================================
    // 1. MEMULAI ONVIF PROBE
    // ======================================
    updateScanStatus(username, {
      scanning: true,
      progress: 5,
      message: "Mempersiapkan pemindaian jaringan...",
    });

    console.log(`[NVR SCAN] Memulai scan untuk ${username}`);

    updateScanStatus(username, {
      progress: 10,
      message: "Mencari perangkat ONVIF...",
    });

    const devices = await new Promise((resolve) => {
      let finished = false;
      const foundDevices = [];

      const finish = (result) => {
        if (finished) return;

        finished = true;
        clearTimeout(timer);
        resolve(result);
      };

      const timer = setTimeout(() => {
        console.log("[NVR SCAN] Timeout ONVIF probe");
        finish(foundDevices);
      }, 30000);

      onvif
        .startProbe()
        .then((result) => {
          if (Array.isArray(result)) {
            foundDevices.push(...result);
          }

          finish(foundDevices);
        })
        .catch((error) => {
          console.error("[NVR SCAN] ONVIF Error:", error);
          finish(foundDevices);
        });
    });

    console.log(`[NVR SCAN] Ditemukan ${devices.length} perangkat ONVIF`);

    updateScanStatus(username, {
      progress: 20,
      message: `Ditemukan ${devices.length} perangkat. Memeriksa perangkat...`,
    });

    // ======================================
    // 2. JIKA TIDAK ADA PERANGKAT
    // ======================================
    if (devices.length === 0) {
      updateScanStatus(username, {
        scanning: false,
        progress: 100,
        success: true,
        message: "Tidak ditemukan perangkat ONVIF.",
        savedCount: 0,
        updatedCount: 0,
        skippedCount: 0,
      });

      return;
    }

    // ======================================
    // 3. PROSES SETIAP PERANGKAT
    // ======================================
    const totalDevices = devices.length;

    for (let i = 0; i < totalDevices; i++) {
      const item = devices[i];

      try {
        const xaddr = item.xaddrs?.[0];

        if (!xaddr) {
          skippedCount++;
          continue;
        }

        const url = new URL(xaddr);

        const ip = url.hostname;

        const port = url.port || (url.protocol === "https:" ? "443" : "80");

        let manufacturer = "";
        let model = item.hardware || "";
        let firmwareVersion = "";
        let serialNumber = "";

        const name = item.name || `NVR ${ip}`;

        // ======================================
        // UPDATE PROGRESS
        // ======================================
        const progress = 20 + Math.round(((i + 1) / totalDevices) * 65);

        updateScanStatus(username, {
          scanning: true,
          progress,
          message: `Memeriksa perangkat ${ip} (${i + 1}/${totalDevices})...`,
        });

        // ======================================
        // 4. AMBIL INFORMASI ONVIF
        // ======================================
        try {
          const device = new onvif.OnvifDevice({
            xaddr,
            user: "",
            pass: "",
          });

          await device.init();

          const info = await device.getInformation();

          manufacturer = info.Manufacturer || manufacturer;
          model = info.Model || model;
          firmwareVersion = info.FirmwareVersion || "";
          serialNumber = info.SerialNumber || "";
        } catch (error) {
          console.log(
            `[NVR SCAN] Informasi ${ip} tidak tersedia:`,
            error.message,
          );
        }

        // ======================================
        // 5. IDENTIFIKASI MEREK
        // ======================================
        const brand = detectNVRBrand(manufacturer, model, name);

        console.log("[NVR SCAN] Perangkat:", {
          ip,
          name,
          manufacturer,
          model,
          brand,
        });

        // ======================================
        // 6. FILTER NVR
        // ======================================
        if (!isNVRDevice(manufacturer, model, name)) {
          console.log(`[NVR SCAN] ${ip} bukan NVR`);

          skippedCount++;
          continue;
        }

        // ======================================
        // 7. SIMPAN DATABASE
        // ======================================
        const result = saveNVR({
          userid: userId,
          name,
          brand,
          ip,
          port: String(port),
          model,
          firmwareVersion,
          serialNumber,
        });

        if (result.updated) {
          updatedCount++;
        } else {
          savedCount++;
        }

        console.log("[NVR SCAN] NVR tersimpan:", result);
      } catch (error) {
        console.error("[NVR SCAN] Gagal memproses perangkat:", error);

        skippedCount++;
      }
    }

    // ======================================
    // 8. SCAN SELESAI
    // ======================================
    updateScanStatus(username, {
      scanning: false,
      progress: 100,
      success: true,
      message: `Scan selesai. ${savedCount} NVR baru ditemukan.`,
      savedCount,
      updatedCount,
      skippedCount,
    });

    console.log("[NVR SCAN] SELESAI:", {
      savedCount,
      updatedCount,
      skippedCount,
    });
  } catch (error) {
    console.error("[NVR SCAN ERROR]", error);

    updateScanStatus(username, {
      scanning: false,
      progress: 100,
      success: false,
      message: `Scan NVR gagal: ${error.message}`,
      savedCount,
      updatedCount,
      skippedCount,
    });
  }
};

// ======================================
// START SCAN NVR
// ======================================
export const scanNVR = (req, res) => {
  const userId = req.session.user?.id;
  const username = req.session.user?.username;

  if (!userId || !username) {
    return res.status(401).json({
      success: false,
      message: "Unauthorized",
    });
  }

  const currentScan = nvrScanStatus.get(username);

  // CEK APAKAH SCAN MASIH BERJALAN
  if (currentScan?.scanning) {
    return res.json({
      success: true,
      scanning: true,
      message: "Scan NVR sedang berjalan.",
      progress: currentScan.progress,
    });
  }

  // RESET STATUS SCAN
  nvrScanStatus.set(username, {
    scanning: true,
    progress: 0,
    success: true,
    message: "Memulai scan NVR...",
    savedCount: 0,
    updatedCount: 0,
    skippedCount: 0,
  });

  // KIRIM RESPONS SEGERA KE FRONTEND
  res.json({
    success: true,
    scanning: true,
    progress: 0,
    message: "Scan NVR dimulai.",
  });

  // JALANKAN SCAN DI BACKGROUND
  setImmediate(() => {
    executeNVRScan(userId, username);
  });
};

// ======================================
// API PROGRESS SCAN NVR
// ======================================
export const getNVRScanProgress = (req, res) => {
  const username = req.session.user?.username;

  if (!username) {
    return res.status(401).json({
      success: false,
      message: "Unauthorized",
    });
  }

  const status = nvrScanStatus.get(username);

  if (!status) {
    return res.json({
      scanning: false,
      progress: 0,
      success: true,
      message: "Belum ada proses scan NVR.",
    });
  }

  return res.json(status);
};

// ======================================
// DAFTAR NVR
// ======================================
export const nvrList = (req, res) => {
  try {
    const userId = req.session.user?.id;

    if (!userId) {
      return res.redirect("/login");
    }

    const nvrs = db
      .prepare(
        `
        SELECT *
        FROM nvrs
        WHERE userid = ?
        ORDER BY nvrid DESC
      `,
      )
      .all(userId);

    return res.render("nvr.ejs", {
      layout: "layouts/admin-layouts.ejs",
      title: "Daftar NVR",
      nvrs,
      msg: req.flash("msg"),
      error: req.flash("error"),
    });
  } catch (error) {
    console.error("NVR LIST ERROR:", error);

    req.flash("error", "Gagal mengambil daftar NVR.");

    return res.redirect("/");
  }
};
