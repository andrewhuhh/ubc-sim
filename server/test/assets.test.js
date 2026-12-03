import { describe, it, expect } from 'vitest';
import { env } from 'cloudflare:test';
import worker from '../index.js';

const get = (path) => worker.fetch(new Request('https://ubcsim.test' + path), env);

describe('files from another release (r/<sha>/)', () => {
  it('404s modules so an old page never imports this build', async () => {
    for (const p of ['/r/0123abc/src/main.js', '/r/0123abc/src/ui/phone/tipsguide.js', '/r/0123abc/vendor/three.module.min.js']) {
      const res = await get(p);
      expect(res.status, p).toBe(404);
      expect(res.headers.get('Cache-Control')).toBe('no-store');
    }
  });

  it("serves other files from this build, revalidated, never cached under the old release's URL", async () => {
    const res = await get('/r/0123abc/data/lots.json');
    expect(res.status).toBe(200);
    expect(res.headers.get('Cache-Control')).toBe('no-cache');
    const direct = await get('/data/lots.json');
    expect(await res.text()).toBe(await direct.text());
  });

  it('leaves other paths to the assets', async () => {
    expect((await get('/r/not-a-sha/src/main.js')).status).toBe(404);
    expect((await get('/src/main.js')).status).toBe(200);
  });
});
