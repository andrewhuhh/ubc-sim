import { describe, it, expect } from 'vitest';
import worker from '../index.js';
import { env } from 'cloudflare:test';
import { client } from './helpers.js';
import { SESSION_COOKIE, RACE } from '../../src/net/protocol.js';
import { COURSES } from '../../src/activities/races/coursedata.js';
import { course } from '../../src/activities/races/racerules.js';
import { gridSlots, startLine, onSlot, GRID, HOLD } from '../../src/activities/races/grid.js';
import { RaceMode, LOCKED } from '../../src/activities/races/racemode.js';

const ORIGIN = 'https://ubcsim.test';
const until = async (fn, ms = 4000) => {
  for (let waited = 0; ; waited += 10) {
    const v = await fn();
    if (v) return v;
    if (waited >= ms) throw new Error('timed out');
    await new Promise((r) => setTimeout(r, 10));
  }
};

/** A signed-in racer on route's lobby in room: its socket and every message it got. */
async function racer(room, route, pid) {
  const c = client(ORIGIN);
  await c.call('POST', '/api/session');
  const res = await worker.fetch(new Request(ORIGIN + RACE.path + '?room=' + room + '&route=' + route + '&pid=' + pid, { headers: { Upgrade: 'websocket', Cookie: SESSION_COOKIE + '=' + c.jar.token } }), env);
  expect(res.status).toBe(101);
  const ws = res.webSocket, msgs = [];
  ws.accept();
  ws.addEventListener('message', (e) => msgs.push(JSON.parse(e.data)));
  const send = (m) => ws.send(JSON.stringify(m));
  const me = (await until(() => msgs.find((m) => m[0] === 'hi')))[3];
  return { ws, msgs, send, me, go: () => until(() => msgs.find((m) => m[0] === 'go')) };
}

/** Opens a lobby on route with n racers, readies them all and waits for every go. */
async function start(route, n) {
  const room = 'grid-' + crypto.randomUUID().slice(0, 8);
  const list = [];
  for (let i = 0; i < n; i++) list.push(await racer(room, route, 'p' + i));
  const lobby = await until(() => list[0].msgs.findLast((m) => m[0] === 'lobby' && m[1].members.length === n));
  for (const r of list) r.send(['ready', true]);
  const gos = await Promise.all(list.map((r) => r.go()));
  return { list, gos, order: lobby[1].members.map((m) => m[0]) };
}

const dot = (a, L) => (a[0] - L.x) * Math.sin(L.heading) + (a[1] - L.z) * Math.cos(L.heading);

describe('race starting grid', () => {
  it('lays 1, 2, 6 and 12+ entrants in rows behind the start line, facing the first checkpoint, without overlap', () => {
    for (const def of COURSES.filter((c) => GRID[c.kind])) {
      const G = GRID[def.kind], L = startLine(def);
      for (const n of [1, 2, 6, 12, 13]) {
        const s = gridSlots(def.id, n);
        expect(s).toHaveLength(n);
        expect(new Set(s.map((p) => p.join())).size).toBe(n);
        for (const p of s) {
          expect(p[2]).toBeCloseTo(L.heading, 2);
          expect(dot(p, L)).toBeLessThanOrEqual(-G.lead + 0.1);
        }
        for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) expect(Math.hypot(s[i][0] - s[j][0], s[i][1] - s[j][1])).toBeGreaterThanOrEqual(Math.min(G.across, G.back) - 0.15);
        expect(new Set(s.map((p) => Math.round(dot(p, L)))).size).toBe(Math.ceil(n / G.row));
      }
    }
  });

  it('keeps one slot centred on the line and a short row centred too', () => {
    const def = COURSES.find((c) => c.id === 'stairs'), L = startLine(def), [one] = gridSlots('stairs', 1);
    expect(Math.hypot(one[0] - L.x, one[1] - L.z)).toBeCloseTo(GRID.foot.lead, 1);
    const six = gridSlots('stairs', 6), back = six.slice(4), mid = [(back[0][0] + back[1][0]) / 2, (back[0][1] + back[1][1]) / 2];
    expect(Math.abs((mid[0] - L.x) * Math.cos(L.heading) - (mid[1] - L.z) * Math.sin(L.heading))).toBeLessThan(0.15);
  });

  it('declares each race mode: the parkour lines in Fun mode, everything else in Standard', () => {
    for (const def of COURSES) expect(course(def.id).fun).toBe(def.kind === 'parkour');
    expect(gridSlots('stormwall', 4)).toEqual([]);
    expect(onSlot([0, 0, 0], HOLD - 0.1, 0)).toBe(true);
    expect(onSlot([0, 0, 0], HOLD + 0.1, 0)).toBe(false);
  });
});

