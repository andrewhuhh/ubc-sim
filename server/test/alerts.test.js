import { env } from 'cloudflare:test';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { logLine } from './helpers.js';
import { CLASSES, payload, flagAlert, flushAlerts, printAlert, autobanAlert, staffAlert, capAlert, printQueueAlert, auditAlert, printReportAlert, saleAlert, adminAlert, staffChatAlert } from '../alerts.js';
import { flagText } from '../flagtext.js';
import { ALERTS } from '../modconfig.js';

const HOOK = 'https://discord.test/logs';
const hooks = { ...env, LOGS_WEBHOOK_URL: HOOK };
let n = 0;

afterEach(() => vi.restoreAllMocks());

const hooked = () => {
  const sent = [];
  const real = globalThis.fetch;
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, init) => {
    if (String(url) !== HOOK) return real(url, init);
    sent.push(JSON.parse(init.body));
    return new Response(null, { status: 204 });
  });
  return sent;
};
/** An account row with a name and friend code. */
async function acct(name) {
  const id = crypto.randomUUID(), code = 'AL' + String(++n).padStart(5, '0');
  await env.DB.prepare('INSERT INTO accounts (id, name, code, created_at, updated_at) VALUES (?, ?, ?, 0, 0)').bind(id, name, code).run();
  return { id, name, code };
}
const color = (b) => b.embeds[0].color;
const mark = (b) => [...b.content][0];

