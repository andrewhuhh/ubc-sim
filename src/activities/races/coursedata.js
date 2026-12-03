// Race courses, run by the Race Durable Object (server/race.js) through racerules.js: each is
// { id, name, loop?, gates: [[x, z, heading], ...] } with the start gate first. `hit` is how close (m) a racer must pass a
// gate's centre for it to count.
import { WALL } from '../rec/recdata.js';
import { stormCourses } from '../rec/stormrules.js';

export const COURSES = [...stormCourses(WALL.top)];

export const GATE = { hit: 6.5 };
