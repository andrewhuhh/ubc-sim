// The fight-zone nudge: in each of the first SESSIONS sessions (until the player has joined a fight), after CALM_S
// seconds at ease, one bottom-right nudge in the tip stack names the nearest ball fight zone and how far its edge is,
// with a Track chip (ui/marks/track.js) that puts a waypoint on the zone; the tracker then leads there, and the track
// key untracks it. zoneSnap lets a map pick or a ping near a zone's middle name the waypoint after the zone.
import { ZONES } from './fightdata.js';
import { BALLFIGHT_OPEN } from '../../core/flags.js';
import { store } from '../../core/store.js';
import { stats } from '../../core/stats.js';
import { autoclose } from '../../ui/ui.js';
import { enter, exit } from '../../ui/kit/motion.js';

const CALM_S = 60;
const SHOW_MS = 12000;
const SESSIONS = 3;
const NEAR_M = 60;

const metres = (d) => (d < 1000 ? Math.round(d / 10) * 10 + ' m' : (d / 1000).toFixed(1) + ' km');

/** The zone whose edge is nearest (x, z), with that distance in metres (0 inside). */
export function nearestZone(x, z) {
  let best = null, bd = Infinity;
  for (const zone of ZONES) {
    const d = Math.max(0, Math.hypot(zone.x - x, zone.z - z) - zone.r);
    if (d < bd) { bd = d; best = zone; }
  }
  return best && { zone: best, d: bd };
}

/** A zone whose middle lies within r of (x, z), as a snap ({ x, z, name }), else null. */
export function zoneSnap(x, z, r) {
  if (!BALLFIGHT_OPEN) return null;
  const zone = ZONES.find((o) => Math.hypot(o.x - x, o.z - z) < r);
  return zone ? { x: zone.x, z: zone.z, name: zone.name } : null;
}

/** ctx: { playing(), free(), pos() => { x, z }, skin() => name, host() => element, track: TrackOffer, quiet() while another tip is up }. */
export class FightNudge {
  constructor(ctx) {
    this.ctx = ctx;
    this.calm = 0;
    this.el = null;
    const s = store.get('fightnudge', { n: 0 });
    this.done = !BALLFIGHT_OPEN || s.n >= SESSIONS || (stats()['ballfight.join'] || 0) > 0;
  }

  tick(dt) {
    if (this.done || !this.ctx.playing()) return;
    this.calm = this.ctx.free() && !this.ctx.quiet() ? this.calm + dt : 0;
    if (this.calm < CALM_S) return;
    const p = this.ctx.pos(), near = nearestZone(p.x, p.z), host = this.ctx.host();
    if (!near || near.d < NEAR_M || !host?.isConnected) return;
    this.done = true;
    store.set('fightnudge', { n: store.get('fightnudge', { n: 0 }).n + 1 });
    this.show(host, near);
  }

  show(host, { zone, d }) {
    const skin = this.ctx.skin();
    const el = document.createElement('aside');
    el.className = 'ui-nudge tip-toast fight-nudge';
    el.setAttribute('role', 'status');
    const p = document.createElement('p');
    p.textContent = skin[0].toUpperCase() + skin.slice(1) + ' fight · ' + zone.name + ' · ' + metres(d);
    el.append(p);
    const close = () => {
      if (this.el !== el) return;
      this.el = null;
      exit(el, 'slide', () => el.remove());
    };
    this.ctx.track.attach(el, { name: zone.name, x: zone.x, z: zone.z }, close);
    autoclose(el, SHOW_MS, close);
    host.append(el);
    enter(el, 'slide');
    this.el = el;
  }
}