describe('line classes', () => {
  it('links read-only staff views without account IDs, mentions or unsafe text', async () => {
    const sent = hooked(), a = await acct('Seller'), b = await acct('Buyer'), id = '0123456789abcdef';
    await autobanAlert(hooks, a, { action: 'review', id: 29, ms: 86400e3 });
    await printReportAlert(hooks, a.id, 'spam', id);
    await saleAlert(hooks, { id, c: 100000, ref: 20000 }, a, b, 'Tyee salmon', 'same IP');
    await auditAlert(hooks, { label: 'Mod' }, 'market_reverse', a.id, { id, buyer: b, item: 'Tyee salmon', why: 'scam', rule: 'refund', moved: 'back', c: 100000, refund: 100000, clawed: 50000, short: 50000 });
    await staffChatAlert(hooks, { ...a, role: 'mod' }, '@everyone https://example.org', 'party');
    await adminAlert(hooks, 'key', 'Feedback marked', { id: 39, items: 1, status: 'fixed' });
    expect(sent.slice(0, 4).map((p) => p.embeds[0].url)).toEqual(['auto&focus=29', 'prints&focus=' + id, 'market&focus=' + id, 'market&focus=' + id].map((q) => ALERTS.origin + '/?mod=' + q));
    expect(sent.map(color)).toEqual(['needs', 'needs', 'flag', 'staff', 'automod', 'staff'].map((k) => CLASSES[k].color));
    expect(sent[2].embeds[0].description).toContain('Shared network alone does not establish abuse');
    expect(sent[3].embeds[0].description).toContain('short $500.00');
    expect(sent[5].embeds[0].description).toContain('Feedback #39');
    for (const p of sent) expect(p.allowed_mentions).toEqual({ parse: [] });
    for (const secret of [a.id, b.id, '@everyone', 'https://example.org']) expect(JSON.stringify(sent)).not.toContain(secret);
  });

  it('give each class its own colour and mark, in one table', () => {
    expect(Object.keys(CLASSES).sort()).toEqual(['automod', 'flag', 'needs', 'staff']);
    expect(new Set(Object.values(CLASSES).map((c) => c.color)).size).toBe(4);
    expect(new Set(Object.values(CLASSES).map((c) => c.mark)).size).toBe(4);
    expect(CLASSES.needs.mark).toBe('⚠');
    for (const [cls, c] of Object.entries(CLASSES)) {
      const b = payload(cls, '**What** Who (ABC123)', ['one', '', 'two']);
      expect(b.content).toBe(c.mark + ' **What** Who (ABC123)');
      expect(b.embeds).toEqual([{ color: c.color, description: 'one · two' }]);
      expect(b.allowed_mentions).toEqual({ parse: [] });
      expect(payload(cls, '**What**').embeds).toEqual([{ color: c.color, description: '\u200b' }]);
    }
  });

  it('sends each alert in its class: needs action amber, staff blue, automod red, flags grey', async () => {
    const sent = hooked();
    const a = await acct('Class Kid'), mod = { id: 'm', label: 'Some Mod (MOD123, mod)' };
    await autobanAlert(hooks, a, { action: 'review', ms: 864e5, score: 9 });
    await capAlert(hooks, mod, 30);
    await printQueueAlert(hooks, 2, Date.now() - 30 * 3600e3);
    await staffAlert(hooks, a, mod, { action: 'ban', ms: 864e5, reason: 'spam' });
    await auditAlert(hooks, { label: 'Some Mod' }, 'kick', a.id, {});
    await autobanAlert(hooks, a, { action: 'mute', ms: 600e3, score: 4 });
    await autobanAlert(hooks, a, { action: 'ban', ms: 864e5, score: 12 });
    await flagAlert(hooks, a.id, 'name_evasion', { v: 1, why: 'normalised', rule: 'profanity', where: 'name', text: 'f.u.c.k' });
    await flagAlert(hooks, a.id, 'econ', [{ t: 'hook', err: 'early' }], Date.now() + ALERTS.flagGapMs + 1);
    const want = ['needs', 'needs', 'needs', 'staff', 'staff', 'automod', 'automod', 'automod', 'flag'];
    expect(sent.map((b) => [mark(b), color(b)])).toEqual(want.map((c) => [CLASSES[c].mark, CLASSES[c].color]));
    expect(logLine(sent[0])).toBe('**Autoban review** Class Kid (' + a.code + ') · repeat ban, 1 d · confirm or reverse in the Mod app');
    expect(logLine(sent[7])).toBe('**Flag · disguised a blocked name** Class Kid (' + a.code + ') · profanity · tried "f\\*\\*\\*\\*\\*\\*"');
  });

  it('links report resolve and dismiss lines to the Reports tab, other staff lines to nothing', async () => {
    const sent = hooked();
    const a = await acct('Link Kid');
    await auditAlert(hooks, { label: 'Some Mod' }, 'resolve', a.id, { reports: 2 });
    await auditAlert(hooks, { label: 'Some Mod' }, 'dismiss', a.id, { reports: 1 });
    await auditAlert(hooks, { label: 'Some Mod' }, 'kick', a.id, {});
    expect(sent[0].embeds[0]).toMatchObject({ title: 'Open Reports', url: 'https://ubcsim.ca/?mod=reports' });
    expect(sent[1].embeds[0].url).toBe('https://ubcsim.ca/?mod=reports');
    expect(sent[2].embeds[0].url).toBeUndefined();
  });

  it('links a print for review to its review page, with no token, and shows the art', async () => {
    const sent = hooked();
    const seller = await acct('Print Seller');
    await printAlert(hooks, { id: '0123456789abcdef', seller_id: seller.id, item_id: 'poster-1', c: 500 }, 'https://ubcsim.ca');
    expect(sent).toHaveLength(1);
    const [b] = sent;
    expect(b.content).toBe('⚠ **Print for review** Print Seller (' + seller.code + ')');
    expect(b.embeds[0]).toEqual({ color: CLASSES.needs.color, title: 'Review print', url: 'https://ubcsim.ca/mod/print/0123456789abcdef', image: { url: 'https://ubcsim.ca/api/posters/poster-1' }, description: '$5.00' });
    expect(JSON.stringify(b)).not.toMatch(/token|session|key=/i);
  });
});

