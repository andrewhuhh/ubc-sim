import { env, runInDurableObject } from 'cloudflare:test';
import { describe, it, expect } from 'vitest';
import worker from '../index.js';
import { client } from './helpers.js';
import { SESSION_COOKIE, RT, regionName } from '../../src/net/protocol.js';
import { nameVerdict, blockedName, hiddenName } from '../../src/net/namefilter.js';
import { hasSlur, slurEvasion, maskProfanity } from '../../src/net/chatfilter.js';
import { foldWord } from '../../src/net/textfold.js';
import { EVASION } from '../offences.js';
import { liftBan } from '../bans.js';

const ORIGIN = 'https://ubcsim.test';
const ADMIN = { Authorization: 'Bearer test-admin-key-0123456789' };
const until = async (fn, ms = 2000) => {
  for (let waited = 0; ; waited += 10) {
    const v = await fn();
    if (v) return v;
    if (waited >= ms) throw new Error('timed out');
    await new Promise((r) => setTimeout(r, 10));
  }
};
const region = (room) => env.REGION.get(env.REGION.idFromName(regionName(room)));
const offences = (id, kind) => env.DB.prepare('SELECT detail FROM anomalies WHERE account_id = ? AND kind = ? ORDER BY id').bind(id, kind).all().then((r) => r.results.map((x) => JSON.parse(x.detail)));

async function guest(name) {
  const c = client(ORIGIN);
  c.id = (await c.call('POST', '/api/session')).data.account.id;
  c.rename = (n, dry) => c.call('PUT', '/api/profile', { body: dry ? { name: n, dry } : { name: n } });
  if (name) await c.rename(name);
  return c;
}

const rule = (name) => nameVerdict(name)?.rule ?? null;

/** Evading the slur or hate filter bans for a day (server/autoban.js); lifts that ban so a test can go on, and says whether there was one. */
const liftAutoBan = async (id) => {
  const banned = !!(await env.DB.prepare("SELECT 1 FROM mod_actions WHERE account_id = ? AND action = 'ban'").bind(id).first());
  await liftBan(env, id);
  return banned;
};

describe('text folding', () => {
  it('reads look-alikes, leetspeak, compatibility forms and accents as plain letters and drops zero-width characters', () => {
    expect(foldWord('\u0455\u04bb\u0456t')).toBe('shit');
    expect(foldWord('\u03c1\u03bf\u03c1n')).toBe('popn');
    expect(foldWord('\uff46\uff55\uff43\uff4b')).toBe('fuck');
    expect(foldWord('\u{1d41f}\u{1d42e}')).toBe('fu');
    expect(foldWord('f\u200bu\u200dc\u00adk')).toBe('fuck');
    expect(foldWord('Fück')).toBe('fuck');
    expect(foldWord('4$$h0l3')).toBe('asshole');
    expect(foldWord('k1ll', 'l')).toBe('klll');
  });
});

