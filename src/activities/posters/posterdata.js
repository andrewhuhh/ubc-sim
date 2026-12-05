// Posters in the world (activities/posters/posters.js): how far they load, draw and can be aimed at. The server's
// rules (size, limits, the fountain keep circle) are POSTERS in net/protocol.js. Pure, so tools can import it.

export const POSTER_WORLD = {
  /** Within this many metres a poster draws its own baked texture; beyond, a plain sheet shared by every poster. */
  near: 16,
  /** Baked textures kept at once, nearest first. */
  textures: 12,
  /** How often the list of the tiles around the player is asked for again, in ms. */
  refresh: 60e3,
  /** How far the placing ray reaches from the eye, and how far from the player the poster may land, in metres. */
  aim: 4.5,
  reach: 4,
  /** Lift off the surface, against z-fighting, in metres. */
  lift: 0.012,
  /** A wall is within this of vertical (|ny|); the ground is at least `floor` up. Ceilings and steep slopes are refused. */
  wall: 0.3,
  floor: 0.8,
  /** The corner probes must find the surface within this of the centre's depth, so the sheet lies flush. */
  flush: 0.12,
  /** Two posters' centres must be at least this far apart. */
  gap: 0.5,
  /** E reach to look at a poster; the close-up's nearest eye, and the margin it leaves around the sheet on screen. */
  look: 3,
  eye: 0.85,
  frame: 1.3,
};
