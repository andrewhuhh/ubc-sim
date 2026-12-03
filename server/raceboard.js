export async function recordRace(env, s, racer) {
  await env.DB.prepare(`INSERT INTO race_records (route, version, account_id, name, ms, finished_at, session)
    VALUES (?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(route, version, account_id) DO UPDATE SET
    name = excluded.name, ms = excluded.ms, finished_at = excluded.finished_at, session = excluded.session
    WHERE excluded.ms < race_records.ms`)
    .bind(s.route, s.version, racer.account, racer.name, racer.ms, racer.finishedAt, s.session).run();
}

export async function raceBoard(env, route, version, account) {
  const { results } = await env.DB.prepare(`SELECT account_id, name, ms, finished_at FROM race_records
    WHERE route = ? AND version = ? ORDER BY ms, finished_at, account_id LIMIT 20`).bind(route, version).all();
  return { route, version, entries: results.map((r) => ({ name: r.name, ms: r.ms, at: r.finished_at, me: r.account_id === account })) };
}
