// Notable fishing weather on Discord: the timed weather events (core/gametime.js EVENTS) are a pure function of the
// clock, so the minute cron posts each Thunderstorm, Snowstorm, Heat wave and Cold snap once, when it starts, to the
// events channel (kind 'weather', server/discord.js). Fog banks and plain weather changes never post, and the post says
// only the name and when it ends, nothing of what it does to the fish. The sky_posts table (migration 0050) holds the
// claim under the id 'weather:<event>', so the cron and every retry post a spell once.
import { weatherAt } from '../src/core/gametime.js';
import { claim, release, sent } from './castclaim.js';
import { escapeDiscord, hookFor, postDiscord } from './discord.js';

const MINUTE = 60e3;

/** `off` names the switch ('0', 'off' or 'false'); `events` the weather events posted; `late` how long after its start a spell still posts; `min` the shortest spell posted. */
export const WEATHERCAST = { off: 'WEATHER_DISCORD', events: ['storm', 'blizzard', 'heat', 'cold'], late: 3 * MINUTE, min: 5 * MINUTE, tries: 3, sendMs: 5000, keep: 7 * 24 * 60 * MINUTE, color: 0x4a6a9a };

const unix = (ms) => Math.floor(ms / 1000);

/** The spell to post at `now`, { id, label, start, end }, or null: a notable event that began (not as the tail of the same event) within WEATHERCAST.late, lasting WEATHERCAST.min or more. */
export function weatherDue(now) {
  const w = weatherAt(now);
  if (!WEATHERCAST.events.includes(w.event) || now - w.start > WEATHERCAST.late || w.end - w.start < WEATHERCAST.min || weatherAt(w.start - 1).event === w.event) return null;
  return { id: w.event, label: w.label, start: w.start, end: w.end };
}

export const weatherEmbed = (w) => ({ title: escapeDiscord(w.label), description: 'Ends <t:' + unix(w.end) + ':R> · <t:' + unix(w.end) + ':t>', color: WEATHERCAST.color });

/**
 * Cron (every minute): posts the due spell once as Discord kind 'weather', retrying a refused post on the next runs up
 * to WEATHERCAST.tries, and prunes claims past WEATHERCAST.keep. Off when WEATHERCAST.off is '0', 'off' or 'false' or
 * EVENTS_WEBHOOK_URL is unset. Resolves with the number posted.
 */
export async function tickWeathercast(env, now = Date.now()) {
  if (!hookFor(env, 'weather') || /^(0|off|false)$/i.test(env[WEATHERCAST.off] || '')) return 0;
  const w = weatherDue(now);
  if (!w) return 0;
  const id = 'weather:' + w.id;
  if (!(await claim(env, id, w.start, WEATHERCAST.tries, now))) return 0;
  if (!(await postDiscord(env, 'weather', { embeds: [weatherEmbed(w)] }, { ms: WEATHERCAST.sendMs })).ok) {
    await release(env, id, w.start, now);
    return 0;
  }
  await sent(env, id, w.start, now);
  await env.DB.prepare("DELETE FROM sky_posts WHERE id LIKE 'weather:%' AND start < ?").bind(now - WEATHERCAST.keep).run();
  return 1;
}