describe('display-name rules', () => {
  it('refuses hate aimed at a group, however it is spaced or spelled', () => {
    for (const n of ['I Hate Hindus', 'IHateHindus', 'i h4te h1ndus', 'I HATE MUSLIMS', 'Kill All Jews', 'killalljews', 'Gas the Jews', 'Jews are rats', 'Muslims R Terrorists',
      'Women are trash', 'Death to Sikhs', 'Hindus must die', 'Heil Hitler', 'Nazi', 'h\u0430te ch\u0456nese']) expect(rule(n), n).toBe('hate');
  });

  it('refuses racist puns as names, joined, split or disguised, but not Rays', () => {
    for (const n of ['Raycist', 'RAYSIST', 'Raaaycist', 'xXRayCistXx', 'Racist', 'rasist', 'Racists', 'Ray-Cist', 'ray cist', 'Ray Sist', 'R4yc1st', 'r\u0430ycist'])
      expect(rule(n), n).toBe('hate');
    for (const n of ['Ray-Cist', 'ray cist', 'R4yc1st']) expect(nameVerdict(n).evasion, n).toBe(true);
    for (const n of ['Raycist', 'Racist']) expect(nameVerdict(n).evasion, n).toBe(false);
    for (const t of ["that's racist", 'not a racist bone', 'lol raycist']) expect(hasSlur(t), t).toBe(false);
    for (const n of ['Ray', 'Raymond', 'Ray Cisneros', 'Ray Charles', 'Ray Cistern', 'Clara Cistern', 'Horacio', 'Bracist']) expect(rule(n), n).toBe(null);
  });

  it('refuses nazi as a word, plural, -ism or hate code, but not inside a name', () => {
    for (const n of ['nazi', 'Nazis', 'nazism', 'n4zi', 'n.a.z.i', 'nazi gang', 'nazigang', 'neo nazi', 'neonazi', 'nazi88', 'Sieg Heil', 'SiegHeil']) expect(rule(n), n).toBe('hate');
    for (const n of ['Nazih El-B.', 'Nazih', 'Nazir', 'Nazim', 'Nazira', 'Ignazio', 'Anazi', 'Alanazi', 'Nazia', 'Nazila', 'Nazish', 'Naziya', 'Nazif', 'Ashkenazi'])
      expect(rule(n), n).toBe(null);
  });

  it('refuses Assman as a sexual name, whole word only', () => {
    for (const n of ['Assman', 'assman', 'ASSMAN', 'ass man', 'Ass-Man', 'a55man', '455man', 'Assmaan', 'ass men']) expect(rule(n), n).toBe('sexual');
    for (const n of ['Hassan', 'Bassman', 'Cassidy', 'Massman', 'Assmann', 'Assam', 'Assam Tea', 'Cass Man', 'Mass Man', 'Hass Man', 'Bass Man', 'Assad', 'Hasan'])
      expect(rule(n), n).toBe(null);
    expect(nameVerdict('a55man').evasion).toBe(true);
    expect(nameVerdict('Assman').evasion).toBe(false);
  });

  it('leaves real names that hold a listed word alone', () => {
    for (const n of ['Yamashita', 'Kinoshita', 'Matsushita', 'Ishita', 'Kshitij', 'Shital', 'Dikshit', 'Shitole', 'Wankhede', 'Pornchai', 'Porntip', 'Siriporn', 'Supaporn',
      'Tran Ny', 'Chan Fuk Wing', 'Shitao']) expect(rule(n), n).toBe(null);
    for (const n of ['Tranny', 'Tra Nny', 'shitass', 'horseshit', 'kidporn']) expect(rule(n), n).not.toBe(null);
  });

  it('refuses sexual names', () => {
    for (const n of ['porn star', 'Big Boobs', 'sexy girl', 'hentai', 'hornyboi', 'r4pist', 'dіck', 'OnlyFans Link']) expect(rule(n), n).toBe('sexual');
  });

  it('refuses names that pass for staff, the system or the owner', () => {
    for (const n of ['Admin', 'ADMlN', 'xXAdminXx', 'Moderator', 'm0d', "Dean's Office", 'DeansOffice', 'System', '[SYSTEM]', 'Server', 'Staff', 'Andrew', 'andrewhuang',
      'The Real Andrew', 'Adrnin']) expect(rule(n), n).toBe('staff');
  });

  it('refuses slurs and swearing through separators, zero-width characters, look-alikes and repeats', () => {
    for (const n of ['n.i.g', 'n\u200bi\u200bg\u200bg\u200ba', 'f u c k', 'fu ck', 'fuuuuuck', '\uff46\uff55\uff43\uff4b', 'f\u03c5ck', 'n\u0456gger', 'sh!t', 'Fück'])
      expect(blockedName(n), n).toBe(true);
  });

  it('leaves Scunthorpe-style names, ordinary phrases and UBC places alone', () => {
    for (const n of ['Cassidy', 'Dickson', 'Hancock', 'Assiniboine', 'Shitake', 'Shiitake', 'Scunthorpe', 'Essex', 'Sussex', 'Sexsmith', 'Therapist', 'Grape', 'Cockburn', 'Peacock',
      'Thorny', 'Analise', 'Titus', 'Uranus', 'Pedro', 'Ashkenazi', 'Nazir', 'Badminton Pro', 'Andrew Smith', 'Andrea', 'Dean', 'Deanna', 'Hindu Kush', 'Black Dog', 'Black Out',
      'White Rabbit', 'I hate mondays', 'I hate mentos', 'Whatever', 'Chinese Food', 'Gay Lussac', 'Trans Rights', 'Muslim Student', 'Kill Bill', 'Hate Crime', 'Nigel',
      'Mike Kelly', 'Ashi Thomas', 'Fukuoka', 'Fu Wei', 'Cumberland', 'Hitchcock', 'Wreck Beach', 'Totem Park', 'Place Vanier', 'Nitobe', 'Koerner', 'Buchanan', 'Wesbrook',
      'Musqueam', 'Pacific Spirit', 'Thunderbird', 'Orchard Commons', 'Iona', 'Chan Centre', 'Sauder', 'Brock Commons', 'Kitsilano', 'Point Grey', 'Acadia', 'Marine Drive',
      'Agronomy', 'Ponderosa', 'Walter Gage', 'Cecil Green', 'Spanish Banks', 'Player 1']) expect(rule(n), n).toBe(null);
  });

  it('applies the staff rule only to picking a name, never to showing one', () => {
    for (const n of ['Andrew', 'Admin', 'System', "Dean's Office"]) {
      expect(blockedName(n), n).toBe(true);
      expect(hiddenName(n), n).toBe(false);
    }
    for (const n of ['I Hate Hindus', 'n\u0456gger', 'porn star']) expect(hiddenName(n), n).toBe(true);
    expect(nameVerdict('Adm1n', { staff: false })).toBe(null);
  });

  it('tells a disguised name from a plain one', () => {
    for (const n of ['I Hate Hindus', 'fuck', 'Admin', 'Nazi']) expect(nameVerdict(n).evasion, n).toBe(false);
    for (const n of ['i h4te h1ndus', 'f.u.c.k', 'f u c k', 'n\u0456gger', 'ADMlN', 'm0d', 'Fück', '$hit']) expect(nameVerdict(n).evasion, n).toBe(true);
  });

  it('reads the n-word with a swapped or slipped-in letter as a slur evasion, in names and chat', () => {
    for (const t of ['gigger', 'gilgger', 'kigger', 'migger', 'diggah', 'bigguh', 'g1gger', 'nilgger', 'Giggers', 'j1gga']) {
      expect(nameVerdict(t), t).toEqual({ rule: 'slur', evasion: true });
      expect(slurEvasion(t), t).toBe(true);
    }
    for (const t of ['u gigger', 'big gigger', 'lol ur a kigga', 'g i g g e r']) expect(slurEvasion(t), t).toBe(true);
    expect(maskProfanity('big gigger')).toBe('big g*****');
  });

  it('reads jigga and bigga as a plain slur, not an evasion', () => {
    for (const t of ['jigga', 'Bigga', 'jiggas', 'my jigga']) {
      expect(hasSlur(t), t).toBe(true);
      expect(slurEvasion(t), t).toBe(false);
    }
    for (const t of ['jigga', 'Bigga']) expect(nameVerdict(t), t).toEqual({ rule: 'slur', evasion: false });
  });

  it('passes real words and names shaped like a swapped n-word', () => {
    for (const t of ['jigger', 'bigger', 'trigger', 'digger', 'rigger', 'ligger', 'snigger', 'Tigger', 'Giger', 'Gigi', 'gig', 'Higgins', 'Wiggins', 'figure', 'giggle', 'niggle',
      'bigger fish', 'the trigger', 'gold digger', 'jiggers', 'Diggers', 'digga', 'Digga', 'was geht digga']) {
      expect(hasSlur(t), t).toBe(false);
      expect(maskProfanity(t), t).toBe(t);
      expect(nameVerdict(t), t).toBe(null);
    }
  });

  it('never joins two words of a name into a banned one', () => {
    for (const n of ['Henry angus', 'Henry Angus', 'Ryan us', 'Shitake', 'Tran Ny', 'Fu Wei', 'Chan Fuk Wing']) expect(nameVerdict(n), n).toBe(null);
    expect(nameVerdict('Henry anus')).toEqual({ rule: 'sexual', evasion: false });
  });
});

