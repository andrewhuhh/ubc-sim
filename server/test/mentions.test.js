// @mentions in chat (server/region.js deliver, server/presence.js global): only the named recipient's copy of a line
// is flagged, never a bystander's, the sender's or a blocked player's, and nobody else learns who was named.
import { env } from 'cloudflare:test';
import { describe, it, expect } from 'vitest';
import worker from '../index.js';
import { client, established } from './helpers.js';
import { SESSION_COOKIE, RT, PRESENCE, CHAT } from '../../src/net/protocol.js';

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

/** (from chatscope.test.js) A player in `room` at (x, z) with a region socket and a presence socket; `fresh` keeps the new-player limits. */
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
  p.say = (text, scope, mentions) => ws.send(JSON.stringify([0, mentions !== undefined ? ['e', 'chat', text, scope ?? null, mentions] : scope ? ['e', 'chat', text, scope] : ['e', 'chat', text]]));
  p.localRaw = () => p.text.filter((m) => m[1]?.[1] === 'chat');
  p.partyRaw = () => p.text.filter((m) => m[0] === 0 && m[1]?.[1] === 'party' && m[1][2]?.t === 'say').map((m) => m[1][2]);
  p.globalRaw = () => p.pres.filter((m) => m[0] === 'g');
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


describe('chat mentions', () => {
  it('flags a Nearby line only for the player it names, by code, not by name', async () => {
    const room = 'mention-local';
    const a = await player(room, 'Ann', 0, 0), sam1 = await player(room, 'Sam', 5, 0), sam2 = await player(room, 'Sam', 6, 0), by = await player(room, 'Bea', 7, 0);
    a.say('@Sam over here', 'local', [sam1.code]);
    await until(() => sam1.local().length && sam2.local().length && by.local().length);
    expect(sam1.localRaw()[0][1]).toEqual(['e', 'chat', '@Sam over here', 1]);
    expect(sam2.localRaw()[0][1]).toEqual(['e', 'chat', '@Sam over here']);
    expect(by.localRaw()[0][1]).toEqual(['e', 'chat', '@Sam over here']);
    expect(JSON.stringify(by.localRaw())).not.toContain(sam1.code);
    expect(a.localRaw()).toEqual([]);
  });

  it('drops a mention with no @, of the sender, past CHAT.mentions or not a code; a plain line is unchanged', async () => {
    const room = 'mention-bad';
    const a = await player(room, 'Ann', 0, 0), b = await player(room, 'Bo', 5, 0), c = await player(room, 'Cy', 6, 0), d = await player(room, 'Di', 7, 0), e = await player(room, 'Ed', 8, 0);
    for (const [text, m] of [['no at sign Bo', [b.code]], ['@Ann me', [a.code]], ['@all', [c.code, d.code, 'everyone', { x: 1 }, '<b>', e.code, b.code]], ['@Bo <b>hi</b>', 'nope'], ['plain line']]) {
      a.say(text, 'local', m);
      await sleep(1300);
    }
    await until(() => b.local().length === 5);
    expect(b.localRaw().map((m) => m[1].length)).toEqual([3, 3, 3, 3, 3]);
    await until(() => c.local().length === 5 && d.local().length === 5 && e.local().length === 5);
    expect(c.localRaw()[2][1][3]).toBe(1);
    expect(d.localRaw()[2][1][3]).toBe(1);
    expect(e.localRaw()[2][1][3]).toBeUndefined();
    expect(b.local()[3]).toBe('@Bo <b>hi</b>');
  }, 25000);

  it('never flags a blocked player, who never gets the line', async () => {
    const room = 'mention-block';
    const a = await player(room, 'Ann', 0, 0), b = await player(room, 'Bo', 5, 0), c = await player(room, 'Cy', 6, 0);
    await block(b, a);
    a.say('@Bo @Cy hey', 'local', [b.code, c.code]);
    await until(() => c.local().length);
    expect(c.localRaw()[0][1][3]).toBe(1);
    await sleep(150);
    expect(b.local()).toEqual([]);
  });

  it('flags a party line only for the named member, and a global line only for the named account', async () => {
    const room = 'mention-scopes';
    const a = await player(room, 'Ann', 0, 0), b = await player(room, 'Bo', 500, 0), c = await player(room, 'Cy', 600, 0), out = await player('mention-other', 'Out', 0, 0);
    await join(a, b, c);
    a.say('@Bo party', 'party', [b.code, out.code]);
    await until(() => b.partyRaw().length && c.partyRaw().length);
    expect(b.partyRaw()[0].m).toBe(1);
    expect(c.partyRaw()[0].m).toBeUndefined();
    await sleep(100);
    expect(out.partyRaw()).toEqual([]);
    await sleep(1100);
    a.say('@Out global', 'global', [out.code]);
    await until(() => out.globalRaw().length && b.globalRaw().length);
    expect(out.globalRaw()[0]).toEqual(['g', [a.code, 'Ann'], '@Out global', 1]);
    expect(b.globalRaw()[0]).toEqual(['g', [a.code, 'Ann'], '@Out global']);
  });

  it('a replaced line mentions nobody', async () => {
    const room = 'mention-silly';
    const a = await player(room, 'Ann', 0, 0), b = await player(room, 'Bo', 5, 0);
    a.say('@Bo you nigger', 'local', [b.code]);
    await until(() => b.local().length);
    expect(b.localRaw()[0][1][2]).not.toContain('@Bo');
    expect(b.localRaw()[0][1][3]).toBeUndefined();
  });
});
