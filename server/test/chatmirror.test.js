import { describe, it, expect, vi, afterEach } from 'vitest';
import { ChatMirror } from '../chatmirror.js';
import { Region } from '../region.js';
import { ZONES } from '../../src/activities/fishing/fishzones.js';
import { CHAT_KINDS, CLASSES as SHARED } from '../linestyle.js';
import { CLASSES } from '../alerts.js';
import { CHATMIRROR } from '../modconfig.js';
import { TIER_COLORS } from '../../src/activities/fishing/fishloot.js';

const HOOK = 'https://discord.test/chat';
const hex = (c) => parseInt(c.slice(1), 16);
afterEach(() => vi.restoreAllMocks());

/** A mirror on two webhooks and the bodies it posts. */
function mirror() {
  const sent = [];
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, init) => {
    sent.push(JSON.parse(init.body));
    return new Response(null, { status: 204 });
  });
  const m = new ChatMirror({ CHAT_WEBHOOK_URL: HOOK, ACTIVITY_LOG_WEBHOOK_URL: 'https://discord.test/activity' }, null, { clock: () => 1e6 });
  return { m, sent, flush: async () => { await m.system.flush(); await m.players.flush(); clearTimeout(m.system.timer); m.system.timer = null; } };
}

describe('chat mirror lines', () => {
  it('keeps dropped Global lines out of Discord and mirrors replacements rather than originals', async () => {
    const { m, sent, flush } = mirror();
    const r = { shared: { channel: 'world' }, chatLog: { add: vi.fn() }, chatMirror: m };
    const c = { account: 'a', name: 'Ann', code: 'ANN123' };
    for (const verdict of ['dropped:flood', 'dropped:muted', 'replaced']) {
      Region.prototype.logChat.call(r, c, 'global', 'original', verdict, 'replacement', Date.now());
    }
    await flush();
    expect(r.chatLog.add).toHaveBeenCalledTimes(3);
    expect(sent.map((body) => body.content)).toEqual(['[Global] **Ann** (ANN123): replacement']);
  });

  it('waits for the last tab and reconnect grace, then logs one departure without a roster shout', async () => {
    const { m, sent, flush } = mirror();
    const a = { account: 'a', tid: 1, name: 'Ann', code: 'ANN123', announced: 1 };
    const twin = { ...a, tid: 2 };
    const r = Object.assign(Object.create(Region.prototype), {
      room: 'world', shared: {}, conns: new Map([[2, twin]]), gone: new Map(), joins: [], chatMirror: m, send: vi.fn(), newsSoon: vi.fn(),
    });
    vi.useFakeTimers();
    try {
      r.queueRoster(a, false);
      expect(r.gone.size).toBe(0);
      r.conns.clear();
      r.queueRoster(twin, false);
      vi.advanceTimersByTime(29000);
      const back = { ...a, tid: 3, announced: 0 };
      r.queueRoster(back, true, true);
      vi.advanceTimersByTime(2000);
      expect(m.system.lines).toEqual([]);
      r.queueRoster(back, false);
      vi.advanceTimersByTime(30000);
      expect(m.system.lines).toHaveLength(1);
      expect(r.joins).toEqual([]);
      expect(r.send).not.toHaveBeenCalled();
      expect(r.newsSoon).not.toHaveBeenCalled();
      r.shared.cfg = { mirror: false };
      r.queueRoster(a, false);
      vi.advanceTimersByTime(30000);
      await flush();
      expect(sent).toHaveLength(1);
      expect(sent[0].embeds.map((e) => e.description)).toEqual(['← **1 left**: Ann']);
    } finally {
      vi.useRealTimers();
    }
  });

  it('mirrors only the landed Fabled telegraph while the game still receives all stages', async () => {
    const { m, sent, flush } = mirror();
    const c = { account: 'a', hello: true, name: 'Ann', code: 'ANN123' };
    const r = Object.assign(Object.create(Region.prototype), {
      room: 'world', shared: {}, conns: new Map([[1, c]]), chatMirror: m, send: vi.fn(),
    });
    for (const st of ['on', 'lost', 'won']) r.announce({ kind: 'fabled', account: 'a', id: 'caddy', zone: Object.keys(ZONES)[0], st });
    await flush();
    expect(r.send).toHaveBeenCalledTimes(3);
    expect(sent[0].embeds.map((e) => e.description)).toEqual(['★ **Ann (ANN123)** caught **Cadborosaurus** · Fabled']);
  });

  it('share one style table with the logs channel', () => {
    expect(CLASSES).toBe(SHARED);
    expect(CHAT_KINDS.player.color).toBeNull();
    expect(new Set([CHAT_KINDS.join.mark, CHAT_KINDS.leave.mark, CHAT_KINDS.notable.mark]).size).toBe(3);
  });

  it.each(['local', 'room', 'party', 'dm', 'whisper', 'unknown'])('drops %s regardless of room', (scope) => {
    const { m } = mirror();
    for (const room of ['world', 'nest', undefined]) m.chat({ name: 'Ann' }, scope, room, 'private');
    expect([...m.players.lines, ...m.system.lines]).toEqual([]);
  });

  it('writes a player line as plain bold-name text, masked, and never a direct message', async () => {
    const { m, sent, flush } = mirror();
    m.chat({ name: 'Ann', code: 'ANN123' }, 'global', 'world', 'what the fuck');
    m.chat({ name: 'Ann', code: 'ANN123' }, 'dm', 'world', 'secret direct message');
    m.chat({ name: 'Ann', code: 'ANN123' }, 'whisper', 'world', 'secret whisper');
    await flush();
    expect(sent).toHaveLength(1);
    expect(sent[0].content).toBe('[Global] **Ann** (ANN123): what the f\\*\\*\\*');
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

  it('mirrors only Legendary and higher or shiny, never weight alone', async () => {
    const { m, sent, flush } = mirror();
    m.caught('world', { id: 'lingcod', name: 'Elias', code: 'XGEARS4', kg: 3 });
    m.caught('world', { id: 'bluefin', name: 'migs p', code: 'RK496Z5', kg: 277.7 });
    m.caught('tower', { id: 'caddy', name: 'Ann', code: 'ANN123', kg: 1500, shiny: true });
    m.caught('world', { id: 'chinook', name: 'Bo', code: 'BO4567', kg: 21.9 });
    m.caught('world', { id: 'chinook', name: 'Bo', code: 'BO4567', kg: 4, shiny: true });
    m.caught('world', { id: 'not-a-fish', name: 'Bo', code: 'BO4567', kg: 1 });
    await flush();
    expect(sent[0].embeds).toEqual([
      { color: hex(TIER_COLORS[4]), description: '★ **migs p (RK496Z5)** caught **Pacific bluefin tuna · 277.7 kg** · Legendary' },
      { color: hex(TIER_COLORS[5]), description: '★ **Ann (ANN123)** caught **shiny Cadborosaurus · 1500 kg** · Fabled · tower' },
      { color: CHAT_KINDS.notable.color, description: '★ **Bo (BO4567)** caught **shiny Chinook salmon · 4 kg** · Epic' },
    ]);
  });

  it('keeps a message within the embed limits and sends the rest next', async () => {
    const { m, sent, flush } = mirror();
    for (let i = 0; i < CHATMIRROR.embeds + 3; i++) m.caught('world', { id: 'bluefin', name: 'Elias', code: 'XGEARS4', kg: 3 });
    m.chat({ name: 'Ann', code: 'ANN123' }, 'global', 'world', 'hi');
    await flush();
    await flush();
    expect(sent.map((b) => (b.embeds || []).length)).toEqual([CHATMIRROR.embeds, 0, 3]);
    expect(sent[1].content).toBe('[Global] **Ann** (ANN123): hi');
  });
});
