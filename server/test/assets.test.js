import { describe, it, expect } from 'vitest';
import { env } from 'cloudflare:test';
import worker from '../index.js';

const get = (path) => worker.fetch(new Request('https://ubcsim.test' + path), env);
const live = async () => (await (await env.ASSETS.fetch('https://ubcsim.test/version.json')).json()).sha;

describe('files under r/<sha>/ that are not in this build', () => {
  it("answers 410 for every file of a replaced release, never this build's bytes", async () => {
    for (const p of ['src/main.js', 'src/ui/phone/tipsguide.js', 'data/lots.json', 'data/world/ubc/index.json', 'style.css', 'assets/backdrop/clock-1920.webp', 'vendor/three.module.min.js']) {
      const res = await get('/r/0123abc/' + p);
      expect(res.status, p).toBe(410);
      expect(res.headers.get('Cache-Control'), p).toBe('no-store');
    }
  });

  it("answers 404 for a file missing from the live release's own r/<sha>/", async () => {
    const res = await get('/r/' + (await live()) + '/src/missing.js');
    expect(res.status).toBe(404);
    expect(res.headers.get('Cache-Control')).toBe('no-store');
  });

  it('answers 410 for a content-named file under h/ that this build does not have', async () => {
    for (const p of ['/h/main.0123456789ab.js', '/h/data/campus.0123456789ab.json']) {
      const res = await get(p);
      expect(res.status, p).toBe(410);
      expect(res.headers.get('Cache-Control'), p).toBe('no-store');
    }
  });

  it('leaves version.json, unpinned paths and malformed shas to the assets', async () => {
    expect((await get('/version.json')).status).toBe(200);
    expect((await get('/src/main.js')).status).toBe(200);
    expect((await get('/r/not-a-sha/src/main.js')).status).toBe(404);
  });
});
