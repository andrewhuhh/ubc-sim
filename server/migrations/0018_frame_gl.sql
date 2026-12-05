-- What a long game frame compiled and uploaded (core/diag.js): the new programs as material type, name and a cache-key
-- hash, and the texture and buffer bytes sent to the GPU that frame. Empty when the frame compiled and uploaded nothing.
ALTER TABLE frame_reports ADD COLUMN gl TEXT NOT NULL DEFAULT '';
