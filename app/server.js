import express from "express";
import { app as electronApp } from "electron";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import dotenv from "dotenv";
import cors from "cors";
import "../database/init.js";
import getLocalIP from "../helpers/getLocalIP.js";
import loadCameras from "../helpers/loadCameras.js";

import {
  startMediaMTX,
  generateMediaMTX,
} from "../services/mediamtxService.js";

import { startCameraPipeline } from "../services/ffmpegService.js";

import expressLayouts from "express-ejs-layouts";
import methodOverride from "method-override";
import flash from "connect-flash";
import cookieParser from "cookie-parser";
import session from "express-session";

// Routes
import authRoutes from "../routes/authRoutes.js";
import homeRoutes from "../routes/homeRoutes.js";
import liveRoutes from "../routes/liveRoutes.js";
import cameraRoutes from "../routes/cameraRoutes.js";
import videoRoutes from "../routes/videoRoutes.js";
import recordingRoutes from "../routes/recordingRoutes.js";
import aboutRoutes from "../routes/aboutRoutes.js";
import streamingRoutes from "../routes/streamingRoutes.js";
import espRoutes from "../routes/espRoutes.js";
import nvrRoutes from "../routes/nvrRoutes.js";
import apiRoutes from "../routes/api.js";

dotenv.config();

// INISIALISASI EXPRESS
const app = express();

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// ROOT PROJECT
const ROOT_DIR = path.resolve(__dirname, "..");

// KONFIGURASI PORT
const PORT = Number(process.env.PORT) || 3001;

// LOKASI FOLDER
const VIEWS_DIR = path.join(ROOT_DIR, "views");
const PUBLIC_DIR = path.join(ROOT_DIR, "public");
const NODE_MODULES_DIR = path.join(ROOT_DIR, "node_modules");
const CLIENT_DIST = path.join(ROOT_DIR, "client-dist");

// RECORDS disimpan di AppData Electron
const RECORDS_DIR = path.join(electronApp.getPath("userData"), "records");

// Pastikan folder tersedia
fs.mkdirSync(RECORDS_DIR, { recursive: true });

// LOAD CAMERA
const cameras = await loadCameras();

// CORS CONFIGURATION
app.use(
  cors({
    origin: [
      `${process.env.LOCAL_IP}`,
      "http://127.0.0.1:5173",
      `${process.env.SERVER_IP}`,
    ],
    credentials: true,
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "X-API-KEY"],
  }),
);

// SESSION & FLASH
app.use(cookieParser("secret"));

app.use(
  session({
    cookie: {
      maxAge: 1000 * 60 * 60,
      secure: false,
    },
    secret: "secret",
    resave: true,
    saveUninitialized: true,
  }),
);

app.use(flash());

app.use((req, res, next) => {
  res.locals.session = req.session;
  next();
});

// MIDDLEWARE
app.use(express.urlencoded({ extended: true }));
app.use(express.json());
app.use(methodOverride("_method"));
app.use(express.static(PUBLIC_DIR));
app.set("view engine", "ejs");
app.set("views", VIEWS_DIR);
app.use(expressLayouts);
app.set("layout", "layouts/main-layouts");

// Static folder records
app.use("/records", express.static(RECORDS_DIR));
app.use("/records", express.static(path.join(process.cwd(), "records")));

// GSAP
app.use("/gsap", express.static(path.join(NODE_MODULES_DIR, "gsap", "dist")));

// REACT FRONTEND
app.use(express.static(CLIENT_DIST));

// ROUTES
app.use("/", authRoutes);

app.use("/", homeRoutes);

app.use("/live", liveRoutes);

app.use("/", cameraRoutes);
app.use("/list", cameraRoutes);

app.use("/", streamingRoutes);

app.use("/", videoRoutes);

app.use("/", recordingRoutes);

app.use("/nvr", nvrRoutes);

app.use("/api/esp", espRoutes);

app.use("/about", aboutRoutes);

app.use("/api", apiRoutes);

// START CAMERA PIPELINE
cameras.forEach((cam) => {
  startCameraPipeline(cam);
});

// START SERVER
const server = app.listen(PORT, "0.0.0.0", async () => {
  const ip = getLocalIP();

  console.log("🚀 Server running at:");
  console.log(` -> http://localhost:${PORT}`);
  console.log(` -> http://${ip}:${PORT}`);

  try {
    await generateMediaMTX();
    await startMediaMTX();

    console.log("✅ MediaMTX berhasil dijalankan");
  } catch (error) {
    console.error("❌ MediaMTX error:", error);
  }
});

export default server;
