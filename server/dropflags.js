export function trackDrop(book, drops, castAt, recovered, now) {
  if (book.drop?.castAt !== castAt) delete book.drop;
  if (recovered) {
    if (!book.drop) return;
    drops.set(castAt, { ...book.drop, recoveredAt: now });
    delete book.drop;
    return;
  }
  const d = book.drop ||= { t: 'drop', err: 'early', castAt, firstAt: now, attempts: 0, times: [] };
  d.attempts++;
  d.lastAt = now;
  if (d.times.length < 20) d.times.push(now);
  drops.set(castAt, d);
}

export function dropRecord(env, accountId, drop) {
  return env.DB.prepare(`INSERT INTO anomalies (id, account_id, kind, detail, at)
    SELECT (SELECT id FROM anomalies WHERE account_id = ?1 AND at = ?2 AND kind IN ('drop_pending', 'econ')
      AND json_extract(detail, '$[0].castAt') = ?3), ?1, ?4, ?5, ?2
    WHERE changes() = 1
    ON CONFLICT(id) DO UPDATE SET detail = excluded.detail,
      kind = CASE WHEN anomalies.kind = 'econ' THEN 'econ' ELSE excluded.kind END`)
    .bind(accountId, drop.firstAt, drop.castAt, drop.recoveredAt == null ? 'drop_pending' : 'drop_recovered', JSON.stringify([drop]));
}

export async function expiredDrops(env, now) {
  const { results } = await env.DB.prepare(`UPDATE anomalies SET kind = 'econ' WHERE id IN (
    SELECT id FROM anomalies WHERE kind = 'drop_pending' AND at <= ? ORDER BY at LIMIT 20
  ) RETURNING account_id, detail`).bind(now - 60000).all();
  return results;
}