/** Detail shapes as server/econ.js, region.js, courier.js, save.js and offences.js write them (from prod anomaly rows, no ids). */
const SHAPES = [
  ['econ', [{ t: 'cast', err: 'too_fast', p: [-1594.7, -81.9], zone: 'wreck', boat: 1, fix: { x: -1594.7, z: -81.9, mode: 'drive', age: 329 } }], 'cast too fast', ['Wreck Beach, on a boat, driving']],
  ['econ', [{ t: 'earn', src: 'dabao', want: 12395, got: 6102 }], 'earn over cap', ['dabao', 'asked $123.95, paid $61.02']],
  ['econ', [{ t: 'earn', src: 'cairn', want: 500, got: 76 }], 'earn over cap', ['cairn', 'asked $5.00, paid $0.76']],
  ['econ', [{ t: 'hook', err: 'early' }], 'hook too early', []],
  ['econ', [{ t: 'hook', err: 'late' }], 'hook too late', []],
  ['econ', [{ t: 'land', err: 'too_fast' }], 'land too fast', []],
  ['econ', [{ t: 'reelin', err: 'too_fast' }], 'reel in too fast', []],
  ['econ', [{ t: 'stash', err: 'bad_item' }], "stash with an item they don't have", []],
  ['econ', [{ t: 'land', err: 'no_line' }, { t: 'cast', err: 'too_fast', p: [-1305.4, -133.9], zone: 'wreck', boat: 0, fix: { x: -1305.4, z: -133.9, mode: 'idle', age: 60 } }],
    'cast too fast', ['Wreck Beach, from shore, standing', 'also land with no line out']],
  ['econ', [{ t: 'cast', err: 'too_fast', p: [-1980.5, -653.8], zone: 'tower', boat: 1, fix: { x: -1940.5, z: -653.8, mode: 'drive', age: 223 } }],
    'cast too fast', ['Tower Beach, on a boat, driving', 'thrown 40 m from where the server last saw them']],
  ['econ', [1, 2, 3, 4].flatMap(() => [{ t: 'cast', err: 'bad_spot' }, { t: 'hook', err: 'no_line' }, { t: 'land', err: 'no_line' }]),
    'cast from a bad spot', ['×4 in one batch', 'also hook with no line out ×4, land with no line out ×4']],
  ['econ', [{ t: 'cast', err: 'too_fast' }, { t: 'reelin', err: 'no_line' }, { t: 'cast', err: 'too_fast' }, { t: 'reelin', err: 'no_line' }], 'cast too fast', ['×2 in one batch', 'also reel in with no line out ×2']],
  ['econ', [{ t: 'slots', src: 'table', big: 1500000 }], 'big table win', ['slots', '$15,000.00']],
  ['econ', [{ t: 'blackjack', src: 'table', clipped: true, want: 90000, got: 40000 }], 'table payout clipped', ['blackjack', 'won $900.00, paid $400.00']],
  ['econ', [{ t: 'sell', src: 'fishbuyer', err: 'weird_code' }], 'sell refused: weird code', ['fishbuyer']],
  ['rt_teleport', { h: 183, v: 2, mode: 'air', top: 60, n: 1 }, 'teleported', ['in the air', '183 m in one update', 'top 60 m/s']],
  ['rt_speed', { h: 3, v: 0, mode: 'air', top: 60, n: 1 }, 'moving too fast', ['in the air', '3 m in one update', 'top 60 m/s']],
  ['rt_jumps', { h: 40, v: 12, mode: 'walk', top: 6, n: 4 }, 'too many jumps', ['walking', '40 m in one update, 12 m up or down', 'top 6 m/s', '4 moves refused']],
  ['owned_put', { keys: ['fishbook'] }, 'save tried to write server-owned data', ['fishbook']],
  ['courier', { job: 'j1', dist: 1200, ms: 30000 }, 'courier delivery too fast', ['1.2 km in 30 s', '144 km/h']],
  ['name_rejected', { rule: 'profanity', text: 'Breezy Finch' }, 'name refused', ['profanity']],
  ['name_evasion', { v: 1, why: 'retries', rule: 'slur', where: 'name', text: 'abc', n: 7, names: ['a', 'b'] }, 'kept retrying refused names', ['slur', '7 tries']],
  ['chat_evasion', { v: 1, why: 'normalised', rule: 'slur', where: 'global', text: 'secret chat words', n: 3 }, 'disguised a blocked word in chat', ['slur', 'in global', '3 times']],
];

