import express from "express";
import fs from "fs";
import path from "path";

import { videoList } from "../controllers/videoController.js";
import { authRequired } from "../middleware/authMiddleware.js";

const router = express.Router();

const RECORDS_DIR = path.join(process.cwd(), "app", "records");

// ================= HALAMAN VIDEO =================
router.get("/videos", authRequired, videoList);

// ================= DOWNLOAD VIDEO =================
router.get("/download/:filename", authRequired, (req, res) => {
  const file = path.basename(req.params.filename);
  const filePath = path.join(RECORDS_DIR, file);

  if (!fs.existsSync(filePath)) {
    return res.status(404).json({
      error: "File tidak ditemukan",
    });
  }

  res.download(filePath, file, (err) => {
    if (err && !res.headersSent) {
      console.error("Gagal download:", err.message);

      return res.status(500).json({
        error: "Gagal mengunduh file",
      });
    }
  });
});

// ================= DAFTAR VIDEO =================
router.get("/api/videos", authRequired, (req, res) => {
  try {
    const username = req.session.user.username;

    // Folder khusus akun yang sedang login
    const userDir = path.join(RECORDS_DIR, username);

    if (!fs.existsSync(userDir)) {
      return res.json([]);
    }

    const files = fs
      .readdirSync(userDir, { withFileTypes: true })
      .filter(
        (file) => file.isFile() && file.name.toLowerCase().endsWith(".mp4"),
      )
      .map((file) => {
        const filePath = path.join(userDir, file.name);

        return {
          name: file.name,
          modified: fs.statSync(filePath).mtime,
        };
      })
      .sort((a, b) => b.modified - a.modified)
      .map((file) => file.name);

    return res.json(files);
  } catch (error) {
    console.error("Gagal mengambil video:", error);

    return res.status(500).json({
      error: "Gagal mengambil daftar video",
    });
  }
});

// ================= HAPUS VIDEO =================
router.delete("/api/videos/:user/:file", authRequired, (req, res) => {
  const loggedUser = req.session.user.username;
  const reqUser = req.params.user;
  const filename = path.basename(req.params.file);

  if (loggedUser !== reqUser) {
    return res.status(403).json({
      error: "forbidden",
    });
  }

  const filePath = path.join(RECORDS_DIR, loggedUser, filename);

  if (!fs.existsSync(filePath)) {
    return res.status(404).json({
      error: "File not found",
    });
  }

  try {
    fs.unlinkSync(filePath);

    return res.json({
      success: true,
    });
  } catch (error) {
    console.error(error);

    return res.status(500).json({
      success: false,
      error: "Gagal menghapus file",
    });
  }
});

// ================= PUTAR VIDEO =================
router.get("/records/:user/:file", authRequired, (req, res) => {
  const loggedUser = req.session.user.username;
  const reqUser = req.params.user;
  const filename = path.basename(req.params.file);

  if (loggedUser !== reqUser) {
    return res.status(403).send("Forbidden");
  }

  const filePath = path.join(RECORDS_DIR, loggedUser, filename);

  if (!fs.existsSync(filePath)) {
    return res.status(404).send("File not found");
  }

  return res.sendFile(filePath);
});

export default router;
