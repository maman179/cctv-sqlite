import db from "../database/sqlite.js";
import bcrypt from "bcrypt";

try {
  // Hash password sebelum transaksi
  const password = bcrypt.hashSync("admin123", 10);

  // Transaksi SQLite harus synchronous
  const seed = db.transaction(() => {
    // USER
    const userResult = db
      .prepare(
        `
      INSERT INTO users
      (username, email, password, organization, alamat, role)
      VALUES (?, ?, ?, ?, ?, ?)
    `,
      )
      .run(
        "admin_test",
        "admin@test.com",
        password,
        "DroneCam Test",
        "Kuningan",
        "admin",
      );

    const userId = userResult.lastInsertRowid;

    // CAMERA
    const cameraResult = db
      .prepare(
        `
      INSERT INTO cameras
      (name, ip, port, username, password, rtsp, rtsp1, manufacturer)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `,
      )
      .run(
        "CCTV Depan",
        "10.20.88.4",
        "80",
        "admin",
        "admin123",
        "rtsp://10.20.88.4:554/stream1",
        "rtsp://10.20.88.4:554/stream1",
        "Hikvision",
      );

    const cameraId = cameraResult.lastInsertRowid;

    // STREAMING
    const streamResult = db
      .prepare(
        `
      INSERT INTO streamings
      (name, location, userid)
      VALUES (?, ?, ?)
    `,
      )
      .run("Streaming Kantor", "Kantor Utama", userId);

    const streamingId = streamResult.lastInsertRowid;

    // GROUP
    const groupResult = db
      .prepare(
        `
      INSERT INTO groups
      (groupname, idstreaming)
      VALUES (?, ?)
    `,
      )
      .run("Group CCTV Depan", streamingId);

    const groupId = groupResult.lastInsertRowid;

    // GROUP DETAILS
    db.prepare(
      `
      INSERT INTO groupdetails
      (idgroup, cameraid)
      VALUES (?, ?)
    `,
    ).run(groupId, cameraId);

    return {
      userId,
      cameraId,
      streamingId,
      groupId,
    };
  });

  const result = seed();

  console.log("Seed berhasil:");
  console.table(result);
} catch (error) {
  console.error("Seed gagal:", error);
} finally {
  db.close();
}
