import { describe, it, expect } from 'vitest';
import { apply, fresh, LINE } from '../../src/economy/actions.js';
import { seeded } from '../../src/activities/fishing/fishloot.js';
import { DEPTH, SPOOL, DROP_END, DROP_RETRY, dropRetry } from '../../src/activities/fishing/depth.js';
import { offshoreZone } from '../../src/activities/fishing/offshore.js';
import { DAY_MS } from '../../src/core/gametime.js';

// A drop refused as 'early' (the client's clock ahead of the server's) goes again through the whole drift instead of
// giving up and reeling the line in (fishing.js sendDrop, depth.js dropRetry). The server rule is unchanged.

const T0 = Date.UTC(2026, 0, 1) + 5.5 * DAY_MS, FROM = [-1620, -1180];
const ctx = (meter, now) => ({ now, meter, rand: seeded(3), server: true, fix: { mode: 'sit', at: now, x: FROM[0], z: FROM[1] } });

describe('a Deep-Sea drop sent ahead of the server clock', () => {
  it('retries every DROP_RETRY.ms on early for longer than the drift, and never on anything else', () => {
    let waited = 0, tries = 0;
    while (dropRetry('early', tries) != null) waited += dropRetry('early', tries++);
    expect(tries).toBe(DROP_RETRY.tries);
    expect(waited).toBeGreaterThanOrEqual(SPOOL.drift);
    for (const err of ['no_line', 'snagged', undefined]) expect(dropRetry(err, 0)).toBeNull();
  });

  it('lands on a retry once the server catches up with a client running 2 s ahead, with the band the client saw', () => {
    const s = fresh(), meter = {};
    s.wallet.owned = ['deep'];
    expect(apply(s, { t: 'cast', zone: offshoreZone(...FROM), d: 20, at: [FROM[0] + 20, FROM[1]], p: FROM, boat: 1, rod: 'deep', dr: 1 }, ctx(meter, T0)).ok).toBe(true);
    const skew = 2000, h = [[DEPTH.splash + 100, DEPTH.splash + 700]], end = DEPTH.splash + 700 + SPOOL.drift;
    let at = T0 + end - skew, tries = 0, r = apply(s, { t: 'drop', h }, ctx(meter, at));
    expect(r).toEqual({ ok: false, err: 'early' });
    while (!r.ok && dropRetry(r.err, tries) != null) {
      at += dropRetry(r.err, tries++) + 150;
      r = apply(s, { t: 'drop', h }, ctx(meter, at));
    }
    expect(r.ok).toBe(true);
    expect(tries).toBeLessThanOrEqual(DROP_RETRY.tries);
    expect(at - T0).toBeLessThanOrEqual(DROP_END + LINE.late + skew);
  });
});
