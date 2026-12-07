// Ground layers, bottom to top: the lift in metres above the terrain of every surface draped on it. Overlapping ground
// that shares a lift z-fights, so each layer has its own, at least 1 mm from the next (vertex rounding is about 0.1 mm).
// Areas (AREA_STYLE) sit below 0.09. Within the ground mesh each road type is lifted again by its surface colour,
// so a paver path meeting an asphalt one, or a trail meeting a path, never shares a plane. Decal meshes above the ground
// also carry a polygon offset (render/depthoffset.js applies it under the logarithmic depth buffer), ordering them at range.

/** Road ribbons: the type's base and the step per surface colour (SURFACE_ORDER). */
export const ROAD_LIFT = { road: 0.1, path: 0.107, steps: 0.117 };
const SURFACE_STEP = { road: 0.001, path: 0.0015, steps: 0.001 };
/** Surface colours (sRGB hex) in lift order; the type's own colour, absent here, takes the base. */
const SURFACE_ORDER = ['#a99a80', '#ab987e', '#d4cec3', '#c3bfb6', '#a77a50', '#b8b1a1'];

/** Area fills: colour and lift. */
export const AREA_STYLE = {
  farm: { color: '#b2bd85', y: 0.01 },
  grass: { color: '#86ab62', y: 0.016 },
  park: { color: '#7fa55c', y: 0.022 },
  garden: { color: '#78a258', y: 0.028 },
  scrub: { color: '#718e56', y: 0.034 },
  wood: { color: '#61814b', y: 0.04 },
  dirt: { color: '#ab987e', y: 0.046 },
  sand: { color: '#e4d4aa', y: 0.052 },
  pitch: { color: '#6aaa50', y: 0.058 },
  track: { color: '#b6654e', y: 0.064 },
  parking: { color: '#a2a2a0', y: 0.07 },
  plaza: { color: '#d4cec3', y: 0.076 },
  pool: { color: '#5cbfdd', y: 0.082 },
  water: { color: '#4e8caf', y: 0.088 },
};

/** Road ribbons by type: colour and base lift. */
export const ROAD_STYLE = {
  road: { color: '#5c6065', y: ROAD_LIFT.road },
  path: { color: '#dbd3c5', y: ROAD_LIFT.path },
  steps: { color: '#c2b9a8', y: ROAD_LIFT.steps },
};

/** Decals, each above every road ribbon (the highest is steps + 6 steps = 0.123). */
export const DECAL_LIFT = {
  gravel: 0.127, // utility compounds
  markBase: 0.128, // bus-lane red and coloured crosswalks, under the lines on them
  parking: 0.13,
  mark: 0.132, // road lines, crosswalk stripes, lane symbols
  sports: 0.132, // pitch fills; their lines sit 14 mm higher
  kerb: 0.138, // kerb ramp pads; aprons 4 mm lower, tactile domes 2 mm higher
};

/** Polygon offset factor per decal mesh, so a later layer wins at range: pads, then paint, then kerbs. */
export const DECAL_OFFSET = { pad: -1, paint: -2, kerb: -3 };

/** The lift of a road ribbon of type `t` drawn in colour `hex`. */
export function roadLift(t, hex) {
  const k = SURFACE_ORDER.indexOf(hex) + 1;
  return (ROAD_LIFT[t] ?? ROAD_LIFT.road) + k * (SURFACE_STEP[t] ?? SURFACE_STEP.road);
}