describe('race go', () => {
  it('tells every entrant the mode and a distinct server-assigned slot in lobby order', async () => {
    for (const [route, n] of [['stairs', 1], ['stairs', 2], ['skyline', 6]]) {
      const { list, gos, order } = await start(route, n);
      const want = gridSlots(route, n);
      for (const g of gos) {
        expect(g[1].fun).toBe(course(route).fun);
        expect(g[1].racers.map((r) => r[0])).toEqual(order);
        expect([...order].sort()).toEqual(list.map((r) => r.me).sort());
        expect(g[1].racers.map((r) => r[3])).toEqual(want);
      }
      for (const r of list) r.ws.close(1000);
    }
  });

  it('ignores positions away from the slot until the go', async () => {
    const { list: [a, b], gos } = await start('stairs', 2);
    const [x, z, h] = gos[0][1].racers.find((r) => r[0] === a.me)[3];
    expect(Date.now()).toBeLessThan(gos[0][1].at);
    a.send(['p', x + HOLD + 2, 10, z, h, Date.now(), 0]);
    a.send(['p', x + 0.5, 10, z, h, Date.now() + 1, 0]);
    const seen = () => b.msgs.filter((m) => m[0] === 'p' && m[1] === a.me);
    await until(() => seen().length === 1);
    await new Promise((r) => setTimeout(r, 100));
    expect(seen().map((m) => m[2])).toEqual([Math.round((x + 0.5) * 10) / 10]);
    for (const r of [a, b]) r.ws.close(1000);
  });

  it('ignores positions sent in the other mode', async () => {
    const { list: [a, b], gos } = await start('skyline', 2);
    const [x, z, h] = gos[0][1].racers.find((r) => r[0] === a.me)[3];
    await until(() => Date.now() > gos[0][1].at + 20);
    const seen = () => b.msgs.filter((m) => m[0] === 'p' && m[1] === a.me);
    a.send(['p', x + 0.5, 150, z, h, Date.now(), 0]);
    await new Promise((r) => setTimeout(r, 150));
    expect(seen()).toHaveLength(0);
    a.send(['p', x + 0.5, 150, z, h, Date.now(), 1]);
    await until(() => seen().length === 1);
    for (const r of [a, b]) r.ws.close(1000);
  });
});

describe('course versions', () => {
  it('starts a fresh Skyline board for its re-measured roofs and keeps the Point Grey Traverse board', () => {
    expect(course('skyline').version).not.toBe('13d84l2');
    expect(course('traverse').version).toBe('187er4x');
  });
});

describe('race mode lock', () => {
  const rig = (fun) => {
    const saved = [], toasts = [], settings = { fun };
    return { saved, toasts, settings, mode: new RaceMode({ settings, save: (on) => { settings.fun = on; saved.push(on); }, sync() {}, toast: (t) => toasts.push(t) }) };
  };

  it('holds the race mode without saving it, refuses every switch, and gives the player their own choice back', () => {
    const { mode, settings, saved, toasts } = rig(true);
    expect(mode.set(false)).toBe(true);
    expect(saved).toEqual([false]);
    mode.set(true);
    mode.hold(false);
    expect(mode.locked).toBe(true);
    expect(settings.fun).toBe(false);
    expect(saved).toEqual([false, true]);
    expect(mode.set(true)).toBe(false);
    expect(settings.fun).toBe(false);
    expect(toasts).toEqual([LOCKED]);
    mode.hold(false);
    mode.release();
    expect(mode.locked).toBe(false);
    expect(settings.fun).toBe(true);
    expect(saved.at(-1)).toBe(true);
    mode.release();
    expect(saved).toHaveLength(3);
  });

  it('forces Fun mode on for a Fun race and back off after', () => {
    const { mode, settings } = rig(false);
    mode.hold(true);
    expect(settings.fun).toBe(true);
    expect(mode.on).toBe(true);
    mode.release();
    expect(settings.fun).toBe(false);
  });
});
