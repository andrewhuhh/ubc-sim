-- Staff roles and the Mod app (server/staff.js). accounts.role is 'helper', 'mod' or 'admin'. staff_actions logs every
-- staff action with who did it and the role they held: actor is an account id or 'key' (ADMIN_KEY), action what they
-- did, target the account it was done to, counted 1 when it counts toward the role's hourly cap (STAFF.caps).
CREATE TABLE staff_actions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  at INTEGER NOT NULL,
  actor TEXT NOT NULL,
  role TEXT NOT NULL,
  action TEXT NOT NULL,
  target TEXT,
  detail TEXT NOT NULL DEFAULT '{}',
  counted INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX staff_actions_actor ON staff_actions(actor, at);
CREATE INDEX staff_actions_at ON staff_actions(at);

-- A chat report is open until staff resolve (acted on) or dismiss it.
ALTER TABLE anomalies ADD COLUMN closed_at INTEGER;
ALTER TABLE anomalies ADD COLUMN closed_by TEXT;
ALTER TABLE anomalies ADD COLUMN outcome TEXT;
CREATE INDEX anomalies_kind ON anomalies(kind, at);

-- Discord alerts (server/alerts.js): when the last one for a key went out, and how many were held back since.
CREATE TABLE mod_alerts (
  key TEXT PRIMARY KEY,
  sent_at INTEGER NOT NULL,
  held INTEGER NOT NULL DEFAULT 0
);
