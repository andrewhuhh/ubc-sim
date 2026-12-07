-- Boot stages per page load (server/boot.js, BOOT in src/net/protocol.js, net/bootbeacon.js). Anonymous: no account, IP
-- or name. id is the load's random id; a row with quit set (the stage the page was in when hidden or closed) is
-- replaced when the same load later finishes. Stage columns are ms of wall time (BOOT.stages); hid is the ms the page
-- was hidden while loading; est the loader's first estimate of the time left after the name step; ret 1 when this
-- browser had finished a load before; named 1 when the name step was asked; cache the % of same-origin bytes that came
-- from the HTTP cache and kb the KB transferred; ect and dl navigator.connection's effectiveType and downlink; sw 1 when the GPU
-- probe found a software renderer and fill its flat-fill time in ms (core/gpuprobe.js).
CREATE TABLE boot_reports (
  id TEXT PRIMARY KEY,
  at INTEGER NOT NULL,
  sha TEXT NOT NULL,
  dev TEXT NOT NULL,
  tier TEXT,
  cores INTEGER,
  mem REAL,
  ect TEXT,
  dl REAL,
  ret INTEGER NOT NULL DEFAULT 0,
  named INTEGER NOT NULL DEFAULT 0,
  cache INTEGER,
  kb INTEGER,
  gpu TEXT,
  sw INTEGER NOT NULL DEFAULT 0,
  fill REAL,
  shell INTEGER,
  name INTEGER,
  code INTEGER,
  start INTEGER,
  data INTEGER,
  terrain INTEGER,
  world INTEGER,
  interiors INTEGER,
  systems INTEGER,
  warm INTEGER,
  frame INTEGER,
  finish INTEGER,
  hid INTEGER NOT NULL DEFAULT 0,
  est INTEGER,
  quit TEXT
) WITHOUT ROWID;
CREATE INDEX boot_reports_at ON boot_reports(at);
