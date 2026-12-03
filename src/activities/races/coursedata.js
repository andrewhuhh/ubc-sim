// Race courses, run by the Race Durable Object (server/race.js) through racerules.js. Each course is
// { id, name, kind, par, laps? | passes?, loop?, r?, gates } with the start first. A gate is [x, z] or
// { x, z, y?, band?, r? }: `r` is how close (m) a racer must pass its centre (the course's `r`, else GATE.hit), and an
// aerial gate with `y` and `band` also needs the racer within `band` m of that height. `par` is the target time (ms)
// that sizes the time cap and the finish grace. A loop comes back through the start; `laps` repeats it; `passes`
// runs out and back, alternating, ending at the start on an odd count. `meet` is where players join (the marshal),
// `lot` the meetup's radius (m), and `coupes` the loan coupes parked there ([x, z, heading in degrees]).
// Checkpoints come from the approved course design (handoffs/course-design/checkpoints.csv).
export const COURSES = [
  {
    id: 'grandloop', name: 'Marine Drive Grand Loop', kind: 'car', club: 'Point Grey Coupe Club', par: 390000, laps: 2, loop: true, r: 12,
    gates: [[-990.4, -946.5], [-1167.5, -400.4], [-837.6, 49.1], [-499.7, 503.7], [-122.5, 965.7], [337.3, 1355.6], [779.3, 1721.7], [883.6, 1172.1], [646.6, 618.5], [356.7, 105.7], [60.9, -415.9], [-66.3, -867.7], [-217.7, -1429.8], [-717.2, -1156.5]],
    meet: [0, 0], lot: 40, coupes: [],
  },
  {
    id: 'hillclimb', name: 'Spanish Banks Hillclimb', kind: 'car', club: 'Spanish Banks touge night', par: 299000, passes: 3, r: 12,
    gates: [[1518, -1866], [926.9, -1958.3], [346, -2069.4], [-199.3, -1894.3], [-609.8, -1498.2], [-871.9, -1037.1], [-1156.4, -543.6], [-1057.2, -313.6]],
    meet: [0, 0], lot: 40, coupes: [],
  },
];

export const GATE = { hit: 6.5 };
