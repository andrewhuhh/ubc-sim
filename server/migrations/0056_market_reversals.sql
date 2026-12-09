-- Staff reversals of player-listing sales (server/marketreverse.js), one per sale: the listing id is the key, so a sale
-- is reversed at most once. why: a MARKET_REV reason; mode: full (item and price) or premium (only the price above the
-- floor); rule: refund (buyer refunded in full), recovered (buyer gets back only what the seller paid back) or burn
-- (reason alt: nobody is refunded); item: back, waiting (back once the seller has room), destroyed, removed (a print) or
-- kept (premium); refund, clawed and short in cents. seller_note and buyer_note are what each player is told, and
-- seller_told and buyer_told when their phone fetched it. Nothing deletes rows.
CREATE TABLE market_reversals (
  listing_id TEXT PRIMARY KEY,
  seller_id TEXT NOT NULL,
  buyer_id TEXT NOT NULL,
  actor TEXT NOT NULL,
  role TEXT NOT NULL,
  why TEXT NOT NULL,
  note TEXT,
  mode TEXT NOT NULL,
  rule TEXT NOT NULL,
  item TEXT NOT NULL,
  relist TEXT,
  refund INTEGER NOT NULL,
  clawed INTEGER NOT NULL,
  short INTEGER NOT NULL,
  seller_note TEXT NOT NULL,
  buyer_note TEXT NOT NULL,
  seller_told INTEGER,
  buyer_told INTEGER,
  at INTEGER NOT NULL
);
CREATE INDEX market_reversals_actor ON market_reversals(actor, at);
CREATE INDEX market_reversals_seller ON market_reversals(seller_id, seller_told);
CREATE INDEX market_reversals_buyer ON market_reversals(buyer_id, buyer_told);
