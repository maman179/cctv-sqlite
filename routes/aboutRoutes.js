import express from "express";
import { about } from "../controllers/aboutController.js";
import { authRequired } from "../middleware/authMiddleware.js";

const router = express.Router();

// Route About Us
router.get("/", authRequired, about);

export default router;
