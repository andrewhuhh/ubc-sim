-- The first time an account entered a shared room (server/funnel.js firstEntry), for the "joined for the first time"
-- room news. Every account made before this migration counts as entered already.
ALTER TABLE inbound ADD COLUMN entered_at INTEGER;
UPDATE inbound SET entered_at = created_at;
