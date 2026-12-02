import { handleApi } from './api.js';

export { Region } from './region.js';
export { Presence } from './presence.js';
export { Casino } from './casino.js';
export { Race } from './race.js';

// Static files are served by the assets binding before this script runs (wrangler.jsonc
// assets.run_worker_first lists only /api/*), so an API failure never takes the game down.
export default {
  fetch(request, env) {
    if (new URL(request.url).pathname.startsWith('/api/')) return handleApi(request, env);
    return env.ASSETS.fetch(request);
  },
};
