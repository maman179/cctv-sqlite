import onvif from "node-onvif";
import db from "../database/sqlite.js";

// STATUS SCAN NVR
const nvrScanStatus = new Map();

// DETEKSI MEREK NVR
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

// CEK APAKAH PERANGKAT MERUPAKAN NVR
const isNVRDevice = (manufacturer, model, name) => {
  const identity = `${manufacturer} ${model} ${name}`.toLowerCase();

  return (
    identity.includes("nvr") ||
    identity.includes("network video recorder") ||
    identity.includes("dahua") ||
    identity.includes("hikvision")
  );
};

// SIMPAN ATAU UPDATE NVR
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
        model = ?,
        firmwareVersion = ?,
        serialNumber = ?
      WHERE nvrid = ?
    `,
    ).run(
      data.name,
      data.brand,
      data.port,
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

  const result = db
    .prepare(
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
    )
    .run(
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

  return {
    nvrid: Number(result.lastInsertRowid),
    updated: false,
  };
};

// SCAN NVR ONVIF
export const scanNVR = async (req, res) => {
  const userId = req.session.user?.id;
  const username = req.session.user?.username;

  if (!userId || !username) {
    return res.status(401).send("Unauthorized");
  }

  const currentScan = nvrScanStatus.get(username);

  if (currentScan?.scanning) {
    return res.json({
      status: "busy",
      progress: currentScan.progress,
      message: currentScan.message,
    });
  }

  nvrScanStatus.set(username, {
    scanning: true,
    progress: 0,
    message: "Memulai scan NVR...",
  });

  try {
    // =====================================================
    // 1. ONVIF PROBE
    // =====================================================

    nvrScanStatus.set(username, {
      scanning: true,
      progress: 10,
      message: "Mencari perangkat ONVIF...",
    });

    const devices = await new Promise((resolve) => {
      let finished = false;
      const foundDevices = [];

      const finish = (result) => {
        if (finished) return;

        finished = true;
        resolve(result);
      };

      const timer = setTimeout(() => {
        finish(foundDevices);
      }, 30000);

      onvif
        .startProbe()
        .then((result) => {
          clearTimeout(timer);

          if (Array.isArray(result)) {
            foundDevices.push(...result);
          }

          finish(foundDevices);
        })
        .catch((error) => {
          clearTimeout(timer);

          console.error("ONVIF NVR Probe Error:", error);

          finish(foundDevices);
        });
    });

    console.log("HASIL SCAN NVR:", devices.length);

    // =====================================================
    // 2. JIKA TIDAK ADA PERANGKAT
    // =====================================================

    if (devices.length === 0) {
      nvrScanStatus.set(username, {
        scanning: false,
        progress: 100,
        message: "Tidak ditemukan perangkat ONVIF.",
      });

      req.flash("error", "Tidak ditemukan perangkat ONVIF.");

      return res.redirect("/list");
    }

    // =====================================================
    // 3. PROSES PERANGKAT
    // =====================================================

    let savedCount = 0;
    let updatedCount = 0;
    let skippedCount = 0;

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

        let manufacturer = item.location || "";
        let model = item.hardware || "";
        let firmwareVersion = "";
        let serialNumber = "";

        const name = item.name || `NVR ${ip}`;

        // =================================================
        // 4. AMBIL INFORMASI ONVIF
        // =================================================

        nvrScanStatus.set(username, {
          scanning: true,
          progress: 10 + Math.round(((i + 1) / totalDevices) * 70),
          message: `Memeriksa perangkat ${ip}...`,
        });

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
            `Informasi ONVIF tidak dapat diambil dari ${ip}:`,
            error.message,
          );
        }

        // =================================================
        // 5. IDENTIFIKASI MEREK
        // =================================================

        const brand = detectNVRBrand(manufacturer, model, name);

        console.log("PERANGKAT DITEMUKAN:", {
          ip,
          name,
          manufacturer,
          model,
          brand,
        });

        // =================================================
        // 6. FILTER NVR
        // =================================================

        if (!isNVRDevice(manufacturer, model, name)) {
          console.log(`Perangkat ${ip} bukan NVR.`);
          skippedCount++;
          continue;
        }

        // =================================================
        // 7. SIMPAN DATABASE
        // =================================================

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

        console.log("NVR TERSIMPAN:", result);
      } catch (error) {
        console.error("Gagal memproses NVR:", error);
        skippedCount++;
      }
    }

    // =====================================================
    // 8. SELESAI
    // =====================================================

    nvrScanStatus.set(username, {
      scanning: false,
      progress: 100,
      message: `Scan selesai. ${savedCount} NVR baru ditemukan.`,
    });

    req.flash(
      "msg",
      `Scan NVR selesai. ${savedCount} NVR baru, ${updatedCount} diperbarui, ${skippedCount} dilewati.`,
    );

    return res.redirect("/nvr");
  } catch (error) {
    console.error("SCAN NVR ERROR:", error);

    nvrScanStatus.set(username, {
      scanning: false,
      progress: 0,
      message: "Scan NVR gagal.",
    });

    req.flash("error", "Scan NVR gagal: " + error.message);

    return res.redirect("/nvr");
  }
};

// API PROGRESS SCAN NVR
export const getNVRScanProgress = (req, res) => {
  const username = req.session.user?.username;

  if (!username) {
    return res.status(401).json({
      error: "Unauthorized",
    });
  }

  const status = nvrScanStatus.get(username);

  if (!status) {
    return res.json({
      scanning: false,
      progress: 0,
      message: "Belum ada proses scan NVR.",
    });
  }

  return res.json(status);
};

// DAFTAR NVR BERDASARKAN USER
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
