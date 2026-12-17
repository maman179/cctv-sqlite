import Database from "better-sqlite3";
import path from "path";
import fs from "fs";
import { app } from "electron";

// Lokasi database permanen
const userDataPath = app.getPath("userData");

const dbDir = path.join(userDataPath, "database");

// Pastikan folder tersedia
if (!fs.existsSync(dbDir)) {
  fs.mkdirSync(dbDir, { recursive: true });
}

// Lokasi file SQLite
const dbPath = path.join(dbDir, "cctv.db");

console.log("DATABASE PATH:", dbPath);

// Koneksi SQLite
const db = new Database(dbPath);

// Aktifkan foreign key
db.pragma("foreign_keys = ON");

console.log("=================================");
console.log("DATABASE AKTIF:", dbPath);

const totalUser = db.prepare("SELECT COUNT(*) AS total FROM users").get();

console.log("JUMLAH USER:", totalUser.total);

const daftarUser = db
  .prepare(
    `
  SELECT userid, username, email, role
  FROM users
`,
  )
  .all();

console.log("DAFTAR AKUN:", daftarUser);
console.log("=================================");

export default db;
