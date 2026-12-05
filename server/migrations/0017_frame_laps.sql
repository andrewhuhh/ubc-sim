-- The game frame's own breakdown of a long frame (core/diag.js prof laps): the slowest lap, and a short summary of the
-- frame's work, the time outside it and its three slowest laps. Empty when the frame was not a game frame.
ALTER TABLE frame_reports ADD COLUMN lap TEXT NOT NULL DEFAULT '';
ALTER TABLE frame_reports ADD COLUMN laps TEXT NOT NULL DEFAULT '';
