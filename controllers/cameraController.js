import onvif from "node-onvif";
import db from "../database/sqlite.js";
import { body, validationResult } from "express-validator";
import { restartMediaMTX } from "../services/mediamtxService.js";
import { reloadFFmpeg } from "../services/ffmpegService.js";

// STATUS SCAN ONVIF
const scanStatus = new Map();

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
    JOIN groupdetails gd ON gd.cameraid = c.cameraid
    JOIN groups g ON g.groupid = gd.idgroup
    JOIN streamings s ON s.streamingid = g.idstreaming
    WHERE c.cameraid = ?
      AND s.userid = ?
  `,
    )
    .get(cameraId, userId);
};

// DAFTAR KAMERA BERDASARKAN AKUN LOGIN
export const cameraList = (req, res) => {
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
      JOIN groupdetails gd ON gd.cameraid = c.cameraid
      JOIN groups g ON g.groupid = gd.idgroup
      JOIN streamings s ON s.streamingid = g.idstreaming
      WHERE s.userid = ?
      ORDER BY c.cameraid DESC
    `,
      )
      .all(userId);

    res.render("camera.ejs", {
      layout: "layouts/admin-layouts.ejs",
      title: "Daftar Kamera",
      cameras,
      msg: req.flash("msg"),
      error: req.flash("error"),
    });
  } catch (error) {
    console.error("Gagal mengambil daftar kamera:", error);

    req.flash("error", "Gagal mengambil daftar kamera");
    res.redirect("/");
  }
};

// VALIDASI TAMBAH KAMERA MANUAL
export const validateManualCamera = [
  body("name").custom((value) => {
    const duplicate = db
      .prepare(
        `
      SELECT cameraid FROM cameras WHERE name = ?
    `,
      )
      .get(value);

    if (duplicate) {
      throw new Error("Camera sudah ada");
    }

    return true;
  }),

  body("ip").custom((value) => {
    const duplicate = db
      .prepare(
        `
      SELECT cameraid FROM cameras WHERE ip = ?
    `,
      )
      .get(value);

    if (duplicate) {
      throw new Error("IP address sudah ada");
    }

    return true;
  }),
];

// FORM TAMBAH KAMERA MANUAL
export const addManualCameraForm = (req, res) => {
  res.render("add-camera-manual.ejs", {
    layout: "layouts/admin-layouts.ejs",
    title: "Add Camera",
    msg: req.flash("msg"),
    error: req.flash("error"),
  });
};

// SIMPAN KAMERA MANUAL
export const saveManualCamera = async (req, res) => {
  try {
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

    const rtsp1 = `rtsp://${username}:${password}@${ip}:${port}${path_stream}`;
    const rtsp = `rtsp://${username}:${password}@${ip}:${port}${path_rec}`;

    const result = db
      .prepare(
        `
      INSERT INTO cameras (
        name, ip, port, username, password, rtsp, rtsp1
      )
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `,
      )
      .run(name, ip, port, username, password, rtsp, rtsp1);

    const userId = req.session.user?.id;
    const cameraId = result.lastInsertRowid;

    db.prepare(
      `
  INSERT INTO user_cameras (userid, cameraid)
  VALUES (?, ?)
`,
    ).run(userId, cameraId);

    await reloadFFmpeg();

    req.flash("msg", "Data berhasil disimpan");

    res.redirect("/list");
  } catch (error) {
    console.error("Save Manual Camera:", error);

    req.flash("error", "Data gagal disimpan");

    res.redirect("/camera/add-manual");
  }
};

// FORM TAMBAH KAMERA HASIL SCAN
export const addScannedCameraForm = (req, res) => {
  try {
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

    if (!camera) {
      return res.status(404).send("Camera not found");
    }

    res.render("add-camera.ejs", {
      layout: "layouts/main-layouts.ejs",
      title: "Add Camera",
      camera,
    });
  } catch (error) {
    console.error(error);
    res.status(500).send("Gagal membuka kamera");
  }
};

// VALIDASI KAMERA HASIL SCAN
export const validateScannedCamera = [
  body("name").custom((value) => {
    const duplicate = db
      .prepare(
        `
      SELECT cameraid FROM cameras WHERE name = ?
    `,
      )
      .get(value);

    if (duplicate) {
      throw new Error("Camera sudah ada");
    }

    return true;
  }),

  body("ip").custom((value) => {
    const duplicate = db
      .prepare(
        `
      SELECT cameraid FROM cameras WHERE ip = ?
    `,
      )
      .get(value);

    if (duplicate) {
      throw new Error("IP camera sudah ada");
    }

    return true;
  }),
];

