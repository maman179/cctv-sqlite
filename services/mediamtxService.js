import { spawn } from "child_process";
import fs from "fs";
import path from "path";
import db from "../database/sqlite.js";

let mediamtxProcess = null;

// Lokasi project
const BASE_DIR = process.cwd();

// Lokasi konfigurasi di folder app
const CONFIG_PATH = path.join(BASE_DIR, "app", "mediamtx.yml");

// Lokasi executable MediaMTX
const MEDIAMTX_PATH = path.join(BASE_DIR, "mediamtx.exe");

// Generate konfigurasi MediaMTX
export function generateMediaMTX() {
  const cams = db
    .prepare(
      `
    SELECT cameraid, rtsp
    FROM cameras
    ORDER BY cameraid ASC
  `,
    )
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

  // Pastikan folder app tersedia
  fs.mkdirSync(path.dirname(CONFIG_PATH), {
    recursive: true,
  });

  console.log("DATA CAMERA:");
  console.log(cams);

  fs.writeFileSync(CONFIG_PATH, config);

  console.log("MediaMTX config generated:", CONFIG_PATH);
}

// Start MediaMTX
export function startMediaMTX() {
  if (mediamtxProcess && mediamtxProcess.exitCode === null) {
    console.log("MediaMTX already running");
    return;
  }

  mediamtxProcess = spawn(MEDIAMTX_PATH, [CONFIG_PATH], {
    cwd: BASE_DIR,
    windowsHide: true,
  });

  mediamtxProcess.stdout.on("data", (data) => {
    console.log("[MediaMTX]", data.toString());
  });

  mediamtxProcess.stderr.on("data", (data) => {
    console.log("[MediaMTX ERROR]", data.toString());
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
