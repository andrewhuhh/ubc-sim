// Finding your room after signing for it: once, as soon as the player is at ease after the first lease or purchase
// (until they have walked in through the door), one bottom-right nudge names the building and how far its door is,
// with a Track chip (ui/marks/track.js) that puts a waypoint on the door. Near the glowing door, the `homedoor` tip.
import { store } from '../../core/store.js';
import { autoclose } from '../../ui/ui.js';
import { enter, exit } from '../../ui/kit/motion.js';

const CALM_S = 1.5;
const SHOW_MS = 14000;
const NEAR_M = 25;
const STORE = 'homenudge';

const metres = (d) => (d < 1000 ? Math.round(d / 10) * 10 + ' m' : (d / 1000).toFixed(1) + ' km');

/** ctx: { units, playing(), free(), quiet(), pos() => { x, z }, host() => element, track: TrackOffer, tips } */
export class HomeNudge {
  constructor(ctx) {
    this.ctx = ctx;
    this.calm = 0;
    this.el = null;
  }

  tick(dt) {
    const { units, playing, free, quiet, pos, host, tips } = this.ctx;
    if (!playing() || units.inside || !units.glowing) return;
    const home = units.markers().home, p = pos();
    if (!home) return;
    const d = Math.hypot(home.x - p.x, home.z - p.z);
    if (d < NEAR_M) tips.show('homedoor');
    if (store.get(STORE, false)) return;
    this.calm = free() && !quiet() ? this.calm + dt : 0;
    if (this.calm < CALM_S || !host()?.isConnected) return;
    store.set(STORE, true);
    if (d >= NEAR_M) this.show(host(), home, d);
  }

  show(host, home, d) {
    const el = document.createElement('aside');
    el.className = 'ui-nudge tip-toast home-nudge';
    el.setAttribute('role', 'status');
    const p = document.createElement('p');
    p.textContent = 'Your room · ' + home.name + ' · ' + metres(d);
    el.append(p);
    const close = () => {
      if (this.el !== el) return;
      this.el = null;
      exit(el, 'slide', () => el.remove());
    };
    this.ctx.track.attach(el, { name: 'Your room', x: home.x, z: home.z }, close);
    autoclose(el, SHOW_MS, close);
    host.append(el);
    enter(el, 'slide');
    this.el = el;
  }
}
