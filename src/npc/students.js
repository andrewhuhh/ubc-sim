import * as THREE from 'three';
import { studentVoice } from './studentvoices.js';
import { pointInRing } from '../world/physics.js';
import { isClear } from '../world/clear.js';

function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const pick = (r, a) => a[Math.floor(r() * a.length)];
const shuffle = (r, a) => {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};
const H = 3600;

const FIRST = ['Priya', 'Jun', 'Maya', 'Ethan', 'Sofia', 'Liam', 'Aiko', 'Noah', 'Chloe', 'Arjun', 'Hannah', 'Mateo', 'Emily', 'Kai', 'Zara', 'Lucas', 'Mei', 'Owen', 'Isla', 'Ravi', 'Grace', 'Diego', 'Jasmine', 'Ben', 'Amara', 'Felix', 'Nadia', 'Sam', 'Leila', 'Tyler', 'Yuna', 'Marcus', 'Ava', 'Daniel', 'Simran', 'Theo', 'Olivia', 'Hiro', 'Fatima', 'Jack', 'Elena', 'Kofi', 'Ruby', 'Minh', 'Clara', 'Omar', 'Tessa', 'Wei', 'Naomi', 'Aidan', 'Anika', 'Jonah', 'Lucia', 'Seo-yeon', 'Gabriel', 'Harper', 'Ishaan', 'Mia', 'Rowan', 'Sara', 'Tariq', 'Wren', 'Xavier', 'Yasmin', 'Zoe', 'Callum', 'Esme', 'Dev', 'Ingrid', 'Malik', 'Nora', 'Quinn', 'Rafael', 'Talia', 'Victor', 'Willa', 'Ahmed', 'Bea', 'Cyrus', 'Dahlia'];
const LAST = ['Chen', 'Singh', 'Nguyen', 'Wong', 'Patel', 'Kim', 'Smith', 'Li', 'Martin', 'Tremblay', 'Gill', 'Lee', 'Brown', 'Wilson', 'Sandhu', 'Huang', 'Roy', 'Taylor', 'Park', 'Ali', 'Gagnon', 'Zhang', 'Campbell', 'Dhillon', 'Lam', 'Anderson', 'Thompson', 'Cheung', 'Fraser', 'Morales', 'Okafor', 'Tanaka', 'Silva', 'Ahmed', 'Nakamura', 'Grewal', 'MacDonald', 'Ho', 'Rossi', 'Kaur', 'Yamamoto', 'Leblanc', 'Johal', 'Wu', 'Murphy', 'Sato', 'Ivanova', 'Haddad', 'Mensah', 'Olsen', 'Dubois', 'Tran', 'Chopra', 'Reyes', 'Jansen', 'Kowalski', 'Bui', 'Arora', 'Lindqvist', 'Moreau'];

