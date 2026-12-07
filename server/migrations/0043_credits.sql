-- The Transcript (server/transcript.js, activities/transcript/transcriptdata.js): each course an account has passed, once,
-- dated when the server first saw it pass. Courses pass on server-raised facts only, and a passed course stays passed.
CREATE TABLE credits (
  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  course TEXT NOT NULL,
  at INTEGER NOT NULL,
  PRIMARY KEY (account_id, course)
) WITHOUT ROWID;
