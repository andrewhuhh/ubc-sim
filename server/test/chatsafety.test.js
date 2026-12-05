import { env, runInDurableObject } from 'cloudflare:test';
import { describe, it, expect } from 'vitest';
import worker from '../index.js';
import { client, established } from './helpers.js';
import { liftBan } from '../bans.js';
import { SESSION_COOKIE, RT, CHAT, regionName, safeText } from '../../src/net/protocol.js';
import { hasSlur, maskProfanity, slurEvasion } from '../../src/net/chatfilter.js';
import { nameVerdict } from '../../src/net/namefilter.js';

const ORIGIN = 'https://ubcsim.test';
const until = async (fn, ms = 2000) => {
  for (let waited = 0; ; waited += 10) {
    const v = await fn();
    if (v) return v;
    if (waited >= ms) throw new Error('timed out');
    await new Promise((r) => setTimeout(r, 10));
  }
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const region = (room) => env.REGION.get(env.REGION.idFromName(regionName(room)));

async function account(name) {
  const c = client(ORIGIN);
  c.id = (await c.call('POST', '/api/session')).data.account.id;
  await established(c.id);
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
  p.tid = (await until(() => p.text.find((m) => m[0] === 'w')))[1];
  p.send = (msg) => ws.send(JSON.stringify([0, msg]));
  p.say = (text) => p.send(['e', 'chat', text]);
  p.heard = () => p.text.filter((m) => m[1]?.[1] === 'chat').map((m) => m[1][2]);
  p.send(['h', 'id-' + name, name, { top: 'tee' }, [0, 0, 1, 0, 0, 0, 0, 0], 0, null]);
  return p;
}

async function pair(room) {
  const a = await player(room, 'Ann'), b = await player(room, 'Bo');
  await until(() => runInDurableObject(region(room), (r) => [...r.conns.values()].filter((o) => o.hello).length === 2));
  return [a, b];
}

describe('chat filter', () => {
  it('catches slurs through leetspeak, repeated letters, spacing, accents and look-alikes', () => {
    for (const t of ['n1gg3r', 'N I G G E R', 'niiiigger', 'f.a.g', 'you f4ggot', 'what a fag', 'fággot', 'stupid retard', 'sp1c']) expect(hasSlur(t), t).toBe(true);
  });

  it('passes ordinary words that hold a listed word (Scunthorpe)', () => {
    const fine = ['class', 'classic', 'Scunthorpe', 'assess', 'assassin', 'bass', 'passion', 'embarrass', 'cocktail', 'peacock', 'Hancock', 'cockpit', 'Dickson', 'Dickens',
      'shiitake', 'title', 'analysis', 'therapist', 'grape', 'spicy', 'spice', 'snigger', 'niggardly', 'raccoon', 'Pakistan', 'fire retardant', 'Penistone', 'Essex', 'button',
      'hello', 'shell', 'scrap', 'pussycat', 'Twatt', 'swanky', 'documents', 'a b c d', 'spick and span', 'I can see a chink of light'];
    for (const t of fine) {
      expect(hasSlur(t), t).toBe(false);
      if (t !== 'I can see a chink of light') expect(maskProfanity(t), t).toBe(t);
    }
  });
});

describe('profanity mask (client)', () => {
  it('masks swear words after their first letter, in any spelling', () => {
    expect(maskProfanity('what the fuck!')).toBe('what the f***!');
    expect(maskProfanity('FUUUCK')).toBe('F*****');
    expect(maskProfanity('sh1t happens')).toBe('s*** happens');
    expect(maskProfanity('$hit')).toBe('$***');
    expect(maskProfanity('you @ss')).toBe('you @**');
    expect(maskProfanity('b!tch')).toBe('b****');
    expect(maskProfanity('fück')).toBe('f***');
    expect(maskProfanity('f u c k you')).toBe('f * * * you');
    expect(maskProfanity('motherfucker, bullshit')).toBe('m***********, b*******');
    expect(maskProfanity('"wtf"')).toBe('"w**"');
  });

  it('leaves the rest of the line alone', () => {
    expect(maskProfanity('assess the class, then shit')).toBe('assess the class, then s***');
    expect(maskProfanity('')).toBe('');
    expect(maskProfanity('nice cocktail')).toBe('nice cocktail');
  });
});

const EMOTICONS = [':)', ':(', ':D', ';)', ':P', ':/', '<3', ':-)', 'xD', '^_^', '...', '?!', '!!!', '\u{1F600}', 'ok :)', ':( sad', 'f u c k :)', ':) f u c k'];

describe('emoticons', () => {
  it('pass every chat filter without hanging', () => {
    for (const t of EMOTICONS.map((t) => safeText(t))) {
      expect(hasSlur(t), t).toBe(false);
      expect(slurEvasion(t), t).toBe(false);
      if (!/f u c k/.test(t)) {
        expect(maskProfanity(t), t).toBe(t);
        expect(nameVerdict(t), t).toBe(null);
      }
    }
    expect(maskProfanity('f u c k :)')).toBe('f * * * :)');
    expect(maskProfanity(':) f u c k')).toBe(':) f * * *');
  });

  it('relay through room chat', async () => {
    const [a, b] = await pair('chat-emoticon');
    a.say(':)');
    a.say(':(');
    a.say('ok :D');
    await until(() => b.heard().length === 3);
    expect(b.heard()).toEqual([':)', ':(', 'ok :D']);
  });
});

describe('room chat limits', () => {
  it('relays a line with the sender code and drops one over CHAT.max', async () => {
    const [a, b] = await pair('chat-len');
    a.say('x'.repeat(CHAT.max + 1));
    a.say('hello');
    await until(() => b.heard().length);
    expect(b.heard()).toEqual(['hello']);
    expect(b.text.find((m) => m[1]?.[1] === 'chat')[2]).toEqual(['id-Ann', 'Ann', a.c.code]);
  });

  it('drops lines past the rate bucket', async () => {
    const [a, b] = await pair('chat-rate');
    for (let i = 0; i < 10; i++) a.say('line ' + i);
    a.say('done');
    await sleep(300);
    expect(b.heard().length).toBe(CHAT.burst + 1);
    expect(b.heard()).not.toContain('done');
  });

  it('drops a slur and tells only the sender', async () => {
    const [a, b] = await pair('chat-slur');
    a.say('you n1gg3r');
    a.say('ok then');
    await until(() => b.heard().length);
    expect(b.heard()).toEqual(['ok then']);
    expect(a.text.some((m) => m[0] === 0 && m[1]?.[1] === 'unsent')).toBe(true);
    expect(b.text.some((m) => m[1]?.[1] === 'unsent')).toBe(false);
    b.send(['e', 'unsent']);
    await sleep(100);
    expect(a.text.filter((m) => m[1]?.[1] === 'unsent').length).toBe(1);
  });

  it('counts chat per room and hour without the text', async () => {
    const [a, b] = await pair('chat-count');
    a.say('one');
    a.say('two');
    a.say('you f a g');
    await until(() => b.heard().length === 2);
    await runInDurableObject(region('chat-count'), (r) => r.flushChat());
    const row = await env.DB.prepare('SELECT * FROM chat_counts WHERE room = ?').bind('chat-count').first();
    expect(row).toMatchObject({ sent: 2, dropped: 1 });
    expect(row.hour % 3600000).toBe(0);
    expect(Object.keys(row).sort()).toEqual(['dropped', 'hour', 'room', 'sent']);
  });
});

describe('direct messages', () => {
  it('refuse a slur and store nothing', async () => {
    const a = await account('Ann'), b = await account('Bo');
    const r = await a.call('POST', '/api/messages', { body: { to: b.code, body: 'k1ke' } });
    expect(r.status).toBe(422);
    expect(r.data.error).toBe('not_sent');
    expect(await env.DB.prepare('SELECT COUNT(*) AS n FROM messages WHERE from_id = ?').bind(a.id).first('n')).toBe(0);
    await liftBan(env, a.id);
    expect((await a.call('POST', '/api/messages', { body: { to: b.code, body: 'what the fuck' } })).status).toBe(201);
  });
});

describe('reports', () => {
  it('writes one chat_report with the room lines and the direct messages', async () => {
    const a = await account('Ann'), b = await account('Bo');
    await b.call('POST', '/api/messages', { body: { to: a.code, body: 'go away' } });
    await a.call('POST', '/api/messages', { body: { to: b.code, body: 'stop' } });
    const lines = Array.from({ length: 14 }, (_, i) => 'line ' + i);
    const r = await a.call('POST', '/api/report', { body: { code: b.code, lines: [...lines, 'x'.repeat(400), 7] } });
    expect(r.status).toBe(201);
    const row = await env.DB.prepare("SELECT * FROM anomalies WHERE account_id = ? AND kind = 'chat_report'").bind(a.id).first();
    const d = JSON.parse(row.detail);
    expect(d).toMatchObject({ about: b.id, code: b.code, name: 'Bo' });
    expect(d.lines.length).toBe(CHAT.reportLines - 1);
    expect(d.lines.at(-1).length).toBe(CHAT.max);
    expect(d.dms).toEqual([{ from: 'reported', body: 'go away', at: expect.any(Number) }, { from: 'reporter', body: 'stop', at: expect.any(Number) }]);
  });

  it('refuses yourself and unknown codes, and rate-limits per account', async () => {
    const a = await account('Ann'), b = await account('Bo');
    expect((await a.call('POST', '/api/report', { body: { code: a.code } })).status).toBe(400);
    expect((await a.call('POST', '/api/report', { body: { code: 'ZZZZZZZ' } })).status).toBe(404);
    expect((await client(ORIGIN).call('POST', '/api/report', { body: { code: b.code } })).status).toBe(401);
    for (let i = 0; i < CHAT.reportsPerHour; i++) expect((await a.call('POST', '/api/report', { body: { code: b.code, lines: [] } })).status).toBe(201);
    const r = await a.call('POST', '/api/report', { body: { code: b.code } });
    expect(r.status).toBe(429);
    expect(r.data.error).toBe('rate_limited');
  });
});
