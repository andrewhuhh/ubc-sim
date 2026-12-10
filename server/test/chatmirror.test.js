import { describe, it, expect, vi, afterEach } from 'vitest';
import { ChatMirror, scopeTag, notable } from '../chatmirror.js';
import { CHAT_KINDS, CLASSES as SHARED } from '../linestyle.js';
import { CLASSES } from '../alerts.js';
import { CHATMIRROR } from '../modconfig.js';
import { TIER_COLORS, SIZE_ROLL } from '../../src/activities/fishing/fishloot.js';

const HOOK = 'https://discord.test/chat';
const hex = (c) => parseInt(c.slice(1), 16);
afterEach(() => vi.restoreAllMocks());

/** A mirror on one webhook and the bodies it posts. */
function mirror() {
  const sent = [];
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, init) => {
    sent.push(JSON.parse(init.body));
    return new Response(null, { status: 204 });
  });
  const m = new ChatMirror({ CHAT_WEBHOOK_URL: HOOK }, null, { clock: () => 1e6 });
  return { m, sent, flush: async () => { await m.system.flush(); clearTimeout(m.system.timer); m.system.timer = null; } };
}

describe('chat mirror lines', () => {
  it('share one style table with the logs channel', () => {
    expect(CLASSES).toBe(SHARED);
    expect(CHAT_KINDS.player.color).toBeNull();
    expect(new Set([CHAT_KINDS.join.mark, CHAT_KINDS.catch.mark, CHAT_KINDS.notable.mark]).size).toBe(3);
  });

  it.each([
    ['global', 'world', ''], ['global', 'nest', ''], ['global', undefined, ''],
    ['local', 'world', ' · nearby'], ['local', undefined, ' · nearby'], ['local', 'nest', ' · nest'], ['local', 'room#hub', ' · room\\#hub'],
    ['party', 'world', ' · party'], ['party', 'nest', ' · party'],
  ])('tags a %s line in %s with %j', (scope, room, tag) => expect(scopeTag(scope, room)).toBe(tag));

  it('writes a player line as plain bold-name text, masked, and never a direct message', async () => {
    const { m, sent, flush } = mirror();
    m.chat({ name: 'Ann', code: 'ANN123' }, 'global', 'world', 'what the fuck');
    m.chat({ name: 'Ann', code: 'ANN123' }, 'dm', 'world', 'secret direct message');
    m.chat({ name: 'Ann', code: 'ANN123' }, 'whisper', 'world', 'secret whisper');
    await flush();
    expect(sent).toHaveLength(1);
    expect(sent[0].content).toBe('**Ann** (ANN123): what the f\\*\\*\\*');
    expect(sent[0].embeds).toBeUndefined();
    expect(sent[0].flags).toBe(4);
    expect(JSON.stringify(sent)).not.toMatch(/secret/);
  });

  it('collapses the joins of one message into one line per room, with a count and the codes in the footer', async () => {
    const { m, sent, flush } = mirror();
    m.joined('world', [['Jack', 'PDSHAUG'], ['migs p', 'RK496Z5']]);
    m.joined('nest', [['Elias', 'XGEARS4']]);
    m.joined('world', Array.from({ length: 9 }, (_, i) => ['P' + i, 'CODE' + i]));
    m.joined(null, [['okim', 'MXWM7SC'], ['Jack', 'PDSHAUG']]);
    await flush();
    expect(sent).toHaveLength(1);
    expect(sent[0].content).toBeUndefined();
    expect(sent[0].flags).toBeUndefined();
    const [world, nest] = sent[0].embeds;
    expect(sent[0].embeds).toHaveLength(2);
    expect(world.color).toBe(CHAT_KINDS.join.color);
    expect(world.description).toBe('→ **12 joined**: Jack, migs p, P0, P1, P2, P3, P4, P5, +4');
    expect(world.footer.text).toBe(['Jack PDSHAUG', 'migs p RK496Z5', ...Array.from({ length: 9 }, (_, i) => 'P' + i + ' CODE' + i), 'okim MXWM7SC'].join(' · '));
    expect(nest).toEqual({ color: CHAT_KINDS.join.color, description: '→ **1 joined** · nest: Elias', footer: { text: 'Elias XGEARS4' } });
  });

  it('marks a catch notable at Legendary, Fabled or the top weight percentile, and leaves the rest grey', async () => {
    const top = 4 + 18 * CHATMIRROR.top ** SIZE_ROLL;
    expect(notable('chinook', Math.floor(top * 10) / 10)).toBeNull();
    expect(notable('chinook', Math.ceil(top * 10) / 10)).toBe('top 1% weight');
    expect(notable('chinook', 22)).toBe('top 1% weight');
    expect(notable('chinook')).toBeNull();
    expect(notable('bluefin', 141)).toBe('Legendary');
    expect(notable('caddy', 1300)).toBe('Fabled');
    expect(notable('nope', 99)).toBeNull();
    const { m, sent, flush } = mirror();
    m.caught('world', { id: 'lingcod', name: 'Elias', code: 'XGEARS4', kg: 3 });
    m.caught('world', { id: 'bluefin', name: 'migs p', code: 'RK496Z5', kg: 277.7 });
    m.caught('tower', { id: 'caddy', name: 'Ann', code: 'ANN123', kg: 1500, shiny: true });
    m.caught('world', { id: 'chinook', name: 'Bo', code: 'BO4567', kg: 21.9 });
    m.caught('world', { id: 'not-a-fish', name: 'Bo', code: 'BO4567', kg: 1 });
    await flush();
    expect(sent[0].embeds).toEqual([
      { color: CHAT_KINDS.catch.color, description: '🎣 Elias (XGEARS4) caught Lingcod · 3 kg' },
      { color: hex(TIER_COLORS[4]), description: '★ **migs p (RK496Z5)** caught **Pacific bluefin tuna · 277.7 kg** · Legendary' },
      { color: hex(TIER_COLORS[5]), description: '★ **Ann (ANN123)** caught **shiny Cadborosaurus · 1500 kg** · Fabled · tower' },
      { color: CHAT_KINDS.notable.color, description: '★ **Bo (BO4567)** caught **Chinook salmon · 21.9 kg** · top 1% weight' },
    ]);
  });

  it('keeps a message within the embed limits and sends the rest next', async () => {
    const { m, sent, flush } = mirror();
    for (let i = 0; i < CHATMIRROR.embeds + 3; i++) m.caught('world', { id: 'lingcod', name: 'Elias', code: 'XGEARS4', kg: 3 });
    m.chat({ name: 'Ann', code: 'ANN123' }, 'global', 'world', 'hi');
    await flush();
    await flush();
    expect(sent.map((b) => (b.embeds || []).length)).toEqual([CHATMIRROR.embeds, 3]);
    expect(sent[1].content).toBe('**Ann** (ANN123): hi');
  });
});
