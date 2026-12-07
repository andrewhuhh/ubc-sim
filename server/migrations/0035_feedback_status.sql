-- Triage status per feedback item (server/feedback.js): what became of it, the issue it was filed under (several items
-- on one issue are the same bug), the PR or commit that fixed it, and when the player was told (FEEDBACK_NOTIFY).
ALTER TABLE feedback ADD COLUMN status TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'triaged', 'fixed', 'wontfix', 'duplicate', 'spam'));
ALTER TABLE feedback ADD COLUMN issue TEXT;
ALTER TABLE feedback ADD COLUMN fixed_in TEXT;
ALTER TABLE feedback ADD COLUMN triaged_at INTEGER;
ALTER TABLE feedback ADD COLUMN resolved_at INTEGER;
ALTER TABLE feedback ADD COLUMN note TEXT;
ALTER TABLE feedback ADD COLUMN notified_at INTEGER;
CREATE INDEX feedback_status ON feedback (status, at);
CREATE INDEX feedback_issue ON feedback (issue) WHERE issue IS NOT NULL;
CREATE INDEX feedback_fixed ON feedback (account_id) WHERE status = 'fixed' AND notified_at IS NULL;
