import express from "express";

import {
  scanNVR,
  getNVRScanProgress,
  nvrList,
} from "../controllers/nvrController.js";

import { authRequired } from "../middleware/authMiddleware.js";

const router = express.Router();

// DAFTAR NVR
router.get("/", authRequired, nvrList);

// SCAN NVR
router.get("/scan", authRequired, scanNVR);

// PROGRESS SCAN NVR
router.get("/scan/progress", authRequired, getNVRScanProgress);

export default router;
