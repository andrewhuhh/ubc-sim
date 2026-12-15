import { describe, it, expect } from 'vitest';
import { apply, fresh, LINE } from '../../src/economy/actions.js';
import { seeded } from '../../src/activities/fishing/fishloot.js';
import { DEPTH, DROP_END, DROP_RETRY, spoolOf, bandLabel, dropAnswer, deepChip } from '../../src/activities/fishing/depth.js';
import { offshoreZone } from '../../src/activities/fishing/offshore.js';
import { DAY_MS } from '../../src/core/gametime.js';

// What the Deep-Sea Rod shows once a drop sets (fishing.js dropStep, sendDrop, spoolHud, deadLine): the band the line
// fishes, corrected to the server's dd, and a dead-line chip that says 'Bait lost' only when a fish took the bait.

const T0 = Date.UTC(2026, 0, 1) + 5.5 * DAY_MS, FROM = [-1620, -1180];
const ctx = (meter, now) => ({ now, meter, rand: seeded(5), server: true, fix: { mode: 'sit', at: now, x: FROM[0], z: FROM[1] } });
const CAST = { t: 'cast', zone: offshoreZone(...FROM), d: 20, at: [FROM[0] + 20, FROM[1]], p: FROM, boat: 1, rod: 'deep', dr: 1 };
const DEEP4 = [[700, 1540], [1720, 2360], [2540, 3070]];
const OVERRUN = [[700, 1540], [1720, 2360], [2540, 3500]];

/** A cast and a drop of holds `h` the server receives `late` ms after the drift ends: the client's set spool and the server's answer. */
function drop(h, late = 30) {
  const s = fresh(), meter = {};
  s.wallet.owned = ['deep'];
  const sent = apply(s, CAST, ctx(meter, T0)).line;
  return { sp: spoolOf(h, DROP_END), sent, r: apply(s, { t: 'drop', h }, ctx(meter, T0 + DROP_END + late)), again: () => apply(s, { t: 'drop', h }, ctx(meter, T0 + DROP_END + late + 100)) };
}

describe('a Deep-Sea drop as the player sees it', () => {
  it('reads the band it fishes once the server confirms a normal drop', () => {
    const { sp, sent, r } = drop(DEEP4);
    expect(sp).toMatchObject({ band: 4, tangle: false });
    expect(dropAnswer(r, 0, sent, sent, sp.band)).toEqual({ band: 4 });
    expect(bandLabel(4)).toBe('300 m');
  });

  it('reads the shallower band an overrun fishes, not the depth it reached, and keeps fishing', () => {
    const { sp, sent, r } = drop(OVERRUN);
    expect(sp.tangle).toBe(true);
    expect(sp.depth).toBeGreaterThanOrEqual(DEPTH.m[sp.band + 1]);
    expect(r.line.dd).toBe(sp.band);
    expect(dropAnswer(r, 0, sent, sent, sp.band)).toEqual({ band: sp.band });
    expect(bandLabel(sp.band)).toBe(DEPTH.m[sp.band] + ' m');
    expect(deepChip(true, 'bait')).toBe('');
  });

  it('corrects to band 0 (60 m) when the drop reaches the server after the drift', () => {
    const { sp, sent, r } = drop(DEEP4, LINE.lag + 50);
    expect(r).toMatchObject({ ok: true, line: { dd: 0 } });
    const a = dropAnswer(r, 0, sent, sent, sp.band);
    expect(a).toEqual({ band: 0 });
    expect(bandLabel(a.band)).toBe('60 m');
  });

  it('keeps the client band while a drop it never heard back on (no dd) stays live', () => {
    expect(dropAnswer({ ok: true }, 0, 'l', 'l', 3)).toEqual({ band: 3 });
  });

  it('retries an early answer and shows no failure while it waits', () => {
    expect(dropAnswer({ ok: false, err: 'early' }, 0, 'l', 'l', 4)).toEqual({ retry: DROP_RETRY.ms });
    expect(deepChip(true, 'bait')).toBe('');
  });

  it('reads Reel in, not a loss, when the server refuses the drop with the bait still on', () => {
    const { sp, sent, again } = drop(DEEP4);
    const r = again();
    expect(r).toEqual({ ok: false, err: 'no_line' });
    expect(dropAnswer(r, 0, sent, sent, sp.band)).toEqual({ dead: true, cut: false });
    expect(dropAnswer({ ok: false, err: 'snagged' }, 0, sent, sent, sp.band)).toEqual({ dead: true, cut: true });
    expect(dropAnswer({ ok: false, err: 'early' }, DROP_RETRY.tries, sent, sent, sp.band)).toEqual({ dead: true, cut: true });
    expect(deepChip(false, 'bait')).toBe('Reel in');
  });

  it('ignores an answer for a line that is no longer out', () => {
    const { sp, sent, r } = drop(DEEP4, LINE.lag + 50);
    expect(dropAnswer(r, 0, sent, { at: T0 + 9000 }, sp.band)).toEqual({ stale: true });
    expect(dropAnswer({ ok: false, err: 'no_line' }, 0, sent, undefined, sp.band)).toEqual({ stale: true });
  });

  it('says Bait lost only when a fish took the bait, and Line gone when it snapped or was cut', () => {
    expect(deepChip(false, 'bare')).toBe('Bait lost');
    expect(deepChip(false, 'gone')).toBe('Line gone');
    expect(deepChip(true, 'bare')).toBe('');
  });
});
