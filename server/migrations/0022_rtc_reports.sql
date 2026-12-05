-- WebRTC connection outcomes reported by game sessions (server/rtc.js): one row per event on a proximity, party-call or
-- friend-call peer connection, with the ICE candidate types and transport it used and whether TURN was offered. No
-- account, IP, user agent or candidate address: only a coarse device kind and the build.
CREATE TABLE rtc_reports (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  at INTEGER NOT NULL,
  sha TEXT NOT NULL,
  dev TEXT NOT NULL,
  kind TEXT NOT NULL,
  ev TEXT NOT NULL,
  ms INTEGER NOT NULL,
  local TEXT NOT NULL,
  remote TEXT NOT NULL,
  proto TEXT NOT NULL,
  relay TEXT NOT NULL,
  turn INTEGER NOT NULL,
  gathered TEXT NOT NULL,
  rtt INTEGER
);
CREATE INDEX rtc_reports_at ON rtc_reports (at);
