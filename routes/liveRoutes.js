import express from "express";
import { live } from "../controllers/liveController.js";
import { authRequired } from "../middleware/authMiddleware.js";

const router = express.Router();

// Route Live Streaming
router.get("/", authRequired, live);

export default router;
