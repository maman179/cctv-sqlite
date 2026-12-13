import onvif from "node-onvif";
import db from "../database/sqlite.js";
import { body, validationResult } from "express-validator";
import { restartMediaMTX } from "../services/mediamtxService.js";
import { reloadFFmpeg } from "../services/ffmpegService.js";
import { randomBytes } from "crypto";

// =====================================================
// HELPER
// =====================================================

// STATUS SCAN ONVIF
const scanStatus = new Map();

// GENERATE ID OBJECTID 24 KARAKTER
const generateId = () => {
  return randomBytes(12).toString("hex");
};

// NORMALISASI ID
const normalizeId = (id) => {
  return String(id || "").trim();
};

// MEMBUAT URL RTSP
const buildRtspUrl = (protocol, username, password, ip, port, path) => {
  const safeUsername = encodeURIComponent(username || "");
  const safePassword = encodeURIComponent(password || "");

  return `${protocol}://${safeUsername}:${safePassword}@${ip}:${port}${path}`;
};

// QUERY KAMERA BERDASARKAN USER
const getUserCameras = (userId) => {
  return db
    .prepare(
      `
      SELECT DISTINCT c.*
      FROM cameras c
      JOIN groupdetails gd ON gd.cameraid = c.cameraid
      JOIN groups g ON g.groupid = gd.idgroup
      JOIN streamings s ON s.streamingid = g.idstreaming
      WHERE s.userid = ?
      ORDER BY c.cameraid ASC
      `,
    )
    .all(userId);
};

// CEK KAMERA BERDASARKAN ID DAN USER
const getUserCamera = (cameraId, userId) => {
  return db
    .prepare(
      `
      SELECT DISTINCT c.*
      FROM cameras c
      JOIN user_cameras uc ON uc.cameraid = c.cameraid
      WHERE c.cameraid = ?
        AND uc.userid = ?
      `,
    )
    .get(cameraId, userId);
};

// =====================================================
// DAFTAR KAMERA
// =====================================================

export const cameraList = (req, res) => {
  try {
    const userId = req.session.user?.id;

    if (!userId) {
      return res.redirect("/login");
    }

    const cameras = getUserCameras(userId);

    return res.render("camera.ejs", {
      layout: "layouts/admin-layouts.ejs",
      title: "Daftar Kamera",
      cameras,
      msg: req.flash("msg"),
      error: req.flash("error"),
    });
  } catch (error) {
    console.error("Gagal mengambil daftar kamera:", error);

    req.flash("error", "Gagal mengambil daftar kamera");

    return res.redirect("/");
  }
};

// =====================================================
// VALIDASI TAMBAH KAMERA MANUAL
// =====================================================

export const validateManualCamera = [
  body("name").trim().notEmpty().withMessage("Nama kamera wajib diisi"),

  body("name").custom((value) => {
    const duplicate = db
      .prepare(
        `
        SELECT cameraid
        FROM cameras
        WHERE name = ?
        `,
      )
      .get(value);

    if (duplicate) {
      throw new Error("Camera sudah ada");
    }

    return true;
  }),

  body("ip").trim().notEmpty().withMessage("IP kamera wajib diisi"),

  body("ip").custom((value) => {
    const duplicate = db
      .prepare(
        `
        SELECT cameraid
        FROM cameras
        WHERE ip = ?
        `,
      )
      .get(value);

    if (duplicate) {
      throw new Error("IP address sudah ada");
    }

    return true;
  }),
];

// =====================================================
// FORM TAMBAH KAMERA MANUAL
// =====================================================

export const addManualCameraForm = (req, res) => {
  try {
    const userId = req.session.user?.id;

    if (!userId) {
      return res.redirect("/login");
    }

    return res.render("add-camera-manual.ejs", {
      layout: "layouts/admin-layouts.ejs",
      title: "Add Camera",
      msg: req.flash("msg"),
      error: req.flash("error"),
    });
  } catch (error) {
    console.error("ADD MANUAL CAMERA FORM:", error);

    return res.status(500).send("Gagal membuka halaman tambah kamera");
  }
};

// =====================================================
// SIMPAN KAMERA MANUAL
// =====================================================

