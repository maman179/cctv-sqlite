import express from "express";
import { home } from "../controllers/homeController.js";
import { authRequired } from "../middleware/authMiddleware.js";

const router = express.Router();

// Dashboard DroneCam lama
router.get("/dronecam", authRequired, home);

// Route lama tetap dipertahankan
router.get("/", authRequired, home);

export default router;
