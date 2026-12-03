-- Every casino table move applied to a wallet (tableMove in server/econ.js), by its key, so a retried move applies
-- once however many moves the account made since. c is the cents moved; 0 marks a move voided (tableUndo) before it applied.
CREATE TABLE table_moves (
  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  key TEXT NOT NULL,
  c INTEGER NOT NULL,
  at INTEGER NOT NULL,
  PRIMARY KEY (account_id, key)
);
