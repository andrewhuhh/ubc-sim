// Storm the Wall's rules, pure so the race course data and tools can import them: the relay legs, how a heat splits
// into teams of five and hands out legs, the checkpoints each leg passes, and the timing swim.
import { WALL } from './recdata.js';

export const LEGS = ['swim', 'sprint', 'bike', 'run', 'wall'];
export const LEG_NAME = { swim: 'Swim', sprint: 'Sprint', bike: 'Bike', run: 'Run', wall: 'The wall' };
export const TEAM = 5;
export const TEAM_NAMES = ['Wall-E and the Climbers', 'Thunderbirds Assemble', 'The Nest Eggs', 'MacInnes Field Mice'];

const SPLIT = {
  1: [['swim', 'sprint', 'bike', 'run']],
  2: [['swim', 'sprint'], ['bike', 'run']],
  3: [['swim', 'sprint'], ['bike'], ['run']],
  4: [['swim'], ['sprint'], ['bike'], ['run']],
  5: [['swim'], ['sprint'], ['bike'], ['run'], ['wall']],
};

/** A heat's racer ids (in the server's order) dealt round-robin into teams of at most five: [[id, ...], ...]. */
export function teamsOf(ids) {
  const teams = Array.from({ length: Math.ceil(ids.length / TEAM) }, () => []);
  ids.forEach((id, i) => teams[i % teams.length].push(id));
  return teams;
}

/** Each member's legs for a team: a short team takes extra legs, a team of five adds the wall person. */
export const legsOf = (team) => new Map(team.map((id, i) => [id, SPLIT[Math.min(TEAM, team.length)][i]]));

/** The team that holds id and its legs, or null. */
export function teamOf(ids, id) {
  const teams = teamsOf(ids), i = teams.findIndex((t) => t.includes(id));
  return i < 0 ? null : { index: i, ids: teams[i], name: TEAM_NAMES[i % TEAM_NAMES.length], legs: legsOf(teams[i]) };
}

const gate = ([x, z, r]) => ({ x, z, r });

/** The checkpoints a leg passes, in order. */
export function legGates(leg) {
  const G = WALL.gates;
  if (leg === 'sprint') return G.sprint.map(gate);
  if (leg === 'bike') return [...Array.from({ length: WALL.laps }, () => G.lap).flat(), ...G.bike].map(gate);
  if (leg === 'run') return G.run.map(gate);
  return [];
}

/** Whether the step a -> b passes within g.r of gate g. */
export function passes(a, b, g) {
  const dx = b.x - a.x, dz = b.z - a.z, l = dx * dx + dz * dz;
  const t = l > 0 ? Math.max(0, Math.min(1, ((g.x - a.x) * dx + (g.z - a.z) * dz) / l)) : 0;
  return Math.hypot(a.x + dx * t - g.x, a.z + dz * t - g.z) < g.r;
}

/** The finish: standing on the wall's deck. */
export function deck() {
  const h = (WALL.heading * Math.PI) / 180, d = 0.15 + WALL.deck / 2;
  return { x: WALL.at[0] + Math.sin(h) * d, z: WALL.at[1] + Math.cos(h) * d };
}

/** Ground the course's props stand on, as [x, z, r] circles for the world's generated dressing to leave clear. */
export function stormKeep() {
  const h = (WALL.heading * Math.PI) / 180, F = [Math.sin(h), Math.cos(h)];
  const along = [-20, -12, -4, 4].map((d) => [WALL.at[0] + F[0] * d, WALL.at[1] + F[1] * d, 6.5]);
  return [...along, [...WALL.tz, 4.5], [...WALL.tent, 4], [...WALL.pool.stand, 3.5]].map(([x, z, r]) => [Math.round(x * 10) / 10, Math.round(z * 10) / 10, r]);
}

/** The race courses for the Race object: the team heat counts only the finish on the deck; Iron Person counts every leg. */
export function stormCourses(wallTop) {
  const fin = { ...deck(), floor: wallTop - 0.4, r: 2.4 };
  const start = WALL.pool.stand;
  const legs = ['sprint', 'bike', 'run'].flatMap(legGates).map(({ x, z, r }) => ({ x, z, r }));
  return [
    { id: 'stormwall', name: 'Storm the Wall', kind: 'relay', par: 600000, cap: 1200000, grace: 300000, max: 20, r: 7, gates: [start, fin] },
    { id: 'stormiron', name: 'Storm the Wall, Iron Person', kind: 'relay', par: 600000, cap: 1200000, grace: 300000, max: 20, r: 7, gates: [start, ...legs, fin] },
  ];
}

/**
 * The timing swim: 7 lengths of 25 m. The stroke bar fills over SWIM.cycle seconds; a stroke pressed while it is in the
 * catch window drives hardest, an early one barely helps, and each stroke restarts the bar. A stroke in the last
 * SWIM.turn metres of a length makes a tumble turn; touching the wall without one is a slow open turn.
 */
export const SWIM = { cycle: 1.1, catch: [0.62, 0.86], base: 0.7, max: 3.2, drag: 0.6, gain: 0.2, gainCatch: 1, turn: 1.6, open: 0.6, push: 0.35 };

export class Swim {
  constructor() {
    this.d = 0;
    this.v = SWIM.base;
    this.ph = 0;
    this.length = 0;
    this.tumble = false;
  }

  get total() { return WALL.pool.lengths * WALL.pool.length; }
  get done() { return this.d >= this.total; }
  get into() { return this.d - this.length * WALL.pool.length; }
  get inCatch() { return this.ph >= SWIM.catch[0] && this.ph <= SWIM.catch[1]; }

  /** A stroke: returns its quality, 0 (rushed or late) to 1 (right in the catch). */
  stroke() {
    if (this.done) return 0;
    const [a, b] = SWIM.catch, q = this.inCatch ? 1 - Math.abs(this.ph - (a + b) / 2) / ((b - a) / 2) * 0.4 : this.ph > b ? 0.4 : this.ph * 0.3;
    this.v = Math.min(SWIM.max, this.v + (this.inCatch ? SWIM.gainCatch * q : SWIM.gain * q));
    this.ph = 0;
    if (WALL.pool.length - this.into < SWIM.turn) this.tumble = true;
    return q;
  }

  /** Advances dt seconds; returns 'turn' or 'open' when a length ends, 'done' at the finish. */
  step(dt) {
    if (this.done) return null;
    this.ph = Math.min(1, this.ph + dt / SWIM.cycle);
    this.v += (SWIM.base - this.v) * (1 - Math.exp(-SWIM.drag * dt));
    this.d += this.v * dt;
    if (this.d < (this.length + 1) * WALL.pool.length) return null;
    this.length++;
    if (this.done) { this.d = this.total; return 'done'; }
    const kind = this.tumble ? 'turn' : 'open';
    this.v = this.tumble ? Math.min(SWIM.max, this.v + SWIM.push) : SWIM.open;
    this.tumble = false;
    return kind;
  }
}
