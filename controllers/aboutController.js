// Halaman About Us
export const about = (req, res) => {
  try {
    res.render("about.ejs", {
      layout: "layouts/admin-layouts.ejs",
      title: "About Us",
      user: req.session.user.username,
    });
  } catch (err) {
    console.error("ERROR ABOUT:", err);
    res.status(500).send("Internal server error");
  }
};
