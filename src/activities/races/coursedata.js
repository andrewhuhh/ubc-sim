// Race courses, run by the Race Durable Object (server/race.js) through racerules.js. Each course is
// { id, name, kind, par?, cap?, grace?, max?, laps? | passes?, loop?, r?, gates } with the start first. A gate is
// [x, z] or { x, z, y?, band?, floor?, r? }: `r` is how close (m) a racer must pass its centre (the course's `r`, else
// GATE.hit); an aerial gate with `y` and `band` also needs the racer within `band` m of that height, and a gate with
// `floor` needs them at or above that height. `par` is the target time (ms) that sizes the time cap and the finish
// grace; `cap` and `grace` (ms) set them outright, and `max` sets the player limit (RACE.max by default). `rev` starts a
// fresh leaderboard (racerules.js version) when the route changes without its gates moving. A loop comes
// back through the start; `laps` repeats it; `passes` runs out and back, alternating, ending at the start on an odd
// count. `kind` is what a racer races in: car (a coupe, a club loaner or their own), bike (their own bike) or foot. `fun` is the race's mode:
// true races in Fun mode, anything else in Standard; the Race object tells every entrant at the countdown and the game
// holds it until they finish or leave. `grid` ([x, z, heading in degrees]) places the start line the starting grid
// (grid.js) lines up behind; without it the line is the start gate facing the next gate.
// A club meetup (activities/races/meets.js) has its `club` and colour, the organiser players join at (`meet`: [x, z,
// heading in degrees]) and what they say (`lines`), its props (`dress`: [prop, [x, z, heading], ...args], built by
// meetdress.js), runners warming up there (`group`: [x, z, heading] each), the checkpoint marker style (`posts`, a key of
// meetdress.js POSTS) and the meetup area ([x, z, radius]) a lobby member has to stay in (`lot`). A car meet's loan
// coupes are parked as world data (world/parkingdata.js `loan`). A parkour line (`kind: 'parkour'`, races/lines.js) is a hidden
// Fun-mode run whose checkpoints count on x and z alone, at any height: `cue` is the start players discover ([x, z, y?]), `lobby`
// the start zone ([x, z, radius, floor?]) a lobby member stays in, `hang` the crew hanging out there ([x, z, heading]), `talk`
// what they say and
// `rig` the fixed swing anchors along it: ['mast', x, z, roof] on a roof, ['crane', x, z, ground, height, jibX, jibZ].
// Checkpoints come from the approved course design (handoffs/course-design/checkpoints.csv); Storm the Wall's from
// rec/stormrules.js.
import { WALL } from '../rec/recdata.js';
import { stormCourses } from '../rec/stormrules.js';

