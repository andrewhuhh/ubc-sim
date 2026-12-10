// Riding along in a car meet: a passenger in a coupe at a meet's lot whose driver is in that course's lobby rides the
// race with them. The passenger's client opens the course's race socket naming the driver (net/race.js `ride`) and the
// Race object (server/race.js) confirms (`aboard`) or refuses (`noride`); refused, it asks again every RETRY ms while
// the passenger still sits in a coupe in the lot, so a driver who joins the lobby later still picks them up. No `aboard`
// within WAIT ms counts as refused, and a server that answers like an older Race object (a lobby, a busy or a go not
// naming the driver before `aboard`, so it took the socket as a racer) is left at once and not asked again this
// session: a rider is never on the grid or counted. The server
// decides who is aboard and runs every time: the passenger hears the go, their driver's gates and finish, and is dropped
// when the driver leaves or finishes. Meanwhile meets.js locks them in their seat, ghosts the course (clearcourse.js)
// and shows the run read-only in the race HUD. A passenger earns no time, record or stat.
import { raceSocket, raceOnline } from '../../net/race.js';
import { serverClock, lapClock } from '../../core/realtime.js';

const RETRY = 4000, WAIT = 3000;

export class RideAlong {
  /** ctx: { net, player, toast }; routes: the car meets (meets.js routes, with `def.lot`). */
  constructor(ctx, routes) {
    this.ctx = ctx;
    this.routes = routes;
    this.sock = null;
    this.ask = null;
    this.ride = null;
    this.tried = -Infinity;
    this.old = false;
  }

  /** The race this passenger rides in, counting down or on, as a meets.js-style run, or null. */
  get run() {
    const r = this.ride?.run;
    return r && r.phase !== 'wait' ? r : null;
  }

  /** The racers' peer ids while the race is on (clearcourse.js). */
  get racers() {
    return this.run ? this.ride.racers : null;
  }

  /** What the race HUD's run view reads from a Racing: the server's clock and the field. */
  get view() {
    const ride = this.ride;
    return { now: () => serverClock.now(), field: () => ({ n: ride?.racers.size || 0, done: ride?.done || 0 }) };
  }

  /** The car meet whose lot this passenger's coupe stands in, with its driver's net id, or null. */
  seat() {
    const P = this.ctx.player, D = P.driving, it = D?.it;
    if (!it || !D.idx || it.T.kind !== 'coupe' || typeof it.driver !== 'string' || it.driver === 'self') return null;
    const route = this.routes.find((r) => {
      const [x, z, rr] = r.def.lot;
      return Math.hypot(P.pos.x - x, P.pos.z - z) <= rr;
    });
    return route ? { route, it, pid: it.driver } : null;
  }

  update(playing) {
    const P = this.ctx.player, D = P.driving, now = performance.now();
    const ride = this.ride;
    if (ride) {
      if (!D || !D.idx || D.it !== ride.it) return this.leave();
      const run = ride.run;
      if (run && run.phase !== 'wait') {
        const t = serverClock.now();
        if (run.phase === 'count' && t >= run.at) run.phase = 'go';
        run.time = Math.max(0, t - run.at);
      }
      return;
    }
    const seat = playing && raceOnline() && !this.old ? this.seat() : null;
    if (this.ask && (!seat || seat.it !== this.ask.it || seat.pid !== this.ask.pid || now - this.tried > WAIT)) this.leave();
    if (!seat || this.sock || now - this.tried < RETRY) return;
    this.tried = now;
    this.ask = seat;
    const net = this.ctx.net, sock = (this.sock = raceSocket(net?.room || 'world', seat.route.id, net?.selfId || '', (m) => {
      if (this.sock === sock) this.on(m);
    }, seat.pid));
  }

  on(m) {
    const [kind] = m, ride = this.ride;
    if (this.ask && (kind === 'lobby' || kind === 'busy' || kind === 'full' || (kind === 'go' && m[1]?.ride == null))) {
      this.old = true;
      return this.leave();
    }
    if (kind === 'aboard' && this.ask) {
      this.ride = { ...this.ask, driver: m[1], run: null, racers: new Set(), done: 0 };
      this.ask = null;
    } else if (kind === 'noride') this.drop();
    else if (kind === 'go' && ride && m[1]?.ride === ride.driver) {
      const { at, racers } = m[1];
      ride.racers = new Set((racers || []).map((r) => r[2]).filter(Boolean));
      ride.run = { route: ride.route, at: Number(at) || serverClock.now(), phase: 'count', k: 0, splits: [], time: 0, net: true };
    } else if (kind === 'g' && ride?.run && m[1] === ride.driver) {
      ride.run.k = m[2] | 0;
      ride.run.splits.push(m[3]);
    } else if (kind === 'f' && ride?.run) {
      ride.done++;
      if (m[1] !== ride.driver) return;
      Object.assign(ride.run, { phase: 'wait', time: m[3] });
      this.ctx.toast(ride.route.short + ' · ' + lapClock(m[3]), 3000);
    } else if (kind === 'unride' || kind === 'res' || kind === 'down') {
      if (ride?.run && m[1] === 'out') this.ctx.toast('Your driver left the ' + ride.route.short, 2400);
      this.drop();
    }
  }

  /** Off the ride: the server already let go of this passenger. */
  drop() {
    this.sock = null;
    this.ask = null;
    this.ride = null;
  }

  /** Leaves the ride or the request: closing the socket tells the server. */
  leave() {
    this.sock?.close();
    this.drop();
  }
}