describe('flag sentences', () => {
  it('splits the attempted name from the assigned one', () => {
    expect(flagText('name_rejected', { rule: 'hate', text: 'Synth', assigned: 'Player-9' }).names).toEqual([['tried', 'Synth', 'hate'], ['assigned', 'Player-9']]);
    expect(flagText('name_rejected', { rule: 'hate', text: 'Synth' }).names).toEqual([['tried', 'Synth', 'hate']]);
  });

  it.each(SHAPES)('%s %j reads as a sentence', (kind, detail, what, parts) => {
    const f = flagText(kind, detail);
    expect(f).toMatchObject({ what, parts });
    expect([f.what, ...f.parts].join(' · ')).not.toMatch(/[{}[\]]|"t":|secret chat/);
  });

  it('returns null for shapes it does not know', () => {
    for (const [kind, d] of [['econ', { t: 'cast', err: 'too_fast' }], ['econ', []], ['econ', [{ nope: 1 }]], ['rt_speed', { mode: 'air' }], ['owned_put', {}], ['far_coast', { x: 1 }], ['courier', { ms: 0, dist: 3 }], ['nope', {}]]) {
      expect(flagText(kind, d), kind + ' ' + JSON.stringify(d)).toBeNull();
    }
  });

  it('sends the sentence with who and where, and falls back to the detail as text, clipped, for an unknown shape', async () => {
    const sent = hooked();
    const a = await acct('0'), now = Date.now() + 1e8;
    await flagAlert(hooks, a.id, 'econ', [{ t: 'cast', err: 'too_fast', p: [-1594.7, -81.9], zone: 'wreck', boat: 1, fix: { x: -1594.7, z: -81.9, mode: 'drive', age: 329 } }], now);
    await flagAlert(hooks, a.id, 'econ', [{ t: 'earn', src: 'dabao', want: 12395, got: 6102 }], now + ALERTS.flagGapMs);
    await flagAlert(hooks, a.id, 'far_coast', { what: 'x'.repeat(500), ip: '203.0.113.9' }, now + 2 * ALERTS.flagGapMs);
    expect(sent.map(logLine)).toEqual([
      '**Flag · cast too fast** 0 (' + a.code + ') · Wreck Beach, on a boat, driving',
      '**Flag · earn over cap** 0 (' + a.code + ') · dabao · asked $123.95, paid $61.02',
      '**Flag · far\\_coast** 0 (' + a.code + ') · what ' + 'x'.repeat(ALERTS.detailMax - 6) + '…',
    ]);
    expect(JSON.stringify(sent)).not.toContain('203.0.113.9');
  });
});