export const saveManualCamera = async (req, res) => {
  try {
    const userId = req.session.user?.id;

    if (!userId) {
      return res.redirect("/login");
    }

    const errors = validationResult(req);

    if (!errors.isEmpty()) {
      req.flash(
        "error",
        errors
          .array()
          .map((err) => err.msg)
          .join(", "),
      );

      return res.redirect("/camera/add-manual");
    }

    const { name, ip, port, username, password, path_stream, path_rec } =
      req.body;

    const cameraId = generateId();

    const rtsp1 = buildRtspUrl(
      "rtsp",
      username,
      password,
      ip,
      port,
      path_stream,
    );

    const rtsp = buildRtspUrl("rtsp", username, password, ip, port, path_rec);

    const saveTransaction = db.transaction(() => {
      db.prepare(
        `
        INSERT INTO cameras (
          cameraid,
          name,
          ip,
          port,
          username,
          password,
          rtsp,
          rtsp1
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        `,
      ).run(cameraId, name, ip, port, username, password, rtsp, rtsp1);

      db.prepare(
        `
        INSERT INTO user_cameras (
          userid,
          cameraid
        )
        VALUES (?, ?)
        `,
      ).run(userId, cameraId);
    });

    saveTransaction();

    await reloadFFmpeg();

    req.flash("msg", "Data berhasil disimpan");

    return res.redirect("/list");
  } catch (error) {
    console.error("SAVE MANUAL CAMERA:", error);

    req.flash("error", "Data gagal disimpan: " + error.message);

    return res.redirect("/camera/add-manual");
  }
};

// =====================================================
// FORM TAMBAH KAMERA HASIL SCAN
// =====================================================

export const addScannedCameraForm = (req, res) => {
  try {
    const userId = req.session.user?.id;

    if (!userId) {
      return res.redirect("/login");
    }

    const cameras = db
      .prepare(
        `
        SELECT DISTINCT c.*
        FROM cameras c
        JOIN user_cameras uc ON uc.cameraid = c.cameraid
        WHERE uc.userid = ?
        ORDER BY c.cameraid DESC
        `,
      )
      .all(userId);

    return res.render("add-camera.ejs", {
      layout: "layouts/main-layouts.ejs",
      title: "Add Camera",
      cameras,
      msg: req.flash("msg"),
      error: req.flash("error"),
    });
  } catch (error) {
    console.error("ADD SCANNED CAMERA FORM:", error);

    return res.status(500).send("Gagal membuka halaman kamera");
  }
};

// =====================================================
// VALIDASI KAMERA HASIL SCAN
// =====================================================

export const validateScannedCamera = [
  body("name").trim().notEmpty().withMessage("Nama kamera wajib diisi"),

  body("name").custom((value) => {
    const duplicate = db
      .prepare(
        `
        SELECT cameraid
        FROM cameras
        WHERE name = ?
        `,
      )
      .get(value);

    if (duplicate) {
      throw new Error("Camera sudah ada");
    }

    return true;
  }),

  body("ip").trim().notEmpty().withMessage("IP kamera wajib diisi"),

  body("ip").custom((value) => {
    const duplicate = db
      .prepare(
        `
        SELECT cameraid
        FROM cameras
        WHERE ip = ?
        `,
      )
      .get(value);

    if (duplicate) {
      throw new Error("IP camera sudah ada");
    }

    return true;
  }),
];

// =====================================================
// SIMPAN KAMERA HASIL SCAN
// =====================================================

export const saveScannedCamera = async (req, res) => {
  try {
    const userId = req.session.user?.id;

    if (!userId) {
      return res.redirect("/login");
    }

    const errors = validationResult(req);

    if (!errors.isEmpty()) {
      req.flash(
        "error",
        errors
          .array()
          .map((err) => err.msg)
          .join(", "),
      );

      return res.redirect("/list");
    }

    const {
      protocol,
      rec,
      preview,
      name,
      ip,
      port,
      username,
      password,
      SerialNumber,
      FirmwareVersion,
    } = req.body;

    const cameraId = generateId();

    const rtsp = buildRtspUrl(protocol, username, password, ip, port, rec);

    const rtsp1 = buildRtspUrl(protocol, username, password, ip, port, preview);

    const saveTransaction = db.transaction(() => {
      db.prepare(
        `
        INSERT INTO cameras (
          cameraid,
          name,
          ip,
          port,
          username,
          password,
          serialNumber,
          firmwareVersion,
          rtsp,
          rtsp1
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `,
      ).run(
        cameraId,
        name,
        ip,
        port,
        username,
        password,
        SerialNumber || "",
        FirmwareVersion || "",
        rtsp,
        rtsp1,
      );

      db.prepare(
        `
        INSERT INTO user_cameras (
          userid,
          cameraid
        )
        VALUES (?, ?)
        `,
      ).run(userId, cameraId);
    });

    saveTransaction();

    await reloadFFmpeg();

    req.flash("msg", "Data kamera berhasil disimpan!");

    return res.redirect("/list");
  } catch (error) {
    console.error("SAVE SCANNED CAMERA:", error);

    req.flash("error", "Gagal menyimpan kamera: " + error.message);

    return res.redirect("/list");
  }
};

