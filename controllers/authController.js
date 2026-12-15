import { validationResult } from "express-validator";
import db from "../database/sqlite.js";
import bcrypt from "bcrypt";

import {
  generateMediaMTX,
  startMediaMTX,
  restartMediaMTX,
} from "../services/mediamtxService.js";

// HALAMAN LOGIN
export const loginPage = (req, res) => {
  try {
    res.render("login.ejs", {
      layout: "layouts/auth-layouts.ejs",
      title: "Login",
      cameras: [],
      user: req.session.user?.username,
      msg: req.flash("msg1"),
      error: req.flash("error"),
    });
  } catch (err) {
    console.error("ERROR LOGIN PAGE:", err);
    res.status(500).send("Internal server error");
  }
};

// POST LOGIN
export const login = async (req, res) => {
  try {
    const { email, password } = req.body;

    const user = db
      .prepare(
        `
      SELECT * FROM users WHERE email = ?
    `,
      )
      .get(email);

    if (!user) {
      req.flash("error", "Email tidak terdaftar, Silakan Registrasi");
      return res.redirect("/login");
    }

    const match = await bcrypt.compare(password, user.password);

    if (!match) {
      req.flash("error", "Password salah");
      return res.redirect("/login");
    }

    req.session.user = {
      id: user.userid,
      username: user.username,
      email: user.email,
      role: user.role,
    };

    req.flash("msg1", "Selamat datang");

    await generateMediaMTX();
    await startMediaMTX();

    res.redirect("/dronecam");
  } catch (err) {
    console.error("ERROR LOGIN:", err);
    req.flash("error", "Terjadi kesalahan saat login");
    res.redirect("/login");
  }
};

// HALAMAN REGISTER
export const registerPage = (req, res) => {
  try {
    res.render("register.ejs", {
      layout: "layouts/auth-layouts.ejs",
      title: "Registrasi",
      msg: req.flash("msg"),
      error: req.flash("error"),
    });
  } catch (err) {
    console.error("ERROR REGISTER PAGE:", err);
    res.status(500).send("Internal server error");
  }
};

// POST REGISTER
export const register = async (req, res) => {
  const errors = validationResult(req);

  if (!errors.isEmpty()) {
    return res.status(422).render("register.ejs", {
      layout: "layouts/auth-layouts.ejs",
      title: "Registrasi",
      errors: errors.array(),
      old: req.body,
      msg: [],
      error: [],
    });
  }

  try {
    const { username, email, password } = req.body;

    // Periksa email
    const existingUser = db
      .prepare(
        `
      SELECT userid FROM users WHERE email = ?
    `,
      )
      .get(email);

    if (existingUser) {
      req.flash("error", "Email sudah terdaftar");
      return res.redirect("/register");
    }

    const hash = await bcrypt.hash(password, 10);

    db.prepare(
      `
      INSERT INTO users (username, email, password, role)
      VALUES (?, ?, ?, ?)
    `,
    ).run(username, email, hash, "user");

    req.flash("msg", "Registrasi sukses, silahkan login");

    return res.redirect("/login");
  } catch (err) {
    console.error("ERROR REGISTER:", err);

    req.flash("error", "Gagal menyimpan data");
    return res.redirect("/register");
  }
};

// LOGOUT
export const logout = (req, res) => {
  req.session.destroy(async (err) => {
    if (err) {
      console.error("ERROR LOGOUT:", err);
      return res.redirect("/");
    }

    res.clearCookie("connect.sid");
    res.redirect("/login");

    try {
      await restartMediaMTX();
    } catch (error) {
      console.error("ERROR RESTART MEDIAMTX:", error);
    }
  });
};

// LOGIN REACT
export const reactLogin = async (req, res) => {
  try {
    const { username, password } = req.body;

    if (!username || !password) {
      return res.status(400).json({
        success: false,
        message: "Username/email dan password wajib diisi",
      });
    }

    // Cari user di SQLite
    const user = db
      .prepare(
        `
      SELECT userid, username, email, password, role
      FROM users
      WHERE username = ? COLLATE NOCASE
         OR email = ? COLLATE NOCASE
    `,
      )
      .get(username.trim(), username.trim());

    if (!user) {
      return res.status(401).json({
        success: false,
        message: "Akun tidak ditemukan",
      });
    }

    // Verifikasi password
    const match = await bcrypt.compare(password, user.password);

    if (!match) {
      return res.status(401).json({
        success: false,
        message: "Password salah",
      });
    }

    // Buat session baru
    req.session.regenerate((err) => {
      if (err) {
        console.error("SESSION ERROR:", err);

        return res.status(500).json({
          success: false,
          message: "Gagal membuat session",
        });
      }

      req.session.user = {
        id: user.userid,
        username: user.username,
        email: user.email,
        role: user.role,
      };

      req.session.save((err) => {
        if (err) {
          console.error("SAVE SESSION ERROR:", err);

          return res.status(500).json({
            success: false,
            message: "Gagal menyimpan session",
          });
        }

        return res.json({
          success: true,
          message: "Login berhasil",
          user: {
            id: user.userid,
            username: user.username,
            email: user.email,
            role: user.role,
          },
        });
      });
    });
  } catch (err) {
    console.error("REACT LOGIN ERROR:", err);

    res.status(500).json({
      success: false,
      message: "Terjadi kesalahan server",
    });
  }
};

// CEK SESSION REACT
export const reactMe = (req, res) => {
  if (!req.session.user) {
    return res.status(401).json({
      success: false,
      message: "Belum login",
    });
  }

  return res.json({
    success: true,
    user: req.session.user,
  });
};

// LOGOUT REACT
export const reactLogout = (req, res) => {
  req.session.destroy((err) => {
    if (err) {
      return res.status(500).json({
        success: false,
        message: "Gagal logout",
      });
    }

    res.clearCookie("connect.sid");

    return res.json({
      success: true,
      message: "Berhasil logout",
    });
  });
};