const ICICS = 'Institute For Computing, Information And Cognitive Systems / Computer Science';
const MAJORS = [
  ['Computer Science', 'CPSC', [ICICS, 'Hugh Dempster Pavillion']],
  ['Mechanical Engineering', 'MECH', ['Civil And Mechanical Engineering Building', 'Wayne & William White Engineering Design Centre']],
  ['Electrical Engineering', 'ELEC', ['MacLeod Building', 'Wayne & William White Engineering Design Centre']],
  ['Psychology', 'PSYC', ['Douglas T. Kenny Building']],
  ['Economics', 'ECON', ['Vancouver School of Economics', 'Buchanan Building Block A']],
  ['Commerce', 'COMM', ['Henry Angus Building']],
  ['Biology', 'BIOL', ['Life Sciences Centre', 'Biological Sciences Building', 'Michael Smith Laboratories']],
  ['Chemistry', 'CHEM', ['Chemistry Building', 'Chemistry Physics Building']],
  ['Physics', 'PHYS', ['Hennings Building', 'Hebb Building']],
  ['Mathematics', 'MATH', ['Mathematics Building', 'Leonard S. Klinck Building']],
  ['English', 'ENGL', ['Buchanan Tower', 'Buchanan Building Block B']],
  ['History', 'HIST', ['Buchanan Building Block D']],
  ['Political Science', 'POLI', ['Buchanan Building Block C']],
  ['Forestry', 'FRST', ['Forest Sciences Centre']],
  ['Land and Food Systems', 'LFS', ['HR MacMillan Building', 'Food, Nutrition and Health Building']],
  ['Kinesiology', 'KIN', ['Robert F. Osborne Centre - Unit 1', 'War Memorial Gym']],
  ['Music', 'MUSC', ['Music Building']],
  ['Geography', 'GEOG', ['Geography Building']],
  ['Earth and Ocean Sciences', 'EOSC', ['Earth Sciences Building']],
  ['Law', 'LAW', ['Allard School of Law']],
  ['Pharmacy', 'PHAR', ['Pharmaceutical Sciences Building']],
  ['Education', 'EDUC', ['Neville Scarfe Building']],
  ['Architecture', 'ARCH', ['Frederic Lasserre Building']],
  ['Microbiology', 'MICB', ['Wesbrook Building']],
];
const LECTURE = ['Irving K. Barber Learning Centre', 'Hebb Building', 'P. A. Woodward Instructional Resources Centre', 'Swing Space Building', 'Wesbrook Building', 'Chemistry Building', 'Henry Angus Building', 'Buchanan Building Block A', 'Leonard S. Klinck Building', 'Geography Building', 'Mathematics Building', 'Earth Sciences Building'];
const BREADTH = ['WRDS', 'ENGL', 'MATH', 'STAT', 'PHIL', 'ASTR', 'SOCI', 'ANTH', 'ECON', 'PSYC', 'GEOG', 'ASIA'];
const RESIDENCES = [
  ['Totem Park', true, ['Haida House', 'Kwakiutl House', 'Nootka House', 'Salish House', 'Shuswap House', 'Dene House', 'c̓əsnaʔəm House', 'həm’ləsəm’ House', 'q’ələχən House']],
  ['Place Vanier', true, ['Robson House', 'Sherwood Lett House', 'Tweedsmuir House', 'Mackenzie House', 'Aldyen Hamber House', 'Cariboo House', 'Okanagan House', 'Kootenay House']],
  ['Orchard Commons', true, ['Bartlett House', 'Braeburn House']],
  ['Ponderosa Commons', false, ['Cedar House', 'Oak House', 'Maple House', 'Spruce House', 'Arbutus House']],
  ['Marine Drive', false, ['Marine Drive Residence - 2', 'Marine Drive Residence - 4', 'Marine Drive Residence - 5', 'Marine Drive Residence - 6']],
  ['Walter Gage', false, ['Walter Gage Residence', 'North Tower', 'South Tower', 'East Tower']],
  ['Fairview Crescent', false, ['Fairview Crescent Residence']],
  ['Exchange', false, ['Exchange Residence']],
  ['Brock Commons', false, ['Brock Commons - Tallwood House']],
  ['Acadia Park', false, ['Acadia High Rise', 'Acadia House']],
];
const FOOD = [[426, 'the Nest'], ['Life Building', 'the Life Building'], ['Abdul Ladha Science Student Centre', 'the Abdul Ladha Centre'], ['Leon & Thea Koerner University Centre', 'Sage'], ['Engineering Student Centre', 'the Engineering Student Centre'], ['Brock Hall', 'Brock Hall']];
const LIBRARIES = [['Walter C. Koerner Library', 'Koerner Library'], ['Irving K. Barber Learning Centre', 'IKB'], ['Woodward Library', 'Woodward Library'], ['Education Library', 'the Education Library']];
const GYMS = [['Student Recreation Centre', 'the BirdCoop'], ['War Memorial Gym', 'War Memorial Gym'], ['UBC Aquatic Centre', 'the Aquatic Centre']];
const SHORT = {
  [ICICS]: 'ICICS', 'Irving K. Barber Learning Centre': 'IKB', 'P. A. Woodward Instructional Resources Centre': 'Woodward IRC',
  'Civil And Mechanical Engineering Building': 'CEME', 'Wayne & William White Engineering Design Centre': 'the Engineering Design Centre',
  'Douglas T. Kenny Building': 'the Kenny Building', 'Robert F. Osborne Centre - Unit 1': 'the Osborne Centre', 'Hugh Dempster Pavillion': 'Dempster',
  'Buchanan Building Block A': 'Buchanan A', 'Buchanan Building Block B': 'Buchanan B', 'Buchanan Building Block C': 'Buchanan C', 'Buchanan Building Block D': 'Buchanan D',
  'Leonard S. Klinck Building': 'Klinck', 'Vancouver School of Economics': 'the VSE building', 'Food, Nutrition and Health Building': 'FNH', 'HR MacMillan Building': 'MacMillan',
};
const SHIRTS = ['#2b4a7a', '#7a2b33', '#2f6b4f', '#d6b14a', '#e8e4dc', '#3b3f46', '#8a5a9e', '#c9663a', '#4f86b8', '#1f2a44', '#9fb0b8', '#b83b5e', '#002145', '#f2a900', '#6b8f71', '#a3423c'];
const PANTS = ['#2d3340', '#24334f', '#3c4f6e', '#1d1f23', '#6f6a5c', '#8a7b62', '#4a4f58', '#5a3e36'];
const SKIN = ['#f1d0b5', '#e0b08f', '#c98e69', '#a8714f', '#7d4f35', '#5a3825'];
const HAIR = ['#1b1714', '#2e2119', '#4a3121', '#6b4a2b', '#a37b45', '#d8c08a', '#7a2f1d', '#3b3f46'];
const UMBRELLAS = ['#1f2a44', '#b8323a', '#2f6b4f', '#e2b33c', '#3b3f46', '#4f86b8'];

