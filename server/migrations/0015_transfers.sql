-- E-transfers between friends (server/etransfer.js). Every transfer and money request is one row, kept as the audit
-- log: who paid whom, how much, the memo, each state change's time and a hash of the sender's and answerer's IP, so
-- money moved between alts can be traced. No foreign key cascades: rows outlive the accounts they name.
CREATE TABLE transfers (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL,
  from_id TEXT NOT NULL,
  to_id TEXT NOT NULL,
  by_id TEXT NOT NULL,
  nonce TEXT NOT NULL,
  c INTEGER NOT NULL,
  memo TEXT,
  state TEXT NOT NULL,
  why TEXT,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  sent_at INTEGER,
  at INTEGER NOT NULL,
  settled_at INTEGER,
  by_ip TEXT,
  answer_ip TEXT
);
CREATE UNIQUE INDEX transfers_nonce ON transfers(by_id, nonce);
CREATE INDEX transfers_from ON transfers(from_id, state, sent_at);
CREATE INDEX transfers_to ON transfers(to_id, state, sent_at);
CREATE INDEX transfers_by_at ON transfers(by_id, created_at);
