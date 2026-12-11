// Where quest NPCs stand (AGA-531), placed by Mapper and checked by tools/spots-check.mjs; nothing else places them.
// Pure data: questdata.js, the Worker and the tools import it.
import { HUB } from '../../interiors/hubdata.js';

/**
 * A stand point's clearance (m) by body: no building, collider, tree, carriageway, bench or seat within it, so the
 * body never clips and a player (0.36 m) walks round it. `mascot`: the Thunderbird's suit, its head and wings out to
 * 0.55 m, plus the player's radius and a step; `human`: the ordinary cast body. `cast`: the gap (m) kept to any other
 * cast NPC on top of both clearances. `talk`: where the checker stands a talking player, this far out along `face`.
 */
export const CLEAR = { mascot: 1.2, human: 0.9, cast: 1.5, talk: 1.4 };

/**
 * The stand points, by key: x, z (world m; a realm spot keeps its hub's world x and z, interiors/hubdata.js), y only
 * where the ground isn't the terrain (a realm spot: HUB.realmY plus its level; a roof spot: the roof, its whole r on it),
 * r the talk and reach radius the server checks a player's position against, clear the body's clearance (CLEAR; 0 for a
 * reach point no one stands on), face the body's heading (radians, 0 facing +z, as npc/cast.js heads a body), realm the
 * hub key of a spot inside a hub realm. skyline-lobby is beat 6's reach: coursedata.js's Skyline lobby (r 22) runs
 * 13 m past the East Tower's roof edge, so a reach check on x and z alone needs this r, and a floor check besides.
 */
export const SPOTS = {
  'nest-door': { x: -376, z: -625, r: 4, clear: CLEAR.mascot, face: 0.5 },
  'nest-in': { x: -376, z: -649, y: HUB.realmY, r: 4, clear: CLEAR.mascot, face: 0.39, realm: 'nest' },
  'fsc-door': { x: -320.3, z: -1.2, r: 4, clear: CLEAR.human, face: -1.794 },
  'farm-stand': { x: 512.1, z: 1099.2, r: 4, clear: CLEAR.human, face: 2.678 },
  'skyline-lobby': { x: -339, z: -1010, y: 140.2, r: 8, clear: 0, face: 0 },
};
