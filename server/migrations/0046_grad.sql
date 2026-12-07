-- The Transcript's graduation (server/transcript.js): when an account first reached GRAD credits, set once by the server.
-- 0 for an account that had already graduated when its credits were first counted, or graduated before its Transcript
-- was revealed (no news, no newsletter line).
ALTER TABLE accounts ADD COLUMN grad_at INTEGER;
CREATE INDEX accounts_grad ON accounts(grad_at) WHERE grad_at > 0;

-- Returning to play (server/region.js, server/standing.js revealedOf): played_at is the last time a Region saw the
-- account in play (its in-play hello, then every STANDING.beatMs while connected); returned_at is set once, by an in-play
-- hello at least STANDING.returnMs after played_at. The Transcript stays hidden until returned_at is set.
ALTER TABLE accounts ADD COLUMN played_at INTEGER;
ALTER TABLE accounts ADD COLUMN returned_at INTEGER;

-- Accounts from before this migration that started sessions on two or more days and have server-raised play counters
-- count as returned (0: no time known).
UPDATE accounts SET returned_at = 0 WHERE returned_at IS NULL
  AND EXISTS (SELECT 1 FROM player_stats p WHERE p.account_id = accounts.id)
  AND (SELECT count(*) FROM active d WHERE d.account_id = accounts.id) >= 2;
