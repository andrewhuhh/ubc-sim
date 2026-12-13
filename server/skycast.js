// Sky-event forecasts on Discord: the rare sky events (core/gametime.js) are a pure function of the clock, so the
// minute cron knows each scheduled window ahead and posts a heads-up SKYCAST.ahead before it first shows and a post
// when it does. Forced windows (server/sky.js) never post. Each post goes out once (sky_posts, migration 0050).
import { SKY } from '../src/core/skydata.js';
import { skyStarting, skyEventsAt } from '../src/core/gametime.js';
import { EVENT_FISH, SKY_SHINY } from '../src/activities/fishing/eventfish.js';
import { ZONES } from '../src/activities/fishing/fishzones.js';
import { hookFor, postDiscord } from './discord.js';

const MINUTE = 60e3, HOUR = 60 * MINUTE;

/** The posts go out as Discord kind 'sky' (server/discord.js KINDS picks the channel); `off` names the switch ('0', 'off' or 'false'). */
export const SKYCAST = { off: 'SKY_DISCORD', ahead: HOUR, tries: 3, sendMs: 5000, keep: 7 * 24 * HOUR, tz: 'America/Vancouver', color: 0x3b4a8c };

/** The first minute scheduled window `w` shows (live in skyEventsAt), or null when it never does. */
export function liveFrom(w) {
  for (let t = w.start; t < w.end; t += MINUTE) if (skyEventsAt(t).some((x) => x.id === w.id && x.start === w.start && x.live)) return t;
  return null;
}

/** What each post is due at `now`: [{ w (a scheduled window), step ('soon' or 'live'), at (its first live minute) }]. */
export function skyDue(now) {
  const out = [];
  for (const w of skyStarting(now - SKY.forcedMax, now + SKYCAST.ahead)) {
    if (now >= w.end) continue;
    const at = liveFrom(w);
    if (at == null) continue;
    if (now >= at) out.push({ w, step: 'live', at });
    else if (now >= at - SKYCAST.ahead) out.push({ w, step: 'soon', at });
  }
  return out;
}

const zoneName = (id) => ZONES[id]?.name ?? id;

/** What event `id` does in game, from the fishing data: e.g. Shinies ×2 · Pacific viperfish bites at sea spots. */
export function effectOf(id) {
  const fish = EVENT_FISH.filter((f) => f.sky === id).map((f) => f.name + ' bites ' + (f.where ? 'at ' + f.where.map(zoneName).join(', ') : f.water === 'sea' ? 'at sea spots' : f.water === 'fresh' ? 'in fresh water' : 'anywhere'));
  return [...(SKY_SHINY[id] > 1 ? ['Shinies ×' + SKY_SHINY[id]] : []), ...fish].join(' · ');
}

const clock = (ms) => new Intl.DateTimeFormat('en-US', { timeZone: SKYCAST.tz, hour: 'numeric', minute: '2-digit' }).format(ms);
const unix = (ms) => Math.floor(ms / 1000);

/** The embed for window `w`'s step, from its first live minute `at`. */
export function skyEmbed(w, step, at) {
  const e = SKY.events[w.id];
  const when = clock(at) + ' – ' + clock(w.end) + ' PT' + (e.night ? ', shows during in-game night' : '');
  const effect = effectOf(w.id);
  return {
    title: step === 'soon' ? e.label + ' soon' : e.label + ' now · ' + e.hint,
    description: (step === 'soon' ? 'Starts <t:' + unix(at) + ':R>' : 'Ends <t:' + unix(w.end) + ':R>') + ' · ' + when + (effect ? '\n**' + effect + '**' : ''),
    color: SKYCAST.color,
  };
}

/**
 * Cron (every minute): posts each due step (skyDue) once as Discord kind 'sky', retrying a refused post on the next
 * runs up to SKYCAST.tries, and prunes rows past SKYCAST.keep. Off when SKYCAST.off is '0', 'off' or 'false' or no
 * webhook is set for the kind. Resolves with the number posted.
 */
export async function tickSkycast(env, now = Date.now()) {
  if (!hookFor(env, 'sky') || /^(0|off|false)$/i.test(env[SKYCAST.off] || '')) return 0;
  let sent = 0;
  for (const { w, step, at } of skyDue(now)) {
    const claim = await env.DB.prepare('INSERT INTO sky_posts (id, start, step, tries) VALUES (?, ?, ?, 1) ON CONFLICT (id, start, step) DO UPDATE SET tries = tries + 1 WHERE sent_at IS NULL AND tries < ?')
      .bind(w.id, w.start, step, SKYCAST.tries).run();
    if (!claim.meta.changes) continue;
    if (!(await postDiscord(env, 'sky', { embeds: [skyEmbed(w, step, at)] }, { ms: SKYCAST.sendMs })).ok) continue;
    await env.DB.prepare('UPDATE sky_posts SET sent_at = ? WHERE id = ? AND start = ? AND step = ?').bind(now, w.id, w.start, step).run();
    sent++;
  }
  if (sent) await env.DB.prepare('DELETE FROM sky_posts WHERE start < ?').bind(now - SKYCAST.keep).run();
  return sent;
}
