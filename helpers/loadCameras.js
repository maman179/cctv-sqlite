import db from "../database/sqlite.js";

function loadCameras() {
  try {
    const cameras = db
      .prepare(
        `
      SELECT * FROM cameras
      ORDER BY cameraid ASC
    `,
      )
      .all();

    console.log(`📸 Berhasil memuat ${cameras.length} kamera`);

    return cameras;
  } catch (error) {
    console.error("❌ Gagal load kamera:", error);
    throw error;
  }
}

export default loadCameras;
