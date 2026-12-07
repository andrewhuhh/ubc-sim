// The Transcript (server/transcript.js): milestones as UBC courses worth credits, and the year standing they add up to.
// A course passes when a server-raised fact (transcript.js factsOf) reaches `need`. Facts: fish, species, rare, epic,
// legendary (fishbook catches, by tier and up), spots and rods (player_stats zone:* and rod:* with a catch), race, race:vs,
// race:win, routes (race courses with a finish), rounds and games (casino rounds and games played, never wins), friends,
// bus (fares tapped), home (holds a room), study and study:min (rewarded study sessions and their minutes), del, del:ontime,
// del:mid and del:far (Courier deliveries). Only facts the server raises itself; funnel beacons never count.

/** Credits for a course unless it sets `cr`. */
export const CREDIT = 3;
/** Credits at which each year's standing starts (UBC's 24 / 48 / 72), and graduation. */
export const YEARS = [0, 24, 48, 72];
export const GRAD = 120;

export const COURSES = [
  { id: 'biol111', code: 'BIOL 111', name: 'Land 10 fish', fact: 'fish', need: 10 },
  { id: 'biol112', code: 'BIOL 112', name: 'Land 100 fish', fact: 'fish', need: 100 },
  { id: 'biol210', code: 'BIOL 210', name: 'Land 500 fish', fact: 'fish', need: 500 },
  { id: 'biol410', code: 'BIOL 410', name: 'Land 2,000 fish', fact: 'fish', need: 2000, cr: 6 },
  { id: 'biol140', code: 'BIOL 140', name: 'Catch a Rare fish', fact: 'rare', need: 1 },
  { id: 'biol240', code: 'BIOL 240', name: 'Catch an Epic fish', fact: 'epic', need: 1 },
  { id: 'biol340', code: 'BIOL 340', name: 'Catch a Legendary fish', fact: 'legendary', need: 1, cr: 6 },
  { id: 'biol204', code: 'BIOL 204', name: 'Fish 3 spots', fact: 'spots', need: 3 },
  { id: 'biol205', code: 'BIOL 205', name: 'Fish 6 spots', fact: 'spots', need: 6 },
  { id: 'biol230', code: 'BIOL 230', name: 'Catch 15 species', fact: 'species', need: 15 },
  { id: 'biol330', code: 'BIOL 330', name: 'Catch 30 species', fact: 'species', need: 30 },
  { id: 'biol260', code: 'BIOL 260', name: 'Fish with 2 rods', fact: 'rods', need: 2 },
  { id: 'kin110', code: 'KIN 110', name: 'Finish a race', fact: 'race', need: 1 },
  { id: 'kin120', code: 'KIN 120', name: 'Finish 10 races', fact: 'race', need: 10 },
  { id: 'kin250', code: 'KIN 250', name: 'Finish 50 races', fact: 'race', need: 50 },
  { id: 'kin190', code: 'KIN 190', name: 'Race 5 times against others', fact: 'race:vs', need: 5 },
  { id: 'kin115', code: 'KIN 115', name: 'Win a race against someone', fact: 'race:win', need: 1 },
  { id: 'kin215', code: 'KIN 215', name: 'Win 10 races', fact: 'race:win', need: 10 },
  { id: 'kin230', code: 'KIN 230', name: 'Finish 3 courses', fact: 'routes', need: 3 },
  { id: 'kin330', code: 'KIN 330', name: 'Finish every course', fact: 'routes', need: 9, cr: 6 },
  { id: 'econ101', code: 'ECON 101', name: 'Play 10 casino rounds', fact: 'rounds', need: 10 },
  { id: 'econ120', code: 'ECON 120', name: 'Play 50 casino rounds', fact: 'rounds', need: 50 },
  { id: 'econ102', code: 'ECON 102', name: 'Play 3 casino games', fact: 'games', need: 3 },
  { id: 'econ210', code: 'ECON 210', name: 'Play every casino game', fact: 'games', need: 7 },
  { id: 'arts001', code: 'ARTS 001', name: 'Make a friend', fact: 'friends', need: 1 },
  { id: 'arts100', code: 'ARTS 100', name: 'Make 5 friends', fact: 'friends', need: 5 },
  { id: 'arts200', code: 'ARTS 200', name: 'Make 10 friends', fact: 'friends', need: 10 },
  { id: 'geog101', code: 'GEOG 101', name: 'Ride the bus', fact: 'bus', need: 1 },
  { id: 'geog102', code: 'GEOG 102', name: 'Ride the bus 10 times', fact: 'bus', need: 10 },
  { id: 'geog210', code: 'GEOG 210', name: 'Ride the bus 50 times', fact: 'bus', need: 50 },
  { id: 'plan100', code: 'PLAN 100', name: 'Rent a room', fact: 'home', need: 1 },
  { id: 'libr100', code: 'LIBR 100', name: 'Finish a study session', fact: 'study', need: 1 },
  { id: 'libr200', code: 'LIBR 200', name: 'Finish 10 study sessions', fact: 'study', need: 10 },
  { id: 'libr300', code: 'LIBR 300', name: 'Study 10 hours', fact: 'study:min', need: 600, cr: 6 },
  { id: 'comm101', code: 'COMM 101', name: 'Make a delivery', fact: 'del', need: 1 },
  { id: 'comm110', code: 'COMM 110', name: 'Make 10 deliveries', fact: 'del', need: 10 },
  { id: 'comm250', code: 'COMM 250', name: 'Make 50 deliveries', fact: 'del', need: 50, cr: 6 },
  { id: 'comm120', code: 'COMM 120', name: 'Deliver 25 on time', fact: 'del:ontime', need: 25 },
  { id: 'comm210', code: 'COMM 210', name: 'Deliver 5 across campus', fact: 'del:mid', need: 5 },
  { id: 'comm310', code: 'COMM 310', name: 'Deliver 5 far', fact: 'del:far', need: 5 },
];

export const BY_ID = Object.fromEntries(COURSES.map((c) => [c.id, c]));
export const creditOf = (c) => c?.cr ?? CREDIT;
/** Credits from a list of passed course ids (unknown ids, from a retired course, count nothing). */
export const creditsOf = (ids) => ids.reduce((n, id) => n + (BY_ID[id] ? creditOf(BY_ID[id]) : 0), 0);
/** The year standing (1 to 4) for a credit total; graduation is credits >= GRAD. */
export const yearOf = (credits) => YEARS.reduce((y, at, i) => (credits >= at ? i + 1 : y), 1);

const ORD = ['1st', '2nd', '3rd', '4th'];
/** A standing's label: "2nd year", or "Alum '26" from the graduation time (Vancouver year). */
export const standingLabel = (st) => (st?.alum != null ? "Alum '" + String(new Date(st.alum - 8 * 3600e3).getUTCFullYear()).slice(2) : (ORD[(st?.year || 1) - 1] || ORD[0]) + ' year');
