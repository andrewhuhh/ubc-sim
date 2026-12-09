// Personal vehicles in the world (AGA-460 §5, the client side of server/cars.js): the cars the region reports, drawn as
// vehicles of their own (world/vehicles.js spawn, slot -cid) that anyone may ride and only the owner drives
// (player/driving.js), and calling one with B. A tap of B calls the last pick (the bike by default, `vehicle.last`); a
// hold opens a QuickSwap of the bike and every car with keys in hand. A car comes to the kerb of the nearest car road
// within REACH m, clear of other vehicles, or the call says why it can't.
import { QuickSwap } from '../../ui/kit/quickswap.js';
import { store } from '../../core/store.js';
import { cars, CAR_NAME } from '../../economy/garage.js';
import { nearRoad } from '../../world/roadmask.js';
import { CARS_OPEN } from '../../core/flags.js';
import { TOUCH } from '../../core/quality.js';
import { sheets } from '../../render/thumbsheets.js';
import { CAR_THUMBS } from './garagedata.js';

/** How far a car road may be, beyond its half width, in m; the clear radius around a spot; how far along the road to look for one. */
const REACH = 8, ROOM = 3, ALONG = 24, STEP = 3, CELL = 50;
/** How far in from the carriageway edge a called car stops, in m. */
const KERB = 1.3;
const WHY = { own: 'You don\'t own that one', road: 'No road here', far: 'Too far from the road', slow: 'Wait a moment', aboard: 'Passengers aboard', realm: 'Not in here' };
const LAST = 'vehicle.last';

export class Garage {
  constructor(ctx) {
    this.ctx = ctx;
    this.swap = CARS_OPEN ? new QuickSwap({ hud: ctx.hud, id: 'car-swap', verb: 'Call' }) : null;
    this.grid = null;
    this.thumbs = CARS_OPEN ? sheets(CAR_THUMBS.index, 1) : null;
    this.shots = new Map();
    this.swap?.row.addEventListener('click', (e) => {
      const i = e.target.closest('.qs-slot')?.dataset.i;
      if (i !== undefined) this.swap.close(true, +i);
    });
    const { net } = ctx;
    net.on('car', (d, from) => { if (!from) this.heard(d); });
    net.on('cars', (d, from) => { if (!from && Array.isArray(d)) for (const r of d) this.heard(r); });
    net.on('cargone', (d, from) => { if (!from && Array.isArray(d)) this.gone(d[0]); });
    net.on('carno', (d, from) => { if (!from && Array.isArray(d)) this.ctx.toast(WHY[d[0]] || 'Can\'t call it now', 1800); });
    net.on('up', () => this.clear());
  }

  /** The cars the account can call: bought, with keys in hand. */
  keyed() {
    return CARS_OPEN ? cars().filter((c) => c.keys) : [];
  }

  /** Whether B calls more than the bike (and, once it does, fetches the car thumbnails for the picker). */
  get any() {
    const any = this.keyed().length > 0;
    if (any) this.thumbs.load('all');
    return any;
  }

  /** B went down. */
  down() {
    if (this.ctx.indoors()) return;
    if (!this.any) return this.ctx.callBike();
    if (this.swap.open && TOUCH) return this.swap.close(false);
    if (!this.swap.timer && !this.swap.open) this.swap.press(() => this.open());
  }

  /** B came up: a tap calls the last pick, a hold calls the one picked (on touch the strip stays up for a tap on a car). */
  up() {
    if (this.swap?.timer) this.swap.release(() => this.call(store.get(LAST, 'bike')));
    else if (this.swap?.open && !TOUCH) this.swap.close(true);
  }

  /** A car's baked thumbnail as an image URL for the picker, or null until its sheet is in. */
  shot(car) {
    const key = car.id + ':' + car.paint;
    if (!this.shots.has(key)) {
      const cv = Object.assign(document.createElement('canvas'), { width: CAR_THUMBS.size, height: CAR_THUMBS.size });
      if (!this.thumbs.paint(cv, 'all', key)) return null;
      this.shots.set(key, cv.toDataURL());
    }
    return this.shots.get(key);
  }

  open() {
    if (this.ctx.indoors()) return;
    const road = !!this.spot(), last = store.get(LAST, 'bike');
    const list = [{ id: 'bike', name: 'Bike', icon: 'bike' }, ...this.keyed().map((c) => ({ id: c.id, name: CAR_NAME[c.id] || c.id, icon: 'car', img: this.shot(c), card: road ? '' : '<p>No road here</p>' }))];
    this.swap.show(list, Math.max(0, list.findIndex((r) => r.id === last)), (id) => this.call(id));
  }

  call(id) {
    if (!this.keyed().some((c) => c.id === id)) id = 'bike';
    store.set(LAST, id);
    if (id === 'bike') return this.ctx.callBike();
    const spot = this.spot();
    if (!spot) return this.ctx.toast(spot === null ? 'No road here' : 'No room to pull up', 1800);
    this.ctx.net.send('car', [1, id, spot.x, spot.z, spot.a]);
  }