// =====================================================
// VALIDASI EDIT KAMERA
// =====================================================

export const validateUpdateCamera = [
  body("name").trim().notEmpty().withMessage("Nama kamera wajib diisi"),

  body("name").custom((value, { req }) => {
    const userId = req.session.user?.id;
    const cameraId = normalizeId(req.body._id);

    const duplicate = db
      .prepare(
        `
        SELECT c.cameraid
        FROM cameras c
        JOIN user_cameras uc ON uc.cameraid = c.cameraid
        WHERE uc.userid = ?
          AND c.name = ?
          AND c.cameraid != ?
        `,
      )
      .get(userId, value, cameraId);

    if (duplicate) {
      throw new Error("Nama kamera sudah digunakan");
    }

    return true;
  }),

  body("ip").trim().notEmpty().withMessage("IP kamera wajib diisi"),

  body("ip").custom((value, { req }) => {
    const userId = req.session.user?.id;
    const cameraId = normalizeId(req.body._id);

    const duplicate = db
      .prepare(
        `
        SELECT c.cameraid
        FROM cameras c
        JOIN user_cameras uc ON uc.cameraid = c.cameraid
        WHERE uc.userid = ?
          AND c.ip = ?
          AND c.cameraid != ?
        `,
      )
      .get(userId, value, cameraId);

    if (duplicate) {
      throw new Error("IP kamera sudah digunakan");
    }

    return true;
  }),
];

// =====================================================
// FORM EDIT KAMERA
// =====================================================

export const editCameraForm = (req, res) => {
  try {
    const userId = req.session.user?.id;

    const cameraId = normalizeId(req.params.id || req.params.name);

    if (!userId) {
      return res.redirect("/login");
    }

    if (!cameraId) {
      return res.status(400).send("ID kamera tidak valid");
    }

    const camera = getUserCamera(cameraId, userId);

    if (!camera) {
      return res.status(404).send("Kamera tidak ditemukan");
    }

    return res.render("edit-camera.ejs", {
      layout: "layouts/admin-layouts.ejs",
      title: "Edit Data Camera",
      camera,
      msg: req.flash("msg"),
      error: req.flash("error"),
    });
  } catch (error) {
    console.error("EDIT CAMERA:", error);

    return res.status(500).send("Gagal membuka halaman edit kamera");
  }
};

// =====================================================
// UPDATE KAMERA
// =====================================================

