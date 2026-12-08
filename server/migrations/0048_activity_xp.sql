CREATE TABLE IF NOT EXISTS activity_xp (
  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  source TEXT NOT NULL,
  receipt TEXT NOT NULL,
  day TEXT NOT NULL,
  xp INTEGER NOT NULL CHECK (
    (source = 'fish' AND xp = 4) OR (source = 'courier' AND xp = 12) OR (source = 'study' AND xp = 20)
  ),
  PRIMARY KEY (account_id, source, receipt)
) WITHOUT ROWID;
CREATE INDEX IF NOT EXISTS activity_xp_day ON activity_xp(account_id, source, day);

CREATE TABLE IF NOT EXISTS activity_totals (
  account_id TEXT PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE,
  xp INTEGER NOT NULL CHECK (typeof(xp) = 'integer' AND xp BETWEEN 0 AND 9007199254740991)
) WITHOUT ROWID;
CREATE TRIGGER IF NOT EXISTS activity_xp_total AFTER INSERT ON activity_xp BEGIN
  INSERT INTO activity_totals (account_id, xp) VALUES (NEW.account_id, NEW.xp)
    ON CONFLICT(account_id) DO UPDATE SET xp = xp + excluded.xp;
END;
