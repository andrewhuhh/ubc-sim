import * as THREE from 'three';
import { paintedDoors } from '../buildings/doors.js';
import { libraryMaterial } from '../buildings/materials.js';
import { QUALITY } from '../core/quality.js';
import { POST } from '../world/colliders.js';
import { artCanvas, uploadOnce } from '../render/canvasart.js';
import { withGlass } from '../render/glass.js';
import { T } from './shapes.js';

// The Main Mall elevation of the 1997 library by Architectura with Arthur Erickson.
// https://koerner.library.ubc.ca/koerner-library/about-walter-c-koerner-library/
// Frontal proportions: https://commons.wikimedia.org/wiki/File:Koerner_library_ubc_01.jpg
// Exterior details: https://commons.wikimedia.org/wiki/File:KoernerMainEntrance.JPG
// s runs along the facade and +t faces Koerner Plaza. Heights are local to the footprint base.
const SCREEN = 20.5, EAVE = 23.05, RIDGE = 27.7;
const NAVE = 4.1, REVEAL = 1.65, CANOPY = 8.25;
/** The three stepped roof ledges ([height, inset from the plaza face]) and the end drums' height, shared with landmarks.js's records. */
export const KOERNER_LEDGES = [[11.8, 1.5], [16.5, 5.5], [21.2, 9.5]], KOERNER_DRUM = 23;

function surface(vertices) {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  geo.computeVertexNormals();
  return geo;
}

function quad(list, a, b, c, d) {
  list.push(...a, ...b, ...d, ...b, ...c, ...d);
}

/** Centre the portal on the six operating doors, which sit off the bounding box centre. */
export function koernerDoorS(o, b) {
  const door = paintedDoors(b)?.[0];
  return door ? (door.x - o.x) * Math.cos(o.a) + (door.z - o.z) * Math.sin(o.a) : 0;
}

function podium(k, sign) {
  const { L, P, doorS, front, bar, face, mats, granite, inner, frame, box, merge } = k;
  const lintel = P - 1.53;
  for (const side of [-1, 1]) {
    const end = side * (L / 2 - 0.2), span = Math.abs(end - doorS);
    const wing = (from, to, material, y, t, h, d) =>
      bar(material, doorS + side * (from + to) / 2, y, t, to - from, h, d);
    // The jambs widen toward the plaza and each granite course below the band steps outward.
    for (let row = 0; row < 6; row++) {
      const start = 5.65 - row * 0.14, h = 0.58, y = lintel - 0.28 - (row + 0.5) * h;
      const t = front + 0.24 + row * 0.105;
      wing(start, span, mats.darkMetal, y, t - 0.09, h, 0.18);
      wing(start, span, granite, y, t + 0.038, h - 0.035, 0.15);
      for (let s = start; s < span;) {
        const step = s === start && row % 2 ? 1.19 : 2.38;
        const next = Math.min(s + step, span);
        if (next < span) face(mats.darkMetal, doorS + side * next, y, t + 0.116, 0.028, h - 0.038);
        s = next + 0.03;
      }
    }
    const reveal = 3.25;
    face(inner, doorS + side * (reveal + 5.6) / 2, lintel - 1.48, front + 0.03, 5.6 - reveal, 2.5);
    // The glass ribbon sits over the portal too. Narrow metal fins throw real shadows on it.
    const length = span - 0.01, mid = doorS + side * length / 2;
    face(inner, mid, P - 0.87, front + 0.14, length, 0.98);
    const n = Math.round(length / 0.85);
    for (let j = 0; j < n; j++) {
      const s = doorS + side * (j + 0.5) * length / n;
      face(mats.zinc, s, P - 0.87, front + 0.33, 0.089, 1.0);
    }
    bar(mats.zinc, mid, P - 1.38, front + 0.22, length, 0.11, 0.43);
    bar(mats.darkMetal, mid, P - 0.24, front + 0.27, length, 0.28, 0.57);
    // Shallow planted bed along the sill, as seen from the plaza.
    const foliage = [], sections = Math.round(span / 0.85);
    const stem = (i) => {
      const s = doorS + side * span * i / sections;
      const h = 0.14 + 0.09 * Math.sin(i * 1.8 + side) + 0.06 * Math.cos(i * 0.55);
      return [[s, P - 0.035, front + 0.20], [s, P + h, front - 0.03], [s, P - 0.035, front - 0.27]];
    };
    for (let i = 0; i < sections; i++) {
      const a = stem(side > 0 ? i : i + 1), b = stem(side > 0 ? i + 1 : i);
      for (let j = 0; j < 2; j++) quad(foliage, a[j], b[j], b[j + 1], a[j + 1]);
    }
    merge(mats.hedge).add(surface(foliage), frame);
  }
  // Projecting name fascia follows a shallow bow in plan, with the working door fully clear below it.
  const w = 11.55, n = 9;
  const tip = (u) => front + 0.52 + 0.58 * (1 - u * u);
  for (let i = 0; i < n; i++) {
    const u = 2 * i / n - 1, v = 2 * (i + 1) / n - 1, dt = tip(v) - tip(u);
    const m = frame.clone().multiply(T(doorS + w * (u + v) / 4, lintel, (tip(u) + tip(v)) / 2 - 0.32, -Math.atan2(dt, w / n)));
    merge(mats.white).add(box(Math.hypot(w / n, dt) + 0.015, 0.39, 0.64), m);
  }
  sign(doorS, lintel, tip(0) + 0.025);
}

