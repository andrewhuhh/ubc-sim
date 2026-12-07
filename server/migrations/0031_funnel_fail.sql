-- How a first load failed (server/funnel.js, FUNNEL.fails in src/net/protocol.js): inbound.quit holds the kind ('crash',
-- 'error', 'nogl', 'gl-lost') and fail its detail: the last boot step a killed page finished, or the boot error's first
-- line. No text the player typed is kept.
ALTER TABLE inbound ADD COLUMN fail TEXT;
