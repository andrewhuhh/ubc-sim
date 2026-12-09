-- The Contributor badge (server/staff.js adminContributor): 1 for an account recognised as a contributor, set and cleared
-- by an admin. Recognition only: it is not a staff role and grants nothing (accounts.role holds staff roles).
ALTER TABLE accounts ADD COLUMN contributor INTEGER NOT NULL DEFAULT 0;
CREATE INDEX accounts_contributor ON accounts(contributor) WHERE contributor = 1;
