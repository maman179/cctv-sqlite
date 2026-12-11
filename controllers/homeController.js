import db from "../database/sqlite.js";
import { restartMediaMTX } from "../services/mediamtxService.js";

// Controller Home
export const home = async (req, res) => {
  try {
    const userId = req.session.user.id;

    // AMBIL STREAMING MILIK USER
    const streams = db
      .prepare(
        `
      SELECT *
      FROM streamings
      WHERE userid = ?
      ORDER BY streamingid ASC
    `,
      )
      .all(userId);

    // AMBIL GROUP DALAM STREAMING
    const getGroups = db.prepare(`
      SELECT *
      FROM groups
      WHERE idstreaming = ?
      ORDER BY groupid ASC
    `);

    // AMBIL CAMERA DALAM GROUP
    const getCameras = db.prepare(`
      SELECT c.*
      FROM cameras c
      JOIN groupdetails gd
        ON gd.cameraid = c.cameraid
      WHERE gd.idgroup = ?
      ORDER BY c.cameraid ASC
    `);

    // BENTUK DATA STREAMING → GROUP → CAMERA
    const result = streams.map((stream) => {
      const groups = getGroups.all(stream.streamingid);

      return {
        ...stream,
        groups: groups.map((group) => ({
          ...group,
          name: group.groupname,
          cameras: getCameras.all(group.groupid).map((camera) => ({
            ...camera,
            id: camera.cameraid,
          })),
        })),
      };
    });

    console.log("STREAMS:", result);
    console.log("SESSION USER:", req.session.user);

    await restartMediaMTX();

    res.render("home.ejs", {
      layout: "layouts/admin-layouts.ejs",
      title: "Home",
      streams: result,
      user: req.session.user.username,
      msg1: req.flash("msg1"),
      msg2: req.flash("msg2"),
    });
  } catch (err) {
    console.error("ERROR HOME:", err);
    res.status(500).send("Internal server error");
  }
};