function wing(k, side) {
  const { L, P, doorS, front, mats, inner, skin, bar, face, part, fine, solid } = k;
  const edge = side * (L / 2 - 1.9), start = doorS + side * (NAVE + REVEAL);
  const mid = (start + edge) / 2, w = Math.abs(edge - start), h = SCREEN - P;
  const t = front + 0.05, y = P + h / 2, bays = Math.round(w / 5.3);
  // The inner glazing and floor spandrels stand behind a single uninterrupted outer glass screen.
  // The existing walkable setbacks fit inside the envelope; the head of the screen is open.
  face(inner, mid, y, t - 0.62, w, h);
  face(skin, mid, y, t, w, h);
  solid(k, mid, t - 0.31, w / 2, 0.31, k.y + P, k.y + SCREEN);
  for (let row = 0; row <= 3; row++) {
    const cy = P + row * h / 3;
    face(mats.darkMetal, mid, cy, t - 0.49, w, row === 0 ? 0.18 : 0.25);
    face(mats.darkMetal, mid, cy + 0.025, t + 0.015, w, 0.064);
    if (row === 3) continue;
    face(mats.zinc, mid, cy + h / 6, t - 0.58, w, 0.041);
    for (let i = 0; i < bays; i++) {
      const s = start + (edge - start) * (i + 0.5) / bays;
      face(mats.darkMetal, s, cy + h / 6, t - 0.55, 0.06, h / 3);
      // Floor lines, soffits and ceiling lights show through the front panes in the plaza photographs.
      if ((i + row) % 3 !== 0) {
        const shade = row === 0 ? mats.darkGlass : mats.zinc;
        face(shade, s, cy + h / 3 - 0.32, t - 0.56, w / bays - 0.2, row === 0 ? 0.49 : 0.20);
        if (fine) face(mats.metal, s + 0.49, cy + h / 3 - 0.58, t - 0.53, 0.43, 0.066);
      }
    }
  }
  for (let j = 0; j <= bays; j++) {
    const s = start + (edge - start) * j / bays;
    face(mats.darkMetal, s, y, t - 0.19, 0.105, h);
    bar(skin, s, y, t + 0.23, 0.068, h, 0.52);
    for (let i = 1; i <= 3; i++) {
      const cy = P + i * h / 3 - 0.14;
      // A through-glass stand-off and its cross pin carry each projecting vertical glass fin.
      if (fine) {
        part(mats.darkMetal, k.pin, T(s, cy, t + 0.27, 0, Math.PI / 2));
        part(mats.zinc, k.crossPin, T(s, cy, t + 0.51, 0, 0, Math.PI / 2));
      } else {
        face(mats.darkMetal, s, cy, t + 0.54, 0.51, 0.17);
      }
    }
  }
  // Glazed clerestory behind the front screen and a deep rolled eave on each side of the nave.
  const upperStart = doorS + side * NAVE, upperEnd = side * (L / 2 - 0.75);
  const um = (upperStart + upperEnd) / 2, uw = Math.abs(upperEnd - upperStart), ut = front - 4.2;
  face(inner, um, (SCREEN + EAVE) / 2, ut - 0.3, uw, EAVE - SCREEN);
  for (let n = 0; n <= 12; n++)
    face(mats.zinc, upperStart + (upperEnd - upperStart) * n / 12, (SCREEN + EAVE) / 2, ut - 0.22, 0.085, EAVE - SCREEN);
  bar(mats.zinc, um, SCREEN + 0.07, ut + 0.08, uw, 0.14, 0.94);
  const back = -k.W / 2 + 1, roofDepth = ut - back;
  bar(mats.zinc, um, EAVE - 0.24, (ut + back) / 2, uw, 0.43, roofDepth);
  part(mats.darkMetal, new THREE.CylinderGeometry(0.36, 0.36, uw, 10), T(um, EAVE - 0.30, ut + 0.10, 0, 0, Math.PI / 2));
}

