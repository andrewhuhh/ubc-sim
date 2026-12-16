-- Render scale in play samples (server/play.js, src/core/playsample.js): the mean and the lowest scale (% of the display's
-- pixels each way) the minute's frames drew at, so Auto's resolution drops can't mask a regression. Null on rows from
-- clients that don't send it. No new identifier.
ALTER TABLE play_samples ADD COLUMN scale INTEGER;
ALTER TABLE play_samples ADD COLUMN scale_min INTEGER;