const short = (name) => SHORT[name] || name;

export class Campus {
  constructor(data, nav) {
    this.nav = nav;
    this.data = data;
    const size = (b) => {
      let a = 0;
      for (let i = 0, j = b.p.length - 2; i < b.p.length; j = i, i += 2) a += b.p[j] * b.p[i + 1] - b.p[i] * b.p[j + 1];
      return Math.abs(a / 2);
    };
    this.byName = new Map();
    data.buildings.forEach((b, i) => {
      if (!b.n) return;
      const prev = this.byName.get(b.n);
      if (prev == null || size(b) > size(data.buildings[prev])) this.byName.set(b.n, i);
    });
    this.cache = new Map();
    this.majors = MAJORS.map(([name, code, halls]) => ({ name, code, halls: halls.map((h) => this.building(h)).filter(Boolean) })).filter((m) => m.halls.length);
    this.lecture = LECTURE.map((n) => this.building(n)).filter(Boolean);
    this.food = FOOD.map(([n, l]) => this.building(n, l)).filter(Boolean);
    this.libraries = LIBRARIES.map(([n, l]) => this.building(n, l)).filter(Boolean);
    this.gyms = GYMS.map(([n, l]) => this.building(n, l)).filter(Boolean);
    this.residences = RESIDENCES.map(([name, first, houses]) => ({ name, first, houses: houses.map((h) => this.building(h, name)).filter(Boolean) })).filter((r) => r.houses.length);
    const nest = this.food[0];
    this.busLoop = this.spot(nest.x + 62, nest.z - 6, 'the bus loop', { vanish: true });
    let cx = 0, cz = 0;
    for (const p of this.lecture) { cx += p.x; cz += p.z; }
    this.core = { x: cx / this.lecture.length, z: cz / this.lecture.length };
    this.lawns = [];
    this.hangouts = [];
    const r = rng(4242);
    for (const a of data.areas) {
      if (!['grass', 'park', 'garden', 'plaza'].includes(a.t)) continue;
      let minx = Infinity, minz = Infinity, maxx = -Infinity, maxz = -Infinity;
      for (let i = 0; i < a.p.length; i += 2) {
        minx = Math.min(minx, a.p[i]); maxx = Math.max(maxx, a.p[i]);
        minz = Math.min(minz, a.p[i + 1]); maxz = Math.max(maxz, a.p[i + 1]);
      }
      const mx = (minx + maxx) / 2, mz = (minz + maxz) / 2;
      const area = size(a);
      if (Math.hypot(mx - this.core.x, mz - this.core.z) > 720 || area < 250 || area > 60000) continue;
      const seats = [];
      for (let k = 0; k < 80 && seats.length < 8; k++) {
        const x = minx + r() * (maxx - minx), z = minz + r() * (maxz - minz);
        if (!pointInRing(a.p, x, z) || (a.h || []).some((h) => pointInRing(h, x, z))) continue;
        if (nav.insideBuilding(x, z, 3) || !isClear(x, z, 0.5, a) || seats.some((s) => Math.hypot(s.x - x, s.z - z) < 5)) continue;
        const node = nav.nearest(x, z, 50);
        if (node < 0) continue;
        seats.push({ x, z, node });
      }
      if (!seats.length) continue;
      const label = a.n || (a.t === 'plaza' ? 'the plaza by ' : 'the lawn by ') + this.nearestLabel(mx, mz);
      if (a.t === 'plaza') this.hangouts.push(...seats.slice(0, 3).map((s) => ({ ...s, label })));
      else this.lawns.push({ label, seats });
    }
  }