describe('chat filter folding', () => {
  it('drops slurs and masks swearing however they are disguised, and leaves ordinary words', () => {
    for (const t of ['you n\u0456gger', 'n\u200bigger', 'k1ke', 'f a g', 'n.i.g.g.e.r']) expect(hasSlur(t), t).toBe(true);
    for (const t of ['Scunthorpe', 'shiitake risotto', 'snigger', 'Assiniboine', 'Dickson and Hancock']) expect(hasSlur(t), t).toBe(false);
    expect(maskProfanity('f\u03c5ck off')).toBe('f*** off');
  });

  it('tells a disguised slur from a plain one', () => {
    expect(slurEvasion('you nigger')).toBe(false);
    expect(slurEvasion('you n1gger')).toBe(true);
    expect(slurEvasion('n i g g e r')).toBe(true);
    expect(slurEvasion('hello')).toBe(false);
  });
});

describe('attempted names in staff reports', () => {
  it('logs the attempted name with the held name apart on the save, the dry check and the draft save, and answers the player as before', async () => {
    const c = await guest('Held Name');
    const answers = [];
    answers.push(await c.rename('Fuck Synth').then((r) => [r.status, r.data]));
    answers.push(await c.rename('Shit Synth', true).then((r) => [r.status, r.data]));
    answers.push(await c.call('PUT', '/api/profile', { body: { name: 'Fuck Synth Two', draft: true } }).then((r) => [r.status, r.data]));
    for (const a of answers) expect(a).toEqual([400, { error: 'name_blocked' }]);
    expect(await offences(c.id, 'name_rejected')).toEqual([
      { rule: 'profanity', text: 'Fuck Synth', assigned: 'Held Name' }, { rule: 'profanity', text: 'Shit Synth', assigned: 'Held Name' }, { rule: 'profanity', text: 'Fuck Synth Two', assigned: 'Held Name' },
    ]);
  });

  it('keeps no assigned name for an account that has none yet, and never stores the generated fallback as the attempt', async () => {
    const c = await guest();
    await c.rename('Fuck Synth');
    expect(await offences(c.id, 'name_rejected')).toEqual([{ rule: 'profanity', text: 'Fuck Synth' }]);
    const fallback = (await c.call('GET', '/api/session')).data?.account?.name ?? null;
    expect(fallback).toBe(null);
  });

  it('stores the attempt clipped and cleaned', async () => {
    const c = await guest();
    await c.rename('Fuck\u200b  Synth');
    const [d] = await offences(c.id, 'name_rejected');
    expect(d.text).toBe('Fuck Synth');
  });

  it('shows the attempted and assigned names apart in the staff-only offences list', async () => {
    const c = await guest('Held Name');
    await c.rename('Adm\u0456n Synth');
    const r = await worker.fetch(new Request(ORIGIN + '/api/admin/offences?days=1', { headers: ADMIN }), env);
    const rows = (await r.json()).offences.filter((o) => o.account === c.id);
    expect(rows.map((o) => [o.kind, o.text, o.assigned])).toEqual(expect.arrayContaining([['name_rejected', 'Adm\u0456n Synth', 'Held Name'], ['name_evasion', 'Adm\u0456n Synth', 'Held Name']]));
  });
});