export const updateCamera = async (req, res) => {
  try {
    const userId = req.session.user?.id;

    const cameraId = normalizeId(req.body._id);

    if (!userId) {
      return res.redirect("/login");
    }

    if (!cameraId) {
      req.flash("error", "ID kamera tidak valid");
      return res.redirect("/list");
    }

    const errors = validationResult(req);

    const camera = getUserCamera(cameraId, userId);

    if (!camera) {
      return res.status(404).send("Kamera tidak ditemukan");
    }

    if (!errors.isEmpty()) {
      return res.render("edit-camera.ejs", {
        title: "Form Edit Data Camera",
        layout: "layouts/admin-layouts.ejs",
        errors: errors.array(),
        camera: {
          ...camera,
          ...req.body,
        },
      });
    }

    const { name, ip, port, username, password, ip_esp } = req.body;

    const rtsp1 = buildRtspUrl(
      "rtsp",
      username,
      password,
      ip,
      port,
      "/tcp/av0_1",
    );

    const rtsp = buildRtspUrl(
      "rtsp",
      username,
      password,
      ip,
      port,
      "/tcp/av0_0",
    );

    // HITUNG JUMLAH AKUN YANG MENGGUNAKAN KAMERA
    const owners = db
      .prepare(
        `
        SELECT COUNT(*) AS total
        FROM user_cameras
        WHERE cameraid = ?
        `,
      )
      .get(cameraId).total;

    let targetCameraId = cameraId;

    const updateTransaction = db.transaction(() => {
      // JIKA KAMERA DIGUNAKAN BEBERAPA AKUN
      // BUAT SALINAN UNTUK AKUN YANG SEDANG LOGIN

      if (owners > 1) {
        const newCameraId = generateId();

        db.prepare(
          `
          INSERT INTO cameras (
            cameraid,
            name,
            ip,
            port,
            username,
            password,
            rtsp,
            rtsp1,
            ip_esp,
            manufacturer,
            model,
            firmwareVersion,
            serialNumber
          )
          SELECT
            ?,
            name,
            ip,
            port,
            username,
            password,
            rtsp,
            rtsp1,
            ip_esp,
            manufacturer,
            model,
            firmwareVersion,
            serialNumber
          FROM cameras
          WHERE cameraid = ?
          `,
        ).run(newCameraId, cameraId);

        // ALIHKAN KEPEMILIKAN KAMERA KE SALINAN BARU
        db.prepare(
          `
          UPDATE user_cameras
          SET cameraid = ?
          WHERE userid = ?
            AND cameraid = ?
          `,
        ).run(newCameraId, userId, cameraId);

        // ALIHKAN GROUP MILIK USER KE KAMERA BARU
        db.prepare(
          `
          UPDATE groupdetails
          SET cameraid = ?
          WHERE cameraid = ?
            AND idgroup IN (
              SELECT g.groupid
              FROM groups g
              JOIN streamings s ON s.streamingid = g.idstreaming
              WHERE s.userid = ?
            )
          `,
        ).run(newCameraId, cameraId, userId);

        targetCameraId = newCameraId;
      }

      // UPDATE DATA KAMERA
      db.prepare(
        `
        UPDATE cameras
        SET
          name = ?,
          ip = ?,
          port = ?,
          username = ?,
          password = ?,
          rtsp = ?,
          rtsp1 = ?,
          ip_esp = ?
        WHERE cameraid = ?
        `,
      ).run(
        name,
        ip,
        port,
        username,
        password,
        rtsp,
        rtsp1,
        ip_esp || "",
        targetCameraId,
      );
    });

    updateTransaction();

    await restartMediaMTX();
    await reloadFFmpeg();

    req.flash("msg", "Data kamera berhasil diperbarui!");

    return res.redirect("/list");
  } catch (error) {
    console.error("UPDATE CAMERA:", error);

    req.flash("error", "Gagal update kamera: " + error.message);

    return res.redirect("/list");
  }
};

// =====================================================
// HAPUS KAMERA
// =====================================================

export const deleteCamera = async (req, res) => {
  try {
    const userId = req.session.user?.id;

    const cameraId = normalizeId(req.params.id);

    if (!userId) {
      return res.status(401).json({
        success: false,
        message: "Unauthorized",
      });
    }

    if (!cameraId) {
      return res.status(400).json({
        success: false,
        message: "ID kamera tidak valid",
      });
    }

    const camera = db
      .prepare(
        `
        SELECT cameraid
        FROM user_cameras
        WHERE userid = ?
          AND cameraid = ?
        `,
      )
      .get(userId, cameraId);

    if (!camera) {
      return res.status(404).json({
        success: false,
        message: "Kamera tidak ditemukan pada akun ini",
      });
    }

    const deleteTransaction = db.transaction(() => {
      // HAPUS RELASI KAMERA DARI GROUP MILIK USER
      db.prepare(
        `
        DELETE FROM groupdetails
        WHERE cameraid = ?
          AND idgroup IN (
            SELECT g.groupid
            FROM groups g
            JOIN streamings s ON s.streamingid = g.idstreaming
            WHERE s.userid = ?
          )
        `,
      ).run(cameraId, userId);

      // HAPUS KEPEMILIKAN USER
      db.prepare(
        `
        DELETE FROM user_cameras
        WHERE userid = ?
          AND cameraid = ?
        `,
      ).run(userId, cameraId);

      // CEK APAKAH MASIH DIGUNAKAN AKUN LAIN
      const remainingOwners = db
        .prepare(
          `
          SELECT COUNT(*) AS total
          FROM user_cameras
          WHERE cameraid = ?
          `,
        )
        .get(cameraId).total;

      // CEK APAKAH MASIH DIGUNAKAN GROUP LAIN
      const remainingGroups = db
        .prepare(
          `
          SELECT COUNT(*) AS total
          FROM groupdetails
          WHERE cameraid = ?
          `,
        )
        .get(cameraId).total;

      // HAPUS KAMERA JIKA SUDAH TIDAK DIGUNAKAN
      if (remainingOwners === 0 && remainingGroups === 0) {
        db.prepare(
          `
          DELETE FROM cameras
          WHERE cameraid = ?
          `,
        ).run(cameraId);
      }
    });

    deleteTransaction();

    await restartMediaMTX();
    await reloadFFmpeg();

    req.flash("msg", "Kamera berhasil dihapus!");

    return res.json({
      success: true,
      message: "Kamera berhasil dihapus",
    });
  } catch (error) {
    console.error("DELETE CAMERA:", error);

    return res.status(500).json({
      success: false,
      message: "Gagal menghapus kamera",
    });
  }
};

