-- Server-side chat log for moderation (server/chatlog.js), kept CHATLOG.days then deleted by the minute cron. One row
-- per room, Global or party line the server accepted, replaced or dropped for a mute or flood. room is the channel:
-- the region's room ('world' when it has none), 'global' or 'party:<id>'. name is the sender's name at send time,
-- text the line before any replacement (clipped to CHAT.max), sent the line that went out instead when it was
-- replaced (NULL otherwise), verdict one of CHATLOG.verdicts. Read by staff only (GET /api/admin/chat, reports).
CREATE TABLE chat_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  at INTEGER NOT NULL,
  room TEXT NOT NULL,
  account_id TEXT NOT NULL,
  name TEXT NOT NULL DEFAULT '',
  text TEXT NOT NULL,
  sent TEXT,
  verdict TEXT NOT NULL
);
CREATE INDEX chat_log_account ON chat_log(account_id, at);
CREATE INDEX chat_log_room ON chat_log(room, at);
CREATE INDEX chat_log_at ON chat_log(at);
