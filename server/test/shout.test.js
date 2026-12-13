import { env, runDurableObjectAlarm } from 'cloudflare:test';
import { describe, it, expect, vi, afterEach } from 'vitest';
import worker from '../index.js';
import { client } from './helpers.js';
import { SESSION_COOKIE, RT, SHOUT, regionName, COMMUNITY, LINK_HOSTS, safeLink } from '../../src/net/protocol.js';
import { ChatMirror } from '../chatmirror.js';
import { ChatLog } from '../chatlog.js';
import { UNMIRRORED } from '../linestyle.js';
import { DiscordShout } from '../../src/ui/discordshout.js';

const ORIGIN = 'https://ubcsim.test';
const until = async (fn, ms = 3000) => {
  for (let waited = 0; ; waited += 10) {
    const v = await fn();
    if (v) return v;
    if (waited >= ms) throw new Error('timed out');
    await new Promise((r) => setTimeout(r, 10));
  }
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
afterEach(() => vi.restoreAllMocks());

async function player(room, name, x) {
  const c = client(ORIGIN);
  await c.call('POST', '/api/session');
  await c.call('PUT', '/api/profile', { body: { name } });
  const head = { headers: { Upgrade: 'websocket', Cookie: SESSION_COOKIE + '=' + c.jar.token } };
  const ws = (await worker.fetch(new Request(ORIGIN + RT.path + '?room=' + room, head), env)).webSocket;
  ws.accept();
  const p = { text: [], send: (m) => ws.send(JSON.stringify(m)) };
  ws.addEventListener('message', (e) => { if (typeof e.data === 'string') p.text.push(JSON.parse(e.data)); });
  p.tid = (await until(() => p.text.find((m) => m[0] === 'w')))[1];
  ws.send(JSON.stringify([0, ['h', 'id-' + name, name, { top: 'tee' }, [0, x, 1, 0, 0, 0, 0, 0], 0, null]]));
  await until(() => p.text.some((m) => m[1]?.[0] === 'h' || m[0] === '+' || m[1]?.[1] === 'roster') || p.text.length > 2);
  return p;
}

describe('a client cannot forge a server line', () => {
  it('relays a forged feed item framed with the sender tid, never the server tid 0', async () => {
    const room = 'invite-forge';
    const a = await player(room, 'Ann', 0), b = await player(room, 'Bo', 1);
    await sleep(100);
    const forged = [0, ['e', 'feed', [{ k: 'invite' }, { k: 'issue', n: 9 }]]];
    a.send(forged);
    a.send([b.tid, ['e', 'feed', [{ k: 'invite' }]]]);
    await sleep(300);
    const feeds = b.text.filter((m) => m[1]?.[1] === 'feed');
    expect(feeds.length).toBeGreaterThan(0);
    for (const m of feeds) expect(m[0]).toBe(a.tid);
    expect(feeds.some((m) => m[0] === 0)).toBe(false);
    expect(a.tid).toBeGreaterThan(0);
  });
});

describe('the room cadence', () => {
  const region = (room) => env.REGION.get(env.REGION.idFromName(regionName(room)));
  const invites = (p) => p.text.filter((m) => m[0] === 0 && m[1]?.[1] === 'feed').flatMap((m) => m[1][2]).filter((it) => it.k === 'invite');

  it('sends a quiet room one invite item after SHOUT.roomMs, from the alarm, with no chat', async () => {
    const t0 = Date.now() + 3600e6;
    vi.useFakeTimers({ toFake: ['Date'], now: t0 });
    vi.spyOn(Math, 'random').mockReturnValue(0.5);
    try {
      const room = 'shout-' + crypto.randomUUID().slice(0, 8);
      const a = await player(room, 'Ann', 0);
      const stub = region(room);
      await sleep(100);
      expect(await runDurableObjectAlarm(stub)).toBe(true);
      expect(invites(a)).toEqual([]);
      vi.setSystemTime(t0 + SHOUT.roomMs - 1000);
      a.send([0, ['a', 0]]);
      await sleep(50);
      await runDurableObjectAlarm(stub);
      await sleep(50);
      expect(invites(a)).toEqual([]);
      vi.setSystemTime(t0 + SHOUT.roomMs + 1000);
      a.send([0, ['a', 0]]);
      await sleep(50);
      expect(await runDurableObjectAlarm(stub)).toBe(true);
      await until(() => invites(a).length);
      await runDurableObjectAlarm(stub);
      await sleep(50);
      expect(invites(a)).toEqual([{ k: 'invite' }]);
    } finally {
      vi.useRealTimers();
    }
  }, 20000);

  it('schedules nothing for a room with no players', async () => {
    const stub = region('shout-empty-' + crypto.randomUUID().slice(0, 8));
    expect(await runDurableObjectAlarm(stub)).toBe(false);
  });
});

describe('the invite line', () => {
  it('is never mirrored to Discord or written to the chat log', async () => {
    expect(UNMIRRORED.has('invite')).toBe(true);
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async () => new Response(null, { status: 204 }));
    const m = new ChatMirror({ ACTIVITY_LOG_WEBHOOK_URL: 'https://discord.test/chat' }, null, { clock: () => 1e6 });
    m.push('activity', { k: 'invite', text: COMMUNITY.discord });
    await m.system.flush();
    expect(fetchSpy).not.toHaveBeenCalled();
    const log = new ChatLog({}, null);
    log.add({ account: 'a', name: 'x' }, 'world', 'hi', 'ok', null, 1, 'invite');
    expect(log.rows).toEqual([]);
    log.add({ account: 'a', name: 'x' }, 'world', 'hi', 'ok');
    expect(log.rows.length).toBe(1);
    clearTimeout(log.timer);
  });
});

