import db from "./sqlite.js";

db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    userid INTEGER PRIMARY KEY AUTOINCREMENT,
    username TEXT NOT NULL,
    email TEXT,
    password TEXT NOT NULL,
    organization TEXT,
    alamat TEXT,
    role TEXT DEFAULT 'user'
      CHECK(role IN ('admin', 'user'))
  );

  CREATE TABLE IF NOT EXISTS cameras (
    cameraid INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    ip TEXT NOT NULL,
    port TEXT NOT NULL,
    username TEXT,
    password TEXT,
    rtsp TEXT,
    rtsp1 TEXT,
    manufacturer TEXT,
    model TEXT,
    firmwareVersion TEXT,
    serialNumber TEXT,
    ip_esp TEXT
  );

  CREATE TABLE IF NOT EXISTS streamings (
    streamingid INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT,
    location TEXT,
    userid INTEGER NOT NULL,
    FOREIGN KEY (userid) REFERENCES users(userid)
      ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS groups (
    groupid INTEGER PRIMARY KEY AUTOINCREMENT,
    groupname TEXT,
    idstreaming INTEGER NOT NULL,
    FOREIGN KEY (idstreaming) REFERENCES streamings(streamingid)
      ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS groupdetails (
    detailgroupid INTEGER PRIMARY KEY AUTOINCREMENT,
    idgroup INTEGER NOT NULL,
    cameraid INTEGER NOT NULL,
    FOREIGN KEY (idgroup) REFERENCES groups(groupid)
      ON DELETE CASCADE,
    FOREIGN KEY (cameraid) REFERENCES cameras(cameraid)
      ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS user_cameras (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  userid INTEGER NOT NULL,
  cameraid INTEGER NOT NULL,
  FOREIGN KEY (userid) REFERENCES users(userid) ON DELETE CASCADE,
  FOREIGN KEY (cameraid) REFERENCES cameras(cameraid) ON DELETE CASCADE,
  UNIQUE(userid, cameraid)
);
`);

console.log("SQLite database initialized");

export default db;
