// Activities, their map pins and their spawns keep EDGE_MARGIN inside the safe rect (bounddata.js SAFE), the edge past
// which the return countdown runs; tools/edge-check.mjs holds every registry and derived spot to it.
import { SAFE, beyond } from './bounddata.js';

/** How far (m) inside the safe rect an activity, its map pin or its spawn must sit. */
export const EDGE_MARGIN = 60;

/** Distance (m) from x, z in to the nearest side of the safe rect; negative outside. */
export const edgeDistance = (x, z) => -beyond(SAFE, x, z, true);

/** True when x, z is at least EDGE_MARGIN inside the safe rect. */
export const clearOfEdge = (x, z) => edgeDistance(x, z) >= EDGE_MARGIN;