// SIMPAN KAMERA HASIL SCAN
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

    const rtsp = `${protocol}://${username}:${password}@${ip}:${port}${rec}`;
    const rtsp1 = `${protocol}://${username}:${password}@${ip}:${port}${preview}`;

    // Simpan kamera
    const result = db
      .prepare(
        `
      INSERT INTO cameras (
        name, ip, port, username, password,
        serialNumber, firmwareVersion, rtsp, rtsp1
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `,
      )
      .run(
        name,
        ip,
        port,
        username,
        password,
        SerialNumber,
        FirmwareVersion,
        rtsp,
        rtsp1,
      );

    // Ambil ID kamera yang baru disimpan
    const cameraId = result.lastInsertRowid;

    // Hubungkan kamera dengan akun login
    db.prepare(
      `
      INSERT OR IGNORE INTO user_cameras (userid, cameraid)
      VALUES (?, ?)
    `,
    ).run(userId, cameraId);

    await reloadFFmpeg();

    req.flash("msg", "Data kamera berhasil disimpan!");

    res.redirect("/list");
  } catch (error) {
    console.error("Save Scanned Camera:", error);

    req.flash("error", "Gagal menyimpan kamera");

    res.redirect("/list");
  }
};

// VALIDASI EDIT KAMERA
export const validateUpdateCamera = [
  body("name").custom((value, { req }) => {
    const userId = req.session.user?.id;
    const cameraId = Number(req.body._id);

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

  body("ip").custom((value, { req }) => {
    const userId = req.session.user?.id;
    const cameraId = Number(req.body._id);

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

// FORM EDIT KAMERA
// FORM EDIT KAMERA
export const editCameraForm = (req, res) => {
  try {
    const userId = req.session.user?.id;
    const cameraId = Number(req.params.name);

    if (!userId) {
      return res.redirect("/login");
    }

    const camera = db
      .prepare(
        `
      SELECT c.*
      FROM cameras c
      JOIN user_cameras uc ON uc.cameraid = c.cameraid
      WHERE c.cameraid = ?
        AND uc.userid = ?
    `,
      )
      .get(cameraId, userId);

    if (!camera) {
      return res.status(404).send("Kamera tidak ditemukan");
    }

    res.render("edit-camera.ejs", {
      layout: "layouts/admin-layouts.ejs",
      title: "Edit Data Camera",
      camera,
    });
  } catch (error) {
    console.error("EDIT CAMERA:", error);
    res.status(500).send("Gagal membuka halaman edit kamera");
  }
};

// UPDATE KAMERA
export const updateCamera = async (req, res) => {
  try {
    const userId = req.session.user?.id;
    const cameraId = Number(req.body._id);

    if (!userId || !cameraId) {
      return res.redirect("/login");
    }

    const errors = validationResult(req);

    if (!errors.isEmpty()) {
      const camera = db
        .prepare(
          `
        SELECT c.*
        FROM cameras c
        JOIN user_cameras uc ON uc.cameraid = c.cameraid
        WHERE c.cameraid = ? AND uc.userid = ?
      `,
        )
        .get(cameraId, userId);

      if (!camera) {
        return res.status(404).send("Kamera tidak ditemukan");
      }

      return res.render("edit-camera.ejs", {
        title: "Form Edit Data Camera",
        layout: "layouts/admin-layouts.ejs",
        errors: errors.array(),
        camera: { ...camera, ...req.body },
      });
    }

    const camera = db
      .prepare(
        `
      SELECT c.*
      FROM cameras c
      JOIN user_cameras uc ON uc.cameraid = c.cameraid
      WHERE c.cameraid = ?
        AND uc.userid = ?
    `,
      )
      .get(cameraId, userId);

    if (!camera) {
      return res.status(404).send("Kamera bukan milik akun ini");
    }

    const { name, ip, port, username, password, ip_esp } = req.body;

    const rtsp1 = `rtsp://${username}:${password}@${ip}:${port}/tcp/av0_1`;
    const rtsp = `rtsp://${username}:${password}@${ip}:${port}/tcp/av0_0`;

    // Hitung jumlah akun yang menggunakan kamera ini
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
      // Jika digunakan beberapa akun, buat salinan
      if (owners > 1) {
        const copy = db
          .prepare(
            `
          INSERT INTO cameras (
            name, ip, port, username, password,
            rtsp, rtsp1, ip_esp,
            manufacturer, model, firmwareVersion, serialNumber
          )
          SELECT
            name, ip, port, username, password,
            rtsp, rtsp1, ip_esp,
            manufacturer, model, firmwareVersion, serialNumber
          FROM cameras
          WHERE cameraid = ?
        `,
          )
          .run(cameraId);

        targetCameraId = Number(copy.lastInsertRowid);

        // Pindahkan kepemilikan ke salinan baru
        db.prepare(
          `
          UPDATE user_cameras
          SET cameraid = ?
          WHERE userid = ? AND cameraid = ?
        `,
        ).run(targetCameraId, userId, cameraId);

        // Pindahkan relasi grup milik akun ini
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
        ).run(targetCameraId, cameraId, userId);
      }

      // Update kamera milik akun ini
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

// HAPUS KAMERA
export const deleteCamera = async (req, res) => {
  try {
    const userId = req.session.user?.id;
    const cameraId = Number(req.params.id);

    if (!userId) {
      return res.status(401).json({
        success: false,
        message: "Unauthorized",
      });
    }

    const camera = db
      .prepare(
        `
      SELECT cameraid
      FROM user_cameras
      WHERE userid = ? AND cameraid = ?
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
      // Hapus relasi kamera dari grup milik akun ini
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

      // Hapus kepemilikan akun ini
      db.prepare(
        `
        DELETE FROM user_cameras
        WHERE userid = ? AND cameraid = ?
      `,
      ).run(userId, cameraId);

      // Periksa apakah masih digunakan akun lain
      const remainingOwners = db
        .prepare(
          `
        SELECT COUNT(*) AS total
        FROM user_cameras
        WHERE cameraid = ?
      `,
        )
        .get(cameraId).total;

      // Periksa apakah masih digunakan grup lain
      const remainingGroups = db
        .prepare(
          `
        SELECT COUNT(*) AS total
        FROM groupdetails
        WHERE cameraid = ?
      `,
        )
        .get(cameraId).total;

      // Hapus data kamera hanya jika sudah tidak digunakan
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

// DETAIL KAMERA
export const cameraDetail = (req, res) => {
  try {
    const camera = db
      .prepare(
        `
      SELECT * FROM cameras WHERE cameraid = ?
    `,
      )
      .get(req.params.id);

    if (!camera) {
      req.flash("msg", "Data kamera tidak ditemukan.");
      return res.redirect("/camera");
    }

    res.render("detail.ejs", {
      layout: "layouts/admin-layouts.ejs",
      title: "Detail Camera",
      camera,
      msg: req.flash("msg"),
    });
  } catch (error) {
    console.error("Error detail camera:", error);
    res.status(500).send("Gagal mengambil detail kamera.");
  }
};

// SCAN KAMERA ONVIF
export const scanCamera = async (req, res) => {
  const userId = req.session.user?.id;
  const username = req.session.user?.username;

  if (!userId || !username) {
    return res.status(401).send("Unauthorized");
  }

  const currentScan = scanStatus.get(username);

  if (currentScan?.scanning) {
    return res.json({
      status: "busy",
      progress: currentScan.progress,
    });
  }

  scanStatus.set(username, {
    scanning: true,
    progress: 0,
    message: "Memulai scan kamera...",
  });

  try {
    // =====================================================
    // 1. ONVIF PROBE
    // =====================================================

    const devices = await new Promise((resolve) => {
      let finished = false;
      const foundDevices = [];

      const finish = (result) => {
        if (finished) return;

        finished = true;
        resolve(result);
      };

      // Timeout scan 30 detik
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
          console.error("ONVIF probe error:", error);
          finish(foundDevices);
        });
    });

    console.log("HASIL SCAN ONVIF:", devices.length);
    console.log("DAFTAR PERANGKAT:", devices);

    // =====================================================
    // 2. JIKA TIDAK ADA KAMERA
    // =====================================================

    if (devices.length === 0) {
      scanStatus.set(username, {
        scanning: false,
        progress: 100,
        message: "Tidak ditemukan kamera ONVIF",
      });

      req.flash("error", "Tidak ditemukan kamera ONVIF.");

      return res.redirect("/list");
    }

    // =====================================================
    // 3. PROSES SETIAP KAMERA
    // =====================================================

    let savedCount = 0;
    let skippedCount = 0;

    const totalDevices = devices.length;

    for (let i = 0; i < totalDevices; i++) {
      const item = devices[i];

      try {
        // Ambil alamat ONVIF dari xaddrs
        const xaddr = item.xaddrs?.[0];

        if (!xaddr) {
          console.log("Alamat ONVIF tidak ditemukan:", item);
          skippedCount++;
          continue;
        }

        const url = new URL(xaddr);
        const ip = url.hostname;
        const port = url.port || (url.protocol === "https:" ? "443" : "80");

        console.log("Kamera ditemukan:", {
          name: item.name,
          ip,
          port,
          xaddr,
        });

        scanStatus.set(username, {
          scanning: true,
          progress: 10 + Math.round(((i + 1) / totalDevices) * 80),
          message: `Menyimpan kamera ${ip}`,
        });

        // Cek apakah IP sudah ada
        // Cek apakah kamera sudah ada di database
        // Cek apakah kamera sudah ada di database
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
          const cameraId = existing.cameraid;

          // Cek apakah kamera sudah dimiliki akun ini
          const owned = db
            .prepare(
              `
    SELECT id
    FROM user_cameras
    WHERE userid = ? AND cameraid = ?
  `,
            )
            .get(userId, cameraId);

          if (owned) {
            console.log(`Kamera ${ip} sudah terdaftar pada akun ini`);
            skippedCount++;
            continue;
          }

          // Kamera sudah ada, tetapi belum terhubung dengan akun ini
          db.prepare(
            `
    INSERT INTO user_cameras (userid, cameraid)
    VALUES (?, ?)
  `,
          ).run(userId, cameraId);

          console.log(`Kamera ${ip} berhasil ditambahkan ke akun ${userId}`);

          savedCount++;
          continue;
        }

        // =================================================
        // 4. SIMPAN DATA DASAR TERLEBIH DAHULU
        // =================================================

        const result = db
          .prepare(
            `
      INSERT INTO cameras (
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
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `,
          )
          .run(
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

        const cameraId = result.lastInsertRowid;

        console.log("CAMERA ID:", cameraId);
        console.log("USER ID:", userId);

        db.prepare(
          `
  INSERT OR IGNORE INTO user_cameras (userid, cameraid)
  VALUES (?, ?)
`,
        ).run(userId, cameraId);

        console.log(
          "USER CAMERA:",
          db
            .prepare(
              `
    SELECT * FROM user_cameras
    WHERE userid = ? AND cameraid = ?
  `,
            )
            .get(userId, cameraId),
        );
        // =================================================
        // 5. COBA AMBIL INFORMASI ONVIF TAMBAHAN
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
          // Data dasar sudah tersimpan.
          // Kegagalan autentikasi tidak membatalkan penyimpanan.
          console.log(
            `Informasi tambahan ONVIF gagal untuk ${ip}:`,
            onvifError.message,
          );
        }
      } catch (error) {
        console.error("Gagal menyimpan kamera:", error);
        skippedCount++;
      }
    }

    // =====================================================
    // 7. RELOAD MEDIAMTX DAN FFMPEG
    // =====================================================

    if (savedCount > 0) {
      try {
        await restartMediaMTX();
      } catch (error) {
        console.error("Restart MediaMTX gagal:", error);
      }

      try {
        await reloadFFmpeg();
      } catch (error) {
        console.error("Reload FFmpeg gagal:", error);
      }
    }

    // =====================================================
    // 8. SELESAI
    // =====================================================

    scanStatus.set(username, {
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

    scanStatus.set(username, {
      scanning: false,
      progress: 0,
      message: "Scan kamera gagal",
    });

    req.flash("error", "Scan kamera gagal: " + error.message);

    return res.redirect("/list");
  }
};

// API PROGRESS SCAN
export const getScanProgress = (req, res) => {
  const username = req.session.user?.username;

  if (!username) {
    return res.status(401).json({
      error: "Unauthorized",
    });
  }

  const status = scanStatus.get(username);

  if (!status) {
    return res.json({
      scanning: false,
      progress: 0,
      message: "Belum ada proses scan.",
    });
  }

  return res.json(status);
};
