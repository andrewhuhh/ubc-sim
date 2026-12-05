import { env, runInDurableObject } from 'cloudflare:test';
import { describe, it, expect } from 'vitest';
import worker from '../index.js';
import { client } from './helpers.js';
import { SESSION_COOKIE, RT, CHAT, TEXT_SAFE, regionName, safeText, cleanName, cleanMessage } from '../../src/net/protocol.js';

const ORIGIN = 'https://ubcsim.test';
const until = async (fn, ms = 2000) => {
  for (let waited = 0; ; waited += 10) {
    const v = await fn();
    if (v) return v;
    if (waited >= ms) throw new Error('timed out');
    await new Promise((r) => setTimeout(r, 10));
  }
};
const region = (room) => env.REGION.get(env.REGION.idFromName(regionName(room)));

const ZALGO = 'H\u0337\u0322\u031b\u0316\u0318\u033a\u0343\u0344\u0344e\u0335\u0321\u031b\u0319\u032b\u034cy';
const RLO = 'hi \u202eolleh\u202c \u2066x\u2069';
const LONG = 'W'.repeat(CHAT.max);
const marks = (s) => Math.max(0, ...s.split(/\P{M}/u).map((r) => [...r].length));

describe('safeText', () => {
  it('caps combining marks per character (Zalgo)', () => {
    const out = safeText(ZALGO);
    expect(marks(out)).toBe(TEXT_SAFE.marks);
    expect(out.replace(/\p{M}/gu, '')).toBe('Hey');
    expect(safeText('Vi\u1ec7t Nam caf\u00e9')).toBe('Vi\u1ec7t Nam caf\u00e9');
    expect(safeText('\u0928\u092e\u0938\u094d\u0924\u0947')).toBe('\u0928\u092e\u0938\u094d\u0924\u0947');
  });

  it('strips bidi overrides and isolates, zero-width and invisible characters', () => {
    expect(safeText(RLO)).toBe('hi olleh x');
    expect(safeText('a\u200bb\u200cc\u200dd\u200ee\u200ff\ufeffg\u2060h\u2064i\u180ej\u00adk')).toBe('abcdefghijk');
    expect(safeText('\u3164 \u2800 \u115f')).toBe('');
  });

  it('collapses whitespace, keeps at most one blank line in multiline text, and drops huge glyphs and symbol walls', () => {
    expect(safeText('  a \t\n\n  b  ')).toBe('a b');
    expect(safeText('a  \r\n\r\n\r\n\n b\tc', true)).toBe('a\n\nb c');
    expect(safeText('\ufdfd\ufdfd hi \ua9c5')).toBe('hi');
    expect(safeText('\u{1f600}'.repeat(40))).toBe('\u{1f600}'.repeat(TEXT_SAFE.repeat));
    expect(safeText('ha'.repeat(30) + '!'.repeat(20))).toBe('ha'.repeat(30) + '!'.repeat(20));
  });

  it('leaves a 140-character unbroken string whole', () => {
    expect(safeText(LONG)).toBe(LONG);
  });

  it('runs under names and direct messages', () => {
    expect(cleanName('\u202eAnn\u202c')).toBe('Ann');
    expect(cleanMessage('one\n\n\n\ntwo \u202e' + ZALGO)).toBe('one\n\ntwo ' + safeText(ZALGO));
  });
});

describe('sanitised on the server', () => {
  async function account(name) {
    const c = client(ORIGIN);
    c.id = (await c.call('POST', '/api/session')).data.account.id;
    await env.DB.prepare('UPDATE accounts SET email = ? WHERE id = ?').bind(c.id + '@test.ubc', c.id).run();
    await c.call('PUT', '/api/profile', { body: { name } });
    c.code = (await c.call('GET', '/api/friends')).data.code;
    return c;
  }

  async function player(room, name) {
    const c = await account(name);
    const res = await worker.fetch(new Request(ORIGIN + RT.path + '?room=' + room, { headers: { Upgrade: 'websocket', Cookie: SESSION_COOKIE + '=' + c.jar.token } }), env);
    const ws = res.webSocket;
    const p = { ws, c, text: [] };
    ws.accept();
    ws.addEventListener('message', (e) => { if (typeof e.data === 'string') p.text.push(JSON.parse(e.data)); });
    await until(() => p.text.find((m) => m[0] === 'w'));
    p.say = (text) => ws.send(JSON.stringify([0, ['e', 'chat', text]]));
    p.heard = () => p.text.filter((m) => m[1]?.[1] === 'chat').map((m) => m[1][2]);
    ws.send(JSON.stringify([0, ['h', 'id-' + name, name, { top: 'tee' }, [0, 0, 1, 0, 0, 0, 0, 0], 0, null]]));
    return p;
  }

  it('relays room chat with Zalgo capped, bidi overrides gone and a long unbroken line whole, and drops a line of only invisibles', async () => {
    const a = await player('safe-room', 'Ann'), b = await player('safe-room', 'Bo');
    await until(() => runInDurableObject(region('safe-room'), (r) => [...r.conns.values()].filter((o) => o.hello).length === 2));
    a.say(ZALGO);
    a.say(RLO);
    a.say('\u200b\u202e\u3164');
    a.say(LONG);
    await until(() => b.heard().length === 3);
    expect(b.heard()).toEqual([safeText(ZALGO), 'hi olleh x', LONG]);
    a.ws.close();
    b.ws.close();
  });

  it('stores a direct message and a name already cleaned', async () => {
    const a = await account('Cy'), b = await account('Di');
    expect((await a.call('POST', '/api/messages', { body: { to: b.code, body: RLO + '\n\n\n\n' + ZALGO } })).status).toBe(201);
    expect(await env.DB.prepare('SELECT body FROM messages WHERE from_id = ?').bind(a.id).first('body')).toBe('hi olleh x\n\n' + safeText(ZALGO));
    expect((await a.call('PUT', '/api/profile', { body: { name: '\u202eE\u0301\u0301\u0301\u0301va\u200b' } })).status).toBe(200);
    expect(await env.DB.prepare('SELECT name FROM accounts WHERE id = ?').bind(a.id).first('name')).toBe('\u00c9\u0301\u0301va');
  });
});
