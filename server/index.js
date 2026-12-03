import { handleApi } from './api.js';

export { Region } from './region.js';
export { Presence } from './presence.js';
export { Casino } from './casino.js';
export { Race } from './race.js';

const PINNED = /^\/r\/[0-9a-f]{7,40}\/(.+)$/;

// Static files are served by the assets binding before this script runs (wrangler.jsonc
// assets.run_worker_first lists only /api/*), so an API failure never takes the game down.
// A miss under r/<sha>/ (tools/pin-release.mjs) is a page from another release: its modules
// 404 so they never mix with this build's, and anything else is served from this build.
export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname.startsWith('/api/')) return handleApi(request, env);
    const pinned = PINNED.exec(url.pathname);
    if (!pinned) return env.ASSETS.fetch(request);
    if (/\.m?js$/.test(pinned[1])) return new Response('Not in this release', { status: 404, headers: { 'Cache-Control': 'no-store' } });
    const res = await env.ASSETS.fetch(new Request(new URL('/' + pinned[1] + url.search, url), request));
    const out = new Response(res.body, res);
    out.headers.set('Cache-Control', 'no-cache');
    return out;
  },
};
