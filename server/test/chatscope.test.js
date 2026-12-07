import { env } from 'cloudflare:test';
import { describe, it, expect } from 'vitest';
import worker from '../index.js';
import { client, established } from './helpers.js';
import { SESSION_COOKIE, RT, PRESENCE, CHAT } from '../../src/net/protocol.js';
import { sillyLines } from '../../src/net/silly.js';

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
const SILLY = new Set(sillyLines());

/** A player in `room` at (x, z) with a region socket and a presence socket; `fresh` keeps the new-player limits. */
async function player(room, name, x, z, { fresh = false } = {}) {
  const c = client(ORIGIN);
  const id = (await c.call('POST', '/api/session')).data.account.id;
  if (!fresh) await established(id);
  await c.call('PUT', '/api/profile', { body: { name } });
  const code = (await c.call('GET', '/api/friends')).data.code;
  const head = { headers: { Upgrade: 'websocket', Cookie: SESSION_COOKIE + '=' + c.jar.token } };
  const ws = (await worker.fetch(new Request(ORIGIN + RT.path + '?room=' + room, head), env)).webSocket;
  const pws = (await worker.fetch(new Request(ORIGIN + PRESENCE.path, head), env)).webSocket;
  const p = { c, id, code, name, text: [], pres: [] };
  ws.accept();
  pws.accept();
  ws.addEventListener('message', (e) => { if (typeof e.data === 'string') p.text.push(JSON.parse(e.data)); });
  pws.addEventListener('message', (e) => p.pres.push(JSON.parse(e.data)));
  p.tid = (await until(() => p.text.find((m) => m[0] === 'w')))[1];
  p.say = (text, scope) => ws.send(JSON.stringify([0, scope ? ['e', 'chat', text, scope] : ['e', 'chat', text]]));
  p.party = (op, ...args) => ws.send(JSON.stringify([0, ['e', 'party', [op, ...args]]]));
  p.local = () => p.text.filter((m) => m[1]?.[1] === 'chat').map((m) => m[1][2]);
  p.partyLines = () => p.text.filter((m) => m[0] === 0 && m[1]?.[1] === 'party' && m[1][2]?.t === 'say').map((m) => m[1][2].text);
  p.global = () => p.pres.filter((m) => m[0] === 'g').map((m) => m[2]);
  p.limits = () => p.text.filter((m) => m[0] === 0 && m[1]?.[1] === 'limit').map((m) => m[1][2]);
  p.partyState = () => p.text.filter((m) => m[0] === 0 && m[1]?.[1] === 'party' && m[1][2]?.t === 'state').at(-1)?.[1][2];
  ws.send(JSON.stringify([0, ['h', 'id-' + name, name, { top: 'tee' }, [0, x, 1, z, 0, 0, 0, 0], 0, null]]));
  await until(() => p.partyState());
  return p;
}

async function join(lead, ...others) {
  for (const o of others) {
    lead.party('invite', o.code);
    await until(() => o.text.some((m) => m[1]?.[2]?.t === 'invite'));
    o.party('yes', lead.code);
    await until(() => o.partyState()?.id);
  }
  await until(() => lead.partyState()?.members?.length === others.length + 1);
}

const block = (who, them) => who.c.call('POST', '/api/friends', { body: { action: 'block', code: them.code } });

describe('chat scopes', () => {
  it('delivers a local line only within CHAT.local metres of where it was said', async () => {
    const room = 'scope-local';
    const a = await player(room, 'Ann', 0, 0), near = await player(room, 'Near', CHAT.local - 10, 0), far = await player(room, 'Far', CHAT.local + 10, 0);
    a.say('hi close', 'local');
    a.say('old client line');
    await until(() => near.local().length === 2);
    expect(near.local()).toEqual(['hi close', 'old client line']);
    await sleep(150);
    expect(far.local()).toEqual([]);
    expect(far.global()).not.toContain('hi close');
  });

  it('sends a party line to the members alone, and refuses one from a player in no party', async () => {
    const room = 'scope-party';
    const a = await player(room, 'Ann', 0, 0), b = await player(room, 'Bo', 500, 0), out = await player(room, 'Out', 1, 0);
    await join(a, b);
    a.say('party only', 'party');
    await until(() => b.partyLines().includes('party only'));
    await sleep(150);
    expect(out.partyLines()).toEqual([]);
    expect(out.local()).toEqual([]);
    expect(a.partyLines()).toEqual([]);
    out.say('let me in', 'party');
    await until(() => out.limits().some((l) => l.why === 'party'));
    await sleep(100);
    expect(a.partyLines()).not.toContain('let me in');
    expect(a.local()).not.toContain('let me in');
  });

  it('sends a global line to everyone online in every room, never back to the sender', async () => {
    const a = await player('scope-g1', 'Ann', 0, 0), b = await player('scope-g2', 'Bo', 900, 900);
    a.say('hello world', 'global');
    const got = await until(() => b.pres.find((m) => m[0] === 'g' && m[2] === 'hello world'));
    expect(got).toEqual(['g', [a.code, 'Ann'], 'hello world']);
    await sleep(100);
    expect(a.global()).not.toContain('hello world');
    expect(b.local()).not.toContain('hello world');
  });

  it('holds global lines to CHAT.global and keeps new players off Global', async () => {
    const a = await player('scope-grate', 'Ann', 0, 0), b = await player('scope-grate2', 'Bo', 0, 0);
    for (let i = 0; i < CHAT.global.burst + 2; i++) a.say('g line ' + i, 'global');
    await until(() => a.limits().some((l) => l.why === 'global' && l.wait > 0));
    await sleep(200);
    expect(b.global().filter((t) => t.startsWith('g line '))).toHaveLength(CHAT.global.burst);
    const kid = await player('scope-grate', 'Kid', 0, 0, { fresh: true });
    kid.say('new here', 'global');
    await until(() => kid.limits().some((l) => l.why === 'global' && !l.wait));
    await sleep(100);
    expect(b.global()).not.toContain('new here');
  });

  it('replaces a slur line in every scope', async () => {
    const room = 'scope-slur';
    const a = await player(room, 'Ann', 0, 0), b = await player(room, 'Bo', 5, 0), g = await player('scope-slur2', 'Gee', 0, 0);
    await join(a, b);
    a.say('you nigger', 'global');
    const line = (await until(() => g.pres.find((m) => m[0] === 'g' && m[1][0] === a.code)))[2];
    expect(SILLY.has(line)).toBe(true);
    await sleep(1100);
    a.say('nigger', 'party');
    await until(() => b.partyLines().length);
    expect(SILLY.has(b.partyLines()[0])).toBe(true);
  });

  it('never delivers a blocked sender, in any scope', async () => {
    const room = 'scope-block';
    const a = await player(room, 'Ann', 0, 0), b = await player(room, 'Bo', 5, 0), c = await player(room, 'Cy', 10, 0), g = await player('scope-block2', 'Gee', 0, 0);
    await join(a, b, c);
    expect((await block(b, a)).status).toBe(200);
    a.say('local hi', 'local');
    a.say('party hi', 'party');
    await until(() => c.local().includes('local hi') && c.partyLines().includes('party hi'));
    a.say('global hi', 'global');
    await until(() => g.global().includes('global hi') && c.global().includes('global hi'));
    await sleep(150);
    expect(b.local()).not.toContain('local hi');
    expect(b.partyLines()).not.toContain('party hi');
    expect(b.global()).not.toContain('global hi');
    b.say('back at you', 'local');
    await until(() => c.local().includes('back at you'));
    await sleep(100);
    expect(a.local()).not.toContain('back at you');
  });
});
