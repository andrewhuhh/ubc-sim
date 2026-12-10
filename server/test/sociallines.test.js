import { env } from 'cloudflare:test';
import { describe, it, expect } from 'vitest';
import worker from '../index.js';
import { client, established } from './helpers.js';
import './pagestub.js';
import { SESSION_COOKIE, RT, PRESENCE } from '../../src/net/protocol.js';
import { Party } from '../../src/net/party.js';
import { Social } from '../../src/net/social.js';
import { SocialLines } from '../../src/ui/sociallines.js';

// The private social lines (ui/sociallines.js) of three players in one room, each running the real client Social and
// Party on real presence and region sockets: the two players in a wave, a friend request, a party invite and a coin
// flip each get their own line, and the third, a friend of both in the same room, gets none and hears none of it.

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
let seq = 0;

/** The words of a chat.notice line, as net/chat.js draws them. */
const words = (parts) => parts.map((p, i) => (typeof p === 'string' ? p : p.you ? (i ? 'you' : 'You') : p.friend ?? p.who ?? p.text)).join('');

async function account(name) {
  const c = client(ORIGIN);
  const id = (await c.call('POST', '/api/session')).data.account.id;
  await established(id);
  await c.call('PUT', '/api/profile', { body: { name } });
  await c.call('POST', '/api/econ', { body: { cid: 'lines', acts: [{ n: ++seq, t: 'earn', src: 'pong', c: 200 }] } });
  return { c, name, code: (await c.call('GET', '/api/friends')).data.code };
}

/** Connects a's client: Social on a presence socket, Party on a region socket in room, and SocialLines writing to a.lines. */
async function connect(a, room) {
  const head = { headers: { Upgrade: 'websocket', Cookie: SESSION_COOKIE + '=' + a.c.jar.token } };
  const pws = (await worker.fetch(new Request(ORIGIN + PRESENCE.path, head), env)).webSocket;
  const rws = (await worker.fetch(new Request(ORIGIN + RT.path + '?room=' + room, head), env)).webSocket;
  a.heard = [];
  a.lines = [];
  a.muted = new Set();
  const social = (a.social = new Social({ where: () => null }));
  social.refresh = async () => social.apply((await a.c.call('GET', '/api/friends')).data);
  social.act = async (action, code) => {
    const r = await a.c.call('POST', '/api/friends', { body: { action, code } });
    if (r.status === 200) social.apply(r.data);
    return r.status === 200 ? null : r.data?.error;
  };
  pws.accept();
  pws.addEventListener('message', (e) => {
    if (e.data === 'pong') return;
    a.heard.push(e.data);
    social.receive(e.data);
  });
  Object.assign(social, { ws: pws, up: true });
  await social.refresh();
  const on = new Map();
  const net = {
    kind: 'relay', status: 'online', peers: new Map(),
    on: (type, fn) => on.set(type, [...(on.get(type) ?? []), fn]),
    send: (type, m) => rws.send(JSON.stringify([0, ['e', type, m]])),
  };
  rws.accept();
  let tid = null;
  rws.addEventListener('message', (e) => {
    if (typeof e.data !== 'string') return;
    const m = JSON.parse(e.data);
    if (m[0] === 'w') tid = m[1];
    if (m[0] === 0 && m[1]?.[0] === 'e') {
      a.heard.push(e.data);
      for (const fn of on.get(m[1][1]) ?? []) fn(m[1][2]);
    }
  });
  await until(() => tid != null);
  rws.send(JSON.stringify([0, ['h', 'id-' + a.name + tid, a.name, {}, [0, 0, 1, 0, 0, 0, 0, 0], 0, null]]));
  a.party = new Party({ net, me: () => social.code });
  await until(() => a.heard.some((h) => h.includes('"state"')));
  const chat = { notice: (parts, kind, ch) => { a.lines.push({ text: words(parts), kind, ch }); } };
  new SocialLines({ chat, social, party: a.party, safety: { isMuted: (code) => a.muted.has(code) } });
  a.close = () => { pws.close(1000); rws.close(1000); };
  return a;
}

const texts = (a) => a.lines.map((l) => l.text);
const saw = (a, text) => until(() => texts(a).includes(text));

