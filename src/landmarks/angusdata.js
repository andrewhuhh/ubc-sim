// Henry Angus Building (UBC Sauder, 2053 Main Mall) and the David Lam Management Research Centre (2033 Main Mall) joined
// to its north end: the plan and heights their landmark (angus.js) and the Sauder interior (interiors/places/sauder.js)
// share. Local metres (s, t) in a frame squared to the Main Mall wall: s runs along Main Mall toward University Boulevard,
// t away from the Mall. Heights are metres over Level 1 (the Main Mall entrance), the door level.
//
// OSM traces the recessed ground floor of the long bar, so the storeys over it, which reach out over the colonnade to the
// face of the north block, are parts of their own here. The outline of the upper floors and the parts of the Lam Centre
// come from the site plan and elevations of UBC development permit DP13033 (A101 to A105), scaled on the footprint; the
// floor heights, the roof and the tower from the south elevation in the 2023 Sauder expansion permit set (A302); the
// facades from the photographs named in angus.js.
export const ANGUS = {
  name: 'Henry Angus Building',
  id: 9162,
  lam: 9163,
  frame: { x: -686.4263, z: -506.3088, a: 1.0747814, L: 101.2, W: 58 },
  /** Level 0 (the basement) to Level 4, and the flat roof over them. */
  levels: [-3.6, 0, 4.3, 8, 11.7],
  h: { soffit: 3.7, upper: 7.5, roof: 15.4, parapet: 16.1, tower: 28.6, addition: 17.4 },
  /** The ground floor's outline as OSM has it, the check that the record is still the one this plan was drawn on. */
  ring: [18.3, -3.8, 24.4, -3.7, 24.1, 28.5, 39.9, 28.5, 40.1, -3.7, 45.9, -4.6, 46.2, -23.6, -25.7, -23.6, -31.2, -28.9, -43.6, -29.1, -44, 15, -31.7, 15, -31.6, 10.9, -23.2, 11, -23.1, 2.2, -19.4, 2.3, -19.4, -3.9, -15, -4, -15.2, 17.3, 18.1, 17.5],
  /** The Main Mall face of the storeys over the colonnade, and the ground floor's wall behind it. */
  face: -29.1,
  wall: -23.6,
  /** The parts past the ground floor's outline: the glazed bay by the north block (every floor), the storeys over the
   *  colonnade and the University Boulevard corner (from Level 2) and the top two floors' overhang there (from Level 3). */
  bay: [-25.7, -23.6, -31.2, -28.9, -21, -29.1, -21, -23.6],
  over: [-21, -23.6, -21, -29.1, 47.8, -29.1, 47.8, -4.6, 45.9, -4.6, 46.2, -23.6],
  end: [47.8, -29.1, 50.6, -29.1, 50.6, -4.6, 47.8, -4.6],
  /** The office tower on the ground floor's own corners. */
  tower: [24.4, -3.7, 24.1, 28.5, 39.9, 28.5, 40.1, -3.7],
};

/** The David Lam Centre, on the same frame and heights. */
export const LAM = {
  ring: [-106.2, -4.8, -103.1, -1.6, -100.3, -0.1, -96.2, 0.1, -96.2, 3.5, -89.3, 3.2, -89.2, 7.5, -56.9, 7.4, -56.9, -4, -43.9, -3.9, -43.8, -21.4, -56.8, -21.5, -56.8, -25, -89.2, -24.9, -89.1, -21, -97, -20.3, -98.2, -18.7, -98.7, -16.3, -101, -16.4, -104.8, -13.7, -106.8, -9.2],
  /** The brick block with the link behind the glass octagon, and the single-storey library round the north end. */
  block: [-89.3, 3.2, -89.2, 7.5, -56.9, 7.4, -56.9, -4, -43.9, -3.9, -43.8, -21.4, -56.8, -21.5, -56.8, -25, -89.2, -24.9, -89.1, -21],
  library: [-89.1, -21, -97, -20.3, -98.2, -18.7, -98.7, -16.3, -101, -16.4, -104.8, -13.7, -106.8, -9.2, -106.2, -4.8, -103.1, -1.6, -100.3, -0.1, -96.2, 0.1, -96.2, 3.5, -89.3, 3.2],
  /** What stands over the brick: the set-back metal storey and the link's top floor. */
  attic: [-84.8, -23.6, -57.2, -23.6, -57.2, 6, -84.8, 6],
  link: [-56.8, -21.5, -43.8, -21.4, -43.9, -3.9, -56.9, -4],
  octagon: { s: -48.7, t: -27.2, r: 5 },
  /** hall: the top of the ground floor, where the library's roof starts to climb. */
  h: { eave: 3.5, hall: 4, brick: 13.65, roof: 16.1, ridge: 22.8, octagon: 19.55 },
};

const { x: X, z: Z, a: A } = ANGUS.frame, C = Math.cos(A), N = Math.sin(A);

/** World [x, z] of local (s, t). */
export const at = (s, t) => [X + C * s - N * t, Z + N * s + C * t];

/** Local [s, t] of world (x, z). */
export const local = (x, z) => [(x - X) * C + (z - Z) * N, (z - Z) * C - (x - X) * N];

/** A flat local ring in world coordinates. */
export const world = (ring) => ring.flatMap((v, i) => (i % 2 ? [] : at(v, ring[i + 1])));
