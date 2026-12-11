import { spawn } from "child_process";
import path from "path";
import db from "../database/sqlite.js";
import { getUserRecordFolder } from "../helpers/recordStorage.js";

const recordMap = new Map();

// Cari kamera berdasarkan user dan group
function getUserCamera(userId, cameraId) {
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
}

// START RECORDING
export async function startRecording(id, user) {
  const cam = getUserCamera(user.id, id);

  if (!cam) {
    throw new Error("Camera not found");
  }

  const recordKey = `${user.username}:${id}`;

  if (recordMap.has(recordKey)) {
    throw new Error("Recording already running");
  }

  // Folder khusus user
  const userFolder = getUserRecordFolder(user.username);

  // Nama file recording
  const filename = `record_${id}_${Date.now()}.ts`;
  const filepath = path.join(userFolder, filename);

  const args = [
    "-rtsp_transport",
    "tcp",
    "-i",
    `${process.env.RTSP}/cam${id}`,
    "-c:v",
    "copy",
    "-c:a",
    "aac",
    "-b:a",
    "128k",
    "-y",
    filepath,
  ];

  console.log(`Start recording ${cam.name} --> ${user.username}/${filename}`);

  const rec = spawn("ffmpeg", args, {
    stdio: ["pipe", "pipe", "pipe"],
  });

  recordMap.set(recordKey, {
    proc: rec,
    file: filename,
    filepath,
    user: user.username,
  });

  rec.stderr.on("data", (d) => {
    console.log("[FFmpeg Recording]", d.toString());
  });

  rec.on("error", (err) => {
    console.error("FFmpeg recording error:", err);
    recordMap.delete(recordKey);
  });

  rec.on("close", (code, sig) => {
    console.log(`Recording ${cam.name} stopped (code=${code}, sig=${sig})`);

    recordMap.delete(recordKey);
  });

  return {
    message: "Sedang merekam...",
    file: filename,
  };
}
