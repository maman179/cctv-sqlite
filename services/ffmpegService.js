import { spawn } from "child_process";
import { WebSocketServer } from "ws";
import db from "../database/sqlite.js";
import fs from "fs";
import path from "path";
import { app as electronApp } from "electron";
import { fileURLToPath } from "url";

// Lokasi FFmpeg
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const FFMPEG_PATH = electronApp.isPackaged
  ? path.join(process.resourcesPath, "ffmpeg.exe")
  : path.join(__dirname, "..", "ffmpeg.exe");

console.log("FFMPEG PATH:", FFMPEG_PATH);
console.log("FFMPEG EXISTS:", fs.existsSync(FFMPEG_PATH));

// Penyimpanan FFmpeg dan WebSocket setiap kamera
const ffmpegMap = new Map();
const wssMap = new Map();

// Ambil ID kamera
function getCameraId(cam) {
  return String(cam.cameraid ?? cam.id);
}

// Ambil seluruh kamera dari SQLite
function getAllCameras() {
  return db
    .prepare(
      `
    SELECT *
    FROM cameras
    ORDER BY cameraid ASC
  `,
    )
    .all();
}

// Ambil kamera berdasarkan group
function getGroupCameras(groupId) {
  return db
    .prepare(
      `
    SELECT c.*
    FROM cameras c
    JOIN groupdetails gd ON gd.cameraid = c.cameraid
    WHERE gd.idgroup = ?
    ORDER BY c.cameraid ASC
  `,
    )
    .all(groupId);
}

// ==================================================
// START PIPELINE 1 KAMERA
// ==================================================

export function startCameraPipeline(cam) {
  const camId = getCameraId(cam);

  if (ffmpegMap.has(camId)) {
    return;
  }

  if (!cam.rtsp1) {
    console.log(`RTSP kamera ${camId} tidak tersedia`);
    return;
  }

  const wss = new WebSocketServer({
    noServer: true,
  });

  wssMap.set(camId, wss);

  wss.on("connection", (ws) => {
    console.log(`Client terhubung ke kamera ${camId}`);

    ws.on("close", () => {
      console.log(`Client terputus dari kamera ${camId}`);
    });
  });

  const args = [
    "-rtsp_transport",
    "tcp",
    "-fflags",
    "nobuffer",
    "-flags",
    "low_delay",
    "-i",
    cam.rtsp1,
    "-an",
    "-f",
    "mjpeg",
    "-q:v",
    "5",
    "-r",
    "15",
    "-",
  ];

  console.log(`Start FFmpeg kamera ${camId}`);

  const ff = spawn(FFMPEG_PATH, args, {
  stdio: ["ignore", "pipe", "pipe"],
  windowsHide: true,
});

  ffmpegMap.set(camId, ff);

  ff.on("error", (err) => {
    console.error(`FFmpeg ${camId}:`, err.message);

    if (ffmpegMap.get(camId) === ff) {
      ffmpegMap.delete(camId);
    }
  });

  ff.stderr.on("data", (data) => {
    const message = data.toString().trim();

    if (message && !message.includes("frame=")) {
      console.log(`[FFmpeg ${camId}] ${message}`);
    }
  });

  ff.on("close", (code) => {
    console.log(`FFmpeg kamera ${camId} berhenti. Code: ${code}`);

    if (ffmpegMap.get(camId) === ff) {
      ffmpegMap.delete(camId);
    }
  });

  ff.stdout.on("data", (chunk) => {
    wss.clients.forEach((client) => {
      if (client.readyState === 1) {
        try {
          client.send(chunk);
        } catch (err) {
          console.error("WebSocket send error:", err.message);
        }
      }
    });
  });
}

// ==================================================
// STOP PIPELINE 1 KAMERA
// ==================================================

export function stopCameraPipeline(camId) {
  camId = String(camId);

  const ff = ffmpegMap.get(camId);
  const wss = wssMap.get(camId);

  if (ff) {
    console.log(`Stop FFmpeg kamera ${camId}`);

    ff.kill("SIGTERM");
    ffmpegMap.delete(camId);
  }

  if (wss) {
    wss.clients.forEach((client) => {
      client.terminate();
    });

    wss.close();
    wssMap.delete(camId);
  }
}

// ==================================================
// START SEMUA KAMERA
// ==================================================

export function startAllCameraPipelines() {
  const cameras = getAllCameras();

  for (const cam of cameras) {
    startCameraPipeline(cam);
  }

  console.log(`${cameras.length} kamera berhasil diproses`);

  return cameras.length;
}

// ==================================================
// RELOAD SEMUA KAMERA
// ==================================================

export function reloadFFmpeg() {
  console.log("Reloading semua FFmpeg pipelines...");

  for (const camId of [...ffmpegMap.keys()]) {
    stopCameraPipeline(camId);
  }

  const cameras = getAllCameras();

  for (const cam of cameras) {
    startCameraPipeline(cam);
  }

  console.log("Semua kamera berhasil di-reload");

  return cameras.length;
}

// ==================================================
// RELOAD KAMERA BERDASARKAN GROUP
// ==================================================

export function reloadFFmpegByGroup(groupId) {
  console.log(`Reload FFmpeg Group: ${groupId}`);

  const group = db
    .prepare(
      `
    SELECT groupid
    FROM groups
    WHERE groupid = ?
  `,
    )
    .get(groupId);

  if (!group) {
    console.log("Group tidak ditemukan");
    return false;
  }

  const cameras = getGroupCameras(groupId);

  for (const cam of cameras) {
    stopCameraPipeline(getCameraId(cam));
  }

  for (const cam of cameras) {
    startCameraPipeline(cam);
    console.log(`Pipeline started: ${getCameraId(cam)}`);
  }

  return true;
}

// ==================================================
// AMBIL WEBSOCKET KAMERA
// ==================================================

export function getCameraWss(camId) {
  return wssMap.get(String(camId));
}

// STATUS PIPELINE
export function getFFmpegStatus() {
  return [...ffmpegMap.keys()];
}
