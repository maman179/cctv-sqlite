import express from "express";

import {
  startRecording,
  stopRecording,
} from "../controllers/recordingController.js";

import { authRequired } from "../middleware/authMiddleware.js";

const router = express.Router();

// START RECORDING
router.get("/start-record/:id", authRequired, startRecording);

// STOP RECORDING
router.get("/stop-record/:id", authRequired, stopRecording);

export default router;
