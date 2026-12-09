-- Player listings (server/market.js). One row per listing, kept as the audit log: the item exactly as it left the save
-- (decor: { decor: id }), its floor when listed (ref), the asking price and fee, both parties, the uid the item got in the
-- buyer's backpack and a hash of each one's IP. state: open, sold (the buyer has it, the seller's pay not yet in), paid,
-- returning (delisted or expired, on its way back), returned. Nothing deletes rows.
CREATE TABLE market_listings (
  id TEXT PRIMARY KEY,
  seller_id TEXT NOT NULL,
  nonce TEXT NOT NULL,
  k TEXT NOT NULL,
  item_id TEXT NOT NULL,
  item TEXT NOT NULL,
  ref INTEGER NOT NULL,
  c INTEGER NOT NULL,
  fee INTEGER NOT NULL,
  state TEXT NOT NULL,
  why TEXT,
  buyer_id TEXT,
  buy_nonce TEXT,
  got_u INTEGER,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  sold_at INTEGER,
  settled_at INTEGER,
  at INTEGER NOT NULL,
  seller_ip TEXT,
  buyer_ip TEXT
);
CREATE UNIQUE INDEX market_nonce ON market_listings(seller_id, nonce);
CREATE UNIQUE INDEX market_buy_nonce ON market_listings(buyer_id, buy_nonce) WHERE buy_nonce IS NOT NULL;
CREATE INDEX market_open ON market_listings(state, k, c);
CREATE INDEX market_expiry ON market_listings(state, expires_at);
CREATE INDEX market_seller ON market_listings(seller_id, state, created_at);
CREATE INDEX market_buyer ON market_listings(buyer_id, sold_at);
-- Receipts written in the same batch as a market save write: c is NOT NULL and the guard inserts
-- CASE WHEN changes() = 1 THEN c END, so a batch whose previous statement changed nothing fails and rolls back whole.
CREATE TABLE market_moves (
  account_id TEXT NOT NULL,
  key TEXT NOT NULL,
  c INTEGER NOT NULL,
  at INTEGER NOT NULL,
  PRIMARY KEY (account_id, key)
) WITHOUT ROWID;
