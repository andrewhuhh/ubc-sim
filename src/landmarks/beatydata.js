// Beaty Biodiversity Museum (Patkau Architects, 2010): the glass pavilion on Main Mall that holds the blue whale, the
// plan both its landmark and its interior are laid out on. OSM ring 5086 is this pavilion alone; the four storeys the
// press gives the Beaty Biodiversity Centre belong to the research building behind it (OSM ring 1111). Positions come
// from Patkau's published ground plan and section BB, registered on the OSM footprint by the research building's walls
// (0.6 m rms), the museum's visitor guide, accessibility and directions pages, and public photos (Mapper drive,
// reports/UBCS-394.md and handoffs/UBCS-394). Plan metres (u, v): from the ring's north-west corner, u along Main Mall
// toward the south end, v across toward the breezeway on the east. Heights are metres over the entry level, at Main
// Mall grade.

export const BEATY = {
  id: 5086,
  /** The ring's north-west corner (x, z) and the plan's +u (south along Main Mall) and +v (east) axes in the world. */
  o: [-485.6, -320.1],
  u: [0.473425, 0.880834],
  v: [0.882747, -0.469849],
  /** The ring's length along Main Mall and width across it. The real glass box runs from 2.6 m north of the ring to
   *  1.4 m short of its south end, and its east wall stands 2.9 m inside the ring (OSM takes in the breezeway's roof). */
  L: 53.0,
  W: 14.05,
  /** Entry level over Main Mall grade at the north door ("no lips or stairs to enter"), and the whale hall's lower
   *  floor (DP 2022 sections: B1 -4200 under the main floor). */
  lower: -4.2,
  /** The main door in the north end wall under the breezeway canopy (directions: "the front door is at the top of the
   *  ramp, under the breezeway"), and the south door to the cafe side ("both our main doors"). */
  doors: { north: [0, 12.0], south: [53.0, 6.6] },
  /** The whale hall: the void from the north landing to the top of the ramp, between the switchback ramp along the
   *  west glass and the walkway along the east glass. */
  hall: { u: [2.5, 33.7], v: [0, 10.3] },
};

/** World (x, z) of plan (u, v). */
export function plan(u, v) {
  return [BEATY.o[0] + BEATY.u[0] * u + BEATY.v[0] * v, BEATY.o[1] + BEATY.u[1] * u + BEATY.v[1] * v];
}

/** Plan (u, v) of world (x, z). */
export function toPlan(x, z) {
  const dx = x - BEATY.o[0], dz = z - BEATY.o[1];
  return [dx * BEATY.u[0] + dz * BEATY.u[1], dx * BEATY.v[0] + dz * BEATY.v[1]];
}
