-- Friends, friend requests, blocks and 1:1 messages. Every account gets a short public friend code
-- (accounts.code, filled in on first use); the account id itself never leaves the server.
ALTER TABLE accounts ADD COLUMN code TEXT;
CREATE UNIQUE INDEX accounts_code ON accounts(code);

-- One row each way per friendship.
CREATE TABLE friends (
  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  friend_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (account_id, friend_id)
);
CREATE INDEX friends_friend ON friends(friend_id);

CREATE TABLE friend_requests (
  from_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  to_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (from_id, to_id)
);
CREATE INDEX friend_requests_to ON friend_requests(to_id);
CREATE INDEX friend_requests_from_at ON friend_requests(from_id, created_at);

CREATE TABLE blocks (
  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  blocked_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (account_id, blocked_id)
);
CREATE INDEX blocks_blocked ON blocks(blocked_id);

CREATE TABLE messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  from_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  to_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  body TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  read_at INTEGER
);
CREATE INDEX messages_to ON messages(to_id, read_at);
CREATE INDEX messages_pair ON messages(from_id, to_id, id);
CREATE INDEX messages_from_at ON messages(from_id, created_at);
