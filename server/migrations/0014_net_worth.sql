-- Net worth (economy/worth.js): the wallet plus what everything the account owns would fetch from a shop, in cents.
-- server/save.js writeSave stores it with every save write and raises worth_peak to it; neither is ever taken from a
-- client. A save written before this migration gets both on its next write, or when GET /api/player or
-- GET /api/worth first reads it.
ALTER TABLE saves ADD COLUMN worth INTEGER;
ALTER TABLE saves ADD COLUMN worth_peak INTEGER;
