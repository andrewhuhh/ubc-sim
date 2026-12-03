-- What POST /api/econ has taken from each of an account's client ids (cid, one per browser tab): the last act
-- number n, and `made`, JSON [[n, uid, asked], ...] for its latest item-making acts, so a replayed act never applies
-- twice and a later act can name an item by the act that made it. Written in the same transaction as the save and kept
-- as long as the account, so a queue delivered however late, after any number of other tabs, is still recognised.
CREATE TABLE econ_cids (
  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  cid TEXT NOT NULL,
  n INTEGER NOT NULL,
  made TEXT NOT NULL,
  at INTEGER NOT NULL,
  PRIMARY KEY (account_id, cid)
);
