// Fishing frenzies on Discord: the frenzy schedule (activities/fishing/frenzy.js) is a pure function of the clock, so
// the minute cron posts each Epic or better frenzy once, when it starts, to the events channel (kind 'frenzy',
// server/discord.js). The sky_posts table (migration 0050) holds the claim under the id 'frenzy:<id>', so the cron
// and every retry post it once. A frenzy that started more than FRENZYCAST.late ago is never posted, and the deep-sea
// frenzies (two an hour) and breaches never are.
import { starting } from '../src/activities/fishing/frenzy.js';
import { TIERS } from '../src/activities/fishing/fishloot.js';
import { ZONES } from '../src/activities/fishing/fishzones.js';
import { escapeDiscord, hookFor, postDiscord } from './discord.js';

const MINUTE = 60e3;

/** `off` names the switch ('0', 'off' or 'false'); `minTier` the lowest tier posted (3 is Epic); `late` how long after its start a frenzy still posts. */
export const FRENZYCAST = { off: 'FRENZY_DISCORD', minTier: 3, late: 3 * MINUTE, tries: 3, sendMs: 5000, keep: 7 * 24 * 60 * MINUTE, color: 0x2f7d6d };

const unix = (ms) => Math.floor(ms / 1000);

/** The embed for frenzy `f` (frenzy.js): the fish, its tier and spot, and when it ends. Public schedule data only. */
export function frenzyEmbed(f) {
  const tier = TIERS[f.item.tier] ?? '';
  return { title: escapeDiscord((tier ? tier + ' ' : '') + f.item.name + ' frenzy'), description: 'At ' + escapeDiscord(ZONES[f.zone]?.name ?? f.zone) + ' · ends <t:' + unix(f.end) + ':R>', color: FRENZYCAST.color };
}

/** Frenzies due a post at `now`: started within FRENZYCAST.late, still on, tier FRENZYCAST.minTier or better. */
export const frenzyDue = (now) => starting(now - FRENZYCAST.late, now).filter((f) => f.item.tier >= FRENZYCAST.minTier && now < f.end);

/**
 * Cron (every minute): posts each due frenzy once as Discord kind 'frenzy', retrying a refused post on the next runs
 * up to FRENZYCAST.tries, and prunes claims past FRENZYCAST.keep. Off when FRENZYCAST.off is '0', 'off' or 'false' or
 * EVENTS_WEBHOOK_URL is unset. Resolves with the number posted.
 */
export async function tickFrenzycast(env, now = Date.now()) {
  if (!hookFor(env, 'frenzy') || /^(0|off|false)$/i.test(env[FRENZYCAST.off] || '')) return 0;
  let sent = 0;
  for (const f of frenzyDue(now)) {
    const id = 'frenzy:' + f.id;
    const claim = await env.DB.prepare("INSERT INTO sky_posts (id, start, step, tries) VALUES (?, ?, 'live', 1) ON CONFLICT (id, start, step) DO UPDATE SET tries = tries + 1 WHERE sent_at IS NULL AND tries < ?")
      .bind(id, f.start, FRENZYCAST.tries).run();
    if (!claim.meta.changes) continue;
    if (!(await postDiscord(env, 'frenzy', { embeds: [frenzyEmbed(f)] }, { ms: FRENZYCAST.sendMs })).ok) continue;
    await env.DB.prepare("UPDATE sky_posts SET sent_at = ? WHERE id = ? AND start = ? AND step = 'live'").bind(now, id, f.start).run();
    sent++;
  }
  if (sent) await env.DB.prepare("DELETE FROM sky_posts WHERE id LIKE 'frenzy:%' AND start < ?").bind(now - FRENZYCAST.keep).run();
  return sent;
}
