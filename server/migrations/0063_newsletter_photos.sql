-- Newsletter photos (server/newsphotos.js, AGA-542): photos players send from the Photos app for the week's "Photos of
-- the week". The image is a BLOB in the row, like posters (migration 0013), checked by server/posters.js imageOf. week is
-- the TOPS week key the photo was sent in. state: pending (sent), picked (in the week's issue), rejected (why, note),
-- withdrawn (by the player before a pick) or removed (rejected as inappropriate: the image is cleared at once). unpick
-- is 1 when the player withdrew a picked photo, which waits for staff to unpick it. Images of photos that were never
-- picked are cleared once their week is two weeks gone; rows stay so the weekly limits and the audit keep counting.
CREATE TABLE newsletter_photos (
  id TEXT PRIMARY KEY,
  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  week TEXT NOT NULL,
  state TEXT NOT NULL DEFAULT 'pending',
  image BLOB,
  mime TEXT NOT NULL,
  w INTEGER NOT NULL,
  h INTEGER NOT NULL,
  caption TEXT NOT NULL DEFAULT '',
  unpick INTEGER NOT NULL DEFAULT 0,
  why TEXT,
  note TEXT,
  reviewer TEXT,
  reviewed_at INTEGER,
  picked_at INTEGER,
  created_at INTEGER NOT NULL
);
CREATE INDEX newsletter_photos_week ON newsletter_photos(week, state, created_at);
CREATE INDEX newsletter_photos_account ON newsletter_photos(account_id, created_at);
