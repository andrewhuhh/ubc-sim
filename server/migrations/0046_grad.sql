-- The Transcript's graduation (server/transcript.js): when an account first reached GRAD credits, set once by the server.
-- 0 for an account that had already graduated when its credits were first counted (no news, no newsletter line).
ALTER TABLE accounts ADD COLUMN grad_at INTEGER;
CREATE INDEX accounts_grad ON accounts(grad_at) WHERE grad_at > 0;
