-- A name the player hasn't confirmed yet: generated on world entry for a nameless account (server/names.js ensureName),
-- or picked in the onboarding before they start. Replacing a draft is free and never counts as a name change.
ALTER TABLE accounts ADD COLUMN name_draft INTEGER NOT NULL DEFAULT 0;
-- ensureName checks a generated name is unused, case-insensitively.
CREATE INDEX accounts_name_nocase ON accounts (name COLLATE NOCASE);