function vault(k) {
  const { doorS, front, P, frame, mats, inner, skin, clear, bar, face, merge, box, solid } = k;
  const wall = front - 0.62, rim = front + 1.65, back = wall - 10;
  const course = (s, half) => RIDGE - (RIDGE - EAVE) * (s / half) ** 2;
  const beam = (a, b, t, width, depth, mat = mats.zinc, lift = 0) => {
    const dx = b[0] - a[0], dy = b[1] - a[1];
    merge(mat).add(box(Math.hypot(dx, dy) + 0.035, width, depth),
      frame.clone().multiply(T(doorS + (a[0] + b[0]) / 2, (a[1] + b[1]) / 2 + lift, t, 0, 0, Math.atan2(dy, dx))));
  };
  for (const side of [-1, 1]) {
    const x = doorS + side * (NAVE + REVEAL / 2);
    bar(mats.darkMetal, x, (P + EAVE) / 2, wall - 0.40, REVEAL, EAVE - P, 1.05);
    solid(k, x, wall - 0.32, REVEAL / 2, 0.61, k.y + P, k.y + EAVE);
    // Narrow folded zinc jambs frame the central glass all the way up to the rolled eaves.
    for (let i = 0; i < 8; i++) {
      const s = doorS + side * (NAVE + (i + 0.5) * REVEAL / 8);
      if (k.fine) bar(mats.zinc, s, (P + EAVE) / 2, wall + 0.18, 0.07, EAVE - P, 0.22);
      else face(mats.zinc, s, (P + EAVE) / 2, wall + 0.29, 0.07, EAVE - P);
    }
  }
  face(skin, doorS, (P + EAVE) / 2, wall, 2 * NAVE, EAVE - P);
  face(inner, doorS, (P + SCREEN) / 2, wall - 0.24, 2 * NAVE, SCREEN - P);
  for (const y of [12.5, 16.2, 19.8])
    face(mats.zinc, doorS, y, wall - 0.22, 2 * NAVE, 0.14);
  for (let i = -3; i <= 3; i++) {
    const s = NAVE * i / 3, h = course(s, CANOPY) - 0.23 - P;
    bar(mats.darkMetal, doorS + s, P + h / 2, wall + 0.055, 0.077, h, 0.13);
  }
  for (const y of [P + 0.45, 13.8, 17.7, SCREEN, EAVE])
    bar(mats.darkMetal, doorS, y, wall + 0.065, NAVE * 2, 0.092, 0.15);
  // The arched glazing sits well back from the cantilevered lip. Sky shows through the steel fans above it.
  const pane = [], gable = [], caps = [], intervals = k.fine ? 16 : 10;
  const capRows = k.fine ? [0.24, 0.49, 0.74] : [0.36, 0.72];
  const v = (p, t, lift) => [doorS + p[0], p[1] + lift, t];
  for (let i = 0; i < intervals; i++) {
    const s0 = CANOPY * (2 * i / intervals - 1), s1 = s0 + CANOPY * 2 / intervals;
    const a = [s0, course(s0, CANOPY)], b = [s1, course(s1, CANOPY)];
    for (const t of [back, rim]) beam(a, b, t, 0.135, 0.15, mats.metal, 0.055);
    // Pale cap strips along the barrel stay clear of the tinted roof sheet.
    for (const f of capRows) {
      const t = back + (rim - back) * f, l = t - 0.06, r = t + 0.06;
      quad(caps, v(a, r, 0.12), v(b, r, 0.12), v(b, l, 0.12), v(a, l, 0.12));
      quad(caps, v(a, l, 0.045), v(b, l, 0.045), v(b, r, 0.045), v(a, r, 0.045));
      quad(caps, v(a, r, 0.045), v(b, r, 0.045), v(b, r, 0.12), v(a, r, 0.12));
    }
    quad(pane, v(a, rim, 0.015), v(b, rim, 0.015), v(b, back, 0.015), v(a, back, 0.015));
    const s = NAVE * (2 * i / intervals - 1), e = s + NAVE * 2 / intervals;
    quad(gable, [doorS + s, EAVE, wall], [doorS + e, EAVE, wall],
      [doorS + e, course(e, CANOPY), wall], [doorS + s, course(s, CANOPY), wall]);
    if (i % 2 === 0) {
      bar(mats.zinc, doorS + s0, a[1], (back + rim) / 2, 0.097, 0.14, rim - back);
      beam([s0 * 0.50, EAVE - 0.19], a, wall, 0.11, 0.16);
    }
  }
  bar(mats.zinc, doorS + CANOPY, EAVE, (back + rim) / 2, 0.097, 0.14, rim - back);
  merge(skin).add(surface(gable), frame);
  merge(clear).add(surface(pane), frame);
  merge(mats.white).add(surface(caps), frame);
  // A thin collider behind each bay follows the glazed arch. Its ends stop under the pitched glass.
  const bays = 8, width = 2 * NAVE / bays;
  for (let i = 0; i < bays; i++) {
    const l = -NAVE + width * i, r = l + width, top = Math.min(course(l, CANOPY), course(r, CANOPY));
    solid(k, doorS + (l + r) / 2, wall - 0.11, width / 2, 0.12, k.y + P, k.y + top, POST);
  }
}

