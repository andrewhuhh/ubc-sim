import { describe, it, expect } from 'vitest';
import { apply, fresh, LINE } from '../../src/economy/actions.js';
import { ROD } from '../../src/activities/fishing/roddata.js';
import { workOf, SNAG } from '../../src/activities/fishing/tackle.js';
import { DAY_MS } from '../../src/core/gametime.js';

const T0 = Date.UTC(2026, 0, 1) + (5 + 12 / 24) * DAY_MS, BITE = 3000, W = [800, 1600, 2400];
const jigLine = (rod = 'jig') => ({ id: 'herring', kg: 0.2, zone: 'spanish', tags: [], at: T0, b: { k: 'nibbler', at: BITE, nib: [1200], win: 500 }, ...(rod ? { rod } : {}) });
const hookAt = (ms, rod = 'jig', meter = { line: jigLine(rod), sk: 3 }, w = W.filter((t) => t <= ms)) => ({ meter, r: apply(fresh(), { t: 'hook', r: 0, w }, { now: T0 + ms, meter, server: true }) });
const tapsTo = (h) => [h - 1600, h - 800, h].filter((t) => t > 0);

describe('jigging never loses the bait to an early strike', () => {
  const drop = ROD.jig.tackle.drop;

  it('takes a jig hook that lands up to one drop before the bite as hooked, scored as that late', () => {
    for (const early of [LINE.lag + 1, 500, drop - 50]) {
      const h = BITE - early, { meter, r } = hookAt(h, 'jig', undefined, tapsTo(h));
      expect(r).toEqual({ ok: true });
      expect(meter.line.hk).toBe(T0 + BITE - early);
      expect(meter.line.hr).toBe(early - LINE.lag);
      expect(meter.sk).toBe(3);
    }
  });

  it('still counts a hook on the jig before any bite was coming as early, and other rods keep the usual rule', () => {
    expect(hookAt(BITE - drop - 50, 'jig', undefined, tapsTo(BITE - drop - 50)).r).toEqual({ ok: false, err: 'early', free: T0 + BITE - drop - 50 });
    expect(hookAt(BITE - 500, null).r).toEqual({ ok: false, err: 'early', free: T0 + BITE - 500 });
    expect(hookAt(BITE - 500, 'surf').r).toEqual({ ok: false, err: 'early', free: T0 + BITE - 500 });
  });

  it('never ends the streak for a nibble on the jig: the rod has no strict rule', () => {
    expect(ROD.jig.strict).toBe(undefined);
    const meter = { line: jigLine(), sk: 4 };
    expect(apply(fresh(), { t: 'miss', nib: 1 }, { now: T0 + 1300, meter, server: true })).toEqual({ ok: true, sk: 4, free: T0 + 1300 });
  });

  it('records taps the way the server reads them, so both see the same bite', () => {
    const taps = [100, 130, 400, 455, 470, 900];
    const client = [];
    for (const t of taps) if (!(t - (client.at(-1) ?? -Infinity) < SNAG.gap)) client.push(t);
    expect(client).toEqual(workOf(taps, 1000));
  });
});