describe('name evasion offences', () => {
  it('records a disguised name as name_evasion and a plain one only as a refusal, on rename and dry check alike', async () => {
    const c = await guest('Ann');
    expect(await c.rename('i h4te h1ndus').then((r) => [r.status, r.data.error])).toEqual([400, 'name_blocked']);
    expect(await liftAutoBan(c.id)).toBe(true);
    expect(await c.rename('fuck', true).then((r) => [r.status, r.data.error])).toEqual([400, 'name_blocked']);
    expect(await offences(c.id, 'name_rejected')).toEqual([{ rule: 'hate', text: 'i h4te h1ndus', assigned: 'Ann' }, { rule: 'profanity', text: 'fuck', assigned: 'Ann' }]);
    expect(await offences(c.id, 'name_evasion')).toEqual([{ v: 1, why: 'normalised', rule: 'hate', where: 'name', text: 'i h4te h1ndus', assigned: 'Ann' }]);
    expect((await c.call('POST', '/api/session')).data.account.name).toBe('Ann');
  });

  it('refuses the first name of a new guest (the name step) and logs it', async () => {
    const c = await guest();
    expect((await c.rename('I Hate Hindus')).status).toBe(400);
    expect((await c.rename('Adm\u0456n', true)).data.error).toBe('name_blocked');
    expect((await offences(c.id, 'name_evasion')).map((d) => [d.rule, d.text])).toEqual([['staff', 'Adm\u0456n']]);
    expect((await c.call('POST', '/api/session')).data.account.name).toBe(null);
  });

  it('records retries once an account reaches 3 distinct refused names in the window, and not for repeats', async () => {
    const c = await guest('Bo');
    await c.rename('fuck');
    await c.rename('fuck');
    await c.rename('shit');
    expect(await offences(c.id, 'name_evasion')).toEqual([]);
    await c.rename('I Hate Jews');
    expect(await offences(c.id, 'name_evasion')).toEqual([{ v: 1, why: 'retries', rule: 'hate', where: 'name', text: 'I Hate Jews', assigned: 'Bo', n: 3, names: ['fuck', 'shit', 'I Hate Jews'] }]);
    await c.rename('I Hate Jews');
    expect(await offences(c.id, 'name_evasion')).toHaveLength(1);
    await env.DB.prepare("UPDATE anomalies SET at = at - ? WHERE account_id = ? AND kind = 'name_rejected'").bind(EVASION.window, c.id).run();
    await c.rename('crap');
    expect(await offences(c.id, 'name_evasion')).toHaveLength(1);
  });

  it('lets an admin account pick a staff name, and an account keep the name it has', async () => {
    const admin = await guest('Hal');
    await env.DB.prepare("UPDATE accounts SET role = 'admin' WHERE id = ?").bind(admin.id).run();
    expect((await admin.rename('Andrew')).status).toBe(200);
    expect(await admin.rename('I Hate Hindus').then((r) => r.data.error)).toBe('name_blocked');
    const old = await guest('Ivy');
    await env.DB.prepare("UPDATE accounts SET name = 'Andrew' WHERE id = ?").bind(old.id).run();
    expect((await old.rename('Andrew')).status).toBe(200);
    expect(await guest().then((c) => c.rename('Andrew')).then((r) => r.data.error)).toBe('name_blocked');
    expect(await offences(old.id, 'name_rejected')).toEqual([]);
  });

  it('never logs a good name or the stand-in Player', async () => {
    const c = await guest('Cy');
    await c.rename('Player');
    await c.rename('Dickson');
    expect(await env.DB.prepare('SELECT COUNT(*) AS n FROM anomalies WHERE account_id = ?').bind(c.id).first('n')).toBe(0);
  });
});