  /** The kerb spot nearest the player on a car road: { x, z, a }, null with no road in reach, false with no room. */
  spot() {
    const P = this.ctx.player.pos, near = this.nearest(P.x, P.z);
    if (!near) return null;
    const { ax, az, dx, dz, len, t, w } = near;
    const nx = -dz, nz = dx, side = Math.sign((P.x - ax) * nx + (P.z - az) * nz) || 1, off = w / 2 - KERB;
    const rx = nx * side, rz = nz * side, a = Math.atan2(-rz, rx);
    for (let k = 0; k <= ALONG; k += STEP) {
      for (const s of k ? [k, -k] : [0]) {
        const u = Math.max(0, Math.min(len, t + s)), x = ax + dx * u + rx * off, z = az + dz * u + rz * off;
        if (nearRoad(x, z) && this.free(x, z)) return { x: Math.round(x * 100) / 100, z: Math.round(z * 100) / 100, a: Math.round(a * 1000) / 1000 };
      }
    }
    return false;
  }

  free(x, z) {
    let free = true;
    this.ctx.vehicles.near(x, z, (it) => { if (Math.hypot(it.x - x, it.z - z) < ROOM + it.T.L / 2) free = false; });
    for (const it of this.ctx.vehicles.own.values()) if (Math.hypot(it.x - x, it.z - z) < ROOM + it.T.L / 2) free = false;
    return free;
  }

  /** The nearest car-road segment within reach of (x, z): its start, unit direction, length, the distance along it and the road's width. */
  nearest(x, z) {
    this.grid ??= this.index();
    let best = null, bd = Infinity;
    const gx = Math.floor(x / CELL), gz = Math.floor(z / CELL);
    for (let i = gx - 1; i <= gx + 1; i++) for (let j = gz - 1; j <= gz + 1; j++) {
      for (const g of this.grid.get(i + ',' + j) || []) {
        const t = Math.max(0, Math.min(g.len, (x - g.ax) * g.dx + (z - g.az) * g.dz)), d = Math.hypot(x - g.ax - g.dx * t, z - g.az - g.dz * t) - g.w / 2;
        if (d < bd && d <= REACH) { bd = d; best = { ...g, t }; }
      }
    }
    return best;
  }

  index() {
    const grid = new Map();
    for (const r of this.ctx.roads().filter((r) => r.t === 'road')) {
      for (let i = 0; i + 3 < r.p.length; i += 2) {
        const ax = r.p[i], az = r.p[i + 1], bx = r.p[i + 2], bz = r.p[i + 3], len = Math.hypot(bx - ax, bz - az);
        if (len < 0.01) continue;
        const g = { ax, az, dx: (bx - ax) / len, dz: (bz - az) / len, len, w: r.w };
        const pad = r.w / 2 + REACH;
        for (let i2 = Math.floor((Math.min(ax, bx) - pad) / CELL); i2 <= Math.floor((Math.max(ax, bx) + pad) / CELL); i2++) {
          for (let j = Math.floor((Math.min(az, bz) - pad) / CELL); j <= Math.floor((Math.max(az, bz) + pad) / CELL); j++) {
            const k = i2 + ',' + j;
            if (!grid.has(k)) grid.set(k, []);
            grid.get(k).push(g);
          }
        }
      }
    }
    return grid;
  }

  /** A car record from the region: [cid, owner tid, kind, paint, x, z, a, mine]. */
  heard(r) {
    if (!Array.isArray(r) || !Number.isInteger(r[0]) || r[0] < 1 || typeof r[2] !== 'string' || !r.slice(4, 7).every(Number.isFinite)) return;
    const { vehicles, drive } = this.ctx, [cid, , kind, paint, x, z, a, mine] = r;
    let it = vehicles.own.get(-cid);
    if (!it) {
      it = vehicles.spawn(kind, paint | 0, x, z, a, -cid);
      if (!it) return;
      drive.ground({ it, vx: 0, vz: 0, vy: 0 }, 1);
      vehicles.pose(it);
      if (mine) this.ctx.sound?.chime?.([523, 659]);
    } else if (!it.driver) {
      drive.loose.delete(it.slot);
      [it.x, it.z, it.a] = [x, z, a];
      it.vx = it.vz = 0;
      drive.ground({ it, vx: 0, vz: 0, vy: 0 }, 1);
      vehicles.pose(it);
    }
    it.mine = !!mine;
  }

  gone(cid) {
    const { vehicles, drive } = this.ctx, it = vehicles.own.get(-cid);
    if (!it) return;
    if (drive.it === it) drive.exit();
    for (const [id, v] of drive.remote) if (v === it) drive.remote.delete(id);
    for (const [id, [v]] of drive.remoteSeat) if (v === it) drive.remoteSeat.delete(id);
    drive.loose.delete(it.slot);
    vehicles.despawn(it);
  }

  clear() {
    for (const slot of [...this.ctx.vehicles.own.keys()]) this.gone(-slot);
  }
}
