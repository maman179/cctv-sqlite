import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Folder penyimpanan recording
const RECORDS_DIR = path.resolve(__dirname, "../app/records");

// Membuat folder recording user
export function getUserRecordFolder(username) {
  // Amankan nama folder dari karakter yang tidak valid
  const safeUsername = String(username).replace(/[^a-zA-Z0-9_-]/g, "_");

  const userFolder = path.join(RECORDS_DIR, safeUsername);

  // Buat folder jika belum tersedia
  if (!fs.existsSync(userFolder)) {
    fs.mkdirSync(userFolder, { recursive: true });
  }

  return userFolder;
}

// Mengambil folder utama recording
export function getRecordsDirectory() {
  if (!fs.existsSync(RECORDS_DIR)) {
    fs.mkdirSync(RECORDS_DIR, { recursive: true });
  }

  return RECORDS_DIR;
}
