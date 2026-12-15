import { spawn } from "child_process";
import fs from "fs";
import path from "path";
import { app as electronApp } from "electron";
import db from "../database/sqlite.js";

let mediamtxProcess = null;

// Lokasi MediaMTX
const BASE_DIR = electronApp.isPackaged
  ? process.resourcesPath
  : process.cwd();

// Lokasi executable
const MEDIAMTX_PATH = path.join(BASE_DIR, "mediamtx.exe");

// Lokasi konfigurasi yang bisa ditulis
const CONFIG_PATH = path.join(
  electronApp.getPath("userData"),
  "mediamtx.yml",
);

// Generate konfigurasi MediaMTX
export function generateMediaMTX() {
  const cams = db
    .prepare(`
      SELECT cameraid, rtsp
      FROM cameras
      ORDER BY cameraid ASC
    `)
    .all();

  let config = `webrtc: yes
webrtcAddress: :8889

paths:
`;

  cams.forEach((cam) => {
    const id = `cam${cam.cameraid}`;

    config += `
  ${id}:
    source: ${cam.rtsp}
    sourceProtocol: tcp
    sourceOnDemand: no
    sourceOnDemandCloseAfter: 5s
    sourceOnDemandStartTimeout: 10s
`;
  });

  fs.mkdirSync(path.dirname(CONFIG_PATH), {
    recursive: true,
  });

  fs.writeFileSync(CONFIG_PATH, config);

  console.log("DATA CAMERA:", cams);
  console.log("MediaMTX executable:", MEDIAMTX_PATH);
  console.log("MediaMTX config:", CONFIG_PATH);
}

// Start MediaMTX
export function startMediaMTX() {
  if (mediamtxProcess && mediamtxProcess.exitCode === null) {
    console.log("MediaMTX already running");
    return;
  }

  // Periksa executable
  if (!fs.existsSync(MEDIAMTX_PATH)) {
    console.error("MediaMTX executable tidak ditemukan:", MEDIAMTX_PATH);
    return;
  }

  // Periksa konfigurasi
  if (!fs.existsSync(CONFIG_PATH)) {
    console.error("MediaMTX config tidak ditemukan:", CONFIG_PATH);
    return;
  }

  console.log("Menjalankan MediaMTX...");

  mediamtxProcess = spawn(
    MEDIAMTX_PATH,
    [CONFIG_PATH],
    {
      cwd: BASE_DIR,
      windowsHide: true,
    },
  );

  mediamtxProcess.stdout.on("data", (data) => {
    console.log("[MediaMTX]", data.toString());
  });

  mediamtxProcess.stderr.on("data", (data) => {
    console.error("[MediaMTX ERROR]", data.toString());
  });

  mediamtxProcess.on("error", (error) => {
    console.error("MediaMTX spawn error:", error);
    mediamtxProcess = null;
  });

  mediamtxProcess.on("exit", (code) => {
    console.log("MediaMTX stopped:", code);
    mediamtxProcess = null;
  });
}

// Stop MediaMTX
export async function stopMediaMTX() {
  if (!mediamtxProcess) return;

  const processToStop = mediamtxProcess;

  await new Promise((resolve) => {
    processToStop.once("exit", resolve);
    processToStop.kill();
  });

  mediamtxProcess = null;
}

// Restart MediaMTX
export async function restartMediaMTX() {
  await stopMediaMTX();
  generateMediaMTX();
  startMediaMTX();
}