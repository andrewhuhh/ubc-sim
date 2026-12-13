import { env } from 'cloudflare:test';
import { LEASE } from '../castclaim.js';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { starting } from '../../src/activities/fishing/frenzy.js';
import { FRENZYCAST, frenzyDue, frenzyEmbed, tickFrenzycast } from '../frenzycast.js';

const MIN = 60e3, HOUR = 60 * MIN;
const HOOK = 'https://discord.test/api/webhooks/9/events';
const BASE = Date.UTC(2040, 0, 2);
const next = (n = 0) => starting(BASE, BASE + 24 * HOUR).filter((f) => f.item.tier >= FRENZYCAST.minTier)[n];
const hooked = (status = () => 204) => {
  const sent = [];
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, init) => {
    sent.push({ url: String(url), body: JSON.parse(init.body) });
    return new Response(null, { status: status() });
  });
  return sent;
};

afterEach(() => vi.restoreAllMocks());

describe('frenzy posts', () => {
  it('are due only for a Epic or better frenzy, from its start for a few minutes', () => {
    const f = next();
    expect(frenzyDue(f.start - 1).some((x) => x.id === f.id)).toBe(false);
    expect(frenzyDue(f.start).some((x) => x.id === f.id)).toBe(true);
    expect(frenzyDue(f.start + FRENZYCAST.late + 1).some((x) => x.id === f.id)).toBe(false);
    for (let t = BASE; t < BASE + 24 * HOUR; t += MIN) for (const d of frenzyDue(t)) expect(d.item.tier).toBeGreaterThanOrEqual(FRENZYCAST.minTier);
  });

  it('says the fish and the spot, with no mention or markup that renders', () => {
    const e = frenzyEmbed({ ...next(), item: { name: '@everyone **x**', tier: 3 }, zone: 'spanish' });
    expect(e.title).not.toMatch(/@everyone|\*\*x\*\*/);
    expect(e.title).toContain('Epic');
    expect(e.description).toContain('Spanish Banks');
    expect(e.description).toMatch(/Ends <t:(\d+):R> · <t:\1:t>$/);
  });

  it('posts once to the events webhook only, retries a refused post, and no-ops unset or off', async () => {
    const f = next();
    let code = 500;
    const sent = hooked(() => code);
    const on = { ...env, EVENTS_WEBHOOK_URL: HOOK };
    expect(await tickFrenzycast(env, f.start)).toBe(0);
    expect(await tickFrenzycast({ ...env, AUTOMATIONS_WEBHOOK_URL: 'https://discord.test/other', DISCORD_WEBHOOK_URL: 'https://discord.test/old' }, f.start)).toBe(0);
    expect(await tickFrenzycast({ ...on, [FRENZYCAST.off]: '0' }, f.start)).toBe(0);
    expect(sent).toHaveLength(0);
    expect(await tickFrenzycast(on, f.start)).toBe(0);
    expect(sent).toHaveLength(1);
    code = 204;
    expect(await tickFrenzycast(on, f.start + MIN)).toBe(1);
    expect(await tickFrenzycast(on, f.start + 2 * MIN)).toBe(0);
    expect(await tickFrenzycast(on, f.start)).toBe(0);
    expect(sent).toHaveLength(2);
    expect(sent.every((s) => s.url === HOOK && s.body.allowed_mentions.parse.length === 0)).toBe(true);
  });

  it('lets one overlapping tick post while the first send is still in flight, and takes a stale claim back', async () => {
    const f = next(1);
    let release;
    const gate = new Promise((r) => (release = r));
    const sent = [];
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, init) => {
      sent.push(JSON.parse(init.body));
      await gate;
      return new Response(null, { status: 204 });
    });
    const on = { ...env, EVENTS_WEBHOOK_URL: HOOK };
    const a = tickFrenzycast(on, f.start);
    await vi.waitFor(() => expect(sent).toHaveLength(1));
    expect(await tickFrenzycast(on, f.start + 1000)).toBe(0);
    expect(await tickFrenzycast(on, f.start + 2000)).toBe(0);
    expect(sent).toHaveLength(1);
    release();
    expect(await a).toBe(1);
    expect(await tickFrenzycast(on, f.start + 60e3)).toBe(0);
    expect(sent).toHaveLength(1);
  });

  it('retries a post whose first sender never finished once its claim goes stale, within the tries', async () => {
        const f = next(2);
    const sent = [];
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, init) => {
      sent.push(1);
      if (sent.length === 1) return new Promise(() => {});
      return new Response(null, { status: 204 });
    });
    const on = { ...env, EVENTS_WEBHOOK_URL: HOOK };
    tickFrenzycast(on, f.start);
    await vi.waitFor(() => expect(sent).toHaveLength(1));
    expect(await tickFrenzycast(on, f.start + LEASE - 1000)).toBe(0);
    expect(await tickFrenzycast(on, f.start + LEASE + 1000)).toBe(1);
    expect(sent).toHaveLength(2);
  });
});
