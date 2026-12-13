-- Where each fishing land happened and whether the fish was shiny (AGA-573, server/fishstats.js), set by the server
-- from the resolved line: zone is the fishing zone id (fishzones.js) the cast was checked against, sea 0 from the shore,
-- 1 from a boat offshore and 2 from a boat in the deep sea (offshore.js deepSea), shiny 1 or 0. Rows from before this
-- migration keep NULL in all three: unknown, never backfilled.
ALTER TABLE fish_lands ADD COLUMN zone TEXT;
ALTER TABLE fish_lands ADD COLUMN sea INTEGER;
ALTER TABLE fish_lands ADD COLUMN shiny INTEGER;