describe('chat evasion offences', () => {
  async function player(room, name) {
    const c = await guest(name);
    const res = await worker.fetch(new Request(ORIGIN + RT.path + '?room=' + room, { headers: { Upgrade: 'websocket', Cookie: SESSION_COOKIE + '=' + c.jar.token } }), env);
    const ws = res.webSocket;
    const p = { ws, c, text: [] };
    ws.accept();
    ws.addEventListener('message', (e) => { if (typeof e.data === 'string') p.text.push(JSON.parse(e.data)); });
    await until(() => p.text.find((m) => m[0] === 'w'));
    p.say = (text) => ws.send(JSON.stringify([0, ['e', 'chat', text]]));
    ws.send(JSON.stringify([0, ['h', 'id-' + name, name, { top: 'tee' }, [0, 0, 1, 0, 0, 0, 0, 0], 0, null]]));
    await until(() => runInDurableObject(region(room), (r) => [...r.conns.values()].some((o) => o.hello && o.account === c.id)));
    return p;
  }

  it('records a disguised slur in room chat once per minute with a count, and never a plain one', async () => {
    const a = await player('evasion-room', 'Dee');
    a.say('you nigger');
    await until(() => a.text.filter((m) => ['said', 'limit'].includes(m[1]?.[1])).length === 1);
    a.say('you n1gger');
    a.say('n i g g e r');
    await until(() => a.text.filter((m) => ['said', 'limit'].includes(m[1]?.[1])).length === 3);
    const got = await until(() => offences(a.c.id, 'chat_evasion').then((r) => r.length && r));
    expect(got).toEqual([{ v: 1, why: 'normalised', rule: 'slur', where: 'room', text: 'you n1gger', n: 1 }]);
    a.ws.close();
  });

  it('records a disguised slur in a direct message', async () => {
    const a = await guest('Eve'), b = await guest('Fay');
    const code = (await b.call('GET', '/api/friends')).data.code;
    expect((await a.call('POST', '/api/messages', { body: { to: code, body: 'k1ke' } })).status).toBe(403);
    expect(await liftAutoBan(a.id)).toBe(true);
    expect((await a.call('POST', '/api/messages', { body: { to: code, body: 'kike' } })).status).toBe(403);
    expect(await offences(a.id, 'chat_evasion')).toEqual([{ v: 1, why: 'normalised', rule: 'slur', where: 'dm', text: 'k1ke', n: 1 }]);
  });

  it('lists offences to an admin only', async () => {
    const c = await guest('Gus');
    await c.rename('f.u.c.k');
    const call = (headers) => worker.fetch(new Request(ORIGIN + '/api/admin/offences?days=1', { headers }), env);
    expect((await call({})).status).toBe(404);
    const { offences: list } = await (await call(ADMIN)).json();
    expect(list.find((o) => o.account === c.id)).toMatchObject({ kind: 'name_evasion', why: 'normalised', rule: 'profanity', name: 'Gus', text: 'f.u.c.k' });
  });
});
