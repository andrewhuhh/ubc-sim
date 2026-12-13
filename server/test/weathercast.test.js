import { env } from 'cloudflare:test';
import { LEASE } from '../castclaim.js';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { weatherAt } from '../../src/core/gametime.js';
import { WEATHERCAST, weatherDue, weatherEmbed, tickWeathercast } from '../weathercast.js';

const MIN = 60e3, DAY = 86400e3;
const HOOK = 'https://discord.test/api/webhooks/9/events';
const BASE = Date.UTC(2040, 0, 2);
const first = (id, skip = 0) => {
  const out = [];
  for (let t = BASE; t < BASE + 90 * DAY; t += MIN) {
    const w = weatherDue(t);
    if (w && (!id || w.id === id) && !out.some((x) => x.start === w.start)) out.push(w);
  }
  return out[skip];
};
const hooked = (status = () => 204) => {
  const sent = [];
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, init) => {
    sent.push({ url: String(url), body: JSON.parse(init.body) });
    return new Response(null, { status: status() });
  });
  return sent;
};

afterEach(() => vi.restoreAllMocks());

describe('weather posts', () => {
  it('are due only for the notable events, from their start for a few minutes, and never for a fog bank', () => {
    const w = first('storm');
    expect(weatherDue(w.start - 1)).toBe(null);
    expect(weatherDue(w.start)).toMatchObject({ id: 'storm', start: w.start });
    expect(weatherDue(w.start + WEATHERCAST.late + MIN)).toBe(null);
    for (let t = BASE; t < BASE + 30 * DAY; t += MIN) {
      const d = weatherDue(t);
      if (d) expect(WEATHERCAST.events).toContain(d.id);
      expect(weatherAt(t).event === 'fogbank' && d).toBeFalsy();
    }
  });

  it('says the name and the end only', () => {
    const e = weatherEmbed({ label: 'Thunderstorm', end: 120000 });
    expect(e).toMatchObject({ title: 'Thunderstorm', description: 'Ends <t:120:R> · <t:120:t>' });
  });

  it('posts a spell once to the events webhook only, retries a refused post, and no-ops unset or off', async () => {
    const w = first('storm');
    let code = 500;
    const sent = hooked(() => code);
    const on = { ...env, EVENTS_WEBHOOK_URL: HOOK };
    expect(await tickWeathercast(env, w.start)).toBe(0);
    expect(await tickWeathercast({ ...env, AUTOMATIONS_WEBHOOK_URL: 'https://discord.test/other', DISCORD_WEBHOOK_URL: 'https://discord.test/old' }, w.start)).toBe(0);
    expect(await tickWeathercast({ ...on, [WEATHERCAST.off]: '0' }, w.start)).toBe(0);
    expect(sent).toHaveLength(0);
    expect(await tickWeathercast(on, w.start)).toBe(0);
    expect(sent).toHaveLength(1);
    code = 204;
    expect(await tickWeathercast(on, w.start + MIN)).toBe(1);
    expect(await tickWeathercast(on, w.start + 2 * MIN)).toBe(0);
    expect(sent).toHaveLength(2);
    expect(sent.every((s) => s.url === HOOK && s.body.allowed_mentions.parse.length === 0)).toBe(true);
  });

  it('lets one overlapping tick post while the first send is still in flight, and takes a stale claim back', async () => {
    const w = first('storm', 1);
    let release;
    const gate = new Promise((r) => (release = r));
    const sent = [];
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, init) => {
      sent.push(JSON.parse(init.body));
      await gate;
      return new Response(null, { status: 204 });
    });
    const on = { ...env, EVENTS_WEBHOOK_URL: HOOK };
    const a = tickWeathercast(on, w.start);
    await vi.waitFor(() => expect(sent).toHaveLength(1));
    expect(await tickWeathercast(on, w.start + 1000)).toBe(0);
    expect(await tickWeathercast(on, w.start + 2000)).toBe(0);
    expect(sent).toHaveLength(1);
    release();
    expect(await a).toBe(1);
    expect(await tickWeathercast(on, w.start + 60e3)).toBe(0);
    expect(sent).toHaveLength(1);
  });

  it('retries a post whose first sender never finished once its claim goes stale, within the tries', async () => {
    const w = first('storm', 2);
    const sent = [];
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, init) => {
      sent.push(1);
      if (sent.length === 1) return new Promise(() => {});
      return new Response(null, { status: 204 });
    });
    const on = { ...env, EVENTS_WEBHOOK_URL: HOOK };
    tickWeathercast(on, w.start);
    await vi.waitFor(() => expect(sent).toHaveLength(1));
    expect(await tickWeathercast(on, w.start + LEASE - 1000)).toBe(0);
    expect(await tickWeathercast(on, w.start + LEASE + 1000)).toBe(1);
    expect(sent).toHaveLength(2);
  });
});
