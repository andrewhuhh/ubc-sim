import { env } from 'cloudflare:test';
import { describe, it, expect } from 'vitest';
import { client } from './helpers.js';
import { bootProgress, iosBrowser } from '../../src/net/bootprogress.js';

describe('iPhone boot checkpoints', () => {
  it('classifies only browser families, including Safari-like views', () => {
    expect(iosBrowser('iPhone Version/17.0 Mobile Safari/605')).toBe('safari-like');
    expect(iosBrowser('iPhone Version/17.0 Safari/605 Instagram')).toBe('instagram');
    expect(iosBrowser('iPhone CriOS/150 Safari/605')).toBe('other-browser');
    expect(iosBrowser('iPhone AppleWebKit')).toBe('other-app');
    expect(iosBrowser('iPhone Safari/605')).toBe('unknown');
  });

  it('requires visible gameplay frames, not title time, suspension, or a timer', () => {
    const beats = [];
    const p = bootProgress('iPhone Instagram', 'reload', (beat) => beats.push(beat));
    p.retry({ play: 0 });
    p.checkpoint(false);
    p.frame(300000, false);
    expect(beats).toEqual([{ pulse: 1, ios_browser: 'instagram', retry: 'after-play', vis: 'visible', play_s: null, fault: null }]);
    p.frame(301000, true);
    p.frame(400000, true);
    p.visibility(true);
    p.visibility(true);
    p.visibility(false);
    for (let i = 0; i < 300; i++) p.frame(500000 + i * 100, true);
    expect(beats.map((b) => b.play_s)).toEqual([null, 0, 0, 0]);
    expect(beats[2].vis).toBe('hidden');
    for (let i = 300; i <= 3300; i++) p.frame(500000 + i * 100, true);
    expect(beats.map((b) => b.play_s)).toEqual([null, 0, 0, 0, 30, 300]);
  });

  it('does not grant survival across a context loss', () => {
    const beats = [];
    const p = bootProgress('iPhone', 'navigate', (beat) => beats.push(beat));
    p.retry({ lost: true });
    p.frame(0, true);
    p.fail('gl-lost', false);
    for (let i = 1; i <= 300; i++) p.frame(i * 1000, true);
    expect(beats).toHaveLength(2);
    expect(beats[1]).toMatchObject({ play_s: 0, retry: 'after-loss', fault: 'gl-lost' });
  });

  it('updates one anonymous row monotonically even if beacons arrive out of order', async () => {
    const c = client(), id = 'acbd000000000001';
    const read = () => env.DB.prepare('SELECT * FROM boot_reports WHERE id = ?').bind(id).first();
    const post = (pulse, data) => c.call('POST', '/api/boot', { body: { id, pulse, dev: 'phone', st: { finish: 120 }, vis: 'visible', ios_browser: 'safari-like', retry: 'reload', ...data } });
    await post(1, { st: { systems: 900 }, quit: 'link' });
    expect(await read()).toMatchObject({ quit: 'link', play_s: null, vis: 'visible' });
    await post(4, { play_s: 30, vis: 'hidden' });
    await post(3, { play_s: 0 });
    await post(5, { quit: 'link' });
    expect(await read()).toMatchObject({ quit: null, play_s: 30, pulse: 4, vis: 'hidden', finish: 120 });
    await post(6, { play_s: 300 });
    expect(await read()).toMatchObject({ play_s: 300, vis: 'visible', pulse: 6 });
    for (const bad of [{ play_s: 31 }, { play_s: 0, quit: 'warm' }, { retry: 'free text' }, { ios_browser: 'iPhone Safari/605' }, { vis: 'maybe' }, { fault: 'crash' }]) {
      expect((await post(7, bad)).status).toBe(400);
    }
  });
});
