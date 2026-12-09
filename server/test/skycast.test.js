import { env } from 'cloudflare:test';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { skyStarting, forceSky } from '../../src/core/gametime.js';
import { SKY } from '../../src/core/skydata.js';
import { SKY_SHINY } from '../../src/activities/fishing/eventfish.js';
import { SKYCAST, liveFrom, skyDue, skyEmbed, effectOf, tickSkycast } from '../skycast.js';

const MIN = 60e3, HOUR = 60 * MIN;
const HOOK = 'https://discord.test/api/webhooks/9/sky';
const BASE = Date.UTC(2040, 0, 2);
/** The first scheduled window of kind `id` (any when null) starting after BASE, with its first live minute. */
const next = (id = null) => {
  const w = skyStarting(BASE, BASE + 30 * 24 * HOUR).find((x) => !id || x.id === id);
  return { w, at: liveFrom(w) };
};
const due = (now, w) => skyDue(now).filter((d) => d.w.id === w.id && d.w.start === w.start).map((d) => d.step);
const hooked = (status = () => 204) => {
  const sent = [];
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, init) => {
    sent.push({ url: String(url), body: JSON.parse(init.body) });
    return new Response(null, { status: status() });
  });
  return sent;
};

afterEach(() => {
  vi.restoreAllMocks();
  forceSky([]);
});

describe('sky forecasts', () => {
  it('heads up from an hour before a window shows, then posts it live until it ends', () => {
    const { w, at } = next();
    expect(at).toBe(w.start);
    expect(due(at - SKYCAST.ahead - MIN, w)).toEqual([]);
    expect(due(at - SKYCAST.ahead, w)).toEqual(['soon']);
    expect(due(at - MIN, w)).toEqual(['soon']);
    expect(due(at, w)).toEqual(['live']);
    expect(due(w.end - MIN, w)).toEqual(['live']);
    expect(due(w.end, w)).toEqual([]);
  });

  it('skips a window that never shows, and never posts a forced one', () => {
    const { w } = next('meteors');
    forceSky([{ id: 'snowfall', start: w.start - MIN, end: w.end + MIN }]);
    expect(liveFrom(w)).toBe(null);
    expect(due(w.start - 30 * MIN, w)).toEqual([]);
    expect(due(w.start + MIN, w)).toEqual([]);
    expect(skyDue(w.start + MIN).some((d) => d.w.forced || d.w.id === 'snowfall' && d.w.start === w.start - MIN)).toBe(false);
  });

  it('says the event, its times and what it does from the fishing data', () => {
    const { w, at } = next('bioglow');
    const soon = skyEmbed(w, 'soon', at), live = skyEmbed(w, 'live', at);
    expect(effectOf('bioglow')).toBe('Shinies ×' + SKY_SHINY.bioglow + ' · Pacific viperfish bites at sea spots');
    expect(soon.title).toBe(SKY.events.bioglow.label + ' soon');
    expect(soon.description).toContain('<t:' + at / 1000 + ':R>');
    expect(soon.description).toMatch(/\d:\d\d [AP]M – \d+:\d\d [AP]M PT, shows during in-game night\n/);
    expect(skyEmbed(next('snowfall').w, 'soon', 0).description).toMatch(/ PT\n/);
    expect(soon.description).toContain(effectOf('bioglow'));
    expect(live.description).toContain('Ends <t:' + Math.floor(w.end / 1000) + ':R>');
  });

  it('posts each step once, retries a refused post, and stays off when switched off', async () => {
    const { w, at } = next();
    let code = 500;
    const sent = hooked(() => code);
    const on = { ...env, AUTOMATIONS_WEBHOOK_URL: HOOK };
    expect(await tickSkycast({ ...on, [SKYCAST.off]: '0' }, at - 30 * MIN)).toBe(0);
    expect(await tickSkycast(env, at - 30 * MIN)).toBe(0);
    expect(sent).toHaveLength(0);
    expect(await tickSkycast(on, at - 30 * MIN)).toBe(0);
    expect(sent).toHaveLength(1);
    code = 204;
    expect(await tickSkycast(on, at - 29 * MIN)).toBe(1);
    expect(await tickSkycast(on, at - 28 * MIN)).toBe(0);
    expect(await tickSkycast(on, at + MIN)).toBe(1);
    expect(await tickSkycast(on, at + 2 * MIN)).toBe(0);
    expect(sent.map((s) => s.body.embeds[0].title)).toEqual([...Array(2).fill(SKY.events[w.id].label + ' soon'), SKY.events[w.id].label + ' now · ' + SKY.events[w.id].hint]);
    expect(sent.every((s) => s.url === HOOK)).toBe(true);
  });
});
