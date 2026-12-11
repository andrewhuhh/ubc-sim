import { env, runInDurableObject } from 'cloudflare:test';
import { describe, it, expect } from 'vitest';
import worker from '../index.js';
import { client, established } from './helpers.js';
import { liftBan, muteAccount } from '../bans.js';
import { SESSION_COOKIE, RT, CHAT, REPORT, regionName, safeText } from '../../src/net/protocol.js';
import { hasSlur, maskProfanity, slurEvasion, hasLink, harass, harassEvasion, solicit, solicitEvasion, replaced, repeatKey, nearSame } from '../../src/net/chatfilter.js';
import { sillyLine, sillyLines, SILLY_WORDS } from '../../src/net/silly.js';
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
const SILLY = new Set(sillyLines());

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
  p.said = () => p.text.filter((m) => m[0] === 0 && m[1]?.[1] === 'said').map((m) => m[1][2]);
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
      'hello', 'shell', 'scrap', 'pussycat', 'Twatt', 'swanky', 'documents', 'a b c d', 'spick and span', 'I can see a chink of light',
      'Yamashita', 'Kinoshita', 'Ishita', 'Kshitij', 'Shital', 'Dikshit', 'Wankhede', 'Pornchai', 'Siriporn', 'Chan Fuk Wing', 'Nazih', 'Ignazio', 'Alanazi', 'Tran Ny'];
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
    expect(maskProfanity('Yamashita said shit')).toBe('Yamashita said s***');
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

describe('sexual solicitation', () => {
  it('catches the Dec 10 lines and the usual phrasings, plainly and in disguise', () => {
    for (const t of ['who horny posting in da chat', 'ay yo who wanna fuk', "who's horny", 'who is horny', 'anyone horny', 'who horny', 'wanna fuck', 'wanna fuk', 'wanna f*ck', 'wanna bang', 'wanna hook up',
      'wanna nut', 'who wanna fuck', 'who wanna bang', 'anyone wanna hook up tonight', 'dtf', 'DTF?', 'anyone dtf', 'send nudes', 'send pics', 'send me nudes pls', 'horny posting', 'horny chat',
      'horny girls', 'horny boys', 'show me ur tits', 'show your ass', 'show me your pussy', "who's h0rny", 'who w4nna f u k', 'wanna fuuuck', 'who wanna phuck', 'd.t.f'])
      expect(solicit(t), t).toBe(true);
    for (const t of ['who horny posting in da chat', 'ay yo who wanna fuk']) expect(replaced(t), t).toBe(true);
  });

  it('leaves jokes, hobbies and real words alone', () => {
    for (const t of ["I'm so horny for pizza", 'horny', 'who wants to play fuk', 'wanna bang the drum', 'wanna hook up the router', 'wanna hook up the console to the tv', 'nut allergy', 'who wants a nut',
      'dtfx', 'adtf', 'send pics of the bug', 'show me the map', 'who is hungry', 'anyone want to trade', 'who wanna trade', 'wanna play', 'Assam tea', 'Cassidy', 'Bassman', 'Hassan', 'Massman', 'Assmann',
      'the horny toad', 'anyone want a nut roll'])
      expect(solicit(t), t).toBe(false);
  });

  it('tells a disguised line from a plain one', () => {
    expect(solicitEvasion('who wanna fuk')).toBe(false);
    expect(solicitEvasion('who wanna f u k')).toBe(true);
    expect(solicitEvasion('wh0 h0rny')).toBe(true);
    expect(solicitEvasion('hello')).toBe(false);
  });

  it('reads repeats after case, punctuation and small edits', () => {
    const a = repeatKey('who horny posting in da chat');
    for (const t of ['WHO HORNY posting in da chat!!!', 'who  horny, posting in da chat', 'who hornyyy posting in da chat', 'who horny posting in the chat']) expect(nearSame(a, repeatKey(t)), t).toBe(true);
    for (const t of ['who wants to trade rods', 'hi', '']) expect(nearSame(a, repeatKey(t)), t).toBe(false);
    expect(nearSame('hi', 'hi')).toBe(true);
    expect(nearSame('', '')).toBe(false);
  });
});

