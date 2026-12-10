-- Load failures and kills, one row each, from any account at any time (inbound.fail keeps only a new account's first
-- failure before it has loaded): a page killed while loading or in play and seen on the next load ('crash'), a lost
-- WebGL context ('gl-lost'), a boot error ('error'), no WebGL 2 ('nogl'). phase is 'load' or 'play'; sha the build that
-- failed; dev, os and app are the coarse device class, operating system and in-app browser (no user agent, no IP);
-- ret is 1 when the account had been in play before; detail is how far the load got or how long play ran, with the
-- screen size. At most FUNNEL.failsDay rows an account a day, kept FUNNEL.failDays days (server/funnel.js logFail).
CREATE TABLE load_fails (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  at INTEGER NOT NULL,
  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  kind TEXT NOT NULL,
  phase TEXT NOT NULL,
  sha TEXT,
  dev TEXT,
  os TEXT,
  app TEXT,
  ret INTEGER NOT NULL DEFAULT 0,
  detail TEXT
);
CREATE INDEX load_fails_at ON load_fails(at);
CREATE INDEX load_fails_account ON load_fails(account_id, at);
