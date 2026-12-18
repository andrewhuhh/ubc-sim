// Craft records on the wire (server/crafts.js, world/craftdata.js record format), pure so tools/craft-check.mjs runs
// them in Node: how another player's craft is drawn from the region's records (Track: a small jitter buffer drawn
// NET.delay ms behind the server clock, Hermite between records, run on by craftPose (along the arc of its turn rate) up to HOME.stale past the newest,
// with corrections eased over NET.ease ms unless they jump more than NET.snap m), and how the pilot's own predicted
// craft takes the region's word back (reconcile, easeView) and when it reports (packCraft, reportEvery).
import { HOME, FLOWN, REC, craftPose, turnTo } from '../world/craftdata.js';
import { wrap } from '../world/craftfly.js';

/** Remote drawing: `delay` ms behind the server clock, `keep` records buffered, `ease` ms to blend a correction, `snap` m past which it jumps. Reports: every `fly` ms under way, `rest` ms at rest. */
export const NET = { delay: 100, keep: 8, ease: 250, snap: 30, fly: 100, rest: 1000 };

const r2 = (v) => Math.round(v * 100) / 100, r3 = (v) => Math.round(v * 1000) / 1000;

/** The pilot's report of craft state s with ground g: the payload of ['e', 'craft', [i, x, y, z, a, pitch, roll, vx, vy, vz, w, g]]. */
export const packCraft = (s, g = s.g) => [s.i, r2(s.x), r2(s.y), r2(s.z), r3(wrap(s.a)), r3(s.pitch), r3(s.roll), r2(s.vx), r2(s.vy), r2(s.vz), r3(s.w), r2(g)];

/** How often (ms) the pilot reports craft state s: ten a second under way, one a second at rest. */
export const reportEvery = (s) => (Math.hypot(s.vx, s.vy, s.vz) > 0.05 || Math.abs(s.w) > 0.002 || !(s.onWater || s.onGround) ? NET.fly : NET.rest);

/** Whether rec is a well-formed craft record. */
export const isRecord = (rec) => Array.isArray(rec) && rec.length === REC && Number.isInteger(rec[0]) && rec.slice(2, 13).every((v) => v === null || Number.isFinite(v));

function hermite(p0, v0, p1, v1, t, d) {
  const t2 = t * t, t3 = t2 * t;
  return (2 * t3 - 3 * t2 + 1) * p0 + (t3 - 2 * t2 + t) * v0 * d + (-2 * t3 + 3 * t2) * p1 + (t3 - t2) * v1 * d;
}

/** Flown record r run on s seconds with its velocity turning at its turn rate (a craft's velocity follows its nose through a turn), into out's x and z. */
function arc(r, s, out) {
  const w = r[11], q = w * s;
  if (!(Math.abs(q) > 1e-6)) return;
  const sn = Math.sin(q) / w, c = (1 - Math.cos(q)) / w;
  out.x = r[2] + r[8] * sn + r[10] * c;
  out.z = r[4] - r[8] * c + r[10] * sn;
}

/**
 * Another player's craft drawn from the region's records. push(rec) as each arrives (in any order; a record older
 * than one already held is dropped, one for another mode resets the buffer), pose(now, out) each frame with the
 * server clock now (ms). A record that moves where the craft is drawn now eases the change in over NET.ease ms. `home` (y) fills a record's missing height (the craft at home).
 */
export class Track {
  constructor(home = NaN) {
    this.recs = [];
    this.home = home;
    this.rt = NaN;
    this.now = NaN;
    this.off = { x: 0, y: 0, z: 0, a: 0, at: 0 };
  }

  /** The eased offset left at now. */
  left(now) {
    const o = this.off;
    return o.at ? Math.max(0, 1 - (now - o.at) / NET.ease) : 0;
  }

