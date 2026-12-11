import mongoose from "mongoose";
import bcrypt from "bcrypt";
import readline from "readline";
import dotenv from "dotenv";
import path from "path";
import { fileURLToPath } from "url";
import User from "../model/users.js";

// Lokasi file
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Membaca .env dari folder utama proyek
dotenv.config({
  path: path.resolve(__dirname, "../.env"),
});

const rl = readline.createInterface({
  input: process.stdin,
  output: process.stdout,
});

const ask = (question) => {
  return new Promise((resolve) => {
    rl.question(question, resolve);
  });
};

async function createAdmin() {
  try {
    if (!process.env.MONGO_URI) {
      throw new Error("MONGO_URI tidak ditemukan di file .env");
    }

    await mongoose.connect(process.env.MONGO_URI);

    console.log("\n=== CREATE DRONECAM ADMIN ===\n");

    const username = await ask("Username admin: ");
    const email = await ask("Email admin: ");
    const password = await ask("Password admin: ");

    if (!username || !email || password.length < 6) {
      throw new Error("Data tidak valid. Password minimal 6 karakter.");
    }

    const existing = await User.findOne({
      $or: [{ username }, { email }],
    });

    if (existing) {
      throw new Error("Username atau email sudah digunakan.");
    }

    const hash = await bcrypt.hash(password, 10);

    await User.create({
      username,
      email,
      password: hash,
      role: "admin",
    });

    console.log("\nAdmin berhasil dibuat!");
  } catch (err) {
    console.error("\nGagal:", err.message);
  } finally {
    await mongoose.disconnect();
    rl.close();
  }
}

createAdmin();
