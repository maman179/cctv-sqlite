import express from "express";
import { home } from "../controllers/homeController.js";
import { authRequired } from "../middleware/authMiddleware.js";

const router = express.Router();

// Route Home
router.get("/", authRequired, home);

export default router;