export function addKoerner(o, { M, mats, merge, box, frameM, group, solid }) {
  const { L, W, P } = o, front = W / 2, frame = frameM(o);
  const part = (mat, shape, local) => merge(mat).add(shape, frame.clone().multiply(local));
  const bar = (mat, s, y, t, w, h, d) => part(mat, box(w, h, d), T(s, y, t));
  const face = (mat, s, y, t, w, h) => part(mat, new THREE.PlaneGeometry(w, h), T(s, y, t));
  const inner = withGlass(M('#355866', { roughness: 0.29, metalness: 0.12 }), 0.55);
  const skin = withGlass(M('#77a9ad', { roughness: 0.19, transparent: true, opacity: 0.44, depthWrite: false, side: THREE.DoubleSide }), 0.55);
  const clear = withGlass(M('#408f98', { roughness: 0.2, transparent: true, opacity: 0.41, depthWrite: false, side: THREE.DoubleSide }), 0.55);
  const granite = libraryMaterial('stone', { color: '#999ba0', roughness: 0.94, far: true });
  const fine = QUALITY.level >= 2;
  const pin = new THREE.CylinderGeometry(0.102, 0.102, 0.78, 6);
  const crossPin = new THREE.CylinderGeometry(0.09, 0.09, 0.54, 6, 1, true);
  const k = { ...o, front, frame, bar, face, part, box, merge, mats, inner, skin, clear, granite, fine, pin, crossPin, solid };
  // Keep the three roof ledges and end drums drawn at the same coordinates as their existing walk surfaces.
  for (const [height, inset] of KOERNER_LEDGES) {
    const t = front - inset + 0.5;
    for (const side of [-1, 1]) {
      const end = side * (L / 2 - 2.5), start = o.doorS + side * (NAVE + REVEAL / 2);
      const mid = (start + end) / 2, width = Math.abs(end - start);
      bar(mats.zinc, mid, height + 0.175, t, width, 0.35, 1.8);
      solid(o, mid, t, width / 2, 0.9, o.y + height, o.y + height + 0.35);
    }
  }
  for (const side of [-1, 1]) {
    const s = side * (L / 2 - 3.5), t = -W / 2 + 6;
    part(mats.zinc, new THREE.CylinderGeometry(4, 4, KOERNER_DRUM, 20), T(s, KOERNER_DRUM / 2, t));
    part(mats.darkMetal, new THREE.CylinderGeometry(4.15, 4.15, 0.5, 20), T(s, KOERNER_DRUM, t));
    wing(k, side);
  }
  vault(k);
  podium(k, (s, y, t) => {
    const { cv, g } = artCanvas(1024, 64);
    g.fillStyle = '#303333';
    g.font = 'bold 39px Arial, sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('THE WALTER C. KOERNER LIBRARY', 512, 32);
    const map = uploadOnce(new THREE.CanvasTexture(cv));
    map.colorSpace = THREE.SRGBColorSpace;
    const name = new THREE.Mesh(new THREE.PlaneGeometry(7.9, 0.40), M('#ffffff', { map, alphaTest: 0.36 }));
    name.applyMatrix4(frame.clone().multiply(T(s, y, t)));
    group.add(name);
  });
}
