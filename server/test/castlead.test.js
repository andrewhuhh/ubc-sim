import { describe, it, expect } from 'vitest';
import { apply, fresh, LINE } from '../../src/economy/actions.js';
import { seeded } from '../../src/activities/fishing/fishloot.js';
import { CAST_LEAD, castHeld } from '../../src/activities/fishing/tackle.js';
import { offshoreZone } from '../../src/activities/fishing/offshore.js';
import { DAY_MS } from '../../src/core/gametime.js';

const T0 = Date.UTC(2026, 0, 1) + 5.5 * DAY_MS, FROM = [-1620, -1180];
/** fishing.js LINE_IN: the client's line is in once the lure is this close. */
const LINE_IN = 2;
const ctx = (meter, now) => ({ now, meter, rand: seeded(3), server: true, fix: { mode: 'sit', at: now, x: FROM[0], z: FROM[1] } });
const cast = (s, meter, now, d) => apply(s, { t: 'cast', zone: offshoreZone(...FROM), perfect: true, d, at: [FROM[0] + d, FROM[1]], p: FROM, boat: 1 }, ctx(meter, now));

describe('a line reeled fully in', () => {
  it('casts again the moment the client has it in, at any length, with no "Line still coming in"', () => {
    for (const d of [4, 8, 12, 20, 32]) {
      const s = fresh(), meter = {}, c = cast(s, meter, T0, d);
      expect(c.ok).toBe(true);
      const at = T0 + 20000, miss = apply(s, { t: 'miss', left: d }, ctx(meter, at));
      expect(miss.ok).toBe(true);
      const press = at + ((d - LINE_IN) / LINE.reel) * 1000;
      expect(castHeld(press, miss.free)).toBe(false);
      expect(cast(s, meter, press + CAST_LEAD + d * 18, d).ok).toBe(true);
    }
  });

  it('still holds a press while the line is plainly out', () => {
    const s = fresh(), meter = {};
    cast(s, meter, T0, 32);
    const at = T0 + 20000, miss = apply(s, { t: 'miss', left: 32 }, ctx(meter, at));
    expect(castHeld(at, miss.free)).toBe(true);
    expect(cast(s, meter, at + 100, 32)).toMatchObject({ ok: false, err: 'too_fast' });
  });
});
