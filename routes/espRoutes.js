import express from "express";
import axios from "axios";

const router = express.Router();

// Menyimpan status relay ESP
const espStatus = {};

// ================= ESP ON =================
router.get("/on", async (req, res) => {
  try {
    const ip = req.query.ip;

    if (!ip) {
      return res.status(400).json({
        success: false,
        message: "IP ESP tidak ditemukan",
      });
    }

    await axios.get(`http://${ip}/on`, {
      timeout: 5000,
    });

    espStatus[ip] = "on";

    return res.json({
      success: true,
      relay: "on",
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message,
    });
  }
});

// ================= ESP OFF =================
router.get("/off", async (req, res) => {
  try {
    const ip = req.query.ip;

    if (!ip) {
      return res.status(400).json({
        success: false,
        message: "IP ESP tidak ditemukan",
      });
    }

    await axios.get(`http://${ip}/off`, {
      timeout: 5000,
    });

    espStatus[ip] = "off";

    return res.json({
      success: true,
      relay: "off",
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message,
    });
  }
});

// ================= ESP STATUS =================
router.get("/status", (req, res) => {
  const ip = req.query.ip;

  if (!ip) {
    return res.status(400).json({
      relay: "offline",
    });
  }

  return res.json({
    relay: espStatus[ip] || "unknown",
    source: "nodejs",
  });
});

export default router;
