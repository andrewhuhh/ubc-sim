// Race courses, run by the Race Durable Object (server/race.js) through racerules.js. Each course is
// { id, name, kind, par?, cap?, grace?, max?, laps? | passes?, loop?, r?, gates } with the start first. A gate is
// [x, z] or { x, z, y?, band?, floor?, r? }: `r` is how close (m) a racer must pass its centre (the course's `r`, else
// GATE.hit); an aerial gate with `y` and `band` also needs the racer within `band` m of that height, and a gate with
// `floor` needs them at or above that height. `par` is the target time (ms) that sizes the time cap and the finish
// grace; `cap` and `grace` (ms) set them outright, and `max` sets the player limit (RACE.max by default). A loop comes
// back through the start; `laps` repeats it; `passes` runs out and back, alternating, ending at the start on an odd
// count. `kind` is what a racer races in: car (a club coupe), bike (their own bike) or foot.
// A club meetup (activities/races/meets.js) has its `club` and colour, the organiser players join at (`meet`: [x, z,
// heading in degrees]) and what they say (`lines`), its props (`dress`: [prop, [x, z, heading], ...args], built by
// meetdress.js), runners warming up there (`group`: [x, z, heading] each), the checkpoint marker style (`posts`, a key of
// meetdress.js POSTS) and the meetup area ([x, z, radius]) a lobby member has to stay in (`lot`). A car meet's loan
// coupes are parked as world data (world/parkingdata.js `loan`).
// Checkpoints come from the approved course design (handoffs/course-design/checkpoints.csv); Storm the Wall's from
// rec/stormrules.js.
import { WALL } from '../rec/recdata.js';
import { stormCourses } from '../rec/stormrules.js';

export const COURSES = [
  {
    id: 'grandloop', name: 'Marine Drive Grand Loop', kind: 'car', club: 'Point Grey Coupe Club', par: 390000, laps: 2, loop: true, r: 12,
    gates: [[-990.4, -946.5], [-1167.5, -400.4], [-837.6, 49.1], [-499.7, 503.7], [-122.5, 965.7], [337.3, 1355.6], [779.3, 1721.7], [883.6, 1172.1], [646.6, 618.5], [356.7, 105.7], [60.9, -415.9], [-66.3, -867.7], [-217.7, -1429.8], [-717.2, -1156.5]],
    meet: [-1014.1, -966.2, 38.8], dress: [['canopy', [-1019.5, -965.1, 38.8]]], lot: [-1003.6, -978, 45], color: '#2b4f7a', posts: 'cones',
    lines: ['Club coupes are on us. Bring them back with all four wheels.', '2 laps. Marshals every six hundred metres.', 'Traffic? Drive like it is not there. Tonight it is not.'],
  },
  {
    id: 'hillclimb', name: 'Spanish Banks Hillclimb', kind: 'car', club: 'Spanish Banks Touge Club', par: 299000, passes: 3, r: 12,
    gates: [[1518, -1866], [926.9, -1958.3], [346, -2069.4], [-199.3, -1894.3], [-609.8, -1498.2], [-871.9, -1037.1], [-1156.4, -543.6], [-1057.2, -313.6]],
    meet: [1494, -1880.5, 90], dress: [['canopy', [1488, -1878.3, 180]]], lot: [1515, -1882, 45], color: '#2b4f7a', posts: 'cones',
    lines: ['Club coupes are on us. Bring them back with all four wheels.', 'Up to the Trail 6 lot, back down, up again.', 'Traffic? Drive like it is not there. Tonight it is not.'],
  },
  {
    id: 'crit', name: 'South Campus Road Loop', kind: 'bike', club: 'Thunderbird Cycling Club', par: 424000, laps: 2, loop: true, r: 9,
    gates: [[-438.3, -552.3], [-743.6, -347.5], [-621.1, -0.6], [-710.2, 288.6], [-557.6, 588.3], [-394.6, 937.9], [-102.4, 1206.5], [246.6, 1393.8], [289, 1315.3], [-13.4, 1055.9], [18.7, 818.2], [197.3, 578.7], [6.3, 223.9], [-182.1, -102.8]],
    meet: [-451, -555.5, 72], dress: [['canopy', [-458, -558, 72]], ['rack', [-462.5, -549, 162], 5]], lot: [-448, -555, 32], color: '#0055b7', posts: 'flag',
    lines: ['Wednesday crit. Your own bike, two laps of south campus.', 'Hairpin at the bottom of Old Marine. Brake before it, not in it.', 'Volunteers with blue flags on every corner.'],
  },
  {
    id: 'gravel', name: 'Pacific Spirit Gravel', kind: 'bike', club: 'Pacific Spirit Gravel Collective', par: 216000, loop: true, r: 8,
    gates: [[1073.1, -309.7], [1376.1, -46.1], [1217.8, 6.3], [1162.7, 244.1], [1406, 487.2], [1529.3, 841.3], [1544.4, 1202.2], [1184.5, 1191.9], [1188.2, 843.9], [1053, 481.5], [949.1, 271], [934.8, 11.4], [1134.6, -64.2]],
    meet: [1064.5, -303.5, 120], dress: [['banner', [1058.5, -301, 120]], ['rack', [1055, -294.5, 30], 3], ['board', [1061.5, -307, 100]]], lot: [1065, -302, 26], color: '#3f6b3a', posts: 'tape',
    lines: ['Saturday gravel. Bring your own bike, the forest does the rest.', 'Iron Knee into Powerline by the little connector. Watch the roots.', 'Look for the orange tape, stakes either side.'],
  },
  {
    id: 'stairs', name: 'Wreck Beach Stairs', kind: 'foot', club: 'UBC Run Club', par: 471000, loop: true, r: 7,
    gates: [[-868.2, -978.8], [-1048.8, -942.4], [-1216.1, -928.9], [-1359.2, -842.7], [-1431.8, -608.4], [-1332.1, -400.5], [-1233.2, -192.9], [-1087.7, -329.3], [-1159.7, -527.4], [-1058.5, -684.9], [-956.8, -853.1]],
    meet: [-860.5, -981, -70], dress: [['flag', [-855.5, -987, -70]], ['table', [-856.5, -983, -70]]], group: [[-861, -976.5, -110], [-857, -977.5, -150], [-863.5, -984.5, -40], [-853.5, -980.5, -80]], lot: [-861, -980, 26], color: '#a6192e', posts: 'stake',
    lines: ['Saturday stairs. Down Trail 4, along the sand, up Trail 6.', 'Save something for the top flights.', 'Volunteers at the top and bottom of both staircases.'],
  },
  ...stormCourses(WALL.top),
];

/** The meetups in the place index, so search and the map find them. */
export const MEET_PLACES = COURSES.filter((c) => c.meet).map((c) => ({ name: c.club + ' meet · ' + c.name, x: c.meet[0], z: c.meet[1], kind: 'club' }));

export const GATE = { hit: 6.5 };
