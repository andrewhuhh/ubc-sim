-- A ban whose live kick didn't land (a Durable Object still on old code just after a deploy, server/bans.js) keeps
-- what is left to do in kick: the announcement as JSON ({ name, n }) or '{}' for a quiet ban. The Worker's cron
-- (server/index.js scheduled) retries it every minute for an hour and clears it once every object took it.
ALTER TABLE bans ADD COLUMN kick TEXT;
CREATE INDEX bans_kick ON bans(issued_at) WHERE kick IS NOT NULL;