  push(rec) {
    if (!isRecord(rec)) return false;
    const before = Number.isFinite(this.rt) && this.recs.length ? this.raw(this.rt, {}) : null;
    const t = rec[12], R = this.recs;
    if (R.length && t <= R[R.length - 1][12]) {
      if (R.some((r) => r[12] === t) || t < R[0][12]) return false;
      R.push(rec);
      R.sort((p, q) => p[12] - q[12]);
    } else R.push(rec);
    const newest = R[R.length - 1];
    if (newest[1] !== FLOWN || !t) this.recs = [newest];
    else this.recs = R.filter((r) => r[1] === FLOWN && r[13] === newest[13]).slice(-NET.keep);
    const after = before && this.raw(this.rt, {}), o = this.off;
    if (after && Number.isFinite(before.y) && Number.isFinite(after.y)) {
      const k = this.left(this.now), dx = before.x - after.x + o.x * k, dy = before.y - after.y + o.y * k, dz = before.z - after.z + o.z * k;
      if (Math.hypot(dx, dy, dz) > NET.snap) Object.assign(o, { x: 0, y: 0, z: 0, a: 0, at: 0 });
      else if (Math.hypot(dx, dy, dz) > 1e-6 || o.at) Object.assign(o, { x: dx, y: dy, z: dz, a: turnTo(after.a, before.a) + o.a * k, at: this.now });
    }
    return true;
  }

  /** The raw pose at server time rt, before easing. */
  raw(rt, out) {
    const R = this.recs;
    if (!R.length) return null;
    let k = R.length - 1;
    while (k > 0 && R[k][12] > rt) k--;
    const r0 = R[k], r1 = R[k + 1];
    if (r1 && r0[1] === FLOWN && r1[1] === FLOWN && rt >= r0[12]) {
      const d = (r1[12] - r0[12]) / 1000, t = (rt - r0[12]) / 1000 / d;
      out.x = hermite(r0[2], r0[8], r1[2], r1[8], t, d);
      out.y = hermite(r0[3], r0[9], r1[3], r1[9], t, d);
      out.z = hermite(r0[4], r0[10], r1[4], r1[10], t, d);
      out.a = wrap(hermite(r0[5], r0[11], r0[5] + turnTo(r0[5], r1[5]), r1[11], t, d));
      out.pitch = r0[6] + (r1[6] - r0[6]) * t;
      out.roll = r0[7] + (r1[7] - r0[7]) * t;
    } else {
      craftPose(r0, Math.max(rt, r0[12]), out);
      if (r0[1] === FLOWN) arc(r0, Math.min(Math.max(0, rt - r0[12]), HOME.stale) / 1000, out);
    }
    if (!Number.isFinite(out.y)) out.y = this.home;
    out.a = wrap(out.a);
    return out;
  }

  /** The craft's pose to draw at server time now (ms), into out; null with no record. */
  pose(now, out = {}) {
    this.now = now;
    this.rt = now - NET.delay;
    if (!this.raw(this.rt, out)) return null;
    const o = this.off, k = this.left(now);
    if (k > 0) {
      out.x += o.x * k;
      out.y += o.y * k;
      out.z += o.z * k;
      out.a = wrap(out.a + o.a * k);
    }
    return out;
  }
}

/**
 * The pilot's predicted craft s takes the region's record rec at server time now: the flight state jumps to the
 * record's pose and speed, and view (the offset drawn on top of it, { x, y, z, a, left }) takes up the difference so
 * the drawn craft eases there over NET.ease ms, or jumps when it is more than NET.snap m. Returns the distance moved.
 */
export function reconcile(s, rec, now, view) {
  const p = craftPose(rec, now, {});
  if (!Number.isFinite(p.y)) p.y = s.y;
  const d = Math.hypot(s.x - p.x, s.y - p.y, s.z - p.z);
  if (view) {
    if (d > NET.snap) Object.assign(view, { x: 0, y: 0, z: 0, a: 0, left: 0 });
    else Object.assign(view, { x: view.x + s.x - p.x, y: view.y + s.y - p.y, z: view.z + s.z - p.z, a: view.a + turnTo(p.a, s.a), left: NET.ease });
  }
  const moving = rec[1] === FLOWN && now - rec[12] <= HOME.stale;
  Object.assign(s, { x: p.x, y: p.y, z: p.z, a: wrap(p.a), pitch: p.pitch, roll: p.roll, vx: moving ? rec[8] : 0, vy: moving ? rec[9] : 0, vz: moving ? rec[10] : 0, w: moving ? rec[11] : 0 });
  return d;
}

/** Runs view's eased offset down by dt s: it reaches zero NET.ease ms after the correction. */
export function easeView(view, dt) {
  const ms = dt * 1000;
  if (!(view.left > 0)) {
    view.x = view.y = view.z = view.a = 0;
    return view;
  }
  const k = Math.max(0, view.left - ms) / view.left;
  view.x *= k;
  view.y *= k;
  view.z *= k;
  view.a *= k;
  view.left = Math.max(0, view.left - ms);
  return view;
}