  nearestLabel(x, z) {
    let best = Infinity, name = 'the trees';
    for (const [n, i] of this.byName) {
      const b = this.data.buildings[i];
      const d = Math.hypot(b.p[0] - x, b.p[1] - z);
      if (d < best && b.H > 5 && !n.startsWith('Trailer')) { best = d; name = short(n); }
    }
    return name;
  }

  building(key, label) {
    const bi = typeof key === 'number' ? this.data.buildings.findIndex((b) => b.id === key) : this.byName.get(key);
    if (bi == null || bi < 0) return null;
    if (this.cache.has(bi)) return this.cache.get(bi);
    const doors = this.nav.doors(bi);
    if (!doors.length) return null;
    const b = this.data.buildings[bi];
    let x = 0, z = 0;
    for (let i = 0; i < b.p.length; i += 2) { x += b.p[i]; z += b.p[i + 1]; }
    const n = b.p.length / 2;
    const place = { kind: 'b', bi, label: label || short(b.n), x: x / n, z: z / n, doors };
    this.cache.set(bi, place);
    return place;
  }

  spot(x, z, label, extra = {}) {
    const node = this.nav.nearest(x, z, 80);
    return { kind: 's', x, z, node, label, ...extra };
  }
}

function travel(a, b, speed) {
  return Math.hypot(a.x - b.x, a.z - b.z) * 1.45 / speed + 45;
}

export function makeRoster(campus, count) {
  const out = [];
  const col = (hex) => new THREE.Color(hex);
  for (let id = 0; id < count; id++) {
    const r = rng(id * 7919 + 17);
    const first = pick(r, FIRST), last = pick(r, LAST);
    const major = pick(r, campus.majors);
    const year = 1 + Math.floor(r() * 4.4);
    const commuter = r() < (year === 1 ? 0.18 : 0.42);
    const res = commuter ? null : pick(r, campus.residences.filter((x) => x.first === (year === 1)));
    const home = commuter ? campus.busLoop : pick(r, res.houses);
    const pm = Math.floor(r() * 12);
    const mwf = [], tth = [];
    const slotsM = shuffle(r, [8, 9, 10, 11, 12, 13, 14, 15, 16]).slice(0, 1 + Math.floor(r() * 3)).sort((a, b) => a - b);
    const slotsT = shuffle(r, [8, 9.5, 11, 12.5, 14, 15.5, 17]).slice(0, 1 + Math.floor(r() * 2.2)).sort((a, b) => a - b);
    const course = () => {
      const own = r() < 0.65;
      const code = own ? major.code : pick(r, BREADTH);
      const place = own ? pick(r, major.halls) : pick(r, campus.lecture);
      return { name: code + ' ' + (Math.min(4, year) * 100 + Math.floor(r() * 9) * 10 + [0, 1, 5][Math.floor(r() * 3)]), place };
    };
    for (const h of slotsM) mwf.push({ start: h * H, end: h * H + 50 * 60, ...course() });
    for (const h of slotsT) tth.push({ start: h * H, end: h * H + 80 * 60, ...course() });
    const umbrella = r() < 0.8;
    out.push({
      id, first, name: first + ' ' + last, major, year, commuter, res, home, mwf, tth,
      speed: 1.15 + r() * 0.35,
      lateral: 0.2 + r() * 0.3,
      bold: r(),
      owl: r() < 0.15,
      gymRat: r() < 0.25,
      group: null,
      scale: 0.92 + r() * 0.16,
      look: {
        shirt: col(pick(r, SHIRTS)), pants: col(PANTS[pm % PANTS.length]), skin: col(pick(r, SKIN)), hair: col(pick(r, HAIR)),
        umbrella: col(pick(r, UMBRELLAS)), flags: (r() < 0.45 ? 1 : 0) + (r() < 0.7 ? 2 : 0), hasUmbrella: umbrella,
      },
    });
  }
  const r = rng(99);
  const order = shuffle(r, [...out]);
  const groups = [];
  let i = 0;
  while (i < order.length * 0.55) {
    const size = 2 + Math.floor(r() * 3);
    const members = order.slice(i, i + size);
    i += size;
    if (members.length < 2) break;
    const g = { id: groups.length, members, days: [1, 2, 3, 4, 5].filter(() => r() < 0.5), start: pick(r, [12.4, 13.1, 15, 16.6, 17.5]) * H, dur: (25 + r() * 25) * 60, spot: pick(r, campus.hangouts.length ? campus.hangouts : campus.lawns.flatMap((l) => l.seats.map((s) => ({ ...s, label: l.label })))) };
    for (const m of members) m.group = g;
    groups.push(g);
  }
  for (const c of out) c.voice = studentVoice(c);
  return out;
}

