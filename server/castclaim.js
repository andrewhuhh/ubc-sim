// One poster per cast: the claim on a sky_posts row (migration 0050) for the frenzy and weather posts. sent_at holds
// the claim while a post is in flight, as the negative of its start time, and the real send time (positive) once done.
// A second tick finds the row leased and waits; a claim that no post finished within LEASE ms is stale and may be
// taken again, each taking counting a try (at most `tries`). A refused post gives the claim back at once.

export const LEASE = 30e3;

/** Claims (id, start, 'live') for one post at `now`; resolves true for the one invocation that may send. */
export async function claim(env, id, start, tries, now) {
  const r = await env.DB.prepare("INSERT INTO sky_posts (id, start, step, sent_at, tries) VALUES (?, ?, 'live', ?, 1) ON CONFLICT (id, start, step) DO UPDATE SET tries = tries + 1, sent_at = excluded.sent_at WHERE tries < ? AND (sent_at IS NULL OR (sent_at < 0 AND -sent_at < ?))")
    .bind(id, start, -now, tries, now - LEASE).run();
  return r.meta.changes > 0;
}

/** Marks the claimed post sent. */
export const sent = (env, id, start, now) => env.DB.prepare("UPDATE sky_posts SET sent_at = ? WHERE id = ? AND start = ? AND step = 'live' AND sent_at = ?").bind(now, id, start, -now).run();

/** Gives a refused post's claim back so a later tick may try again (until the tries run out). */
export const release = (env, id, start, now) => env.DB.prepare("UPDATE sky_posts SET sent_at = NULL WHERE id = ? AND start = ? AND step = 'live' AND sent_at = ?").bind(id, start, -now).run();