describe('harassment and generated lines', () => {
  const cases = {
    selfharm: ['kys', 'k y s', 'just kill yourself', 'kill urself', 'neck yourself', 'go die', 'unalive yourself', 'drink bleach', 'hope u die'],
    insult: ["you're ugly", 'youre so fat', 'you are a worthless loser', 'u r stupid', 'ur ugly', 'you idiot', 'nobody likes you', 'everyone hates you', "y0u're ug1y", 'Ann is so ugly'],
    sexual: ['send nudes', 'send me nudes', 'wanna fuck you', 'show me your boobs', 'sit on my face'],
    threat: ["i'll kill you", 'i will find you', "i'll dox you", 'i will rape you', 'i know where you live', "I'll kill you irl"],
  };
  it('catches each kind, plainly and in disguise', () => {
    for (const [kind, lines] of Object.entries(cases)) for (const t of lines) expect(harass(t, ['Ann']), t).toBe(kind);
    expect(harassEvasion('kys')).toBe(false);
    expect(harassEvasion('k y s')).toBe(true);
    expect(harassEvasion("y0u're ug1y")).toBe(true);
    expect(harassEvasion("you're ugly")).toBe(false);
  });

  it('leaves lines that aim at no one', () => {
    for (const t of ["that's stupid", "I'm so fat after lunch", 'kill the boss', "i'll kill you in the race", "i'll find you at the bus stop", "don't kill yourself on that jump",
      'gonna go die in the fight lol', 'your stupid car is fast', "you're not ugly", 'are you stupid?', 'skill yourself up', 'everyone loves you', 'Bo is so ugly', 'the fat cat', 'kill it'])
      expect(harass(t, ['Ann']), t).toBe(null);
  });

  it('generates hundreds of clean lines and never the same twice in a row', () => {
    const all = [...SILLY];
    expect(all.length).toBeGreaterThan(500);
    for (const l of all) {
      expect(hasSlur(l) || !!harass(l, ['Ann']) || solicit(l) || hasLink(l), l).toBe(false);
      expect(maskProfanity(l), l).toBe(l);
      expect([...l].length).toBeLessThanOrEqual(CHAT.max);
    }
    for (const w of Object.values(SILLY_WORDS).flat()) expect(maskProfanity(w) === w && !hasSlur(w), w).toBe(true);
    let last = null;
    for (let i = 0; i < 500; i++) {
      const l = sillyLine(last);
      expect(l).not.toBe(last);
      last = l;
    }
    const stuck = () => 0;
    expect(sillyLine(sillyLine(null, stuck), stuck)).not.toBe(sillyLine(null, stuck));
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

  it('replaces a slur line with a generated one for everyone, the sender too, and records the offence', async () => {
    const [a, b] = await pair('chat-slur');
    a.say('you nigger');
    a.say('ok then');
    await until(() => b.heard().length === 2);
    const [line, plain] = b.heard();
    expect(SILLY.has(line)).toBe(true);
    expect(plain).toBe('ok then');
    expect(a.said()).toEqual([line]);
    expect(b.said()).toEqual([]);
    expect(a.text.some((m) => m[1]?.[1] === 'unsent')).toBe(false);
    await until(() => env.DB.prepare("SELECT 1 FROM offences WHERE account_id = ? AND kind = 'slur'").bind(a.c.id).first());
  });

  it('replaces the disguised form too, as an evasion offence', async () => {
    const [a, b] = await pair('chat-slur-evasion');
    a.say('you n1gg3r');
    await until(() => b.heard().length);
    expect(SILLY.has(b.heard()[0])).toBe(true);
    expect(a.said()).toEqual(b.heard());
    const row = await until(() => env.DB.prepare("SELECT detail FROM offences WHERE account_id = ? AND kind = 'chat_evasion'").bind(a.c.id).first());
    expect(JSON.parse(row.detail)).toMatchObject({ rule: 'slur', where: 'room' });
  });

  it('replaces harassment, aimed at you or at a player in the room, and scores it by kind', async () => {
    const [a, b] = await pair('chat-harass');
    a.say("that's stupid");
    a.say("you're so ugly");
    await until(() => b.heard().length === 2);
    b.say('Ann is a loser');
    await until(() => a.heard().length === 1);
    const [plain, one] = b.heard(), [two] = a.heard();
    expect(plain).toBe("that's stupid");
    expect(SILLY.has(one) && SILLY.has(two)).toBe(true);
    expect(a.said()).toEqual([one]);
    expect(b.said()).toEqual([two]);
    const harassed = (p) => until(() => env.DB.prepare("SELECT points, detail FROM offences WHERE account_id = ? AND kind = 'harass'").bind(p.c.id).first());
    for (const [p, text] of [[a, "you're so ugly"], [b, 'Ann is a loser']]) {
      const row = await harassed(p);
      expect([row.points, JSON.parse(row.detail).cat, JSON.parse(row.detail).text]).toEqual([3, 'insult', text]);
    }
    const [c, d] = await pair('chat-harass-kys');
    c.say('kys');
    await until(() => d.heard().length);
    expect(SILLY.has(d.heard()[0])).toBe(true);
    const kys = await until(() => env.DB.prepare("SELECT points, detail FROM offences WHERE account_id = ? AND kind = 'harass'").bind(c.c.id).first());
    expect([kys.points, JSON.parse(kys.detail).cat]).toEqual([4, 'selfharm']);
  });

  it("drops a muted player's slur line with no replacement", async () => {
    const [a, b] = await pair('chat-slur-muted');
    await muteAccount(env, a.c.id, { ms: 3600000, reason: 'test' });
    await runInDurableObject(region('chat-slur-muted'), (r) => { for (const o of r.conns.values()) if (o.account === a.c.id) o.mute = Date.now() + 3600000; });
    a.say('you nigger');
    await until(() => a.text.find((m) => m[1]?.[1] === 'muted'));
    await sleep(100);
    expect(b.heard()).toEqual([]);
    expect(a.said()).toEqual([]);
  });

  it('counts chat per room and hour without the text', async () => {
    const [a, b] = await pair('chat-count');
    a.say('one');
    a.say('two');
    a.say('you f a g');
    await until(() => b.heard().length === 3);
    await runInDurableObject(region('chat-count'), (r) => r.flushChat());
    const row = await env.DB.prepare('SELECT * FROM chat_counts WHERE room = ?').bind('chat-count').first();
    expect(row).toMatchObject({ sent: 2, dropped: 1 });
    expect(row.hour % 3600000).toBe(0);
    expect(Object.keys(row).sort()).toEqual(['dropped', 'hour', 'room', 'sent']);
  });
});

describe('direct messages', () => {
  it('store and deliver a generated line in place of a slur or harassment', async () => {
    const a = await account('Ann'), b = await account('Bo');
    const r = await a.call('POST', '/api/messages', { body: { to: b.code, body: 'k1ke' } });
    expect(r.status).toBe(201);
    expect(SILLY.has(r.data.message.body)).toBe(true);
    const bodies = () => env.DB.prepare('SELECT body FROM messages WHERE from_id = ? ORDER BY id').bind(a.id).all().then((x) => x.results.map((m) => m.body));
    expect(await bodies()).toEqual([r.data.message.body]);
    await liftBan(env, a.id);
    const h = await b.call('POST', '/api/messages', { body: { to: a.code, body: 'Ann is so fat' } });
    expect(SILLY.has(h.data.message.body)).toBe(true);
    expect(await env.DB.prepare("SELECT COUNT(*) AS n FROM offences WHERE account_id = ? AND kind = 'harass'").bind(b.id).first('n')).toBe(1);
    const again = await a.call('POST', '/api/messages', { body: { to: b.code, body: 'you are worthless' } });
    expect(SILLY.has(again.data.message.body)).toBe(true);
    expect(again.data.message.body).not.toBe(r.data.message.body);
    expect((await a.call('POST', '/api/messages', { body: { to: b.code, body: 'what the fuck' } })).status).toBe(201);
    expect((await bodies()).at(-1)).toBe('what the fuck');
  });
});

describe('reports', () => {
  it('writes one chat_report with the room lines and the direct messages', async () => {
    const a = await account('Ann'), b = await account('Bo');
    await b.call('POST', '/api/messages', { body: { to: a.code, body: 'go away' } });
    await a.call('POST', '/api/messages', { body: { to: b.code, body: 'stop' } });
    const lines = Array.from({ length: 14 }, (_, i) => 'line ' + i);
    const r = await a.call('POST', '/api/report', { body: { code: b.code, reason: 'harassment', lines: [...lines, 'x'.repeat(400), 7] } });
    expect(r.status).toBe(201);
    const row = await env.DB.prepare("SELECT * FROM anomalies WHERE account_id = ? AND kind = 'chat_report'").bind(a.id).first();
    const d = JSON.parse(row.detail);
    expect(d).toMatchObject({ about: b.id, code: b.code, name: 'Bo', reason: 'harassment', note: '' });
    expect(d.lines.length).toBe(CHAT.reportLines - 1);
    expect(d.lines.at(-1).length).toBe(CHAT.max);
    expect(d.dms).toEqual([{ from: 'reported', body: 'go away', at: expect.any(Number) }, { from: 'reporter', body: 'stop', at: expect.any(Number) }]);
  });

  it('refuses yourself and unknown codes, and rate-limits per account', async () => {
    const a = await account('Ann'), b = await account('Bo');
    expect((await a.call('POST', '/api/report', { body: { code: a.code, reason: 'spam' } })).status).toBe(400);
    expect((await a.call('POST', '/api/report', { body: { code: 'ZZZZZZZ', reason: 'spam' } })).status).toBe(404);
    expect((await client(ORIGIN).call('POST', '/api/report', { body: { code: b.code, reason: 'spam' } })).status).toBe(401);
    for (let i = 0; i < CHAT.reportsPerHour; i++) expect((await a.call('POST', '/api/report', { body: { code: b.code, reason: 'spam', lines: [] } })).status).toBe(201);
    const r = await a.call('POST', '/api/report', { body: { code: b.code, reason: 'spam' } });
    expect(r.status).toBe(429);
    expect(r.data.error).toBe('rate_limited');
  });

  it('needs a reason, and a note for Other, and stores the note cleaned and masked', async () => {
    const a = await account('Ann'), b = await account('Bo');
    const send = (body) => a.call('POST', '/api/report', { body: { code: b.code, lines: ['hi'], ...body } });
    for (const reason of [undefined, '', 'rude', 'toString', 7]) {
      const r = await send({ reason });
      expect(r.status).toBe(400);
      expect(r.data.error).toBe('bad_reason');
    }
    for (const note of [undefined, '', '   ', '\u200b\u202e']) {
      const r = await send({ reason: 'other', note });
      expect(r.status).toBe(400);
      expect(r.data.error).toBe('note_required');
    }
    expect(await env.DB.prepare("SELECT COUNT(*) AS n FROM anomalies WHERE account_id = ? AND kind = 'chat_report'").bind(a.id).first('n')).toBe(0);
    expect((await send({ reason: 'other', note: '  he\u202e is a   fucking bot\nfarming ' + 'z'.repeat(300) })).status).toBe(201);
    const d = JSON.parse(await env.DB.prepare("SELECT detail FROM anomalies WHERE account_id = ? AND kind = 'chat_report'").bind(a.id).first('detail'));
    expect(d.reason).toBe('other');
    expect([...d.note].length).toBeLessThanOrEqual(REPORT.noteMax);
    expect(d.note).toMatch(/^he is a f\*+ bot farming z+$/);
  });
});
