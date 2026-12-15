import { spawn } from "child_process";
import path from "path";
import { existsSync } from "fs";
import { app } from "electron";

import db from "../database/sqlite.js";
import getUserRecordFolder from "../helpers/getUserRecordFolder.js";

// KONFIGURASI MEDIAMTX
const RTSP = process.env.RTSP_URL || "rtsp://127.0.0.1:8554";

// KONFIGURASI FFMPEG
const FFMPEG_PATH = app.isPackaged
  ? path.join(process.resourcesPath, "ffmpeg.exe")
  : path.join(process.cwd(), "ffmpeg.exe");

console.log("FFMPEG PATH:", FFMPEG_PATH);

if (!existsSync(FFMPEG_PATH)) {
  console.error("FFmpeg tidak ditemukan:", FFMPEG_PATH);
}

// PENYIMPANAN PROSES RECORDING
// Harus berada di luar fungsi agar bisa diakses START dan STOP.
const recordMap = new Map();

// KEY UNIK USER DAN CAMERA
const getRecordKey = (username, cameraId) => `${username}:${cameraId}`;

// CEK KEPEMILIKAN KAMERA
const getUserCamera = (userId, cameraId) => {
  return db
    .prepare(
      `
      SELECT DISTINCT c.*
      FROM cameras c
      JOIN groupdetails gd ON gd.cameraid = c.cameraid
      JOIN groups g ON g.groupid = gd.idgroup
      JOIN streamings s ON s.streamingid = g.idstreaming
      WHERE s.userid = ?
        AND c.cameraid = ?
    `,
    )
    .get(userId, cameraId);
};

// START RECORDING
export const startRecording = (req, res) => {
  try {
    const user = req.session.user;

    if (!user) {
      return res.status(401).json({
        success: false,
        message: "Unauthorized",
      });
    }

    const id = String(req.params.id || "").trim();
    const username = user.username;

    if (!id) {
      return res.status(400).json({
        success: false,
        message: "ID kamera tidak valid",
      });
    }

    if (!existsSync(FFMPEG_PATH)) {
      return res.status(500).json({
        success: false,
        message: "FFmpeg tidak ditemukan",
      });
    }

    const cam = getUserCamera(user.id, id);

    if (!cam) {
      return res.status(404).json({
        success: false,
        message: "Camera not found",
      });
    }

    const recordKey = getRecordKey(username, id);

    if (recordMap.has(recordKey)) {
      return res.status(400).json({
        success: false,
        message: "Recording sudah berjalan",
      });
    }

    const userFolder = getUserRecordFolder(username);

    const filename = `record_${id}_${Date.now()}.ts`;
    const filepath = path.join(userFolder, filename);

    const args = [
      "-rtsp_transport",
      "tcp",
      "-i",
      `${RTSP}/cam${id}`,
      "-c:v",
      "copy",
      "-c:a",
      "aac",
      "-b:a",
      "128k",
      "-y",
      filepath,
    ];

    console.log(`Start recording ${cam.name} --> ${username}/${filename}`);

    const rec = spawn(FFMPEG_PATH, args, {
      stdio: ["pipe", "ignore", "pipe"],
      windowsHide: true,
    });

    const recObj = {
      proc: rec,
      file: filename,
      filepath,
      user: username,
      cameraId: id,
      stopping: false,
      started: false,
    };

    recordMap.set(recordKey, recObj);

    rec.stderr.on("data", (data) => {
      console.log("[FFmpeg Recording]", data.toString().trim());
    });

    rec.on("spawn", () => {
      recObj.started = true;
      console.log("FFmpeg recording process berhasil dijalankan");
    });

    rec.on("error", (err) => {
      console.error("FFmpeg Recording Error:", err);
      recordMap.delete(recordKey);

      if (!res.headersSent) {
        return res.status(500).json({
          success: false,
          message: "Gagal menjalankan FFmpeg",
          error: err.message,
        });
      }
    });

    rec.on("close", (code, signal) => {
      console.log(
        `Recording ${cam.name} stopped (code=${code}, signal=${signal})`,
      );

      if (!recObj.stopping) {
        recordMap.delete(recordKey);
      }
    });

    return res.json({
      success: true,
      message: "Recording berhasil dimulai",
      file: filename,
    });
  } catch (error) {
    console.error("START RECORDING ERROR:", error);

    return res.status(500).json({
      success: false,
      message: "Gagal memulai recording",
      error: error.message,
    });
  }
};

// STOP RECORDING
export const stopRecording = (req, res) => {
  try {
    const user = req.session.user;

    if (!user) {
      return res.status(401).json({
        success: false,
        message: "Unauthorized",
      });
    }

    const id = String(req.params.id || "").trim();
    const username = user.username;

    if (!id) {
      return res.status(400).json({
        success: false,
        message: "ID kamera tidak valid",
      });
    }

    const recordKey = getRecordKey(username, id);
    const recObj = recordMap.get(recordKey);

    if (!recObj) {
      return res.status(400).json({
        success: false,
        message: "Tidak ada proses rekaman",
      });
    }

    if (recObj.stopping) {
      return res.status(400).json({
        success: false,
        message: "Recording sedang dihentikan",
      });
    }

    if (recObj.proc.exitCode !== null || recObj.proc.killed) {
      recordMap.delete(recordKey);

      return res.status(400).json({
        success: false,
        message: "Proses recording sudah berhenti",
      });
    }

    recObj.stopping = true;

    console.log(`Stop recording ${id} oleh ${username}`);

    const inputFile = recObj.filepath;
    const outputFile = inputFile.replace(/\.ts$/i, ".mp4");

    recObj.proc.once("close", (code) => {
      if (code !== 0) {
        recordMap.delete(recordKey);

        return res.status(500).json({
          success: false,
          message: "Proses recording gagal dihentikan dengan normal",
          code,
        });
      }

      console.log(`Konversi ${inputFile} -> ${outputFile}`);

      const conv = spawn(
        FFMPEG_PATH,
        [
          "-i",
          inputFile,
          "-c:v",
          "copy",
          "-c:a",
          "aac",
          "-b:a",
          "128k",
          "-movflags",
          "+faststart",
          "-y",
          outputFile,
        ],
        {
          stdio: ["ignore", "ignore", "pipe"],
          windowsHide: true,
        },
      );

      let conversionError = false;

      conv.stderr.on("data", (data) => {
        console.log(`[Convert] ${data.toString().trim()}`);
      });

      conv.on("error", (err) => {
        conversionError = true;

        console.error("CONVERT ERROR:", err);

        recordMap.delete(recordKey);

        if (!res.headersSent) {
          return res.status(500).json({
            success: false,
            message: "Gagal menjalankan konversi MP4",
            error: err.message,
          });
        }
      });

      conv.on("close", (convertCode) => {
        recordMap.delete(recordKey);

        if (conversionError || res.headersSent) {
          return;
        }

        if (convertCode !== 0) {
          return res.status(500).json({
            success: false,
            message: "Konversi MP4 gagal",
            code: convertCode,
          });
        }

        console.log(`Konversi selesai: ${outputFile}`);

        return res.json({
          success: true,
          message: "Rekaman selesai dan sudah dikonversi ke MP4",
          file: path.basename(outputFile),
        });
      });
    });

    // Perintahkan FFmpeg menyelesaikan file TS
    recObj.proc.stdin.end("q\n");
  } catch (error) {
    console.error("STOP RECORDING ERROR:", error);

    return res.status(500).json({
      success: false,
      message: "Gagal menghentikan recording",
      error: error.message,
    });
  }
};
