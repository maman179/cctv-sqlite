import express from "express";

import {
  scanNVR,
  getNVRScanProgress,
  nvrList,
} from "../controllers/nvrController.js";

import { authRequired } from "../middleware/authMiddleware.js";

const router = express.Router();

router.get("/", authRequired, nvrList);

router.get("/scan", authRequired, scanNVR);

router.get("/scan/progress", authRequired, getNVRScanProgress);

export default router;
