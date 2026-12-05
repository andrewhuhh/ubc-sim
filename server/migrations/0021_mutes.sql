-- Mutes and moderation actors (server/bans.js). kind 'ban' or 'mute' (a mute only stops room chat, party chat and DMs);
-- actor is who issued the row: 'key' (ADMIN_KEY), 'auto', or an admin account id. accounts.role 'admin' lets that
-- account's session use the admin routes (seeded with Andrew's account).
ALTER TABLE bans ADD COLUMN kind TEXT NOT NULL DEFAULT 'ban';
ALTER TABLE bans ADD COLUMN actor TEXT;
CREATE INDEX bans_kind ON bans(account_id, kind, lifted_at);
ALTER TABLE accounts ADD COLUMN role TEXT;
UPDATE accounts SET role = 'admin' WHERE code = 'TUHRHC9';
