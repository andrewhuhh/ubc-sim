-- The warm-up split in two (BOOT.stages): link is the time the warm-up's programs took to compile and link, and warm
-- is now only the rest of it (the forced draw of everything and the look previews). Older rows have link NULL and
-- their whole warm-up in warm.
ALTER TABLE boot_reports ADD COLUMN link INTEGER;
