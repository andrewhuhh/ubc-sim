const rates = { fish: [4, 10], courier: [12, 5], study: [20, 2] };
const dayFmt = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Vancouver', year: 'numeric', month: '2-digit', day: '2-digit' });

/** Append immediately after a successful single-row write in the same batch. */
export function activityAward(env, account, source, receipts, now) {
  const [xp, cap] = rates[source];
  return env.DB.prepare(`INSERT INTO activity_xp (account_id, source, receipt, day, xp)
    SELECT ?1, ?2, j.value, ?3, ?4 FROM json_each(?5) j
    WHERE changes() = 1 AND NOT EXISTS (
      SELECT 1 FROM activity_xp WHERE account_id = ?1 AND source = ?2 AND receipt = j.value
    ) ORDER BY j.key LIMIT (SELECT MAX(0, ?6 - COUNT(*)) FROM activity_xp WHERE account_id = ?1 AND source = ?2 AND day = ?3)`)
    .bind(account, source, dayFmt.format(new Date(now)), xp, JSON.stringify([...new Set(receipts)]), cap);
}

export const activityTotal = async (env, id) => (await env.DB.prepare('SELECT xp FROM activity_totals WHERE account_id = ?').bind(id).first('xp')) ?? 0;
