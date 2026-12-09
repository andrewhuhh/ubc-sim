-- Funnel gaps (server/funnel.js, FUNNEL.server and FUNNEL.paths in src/net/protocol.js). No name, code, IP or text is kept.
-- onboard: how the new player says they left the onboarding, 'quick' (Quick start) or 'custom' (Customize, through its
-- last step). Client-claimed and kept once; NULL for an account that never finished the onboarding or predates this.
ALTER TABLE inbound ADD COLUMN onboard TEXT;
-- inviter: the account whose invite link brought this arrival, when the server could resolve one. Server-side only:
-- reports count arrivals and distinct inviters and never return the id. link stays 'invite' when it is NULL.
ALTER TABLE inbound ADD COLUMN inviter TEXT;
-- The server-raised first times (party, voice, host, guest) are rows in milestones, as 'friend' already is.
