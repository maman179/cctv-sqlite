import express from "express";

import {
  cameraList,
  cameraDetail,
  addManualCameraForm,
  saveManualCamera,
  validateManualCamera,
  addScannedCameraForm,
  saveScannedCamera,
  validateScannedCamera,
  editCameraForm,
  updateCamera,
  validateUpdateCamera,
  deleteCamera,
  scanCamera,
  getScanProgress,
} from "../controllers/cameraController.js";

import { authRequired } from "../middleware/authMiddleware.js";

const router = express.Router();

// DAFTAR KAMERA
router.get("/list", authRequired, cameraList);

// SCAN ONVIF
router.get("/scan", authRequired, scanCamera);
router.get("/scan/progress", authRequired, getScanProgress);

// TAMBAH CAMERA MANUAL
router.get("/camera/add-manual", authRequired, addManualCameraForm);

router.post(
  "/camera/add",
  authRequired,
  validateManualCamera,
  saveManualCamera,
);

// TAMBAH CAMERA VIA SCAN
router.get("/camera/add/:id", authRequired, addScannedCameraForm);

router.post("/camera", authRequired, validateScannedCamera, saveScannedCamera);

// EDIT CAMERA
router.get("/camera/edit/:name", authRequired, editCameraForm);

router.put("/camera/update", authRequired, validateUpdateCamera, updateCamera);

// DETAIL CAMERA
router.get("/camera/:id", authRequired, cameraDetail);

// DELETE CAMERA
router.delete("/camera/:id", authRequired, deleteCamera);

export default router;
