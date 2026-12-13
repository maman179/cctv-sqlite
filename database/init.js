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

  CREATE TABLE IF NOT EXISTS nvrs (
    nvrid INTEGER PRIMARY KEY AUTOINCREMENT,
    userid INTEGER NOT NULL,
    name TEXT,
    brand TEXT,
    ip TEXT NOT NULL,
    port TEXT DEFAULT '80',
    rtsp_port TEXT DEFAULT '554',
    username TEXT,
    password TEXT,
    model TEXT,
    firmwareVersion TEXT,
    serialNumber TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,

    FOREIGN KEY (userid) REFERENCES users(userid)
      ON DELETE CASCADE,

    UNIQUE(userid, ip)
  );

  CREATE TABLE IF NOT EXISTS nvr_channels (
    channelid INTEGER PRIMARY KEY AUTOINCREMENT,
    nvrid INTEGER NOT NULL,
    channel_number INTEGER NOT NULL,
    name TEXT,
    ip TEXT,
    rtsp TEXT,
    rtsp1 TEXT,
    cameraid INTEGER,
    status TEXT DEFAULT 'unknown',

    FOREIGN KEY (nvrid) REFERENCES nvrs(nvrid)
      ON DELETE CASCADE,

    FOREIGN KEY (cameraid) REFERENCES cameras(cameraid)
      ON DELETE SET NULL,

    UNIQUE(nvrid, channel_number)
  );

`);

console.log("SQLite database initialized");

export default db;
