import "../database/init.js";
import db from "../database/sqlite.js";

const data = db
  .prepare(
    `
  SELECT
    u.userid,
    u.username,
    s.streamingid,
    s.name AS streaming,
    g.groupid,
    g.groupname,
    c.cameraid,
    c.name AS camera,
    c.ip
  FROM users u
  JOIN streamings s ON s.userid = u.userid
  JOIN groups g ON g.idstreaming = s.streamingid
  JOIN groupdetails gd ON gd.idgroup = g.groupid
  JOIN cameras c ON c.cameraid = gd.cameraid
  ORDER BY u.userid
`,
  )
  .all();

console.table(data);
