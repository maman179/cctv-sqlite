import db from "../database/sqlite.js";

// Halaman Live Streaming
export const live = (req, res) => {
  try {
    const userId = req.session.user.id;

    const cameras = db
      .prepare(
        `
      SELECT DISTINCT c.*
      FROM cameras c
      JOIN groupdetails gd
        ON gd.cameraid = c.cameraid
      JOIN groups g
        ON g.groupid = gd.idgroup
      JOIN streamings s
        ON s.streamingid = g.idstreaming
      WHERE s.userid = ?
      ORDER BY c.cameraid ASC
    `,
      )
      .all(userId);

    res.render("index.ejs", {
      layout: "layouts/main-layouts.ejs",
      title: "Live Streaming",
      cameras,
      user: req.session.user.username,
    });
  } catch (err) {
    console.error("ERROR LIVE:", err);
    res.status(500).send("Internal server error");
  }
};
