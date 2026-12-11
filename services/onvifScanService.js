import db from "../database/sqlite.js";
import onvif from "node-onvif";
import { restartMediaMTX } from "./mediamtxService.js";
import { reloadFFmpeg } from "./ffmpegService.js";

let scanning = false;
let scanProgress = 0;

// Status scan
export function getScanStatus() {
  return {
    scanning,
    progress: Math.min(Math.round(scanProgress), 100),
  };
}

// Proses scan kamera
export async function scanCameras(username, password = "") {
  if (scanning) {
    throw new Error("SCAN_BUSY");
  }

  scanning = true;
  scanProgress = 0;

  console.log("Memulai scan kamera ONVIF...");

  try {
    // Ambil kamera yang sudah terdaftar
    const existingCameras = db
      .prepare(
        `
      SELECT ip FROM cameras
    `,
      )
      .all();

    const existingIPs = new Set(existingCameras.map((cam) => cam.ip));

    const foundDevices = [];

    // Progress scan 30 detik
    const progressInterval = setInterval(() => {
      if (scanProgress < 95) {
        scanProgress += 100 / 30;
      }
    }, 1000);

    // ONVIF Probe
    const devices = await new Promise((resolve) => {
      const list = [];
      let finished = false;

      const start = onvif
        .startProbe()
        .then((devs) => {
          if (Array.isArray(devs)) {
            list.push(...devs);
          }
        })
        .catch((err) => {
          console.warn("startProbe error:", err.message);
        });

      const timer = setTimeout(() => {
        if (!finished) {
          finished = true;
          console.log("Timeout 30 detik tercapai.");
          resolve(list);
        }
      }, 30000);

      start.finally(() => {
        if (!finished) {
          finished = true;
          clearTimeout(timer);
          resolve(list);
        }
      });
    });

    clearInterval(progressInterval);

    console.log(`Ditemukan ${devices.length} perangkat`);

    // Proses setiap perangkat
    for (const cam of devices) {
      if (!cam.xaddrs || cam.xaddrs.length === 0) {
        continue;
      }

      let ipAddress = "unknown";

      try {
        const parsed = new URL(cam.xaddrs[0]);
        ipAddress = parsed.hostname;
      } catch {}

      // Cek kamera berdasarkan IP
      if (existingIPs.has(ipAddress)) {
        console.log(`Kamera sudah terdaftar: ${ipAddress}`);
        continue;
      }

      const device = new onvif.OnvifDevice({
        xaddr: cam.xaddrs[0],
        user: username,
        pass: password,
      });

      try {
        await device.init();

        const info = device.getInformation();

        const profilesResponse = await device.services.media.getProfiles();

        const profiles = profilesResponse.data.GetProfilesResponse.Profiles;

        if (!profiles || profiles.length === 0) {
          console.warn(`Tidak ada profile: ${ipAddress}`);
          continue;
        }

        // Profile utama
        const profileToken1 = profiles[0].$.token;

        // Profile kedua jika tersedia
        const profileToken2 = profiles[1]?.$.token || profileToken1;

        const uriResponse1 = await device.services.media.getStreamUri({
          ProfileToken: profileToken1,
          Protocol: "RTSP",
        });

        const uriResponse2 = await device.services.media.getStreamUri({
          ProfileToken: profileToken2,
          Protocol: "RTSP",
        });

        const uri = uriResponse1.data.GetStreamUriResponse.MediaUri.Uri;

        const uri1 = uriResponse2.data.GetStreamUriResponse.MediaUri.Uri;

        // Parse RTSP
        const parsed1 = new URL(uri);
        const parsed2 = new URL(uri1);

        const port = parsed1.port || "554";

        const rec = parsed1.pathname;
        const stream = parsed2.pathname;

        // URL RTSP
        const rtspRecord = `rtsp://${encodeURIComponent(username)}:${encodeURIComponent(password)}@${ipAddress}:${port}${rec}`;

        const rtspPreview = `rtsp://${encodeURIComponent(username)}:${encodeURIComponent(password)}@${ipAddress}:${port}${stream}`;

        // Simpan kamera ke SQLite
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
            cam.name || info.Model || "ONVIF Camera",
            ipAddress,
            port,
            username,
            password,
            info.Manufacturer || "",
            info.Model || "",
            info.FirmwareVersion || "",
            info.SerialNumber || "",
            rtspRecord,
            rtspPreview,
            "",
          );

        const newCamera = db
          .prepare(
            `
          SELECT * FROM cameras
          WHERE cameraid = ?
        `,
          )
          .get(result.lastInsertRowid);

        foundDevices.push(newCamera);

        // Hindari duplikat dalam hasil scan yang sama
        existingIPs.add(ipAddress);

        console.log(`Kamera tersimpan: ${ipAddress}`);
      } catch (err) {
        console.warn(`Gagal mengambil informasi ${ipAddress}:`, err.message);
      }
    }

    scanProgress = 100;

    // Update konfigurasi MediaMTX
    await restartMediaMTX();

    // Reload FFmpeg
    await reloadFFmpeg();

    console.log("Scan kamera selesai");

    return {
      total: devices.length,
      saved: foundDevices.length,
      cameras: foundDevices,
    };
  } finally {
    scanning = false;
    scanProgress = 0;
  }
}
