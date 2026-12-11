import express from "express";
import db from "../database/sqlite.js";
import fs from "fs";
import path from "path";

import { authRequired } from "../middleware/authRequired.js";

const router = express.Router();

// ==========================================
// GET SEMUA KAMERA BERDASARKAN USER LOGIN
// ==========================================
router.get("/cameras", authRequired, (req, res) => {
  try {
    const user = req.session.user;

    let cameras;

    if (user.role === "admin") {
      cameras = db
        .prepare(
          `
          SELECT cameraid, name, ip
          FROM cameras
          ORDER BY cameraid ASC
        `,
        )
        .all();
    } else {
      cameras = db
        .prepare(
          `
          SELECT DISTINCT
            c.cameraid,
            c.name,
            c.ip
          FROM cameras c
          JOIN user_cameras uc
            ON uc.cameraid = c.cameraid
          WHERE uc.userid = ?
          ORDER BY c.cameraid ASC
        `,
        )
        .all(user.id);
    }

    res.json({
      success: true,
      total: cameras.length,
      data: cameras,
    });
  } catch (error) {
    console.error("ERROR GET CAMERAS:", error);

    res.status(500).json({
      success: false,
      message: error.message,
    });
  }
});

// ==========================================
// GET SATU KAMERA
// ==========================================
router.get("/cameras/:id", authRequired, (req, res) => {
  try {
    const id = Number(req.params.id);
    const user = req.session.user;

    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({
        success: false,
        message: "ID kamera tidak valid",
      });
    }

    let camera;

    if (user.role === "admin") {
      camera = db
        .prepare(
          `
          SELECT cameraid, name, ip
          FROM cameras
          WHERE cameraid = ?
        `,
        )
        .get(id);
    } else {
      camera = db
        .prepare(
          `
          SELECT
            c.cameraid,
            c.name,
            c.ip
          FROM cameras c
          JOIN user_cameras uc
            ON uc.cameraid = c.cameraid
          WHERE c.cameraid = ?
            AND uc.userid = ?
        `,
        )
        .get(id, user.id);
    }

    if (!camera) {
      return res.status(404).json({
        success: false,
        message: "Kamera tidak ditemukan",
      });
    }

    res.json({
      success: true,
      data: camera,
    });
  } catch (error) {
    console.error("ERROR GET CAMERA:", error);

    res.status(500).json({
      success: false,
      message: error.message,
    });
  }
});

// ==========================================
// GET TREE USER -> GROUP -> CAMERA
// ==========================================
router.get("/groups", authRequired, (req, res) => {
  try {
    const user = req.session.user;

    // --------------------------------------
    // AMBIL DATA USER
    // --------------------------------------
    let users;

    if (user.role === "admin") {
      users = db
        .prepare(
          `
          SELECT
            userid,
            username
          FROM users
          ORDER BY userid ASC
        `,
        )
        .all();
    } else {
      users = db
        .prepare(
          `
          SELECT
            userid,
            username
          FROM users
          WHERE userid = ?
        `,
        )
        .all(user.id);
    }

    // --------------------------------------
    // AMBIL GROUP BERDASARKAN USER
    // --------------------------------------
    const getGroups = db.prepare(`
      SELECT
        g.groupid,
        g.groupname
      FROM groups g
      JOIN streamings s
        ON s.streamingid = g.idstreaming
      WHERE s.userid = ?
      ORDER BY g.groupid ASC
    `);

    // --------------------------------------
    // AMBIL KAMERA BERDASARKAN USER DAN GROUP
    // --------------------------------------
    const getCameras = db.prepare(`
      SELECT DISTINCT
        c.cameraid,
        c.name,
        c.ip
      FROM groupdetails gd

      JOIN cameras c
        ON c.cameraid = gd.cameraid

      JOIN user_cameras uc
        ON uc.cameraid = c.cameraid
       AND uc.userid = ?

      WHERE gd.idgroup = ?

      ORDER BY c.cameraid ASC
    `);

    // --------------------------------------
    // BENTUK TREE USER -> GROUP -> CAMERA
    // --------------------------------------
    const result = users.map((u) => {
      // Ambil semua group milik user
      const groups = getGroups.all(u.userid);

      // Masukkan kamera ke setiap group
      const groupData = groups.map((group) => {
        const cameras = getCameras.all(u.userid, group.groupid);

        return {
          groupid: group.groupid,
          groupname: group.groupname,
          cameras,
        };
      });

      // ------------------------------------
      // HITUNG TOTAL GROUP
      // ------------------------------------
      const totalGroup = groupData.length;

      // ------------------------------------
      // HITUNG TOTAL KAMERA SEMUA GROUP
      // ------------------------------------
      // Kamera yang muncul di beberapa group
      // dihitung berdasarkan kemunculannya.
      const totalCamera = groupData.reduce((total, group) => {
        return total + group.cameras.length;
      }, 0);

      return {
        userid: u.userid,
        username: u.username,
        totalGroup,
        totalCamera,
        groups: groupData,
      };
    });

    // --------------------------------------
    // RESPONSE API
    // --------------------------------------
    res.json({
      success: true,
      total: result.length,
      data: result,
    });
  } catch (error) {
    console.error("GET GROUP TREE ERROR:", error);

    res.status(500).json({
      success: false,
      message: error.message,
    });
  }
});

// ==========================================
// FOLDER REKAMAN
// ==========================================
const RECORDS_DIR = path.join(process.cwd(), "app", "records");

