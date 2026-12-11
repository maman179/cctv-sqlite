export function authRequired(req, res, next) {
  if (!req.session.user) {
    return res.redirect("/login?expired=1");
  }

  next();
}
