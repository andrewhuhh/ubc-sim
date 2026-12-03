-- Name changes: when the name last changed (a first name counts) and how many changes followed the first name, for the
-- per-account rename cooldown in server/names.js.
ALTER TABLE accounts ADD COLUMN name_changed_at INTEGER;
ALTER TABLE accounts ADD COLUMN name_changes INTEGER NOT NULL DEFAULT 0;