// =====================================================
// DETAIL KAMERA
// =====================================================

export const cameraDetail = (req, res) => {
  try {
    const userId = req.session.user?.id;

    if (!userId) {
      return res.redirect("/login");
    }

    const cameraId = normalizeId(req.params.id);

    const camera = getUserCamera(cameraId, userId);

    if (!camera) {
      req.flash("msg", "Data kamera tidak ditemukan.");

      return res.redirect("/camera");
    }

    return res.render("detail.ejs", {
      layout: "layouts/admin-layouts.ejs",
      title: "Detail Camera",
      camera,
      msg: req.flash("msg"),
    });
  } catch (error) {
    console.error("ERROR DETAIL CAMERA:", error);

    return res.status(500).send("Gagal mengambil detail kamera.");
  }
};

// =====================================================
// SCAN KAMERA ONVIF
// =====================================================

export const scanCamera = async (req, res) => {
  const userId = req.session.user?.id;
  const username = req.session.user?.username;

  if (!userId || !username) {
    return res.status(401).send("Unauthorized");
  }

  // STATUS SCAN BERDASARKAN USER ID
  const currentScan = scanStatus.get(userId);

  if (currentScan?.scanning) {
    return res.json({
      status: "busy",
      progress: currentScan.progress,
      message: currentScan.message,
    });
  }

  scanStatus.set(userId, {
    scanning: true,
    progress: 0,
    message: "Memulai scan kamera...",
  });

  try {
    // =================================================
    // 1. ONVIF PROBE
    // =================================================

    const devices = await new Promise((resolve) => {
      let finished = false;

      const foundDevices = [];

      const finish = (result) => {
        if (finished) return;

        finished = true;

        resolve(result);
      };

      const timer = setTimeout(() => {
        console.log("ONVIF scan timeout");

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

          console.error("ONVIF PROBE ERROR:", error);

          finish(foundDevices);
        });
    });

    console.log("HASIL SCAN ONVIF:", devices.length);
    console.log("DAFTAR PERANGKAT:", devices);

    // =================================================
    // 2. JIKA TIDAK ADA KAMERA
    // =================================================

    if (devices.length === 0) {
      scanStatus.set(userId, {
        scanning: false,
        progress: 100,
        message: "Tidak ditemukan kamera ONVIF",
      });

      req.flash("error", "Tidak ditemukan kamera ONVIF.");

      return res.redirect("/list");
    }

    // =================================================
    // 3. PROSES SETIAP PERANGKAT
    // =================================================

    let savedCount = 0;
    let skippedCount = 0;

    const totalDevices = devices.length;

    for (let i = 0; i < totalDevices; i++) {
      const item = devices[i];

      try {
        const xaddr = item.xaddrs?.[0];

        if (!xaddr) {
          console.log("ALAMAT ONVIF TIDAK DITEMUKAN:", item);

          skippedCount++;

          continue;
        }

        const url = new URL(xaddr);

        const ip = url.hostname;

        const port = url.port || (url.protocol === "https:" ? "443" : "80");

        console.log("KAMERA DITEMUKAN:", {
          name: item.name,
          ip,
          port,
          xaddr,
        });

        scanStatus.set(userId, {
          scanning: true,
          progress: 10 + Math.round(((i + 1) / totalDevices) * 80),
          message: `Memproses kamera ${ip}`,
        });

        // =================================================
        // 4. CEK APAKAH IP SUDAH ADA
        // =================================================

        const existing = db
          .prepare(
            `
            SELECT cameraid
            FROM cameras
            WHERE ip = ?
            `,
          )
          .get(ip);

        if (existing) {
          const cameraId = normalizeId(existing.cameraid);

          // CEK KEPEMILIKAN USER
          const owned = db
            .prepare(
              `
              SELECT id
              FROM user_cameras
              WHERE userid = ?
                AND cameraid = ?
              `,
            )
            .get(userId, cameraId);

          if (owned) {
            console.log(`Kamera ${ip} sudah terdaftar pada akun ini`);

            skippedCount++;

            continue;
          }

          // HUBUNGKAN KAMERA YANG SUDAH ADA KE USER
          db.prepare(
            `
            INSERT OR IGNORE INTO user_cameras (
              userid,
              cameraid
            )
            VALUES (?, ?)
            `,
          ).run(userId, cameraId);

          console.log(`Kamera ${ip} berhasil ditambahkan ke akun`);

          savedCount++;

          continue;
        }

        // =================================================
        // 5. GENERATE ID KAMERA
        // =================================================

        const cameraId = generateId();

        // =================================================
        // 6. SIMPAN DATA DASAR KAMERA
        // =================================================

        const saveTransaction = db.transaction(() => {
          db.prepare(
            `
            INSERT INTO cameras (
              cameraid,
              name,
              ip,
              port,
              username,
              password,
              manufacturer,
              model,
              firmwareVersion,
              serialNumber,
              rtsp,
              rtsp1,
              ip_esp
            )
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            `,
          ).run(
            cameraId,
            item.name || `Camera ${ip}`,
            ip,
            String(port),
            "",
            "",
            item.location || "",
            item.hardware || "",
            "",
            "",
            "",
            "",
            "",
          );

          db.prepare(
            `
            INSERT INTO user_cameras (
              userid,
              cameraid
            )
            VALUES (?, ?)
            `,
          ).run(userId, cameraId);
        });

        saveTransaction();

        console.log("CAMERA ID:", cameraId);
        console.log("USER ID:", userId);

        // =================================================
        // 7. AMBIL INFORMASI TAMBAHAN ONVIF
        // =================================================

        try {
          const device = new onvif.OnvifDevice({
            xaddr,
            user: "",
            pass: "",
          });

          await device.init();

          const info = await device.getInformation();

          db.prepare(
            `
            UPDATE cameras
            SET
              manufacturer = ?,
              model = ?,
              firmwareVersion = ?,
              serialNumber = ?
            WHERE cameraid = ?
            `,
          ).run(
            info.Manufacturer || item.location || "",
            info.Model || item.hardware || "",
            info.FirmwareVersion || "",
            info.SerialNumber || "",
            cameraId,
          );

          console.log(`Informasi ONVIF diperbarui: ${ip}`);
        } catch (onvifError) {
          console.log(
            `Informasi tambahan ONVIF gagal untuk ${ip}:`,
            onvifError.message,
          );
        }

        savedCount++;
      } catch (error) {
        console.error("GAGAL MENYIMPAN KAMERA:", error);

        skippedCount++;
      }
    }

    // =================================================
    // 8. RESTART MEDIAMTX DAN FFMPEG
    // =================================================

    if (savedCount > 0) {
      try {
        await restartMediaMTX();
      } catch (error) {
        console.error("RESTART MEDIAMTX GAGAL:", error);
      }

      try {
        await reloadFFmpeg();
      } catch (error) {
        console.error("RELOAD FFMPEG GAGAL:", error);
      }
    }

    // =================================================
    // 9. SELESAI
    // =================================================

    scanStatus.set(userId, {
      scanning: false,
      progress: 100,
      message: `Scan selesai. ${savedCount} kamera disimpan.`,
    });

    req.flash(
      "msg",
      `Scan selesai. ${savedCount} kamera berhasil disimpan, ${skippedCount} dilewati.`,
    );

    return res.redirect("/list");
  } catch (error) {
    console.error("SCAN CAMERA ERROR:", error);

    scanStatus.set(userId, {
      scanning: false,
      progress: 0,
      message: "Scan kamera gagal",
    });

    req.flash("error", "Scan kamera gagal: " + error.message);

    return res.redirect("/list");
  }
};

// =====================================================
// API PROGRESS SCAN
// =====================================================

export const getScanProgress = (req, res) => {
  const userId = req.session.user?.id;

  if (!userId) {
    return res.status(401).json({
      error: "Unauthorized",
    });
  }

  const status = scanStatus.get(userId);

  if (!status) {
    return res.json({
      scanning: false,
      progress: 0,
      message: "Belum ada proses scan.",
    });
  }

  return res.json(status);
};
