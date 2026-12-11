import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Direktori utama: app/records
const RECORDS_DIR = path.resolve(__dirname, "../app/records");

// Pastikan folder records tersedia
if (!fs.existsSync(RECORDS_DIR)) {
  fs.mkdirSync(RECORDS_DIR, { recursive: true });
}

// Membuat folder rekaman berdasarkan username
function getUserRecordFolder(username) {
  const folder = path.join(RECORDS_DIR, username);

  if (!fs.existsSync(folder)) {
    fs.mkdirSync(folder, { recursive: true });
  }

  return folder;
}

export default getUserRecordFolder;
