-- Funnel hygiene (server/funnel.js). No IP, user agent, token hash or text is kept.
-- sus: what made a new arrival a suspected bot when its session started: 'driver' (the browser says it is automated,
-- navigator.webdriver) or 'cold' (direct, desktop, new device, not over HTTP/3). A 'cold' row counts as suspected only
-- while it never loaded and sent nothing, or left the name step within seconds (SUSPECT in server/funnel.js), so a
-- player who gets in is never excluded. Reports leave suspected rows out by default; nobody is blocked.
ALTER TABLE inbound ADD COLUMN sus TEXT;
-- The in-app browser hand-off. ho: the random token an in-app page puts on its "Open in browser" link, cleared when
-- the browser it opened arrives with it (within FUNNEL.handoffMs); handed_at: when that happened, so this row
-- continues as the next one and stops counting as an arrival. On the arrival that carried the token, origin is the
-- in-app account it continues and via that account's in-app browser.
ALTER TABLE inbound ADD COLUMN ho TEXT;
ALTER TABLE inbound ADD COLUMN handed_at INTEGER;
ALTER TABLE inbound ADD COLUMN origin TEXT;
ALTER TABLE inbound ADD COLUMN via TEXT;
CREATE INDEX inbound_ho ON inbound(ho) WHERE ho IS NOT NULL;