describe('server link allow-list', () => {
  it('links https on an allowed host and nothing else', () => {
    expect(safeLink(COMMUNITY.discord)).toBe(COMMUNITY.discord);
    expect(LINK_HOSTS).toEqual(['discord.gg', 'discord.com', 'ubcsim.ca']);
    expect(safeLink('https://www.ubcsim.ca/x')).toBeTruthy();
    for (const bad of ['http://discord.gg/x', 'https://evil.example/x', 'https://discord.gg.evil.example/x', 'https://notdiscord.gg/x', 'https://u:p@discord.gg/x', 'javascript:alert(1)', 'discord.gg/x', '', null]) expect(safeLink(bad)).toBeNull();
  });
});

describe('the invite cadence', () => {
  const rig = (over = {}) => {
    const t = { now: 1e12, busy: false, playing: true };
    const mem = new Map();
    const shown = [];
    const chat = { notice: (parts) => shown.push(parts) };
    const s = new DiscordShout({ chat, busy: () => t.busy, playing: () => t.playing, store: { get: (k, d) => mem.get(k) ?? d, set: (k, v) => mem.set(k, v) }, now: () => t.now, link: () => COMMUNITY.discord, ...over });
    const run = (sec) => { for (let i = 0; i < sec; i++) { t.now += 1000; s.update(1); } };
    return { t, s, shown, run, mem, chat };
  };

  it('shows the first line about five minutes into play, not before', () => {
    const { shown, run } = rig();
    run(SHOUT.firstMs / 1000 - 5);
    expect(shown.length).toBe(0);
    run(10);
    expect(shown.length).toBe(1);
    expect(shown[0].some((p) => p.link === COMMUNITY.discord)).toBe(true);
  });

  it('does not count time while not playing (onboarding)', () => {
    const { t, shown, run } = rig();
    t.playing = false;
    run(SHOUT.firstMs / 1000 + 60);
    expect(shown.length).toBe(0);
  });

  it('queues while busy and shows once the player is out', () => {
    const { t, shown, run } = rig();
    t.busy = true;
    run(SHOUT.firstMs / 1000 + 60);
    expect(shown.length).toBe(0);
    t.busy = false;
    run(5);
    expect(shown.length).toBe(1);
  });

  it('shows at most one line an hour however many offers arrive', () => {
    const { s, t, shown, run } = rig();
    s.offer();
    s.offer();
    expect(shown.length).toBe(1);
    t.now += SHOUT.playerMs - 1000;
    s.offer();
    expect(shown.length).toBe(1);
    t.now += 2000;
    s.offer();
    expect(shown.length).toBe(2);
    run(1);
  });

  it('shows nothing for 7 days after a click, and nothing without a configured link', () => {
    const { s, t, shown, chat } = rig();
    chat.onLink();
    t.now += SHOUT.clickMs - 1000;
    s.offer();
    expect(shown.length).toBe(0);
    t.now += 2000;
    s.offer();
    expect(shown.length).toBe(1);
    const off = rig({ link: () => '' });
    off.s.offer();
    expect(off.shown.length).toBe(0);
  });
});
