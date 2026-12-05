-- Device and network for bans (server/session.js). sessions.device is the browser's device id (DEVICE_COOKIE, kept in
-- localStorage too) and sessions.asn its network; a ban or timeout copies the account's latest device into bans.device,
-- which refuses every session from that device while the ban lasts, and copies its IP hash only off the shared networks
-- in server/modconfig.js.
ALTER TABLE sessions ADD COLUMN device TEXT;
ALTER TABLE sessions ADD COLUMN asn INTEGER;
ALTER TABLE bans ADD COLUMN device TEXT;
CREATE INDEX bans_device ON bans(device) WHERE device IS NOT NULL;
