import { describe, it, expect } from 'vitest';
import { apply, fresh } from '../../src/economy/actions.js';
import { seeded } from '../../src/activities/fishing/fishloot.js';
import { BANDS, markAt } from '../../src/activities/fishing/depth.js';
import { offshoreZone } from '../../src/activities/fishing/offshore.js';
import { DAY_MS } from '../../src/core/gametime.js';

const T0 = Date.UTC(2026, 0, 1) + (5 + 12 / 24) * DAY_MS, FROM = [-1620, -1180];
const HITS = Array.from({ length: BANDS }, (_, i) => markAt(i) + 20);
const ctx = (meter, now, seed = 1) => ({ now, meter, rand: seeded(seed), server: true, fix: { mode: 'drive', at: now, x: FROM[0], z: FROM[1] } });
const CAST = { t: 'cast', zone: offshoreZone(...FROM), d: 20, at: [FROM[0] + 20, FROM[1]], p: FROM, boat: 1, rod: 'deep', dr: 1 };

/** What the client's ledger does with an act (net/ledger.js run): applies it to its copy with no meter, and posts it only when that passes. */
const posts = (s, a, now) => apply(structuredClone(s), a, { now, rand: seeded(9) }).ok;

describe('the Deep-Sea drop from a boat', () => {
  it('is posted by the client ledger, so the server line is dropped, given up and the next cast is not refused too_fast', () => {
    const s = fresh(), meter = {};
    s.wallet.owned = ['deep'];
    expect(apply(s, CAST, ctx(meter, T0)).line.dp).toBe(1);
    const at = T0 + HITS.at(-1) + 30, w = { t: 'drop', w: HITS };
    expect(posts(s, w, at)).toBe(true);
    const d = apply(s, w, ctx(meter, at, 2));
    expect(d.ok).toBe(true);
    const missed = apply(s, { t: 'miss', left: 0 }, ctx(meter, at + 500));
    expect(missed.ok).toBe(true);
    const next = Math.max(missed.free, T0 + 1500) + 10;
    expect(apply(s, CAST, ctx(meter, next, 3)).ok).toBe(true);
  });

  it('still holds back a recast over a line the server was never told about', () => {
    const s = fresh(), meter = {};
    s.wallet.owned = ['deep'];
    apply(s, CAST, ctx(meter, T0));
    expect(apply(s, CAST, ctx(meter, T0 + 5000, 3))).toMatchObject({ ok: false, err: 'too_fast' });
  });
});