const names = (list) => (list.length > 1 ? list.slice(0, -1).join(', ') + ' and ' + list[list.length - 1] : list[0]);

export function planDay(campus, c, day, wet) {
  const r = rng(c.id * 1009 + day * 97 + (wet ? 7 : 0));
  const skip = wet && r() < 0.25;
  const classes = skip ? [] : day === 1 || day === 3 || day === 5 ? c.mwf : day === 2 || day === 4 ? c.tth : [];
  const fixed = classes.map((k) => ({ activity: 'class', course: k.name, place: k.place, start: k.start, end: k.end, fixed: true, text: 'In ' + k.name + ' at ' + k.place.label, go: 'Heading to ' + k.name + ' at ' + k.place.label }));
  const g = c.group;
  if (g && !skip && g.days.includes(day)) {
    const others = names(g.members.filter((m) => m !== c).map((m) => m.first));
    const k = g.members.indexOf(c);
    const end = g.start + g.dur;
    if (!fixed.some((f) => f.start < end + 600 && f.end > g.start - 600)) {
      let place;
      if (wet) place = campus.food[0];
      else {
        const a = (k / g.members.length) * Math.PI * 2 + g.id;
        const rad = 0.75 + g.members.length * 0.12;
        place = { kind: 's', x: g.spot.x + Math.cos(a) * rad, z: g.spot.z + Math.sin(a) * rad, node: g.spot.node, label: g.spot.label, face: { x: g.spot.x, z: g.spot.z }, chat: true };
      }
      fixed.push({ activity: 'friends', friends: others, place, start: g.start + k * 20, end: end + k * 30, fixed: true, text: 'Hanging out with ' + others + (wet ? ' at the Nest' : ''), go: 'Meeting ' + others + ' at ' + place.label });
    }
  }
  fixed.sort((a, b) => a.start - b.start);
  const home = c.home;
  const homeText = c.commuter ? 'Off campus' : 'At home in ' + c.res.name;
  const goHome = c.commuter ? 'Catching the bus home' : 'Heading home to ' + c.res.name;
  const used = new Set();
  const filler = (lunch, from) => {
    const day = from > 9 * H && from < 19 * H;
    if (lunch) {
      if (!wet && day && r() < 0.35 && campus.lawns.length) {
        const lawn = pick(r, campus.lawns), s = pick(r, lawn.seats);
        return { activity: 'lunch', place: { kind: 's', x: s.x + (r() - 0.5) * 2, z: s.z + (r() - 0.5) * 2, node: s.node, label: lawn.label, sit: true, heading: r() * 6.28 }, text: 'Eating lunch on ' + lawn.label, go: 'Taking lunch out to ' + lawn.label };
      }
      const f = pick(r, campus.food);
      return { activity: 'lunch', place: f, text: 'Having lunch at ' + f.label, go: 'Heading to ' + f.label + ' for lunch' };
    }
    const x = r();
    if (!wet && day && x < 0.3 && campus.lawns.length) {
      const lawn = pick(r, campus.lawns), s = pick(r, lawn.seats);
      return { activity: 'read', place: { kind: 's', x: s.x + (r() - 0.5) * 2, z: s.z + (r() - 0.5) * 2, node: s.node, label: lawn.label, sit: true, heading: r() * 6.28 }, text: 'Reading on ' + lawn.label, go: 'Heading to ' + lawn.label + ' to read' };
    }
    if ((x < 0.35 || (c.gymRat && x < 0.5)) && !used.has('gym')) {
      used.add('gym');
      const gy = pick(r, campus.gyms);
      return { activity: 'gym', place: gy, text: 'Working out at ' + gy.label, go: 'Heading to ' + gy.label };
    }
    if (x < 0.5 && !used.has('coffee')) {
      used.add('coffee');
      const f = pick(r, campus.food);
      return { activity: 'coffee', place: f, text: 'Getting a coffee at ' + f.label, go: 'Grabbing a coffee at ' + f.label };
    }
    const l = pick(r, campus.libraries);
    return { activity: 'study', place: l, text: 'Studying at ' + l.label, go: 'Heading to ' + l.label + ' to study' };
  };
  const items = [{ activity: 'home', place: home, start: 0, end: null, text: homeText, home: true }];
  let lunched = false;
  const addFiller = (from, until, lunchOk, next) => {
    const prev = items[items.length - 1];
    const lunch = lunchOk && !lunched && from > 11.2 * H && from < 13.5 * H;
    const f = filler(lunch, from);
    const start = from + travel(prev.place, f.place, c.speed);
    const brisk = day === 0 || day === 6 || from > 18 * H;
    const cap = start + (lunch ? 30 + r() * 30 : brisk ? 20 + r() * 30 : 40 + r() * 80) * 60;
    const end = Math.min(f.place.sit ? 19.5 * H : Infinity, until == null ? cap : Math.min(cap, until - (next ? travel(f.place, next, c.speed) + (2 + r() * 10) * 60 : 0)));
    if (end - start < 20 * 60) return false;
    if (lunch) lunched = true;
    if (f.place === prev.place) prev.end = end;
    else items.push({ ...f, start, end });
    return true;
  };
  const fill = (until, next) => {
    for (let k = 0; k < 10; k++) {
      const from = items[items.length - 1].end;
      if (until - from < 60 * 60 || !addFiller(from, until, true, next)) return;
    }
  };
  if (!fixed.length) {
    const weekend = day === 0 || day === 6;
    const odds = weekend ? (c.commuter ? 0.45 : 0.92) * (wet ? 0.7 : 1) : wet ? 0.3 : 0.55;
    if (!skip && r() < odds) {
      items[0].end = (weekend ? 9.5 + r() * 4 : 10.5 + r() * 3) * H;
      const n = weekend ? 3 + Math.floor(r() * 3) : 1 + Math.floor(r() * 2);
      for (let k = 0; k < n; k++) addFiller(items[items.length - 1].end, null, true);
      if (weekend && (c.owl || r() < 0.6)) {
        const until = (c.owl ? 22.5 + r() * 2 : 19.5 + r() * 3) * H;
        if (until > items[items.length - 1].end) fill(until, null);
      }
      if (items.length === 1) items[0].end = null;
    }
  } else {
    fixed.forEach((f, k) => {
      if (k > 0) {
        const prev = fixed[k - 1];
        const gap = f.start - prev.end;
        if (gap > 70 * 60 && !(wet && r() < 0.35)) fill(f.start, f.place);
      }
      const last = items[items.length - 1];
      if (last.end == null) last.end = Math.max(last.start + 600, f.start - travel(last.place, f.place, c.speed) - (1 + r() * 12) * 60);
      items.push({ ...f });
    });
    const last = items[items.length - 1];
    const x = r();
    if (c.owl || x < (wet ? 0.45 : 0.7)) {
      const until = c.owl ? (22 + r() * 3) * H : Math.max(last.end + 70 * 60, (18.5 + r() * 4.5) * H);
      fill(until, null);
      const tail = items[items.length - 1];
      if (c.owl && !tail.fixed && tail.place.kind === 'b') tail.end = until;
    }
  }
  const tail = items[items.length - 1];
  if (tail.end == null) tail.end = 24 * H;
  if (tail !== items[0]) items.push({ activity: 'home', place: home, start: tail.end + travel(tail.place, home, c.speed), end: 30 * H, text: homeText, home: true });
  const legs = [];
  for (let k = 1; k < items.length; k++) {
    const a = items[k - 1], b = items[k];
    if (a.place === b.place) continue;
    if (a.end == null) a.end = b.start - travel(a.place, b.place, c.speed);
    legs.push({ k, from: a.place, to: b.place, depart: a.end, est: travel(a.place, b.place, c.speed), go: b.home ? goHome : b.go, text: b.text, route: null });
  }
  return { day, wet, items, legs };
}

function legAt(plan, t) {
  let k = -1;
  for (let j = 0; j < plan.legs.length; j++) {
    if (plan.legs[j].depart > t) break;
    k = j;
  }
  return k;
}

export function whereAt(today, yesterday, t) {
  if (yesterday && t < 8 * H) {
    const k = legAt(yesterday, t + 24 * H);
    const L = yesterday.legs[k];
    if (L && t + 24 * H < L.depart + (L.route ? L.route.duration : L.est)) return { plan: yesterday, leg: L, t: t + 24 * H };
  }
  const k = legAt(today, t);
  const L = today.legs[k];
  if (L && t < L.depart + (L.route ? L.route.duration : L.est)) return { plan: today, leg: L, t };
  return { plan: today, leg: null, item: L ? today.items[L.k] : today.items[0], place: L ? L.to : today.items[0].place, t };
}

const KEY = 'ubcsim.npcs';
export function loadMemory() {
  try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; }
}
export function saveMemory(mem) {
  try { localStorage.setItem(KEY, JSON.stringify(mem)); } catch {}
}
