-- Poster prints hung in residence rooms (server/prints.js, AGA-459): how many homes hold a print of the poster. While
-- keep > 0 the expiry sweep leaves the image, the image route serves it after the poster's week on campus, and an owner's
-- takedown only takes it off campus. Moderation (hidden, removed) still hides it everywhere, prints included.
ALTER TABLE posters ADD COLUMN keep INTEGER NOT NULL DEFAULT 0;
