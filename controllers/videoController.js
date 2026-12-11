// Halaman Direktori Video
export const videoList = (req, res) => {
  try {
    res.render("video.ejs", {
      layout: "layouts/admin-layouts.ejs",
      title: "Directori Videos",
      user: req.session.user.username,
    });
  } catch (err) {
    console.error("ERROR VIDEO:", err);
    res.status(500).send("Internal server error");
  }
};