// ==========================================
// GET DAFTAR REKAMAN
// ==========================================
router.get("/recordings", authRequired, async (req, res) => {
  try {
    const user = req.session.user;

    let users;

    // ADMIN MELIHAT SEMUA USER
    if (user.role === "admin") {
      users = db
        .prepare(
          `
        SELECT userid, username
        FROM users
        ORDER BY username ASC
      `,
        )
        .all();
    } else {
      // USER HANYA MELIHAT DIRINYA SENDIRI
      users = db
        .prepare(
          `
        SELECT userid, username
        FROM users
        WHERE userid = ?
      `,
        )
        .all(user.id);
    }

    const result = [];

    for (const u of users) {
      const userFolder = path.join(RECORDS_DIR, u.username);

      let recordings = [];

      try {
        const files = await fs.promises.readdir(userFolder, {
          withFileTypes: true,
        });

        for (const file of files) {
          if (!file.isFile()) continue;

          const allowedExtensions = [".mp4", ".mkv", ".avi", ".mov", ".webm"];

          const ext = path.extname(file.name).toLowerCase();

          if (!allowedExtensions.includes(ext)) continue;

          const filePath = path.join(userFolder, file.name);
          const stats = await fs.promises.stat(filePath);

          recordings.push({
            filename: file.name,
            size: stats.size,
            date: stats.mtime,
            downloadUrl:
              `${req.protocol}://${req.get("host")}` +
              `/api/recordings/${encodeURIComponent(u.username)}/${encodeURIComponent(file.name)}`,
          });
        }

        recordings.sort((a, b) => new Date(b.date) - new Date(a.date));
      } catch (error) {
        // Folder belum tersedia dianggap belum memiliki rekaman
        if (error.code !== "ENOENT") {
          throw error;
        }
      }

      result.push({
        userid: u.userid,
        username: u.username,
        totalRecording: recordings.length,
        recordings,
      });
    }

    res.json({
      success: true,
      totalUser: result.length,
      data: result,
    });
  } catch (error) {
    console.error("GET RECORDINGS ERROR:", error);

    res.status(500).json({
      success: false,
      message: "Gagal mengambil data rekaman",
    });
  }
});

// ==========================================
// DOWNLOAD REKAMAN
// ==========================================
router.get("/recordings/:username/:filename", authRequired, (req, res) => {
  try {
    const user = req.session.user;

    const { username, filename } = req.params;

    // USER BIASA HANYA BOLEH MENGAKSES FOLDER SENDIRI
    if (user.role !== "admin" && username !== user.username) {
      return res.status(403).json({
        success: false,
        message: "Tidak memiliki akses ke rekaman ini",
      });
    }

    // Pastikan username terdaftar
    const targetUser = db
      .prepare(
        `
        SELECT userid, username
        FROM users
        WHERE username = ?
      `,
      )
      .get(username);

    if (!targetUser) {
      return res.status(404).json({
        success: false,
        message: "User tidak ditemukan",
      });
    }

    // Cegah path traversal
    if (path.basename(filename) !== filename || filename.includes("..")) {
      return res.status(400).json({
        success: false,
        message: "Nama file tidak valid",
      });
    }

    const userFolder = path.resolve(RECORDS_DIR, targetUser.username);

    const filePath = path.resolve(userFolder, filename);

    if (path.dirname(filePath) !== userFolder) {
      return res.status(403).json({
        success: false,
        message: "Akses ditolak",
      });
    }

    if (!fs.existsSync(filePath)) {
      return res.status(404).json({
        success: false,
        message: "File rekaman tidak ditemukan",
      });
    }

    if (!fs.statSync(filePath).isFile()) {
      return res.status(400).json({
        success: false,
        message: "File tidak valid",
      });
    }

    res.download(filePath, filename);
  } catch (error) {
    console.error("DOWNLOAD RECORDING ERROR:", error);

    res.status(500).json({
      success: false,
      message: "Gagal mengunduh rekaman",
    });
  }
});

// ==========================================
// PLAY VIDEO MP4
// ==========================================
router.get("/recordings/:username/:filename/play", authRequired, (req, res) => {
  try {
    const user = req.session.user;
    const { username, filename } = req.params;

    // USER HANYA BOLEH MEMUTAR REKAMAN SENDIRI
    if (user.role !== "admin" && username !== user.username) {
      return res.status(403).send("Akses ditolak");
    }

    // VALIDASI USER
    const targetUser = db
      .prepare(
        `
        SELECT username
        FROM users
        WHERE username = ?
      `,
      )
      .get(username);

    if (!targetUser) {
      return res.status(404).send("User tidak ditemukan");
    }

    // VALIDASI FILE
    if (
      path.basename(filename) !== filename ||
      path.extname(filename).toLowerCase() !== ".mp4"
    ) {
      return res.status(400).send("File tidak valid");
    }

    const userFolder = path.resolve(RECORDS_DIR, targetUser.username);

    const filePath = path.resolve(userFolder, filename);

    if (path.dirname(filePath) !== userFolder) {
      return res.status(403).send("Akses ditolak");
    }

    if (!fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) {
      return res.status(404).send("Video tidak ditemukan");
    }

    res.type("video/mp4");
    res.sendFile(filePath);
  } catch (error) {
    console.error("PLAY RECORDING ERROR:", error);
    res.status(500).send("Gagal memutar video");
  }
});
export default router;