export const COURSES = [
  {
    id: 'grandloop', name: 'Marine Drive Grand Loop', kind: 'car', club: 'Point Grey Coupe Club', par: 390000, laps: 2, loop: true, r: 12,
    gates: [[-990.4, -946.5], [-1167.5, -400.4], [-837.6, 49.1], [-499.7, 503.7], [-122.5, 965.7], [337.3, 1355.6], [779.3, 1721.7], [883.6, 1172.1], [646.6, 618.5], [356.7, 105.7], [60.9, -415.9], [-66.3, -867.7], [-217.7, -1429.8], [-717.2, -1156.5]],
    grid: [-990.4, -946.5, -53], meet: [-1014.1, -966.2, 38.8], dress: [['canopy', [-1019.5, -965.1, 38.8]]], lot: [-1003.6, -978, 45], color: '#2b4f7a', posts: 'cones',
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
    meet: [1060.5, -305.5, 120], dress: [['banner', [1058.5, -301, 120]], ['rack', [1055, -294.5, 30], 3], ['board', [1061.5, -307, 100]]], lot: [1065, -302, 26], color: '#3f6b3a', posts: 'tape',
    lines: ['Saturday gravel. Bring your own bike, the forest does the rest.', 'Iron Knee into Powerline by the little connector. Watch the roots.', 'Look for the orange tape, stakes either side.'],
  },
  {
    id: 'stairs', name: 'Wreck Beach Stairs', kind: 'foot', club: 'UBC Run Club', par: 471000, loop: true, r: 7,
    gates: [[-868.2, -978.8], [-1048.8, -942.4], [-1216.1, -928.9], [-1359.2, -842.7], [-1431.8, -608.4], [-1332.1, -400.5], [-1233.2, -192.9], [-1087.7, -329.3], [-1159.7, -527.4], [-1058.5, -684.9], [-956.8, -853.1]],
    meet: [-860.5, -981, -70], dress: [['flag', [-855.5, -987, -70]], ['table', [-856.5, -983, -70]]], group: [[-861, -976.5, -110], [-857, -977.5, -150], [-863.5, -984.5, -40], [-853.5, -980.5, -80]], lot: [-861, -980, 26], color: '#a6192e', posts: 'stake',
    lines: ['Saturday stairs. Down Trail 4, along the sand, up Trail 6.', 'Save something for the top flights.', 'Volunteers at the top and bottom of both staircases.'],
  },
  {
    id: 'skyline', name: 'Skyline', kind: 'parkour', crew: 'Skyline crew', par: 454000, r: 8, hidden: true, fun: true, rev: 2,
    gates: [[-339, -1010], [-380, -962], [-500, -995], [-545, -897], [-650, -893], [-667, -757], [-773, -678], [-835, -711], [-700, -560], [-565, -278], [-714, -349], [-835, -304], [-757, -65], [-535, -31], [-480, 16], [-511, 142], [-350, 330], [-224, 502], [-66, 663], [250, 690], [548, 641], [693, 640], [958, 567], [977, 640], [992, 706], [1013, 775], [918, 1057], [1000, 1250], [1088, 1357], [1002, 1421], [1000, 1700], [900, 1800], { x: 794, z: 1939, r: 10 }],
    cue: [-335.5, -1006.5, 140.2], lobby: [-339, -1010, 22, 135.6], hang: [[-337.5, -1003.5, 200]],
    talk: ['Roof to roof across campus, then down to the farm.', 'Swing where you can. The cranes hold.', 'Follow the light.'],
    rig: [
      ['mast', -373, -971, 140.2], ['crane', -429, -1017, 86.6, 86, -440, -978.5], ['mast', -652, -881, 130.1], ['mast', -666.5, -757.5, 122.4],
      ['mast', -829, -307, 134], ['crane', -798, -171, 79.3, 86, -785.6, -133], ['crane', -690, -55, 81, 85, -650.5, -49], ['mast', -500, -10, 146.2],
      ['mast', 673, 636, 106.3], ['mast', 977, 630, 153.4], ['mast', 985, 700, 145.1], ['mast', 1000, 765, 138.9], ['crane', 971, 918, 72.2, 91, 958.3, 955.9], ['mast', 1059, 1370, 71.5],
    ],
  },
  {
    id: 'traverse', name: 'Point Grey Traverse', kind: 'parkour', crew: 'Beach crew', par: 467000, r: 8, hidden: true, fun: true,
    gates: [[-1258.5, -201.5], [-1423.4, -491.1], [-1250, -850], [-1180, -950], [-1108, -991], [-962, -1204], [-900, -1340], [-896, -1439], [-624.5, -1656.6], [-390.5, -1917.5], [-92.2, -2091.3], [175, -2125], [400, -2075], [650, -2040], [860, -1990], [870, -1860], [893.5, -1561.4], [1008.5, -1254.4], [1150.6, -1008.5], [1100, -560], [1070, -390], [1132.3, -60.6], { x: 1150.4, z: 240.7, r: 10 }],
    cue: [-1258.5, -201.5], grid: [-1263.4, -210.2, -150.3], hang: [[-1261, -203.5, 70], [-1259.5, -198.5, 150]], lobby: [-1258.5, -201.5, 30],
    talk: ['Bluff, the museum, the whole north beach, then up the canyon.', 'Stay off the sand where you can swing.', 'Follow the light.'],
  },
  ...stormCourses(WALL.top),
];

/** The meetups in the place index, so search and the map find them. */
export const MEET_PLACES = COURSES.filter((c) => c.meet).map((c) => ({ name: c.club + ' meet · ' + c.name, x: c.meet[0], z: c.meet[1], kind: 'club' }));

export const GATE = { hit: 6.5 };
