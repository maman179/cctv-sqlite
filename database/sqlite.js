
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

export default db;