describe('private social lines', () => {
  it('writes each event for its two players from their own side, and nothing for a third', async () => {
    const room = 'lines-' + crypto.randomUUID().slice(0, 8);
    const ann = await account('Ann'), bo = await account('Bo'), cy = await account('Cy');
    for (const x of [ann, bo]) {
      await cy.c.call('POST', '/api/friends', { body: { action: 'add', code: x.code } });
      await x.c.call('POST', '/api/friends', { body: { action: 'accept', code: cy.code } });
    }
    await connect(ann, room);
    await connect(bo, room);
    await connect(cy, room);
    await sleep(100);
    cy.heard.length = 0;

    expect(await ann.social.act('add', bo.code)).toBe(null);
    await saw(ann, 'Friend request sent to Bo');
    await saw(bo, 'Ann sent you a friend request');
    expect(await bo.social.act('accept', ann.code)).toBe(null);
    await saw(bo, 'You and Ann are now friends');
    await saw(ann, 'You and Bo are now friends');

    expect(await ann.social.wave(bo.code)).toBe('ok');
    await saw(ann, 'You waved at Bo');
    await saw(bo, 'Ann waved at you');
    expect(await bo.social.wave(ann.code)).toBe('ok');
    await saw(bo, 'You waved at Ann');
    await saw(ann, 'Bo waved at you');

    ann.party.invite(bo.code);
    await saw(ann, 'You invited Bo to your party');
    await saw(bo, 'Ann invited you to their party');
    bo.party.decline(ann.code);
    await saw(ann, 'Bo declined your party invite');

    ann.social.duel('ask', bo.code, 100);
    await saw(ann, 'You challenged Bo to a coin flip for $1.00');
    await saw(bo, 'Ann challenged you to a coin flip for $1.00');
    const ask = JSON.parse(bo.heard.findLast((h) => h.includes('"ask"')))[1];
    bo.social.duel('no', ask.id);
    await saw(ann, 'Bo declined your coin flip');

    await sleep(200);
    expect(texts(ann)).toEqual(['Friend request sent to Bo', 'You and Bo are now friends', 'You waved at Bo', 'Bo waved at you', 'You invited Bo to your party', 'Bo declined your party invite', 'You challenged Bo to a coin flip for $1.00', 'Bo declined your coin flip']);
    expect(texts(bo)).toEqual(['Ann sent you a friend request', 'You and Ann are now friends', 'Ann waved at you', 'You waved at Ann', 'Ann invited you to their party', 'Ann challenged you to a coin flip for $1.00']);
    expect([...ann.lines, ...bo.lines].every((l) => l.ch === 'all' && l.kind === 'roster social personal')).toBe(true);
    expect(cy.lines).toEqual([]);
    expect(cy.heard.filter((h) => /"(wave|waved|invite|sent|ask|off|note)"/.test(h))).toEqual([]);
    for (const x of [ann, bo, cy]) x.close();
    await sleep(600);
  });

  it('writes no line from a muted or blocked player', async () => {
    const room = 'lines-' + crypto.randomUUID().slice(0, 8);
    const ann = await account('Ann'), bo = await account('Bo');
    await ann.c.call('POST', '/api/friends', { body: { action: 'add', code: bo.code } });
    await bo.c.call('POST', '/api/friends', { body: { action: 'accept', code: ann.code } });
    await connect(ann, room);
    await connect(bo, room);
    await sleep(100);

    bo.muted.add(ann.code);
    expect(await ann.social.wave(bo.code)).toBe('ok');
    ann.party.invite(bo.code);
    await saw(ann, 'You invited Bo to your party');
    await until(() => bo.party.invites.has(ann.code));
    await sleep(100);
    expect(bo.lines).toEqual([]);
    expect(texts(ann)).toEqual(['You waved at Bo', 'You invited Bo to your party']);

    expect(await bo.social.act('block', ann.code)).toBe(null);
    bo.muted.clear();
    ann.party.invite(bo.code);
    await sleep(200);
    expect(bo.lines).toEqual([]);
    for (const x of [ann, bo]) x.close();
    await sleep(600);
  });
});
