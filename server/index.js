import { handleApi } from './api.js';
import { retryKicks } from './bans.js';
import { retryFeedback } from './feedback.js';
import { flushAlerts } from './alerts.js';
import { postDigest } from './digest.js';
import { tickEvents } from './events.js';
import { tickSkycast } from './skycast.js';
import { tickFrenzycast } from './frenzycast.js';
import { tickWeathercast } from './weathercast.js';
import { tickTops } from './tops.js';
import { pruneChatLog } from './chatlog.js';
import { pruneFishStats } from './fishstats.js';
import { tickMarket } from './market.js';
import { tickPrints } from './printqueue.js';

export { Region } from './region.js';
export { Presence } from './presence.js';
export { Casino } from './casino.js';
export { Race } from './race.js';

const PINNED = /^\/r\/([0-9a-f]{7,40})\//;
const PRINT_REVIEW = /^\/mod\/print\/[0-9a-f]{16}$/;
const PHOTO_REVIEW = /^\/mod\/photos\/[0-9a-f]{16}$/;
/** The staff review pages' headers: never indexed, followed or cached, and never framed. */
const REVIEW_HEADERS = { 'X-Robots-Tag': 'noindex, nofollow', 'Cache-Control': 'no-cache', 'Referrer-Policy': 'no-referrer', 'X-Frame-Options': 'DENY', 'Content-Security-Policy': "frame-ancestors 'none'" };

// Static files are served by the assets binding before this script runs (wrangler.jsonc
// assets.run_worker_first lists only /api/*), so an API failure never takes the game down.
// A miss under r/<sha>/ (tools/pin-release.mjs) for another build's sha is a page whose release
// was replaced: 410, never another build's bytes, so the page reloads instead of mixing. So is any miss under h/, where
// every file is named by its content: the release that named it is gone.
// /mod/print/<listing id>, the staff print review page the logs channel links (server/alerts.js printAlert), is no file:
// it serves mod/print.html, which reads the id from the path. /mod/photos/<photo id>, the newsletter photo gallery opened on
// one photo (the #ops line's link, server/alerts.js photoAlert), serves mod/photos.html the same way; /mod/photos itself
// is the file, with the same headers from _headers.
export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (url.pathname.startsWith('/api/')) return handleApi(request, env, ctx);
    if (url.pathname.startsWith('/h/')) return new Response('Release replaced', { status: 410, headers: { 'Cache-Control': 'no-store' } });
    const review = PRINT_REVIEW.test(url.pathname) ? '/mod/print' : PHOTO_REVIEW.test(url.pathname) ? '/mod/photos' : null;
    if (review) {
      const page = await env.ASSETS.fetch(new Request(new URL(review, url), { headers: request.headers }));
      const res = new Response(page.body, page);
      for (const [k, v] of Object.entries(REVIEW_HEADERS)) res.headers.set(k, v);
      return res;
    }
    const pinned = PINNED.exec(url.pathname);
    if (!pinned) return env.ASSETS.fetch(request);
    const live = await env.ASSETS.fetch(new URL('/version.json', url)).then((r) => (r.ok ? r.json() : null)).catch(() => null);
    const gone = live?.sha !== pinned[1];
    return new Response(gone ? 'Release replaced' : 'Not found', { status: gone ? 410 : 404, headers: { 'Cache-Control': 'no-store' } });
  },
  /**
   * Every minute (wrangler.jsonc triggers): retries ban kicks that didn't land (server/bans.js retryKicks) and feedback
   * Discord didn't take (server/feedback.js), sends the report alerts held back for batching (server/alerts.js),
   * posts the daily digest once a day (server/digest.js), posts sky-event forecasts (server/skycast.js), runs timed events (server/events.js: Discord posts, settling, awards)
   * and the newsletter (server/tops.js: the weekly issue, the midweek tally and record news), and deletes chat log lines
   * past CHATLOG.days (server/chatlog.js) and fishing lands past FISH_STATS.keepDays (server/fishstats.js), and expires and pays out market listings (server/market.js).
   */
  async scheduled(event, env, ctx) {
    ctx.waitUntil(retryKicks(env).catch((err) => console.error('retry kicks', String(err))));
    ctx.waitUntil(retryFeedback(env).catch((err) => console.error('retry feedback', String(err))));
    ctx.waitUntil(flushAlerts(env).catch((err) => console.error('flush alerts', String(err))));
    ctx.waitUntil(postDigest(env).catch((err) => console.error('digest', String(err))));
    ctx.waitUntil(tickSkycast(env).catch((err) => console.error('skycast', String(err))));
    ctx.waitUntil(tickFrenzycast(env).catch((err) => console.error('frenzycast', String(err))));
    ctx.waitUntil(tickWeathercast(env).catch((err) => console.error('weathercast', String(err))));
    ctx.waitUntil(tickEvents(env).catch((err) => console.error('events', String(err))));
    ctx.waitUntil(tickTops(env).catch((err) => console.error('tops', String(err))));
    ctx.waitUntil(pruneChatLog(env).catch((err) => console.error('chat log prune', String(err))));
    ctx.waitUntil(pruneFishStats(env).catch((err) => console.error('fish lands prune', String(err))));
    ctx.waitUntil(tickMarket(env).catch((err) => console.error('market', String(err))));
    ctx.waitUntil(tickPrints(env).catch((err) => console.error('prints', String(err))));
  },
};
