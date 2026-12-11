import express from "express";
import { body } from "express-validator";

import db from "../database/sqlite.js";

import {
  loginPage,
  login,
  registerPage,
  register,
  reactLogin,
  reactMe,
  reactLogout,
} from "../controllers/authController.js";

const router = express.Router();

// ================= LOGIN =================
router.get("/login", loginPage);
router.post("/login", login);

// ================= LOGOUT =================
router.post("/logout", (req, res) => {
  req.session.destroy((err) => {
    if (err) {
      console.error("Logout error:", err);

      return res.status(500).json({
        success: false,
        message: "Gagal mengakhiri sesi",
      });
    }

    res.clearCookie("connect.sid");

    return res.json({
      success: true,
      message: "Berhasil logout",
    });
  });
});

// ================= REGISTER =================

router.get("/register", registerPage);

router.post(
  "/register",
  [
    // Validasi username
    body("username")
      .notEmpty()
      .withMessage("Username wajib diisi")
      .custom((value) => {
        const duplikat = db
          .prepare(
            `
          SELECT userid FROM users
          WHERE username = ?
        `,
          )
          .get(value);

        if (duplikat) {
          throw new Error("Username sudah ada");
        }

        return true;
      }),

    // Validasi email
    body("email")
      .notEmpty()
      .withMessage("Email wajib diisi")
      .isEmail()
      .withMessage("Format email tidak valid")
      .custom((value) => {
        const duplikat = db
          .prepare(
            `
          SELECT userid FROM users
          WHERE email = ?
        `,
          )
          .get(value);

        if (duplikat) {
          throw new Error("Email sudah terdaftar");
        }

        return true;
      }),

    // Validasi password
    body("password")
      .notEmpty()
      .withMessage("Password wajib diisi")
      .isLength({ min: 6 })
      .withMessage("Password minimal 6 karakter"),
  ],
  register,
);

// ================= API AUTH REACT =================
router.post("/api/auth/login", reactLogin);
router.get("/api/auth/me", reactMe);
router.post("/api/auth/logout", reactLogout);

export default router;
