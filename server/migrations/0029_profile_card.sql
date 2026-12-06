-- Profile header extras (server/card.js): a bio line with its edit window (bio_at, when the window opened; bio_n, bio
-- changes in it), a header tint id and a showcase pick (JSON, player/carddata.js cleanShowcase).
ALTER TABLE accounts ADD COLUMN bio TEXT;
ALTER TABLE accounts ADD COLUMN bio_at INTEGER;
ALTER TABLE accounts ADD COLUMN bio_n INTEGER NOT NULL DEFAULT 0;
ALTER TABLE accounts ADD COLUMN tint TEXT;
ALTER TABLE accounts ADD COLUMN showcase TEXT;
