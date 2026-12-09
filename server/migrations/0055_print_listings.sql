-- Poster prints on the Marketplace (AGA-467): a print listing is a market_listings row with k 'print' and item
-- { print: <poster id> }. It holds one of the poster's `keep` while pending or open, starts pending (buyers never see
-- it) and staff approve it (open) or reject it (rejected, `why` the reason) in the Mod app (server/printqueue.js).
-- hash: SHA-256 of the poster image as listed; reviewer and reviewed_at: who decided and when.
ALTER TABLE market_listings ADD COLUMN hash TEXT;
ALTER TABLE market_listings ADD COLUMN reviewer TEXT;
ALTER TABLE market_listings ADD COLUMN reviewed_at INTEGER;
CREATE INDEX market_review ON market_listings(k, state, created_at);
CREATE INDEX market_hash ON market_listings(hash) WHERE hash IS NOT NULL;
-- The decision on each poster image, by hash: approved (it lists again without review), rejected (it can't be listed
-- unchanged) or revoked (delisted, every sold print of it blank, and it can't be listed again).
CREATE TABLE print_images (
  hash TEXT PRIMARY KEY,
  state TEXT NOT NULL,
  poster_id TEXT NOT NULL,
  account_id TEXT NOT NULL,
  why TEXT,
  actor TEXT,
  at INTEGER NOT NULL
);