describe('repeats', () => {
  it('summarizes suppressed first hits once, eight keys per run, without burying an evasion in grey flags', async () => {
    const sent = hooked(), a = await acct('Burst'), now = Date.now() + 1.5e8;
    await flagAlert(hooks, a.id, 'name_rejected', { rule: 'hate' }, now);
    for (let i = 0; i < 3; i++) await flagAlert(hooks, a.id, 'name_evasion', { rule: 'hate', why: 'disguise', text: 'NeverShow' }, now + 100);
    for (let i = 0; i < 8; i++) await flagAlert(hooks, (await acct('Runner ' + i)).id, 'rt_speed', { h: 40 }, now + 200 + i);
    expect(sent).toHaveLength(1);
    expect(await flushAlerts(hooks, now + 60000)).toBe(8);
    expect(sent.map(color)).toEqual([CLASSES.flag.color, CLASSES.automod.color, CLASSES.flag.color]);
    expect(sent[1].embeds[0].description).toContain('×3** disguised a blocked name · Burst');
    expect(await flushAlerts(hooks, now + 120000)).toBe(1);
    expect(await flushAlerts(hooks, now + 180000)).toBe(0);
    expect(sent).toHaveLength(4);
    expect(JSON.stringify(sent)).not.toContain('NeverShow');
  });

  it('send the first at once and one "×N in 10 min" line when the window closes; another err is its own line', async () => {
    const sent = hooked();
    const a = await acct('Repeat Rita'), now = Date.now() + 2e8;
    const cast = [{ t: 'cast', err: 'too_fast', zone: 'wreck', boat: 1, p: [0, 0], fix: { x: 0, z: 0, mode: 'drive', age: 1 } }];
    for (let i = 0; i < 7; i++) await flagAlert(hooks, a.id, 'econ', cast, now + i * 1000);
    expect(sent).toHaveLength(1);
    await flagAlert(hooks, a.id, 'econ', [{ t: 'hook', err: 'early' }], now + 7000 + ALERTS.flagGapMs);
    expect(sent.map(logLine)).toEqual(['**Flag · cast too fast** Repeat Rita (' + a.code + ') · Wreck Beach, on a boat, driving', '**Flag · hook too early** Repeat Rita (' + a.code + ')']);
    await flushAlerts(hooks, now + ALERTS.flagMs - 1);
    expect(sent).toHaveLength(2);
    await flushAlerts(hooks, now + ALERTS.flagMs + 8000 + ALERTS.flagGapMs);
    expect(sent).toHaveLength(3);
    expect(logLine(sent[2])).toBe('**Flag · cast too fast** Repeat Rita (' + a.code + ') · 7 total in 10 min (including the first)');
    expect(color(sent[2])).toBe(CLASSES.flag.color);
    await flushAlerts(hooks, now + 2 * ALERTS.flagMs + 9000);
    expect(sent).toHaveLength(3);
    await flagAlert(hooks, a.id, 'econ', cast, now + 3 * ALERTS.flagMs);
    expect(sent).toHaveLength(4);
    expect(logLine(sent[3])).toMatch(/^\*\*Flag · cast too fast\*\* Repeat Rita \(\w+\) · Wreck Beach/);
  });

  it('never collapse a needs-action line', async () => {
    const sent = hooked();
    const seller = await acct('Twice Seller'), a = await acct('Twice Reviewed');
    for (let i = 0; i < 3; i++) await printAlert(hooks, { id: '00000000000000a' + i, seller_id: seller.id, item_id: 'p' + i, c: 500 }, 'https://ubcsim.ca');
    for (let i = 0; i < 2; i++) await autobanAlert(hooks, a, { action: 'review', ms: 864e5, score: 9 });
    expect(sent.map(mark)).toEqual(Array(5).fill('⚠'));
    expect(sent.slice(0, 3).map((b) => b.embeds[0].url)).toEqual(['0', '1', '2'].map((i) => 'https://ubcsim.ca/mod/print/00000000000000a' + i));
  });
});

describe('refused names in the logs channel', () => {
  it('shows the attempted name and the assigned one apart, escaped, with slur and hate names cut to their first letter', async () => {
    const sent = hooked();
    const a = await acct('Player-123');
    let now = Date.now() + 1e9;
    for (const [rule, text, line] of [
      ['profanity', '@everyone *Fuck* [x](y)', 'tried "@\u200beveryone \\*\\*\\*\\*\\*\\* \\[x\\]\\(y\\)"'],
      ['slur', 'Synthslur One', 'tried "S***"'],
      ['hate', 'I Hate Synth', 'tried "I***"'],
      ['staff', 'Adm\u0456n Synth', 'tried "Adm\u0456n Synth"'],
    ]) {
      await flagAlert(hooks, a.id, 'name_rejected', { rule, text, assigned: 'Player-123' }, (now += ALERTS.flagGapMs + 1));
      const b = sent.at(-1);
      expect(b.embeds[0].description).toContain(line);
      expect(b.embeds[0].description).toContain('assigned "Player-123"');
      expect(b.allowed_mentions).toEqual({ parse: [] });
      expect(JSON.stringify(b)).not.toMatch(/Synthslur|Hate Synth|@everyone/);
    }
  });
});
