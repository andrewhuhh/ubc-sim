import * as THREE from 'three';
import { heightAt, baseOf } from '../world/terrain.js';
import { addFountain } from './fountain.js';
import { WIND, WIND_GLSL, WIND_PERIOD } from '../render/wind.js';
import { colliders, ARCH, POST, RIM } from '../world/colliders.js';
import { addArtworks, artPoi } from './artworks.js';
import { readable } from '../render/paint.js';
import { withGlass } from '../render/glass.js';
import { libraryMaterial } from '../buildings/materials.js';
import { tiled } from '../render/far.js';
import { prepareNitobe, addNitobe } from './nitobe.js';
import { prepareAsianGarden, addAsianGarden } from './asiangarden.js';
import { gameNow } from '../net/clock.js';
import { KINDS, addAnchor } from '../world/anchors.js';
import { mean, inside, obb, at, rect, Merge, T } from './shapes.js';
import { prepareGym, addGym } from './gym.js';
import { prepareBeaty, addBeaty } from './beaty.js';
import { prepareAsianCentre, addAsianCentre } from './asian.js';
import { prepareLonghouse, addLonghouse } from './longhouse.js';
import { preparePharm, addPharm } from './pharm.js';
import { prepareBuchanan, addBuchanan } from './buchanan.js';
import { prepareForestry, addForestry } from './forestry.js';

export { obb, at, Merge, T };

export const landmarkPoi = (p) => p.t === 'flagpole' || p.t === 'cairn' || p.n === 'Martha Piper Fountain' || artPoi(p);

export const CLOCK = [-666.5, -757.4];
const POND = [-1137, -1020];
const MOA_HALL = [-1132, -985];
const LIBRARY_STONE = '#dfe0de';
const CHAN_HALL = { x: -767, z: -1023, r: 21, h: 22 };
const NEST = [-392, -677];
const STAND = { x: -128.4, z: 699.7, r0: 124.3, a0: -0.81, a1: -0.18 };
const SEAT_ROWS = 24, ROW_D = 0.9, ROW_H = 0.42, WALK_H = 1.3, BACK_D = 31.5, BOX_H = 14.5, ROOF_D = 4, ROOF_Y = 18.2;

let plan = null;

function facing(o, [tx, tz]) {
  const nx = -Math.sin(o.a), nz = Math.cos(o.a);
  return (tx - o.x) * nx + (tz - o.z) * nz < 0 ? { ...o, a: o.a + Math.PI } : o;
}

function circle(x, z, r, n = 24) {
  const out = [];
  for (let i = 0; i < n; i++) out.push(x + Math.cos((i / n) * Math.PI * 2) * r, z + Math.sin((i / n) * Math.PI * 2) * r);
  return out;
}

function frontEdge(o, flat, ss) {
  let best = Infinity;
  for (const s of ss) {
    for (let t = o.W / 2 + 10; t > -o.W / 2; t -= 0.5) {
      if (inside(flat, ...at(o, s, t))) { best = Math.min(best, t); break; }
    }
  }
  return Number.isFinite(best) ? best : o.W / 2;
}

addLandmarks.prepare = (data) => {
  const byName = (n) => data.buildings.find((b) => b.n === n);
  let id = 9990;
  const add = (p, H, extra = {}) => {
    const b = { p, H, id: id++, ...extra };
    data.buildings.push(b);
    return b;
  };
  plan = {};

  const towers = data.buildings.filter((b) => {
    const [x, z] = mean(b.p);
    return Math.hypot(x - CLOCK[0], z - CLOCK[1]) < 6;
  });
  if (towers.length) {
    const y = Math.min(...towers.map(baseOf));
    for (const b of towers) Object.assign(b, { H: 32.5, m: 0, skip: true, y });
    Object.assign(towers[0], { n: 'Ladner Clock Tower', lh: 34 });
    plan.clock = { ...obb(towers[0].p), y };
  } else {
    plan.clock = { x: CLOCK[0], z: CLOCK[1], a: -0.44, L: 4.6, W: 4.6 };
    plan.clock.y = baseOf(add(rect(plan.clock, -2.3, 2.3, -2.3, 2.3), 32.5, { n: 'Ladner Clock Tower', lh: 34, skip: true }));
  }

  const koerner = byName('Walter C. Koerner Library');
  if (koerner) {
    const o = { ...facing(obb(koerner.p), CLOCK), y: baseOf(koerner) };
    Object.assign(koerner, { H: 4.5, st: 'modern', lh: 20 });
    const { L, W } = o;
    [[10, 1.5], [14, 5.5], [18, 9.5]].forEach(([H, inset], k) => {
      add(rect(o, -L / 2 + 3 + k * 0.05, L / 2 - 3 - k * 0.05, -W / 2 + 1 - k * 0.05, W / 2 - inset), H, { st: 'glass', y: o.y });
    });
    for (const s of [-1, 1]) add(circle(...at(o, s * (L / 2 - 3.5), -W / 2 + 6), 4, 16), 19.5, { skip: true, y: o.y });
    plan.koerner = o;
  }

  const ikb = byName('Irving K. Barber Learning Centre');
  if (ikb) {
    const o = facing(obb(ikb.p), CLOCK);
    const y = baseOf(ikb);
    const front = Math.max(...[-15, 0, 15].map((s) => frontEdge(o, ikb.p, [s])));
    add(rect(o, -12, 12, front - 18, front - 1), 17, { st: 'standard', l: 3, mt: 'granite', y, c: LIBRARY_STONE });
    for (const s of [-1, 1]) add(rect(o, s < 0 ? -21 : 12, s < 0 ? -12 : 21, front - 18, front + 2.5), 15.5, { st: 'standard', l: 3, mt: 'granite', y, c: LIBRARY_STONE });
    add(rect(o, -6, 6, front - 10, front + 3), 19, { st: 'standard', l: 3, mt: 'granite', y, c: LIBRARY_STONE });
    ikb.lh = 26;
    plan.ikb = { o: { ...o, y }, front, p: ikb.p, H: ikb.H };
  }

  const iona = byName('Vancouver School of Economics');
  if (iona) {
    iona.H = 16;
    const y = baseOf(iona);
    const o = obb(iona.p);
    const [mx, mz] = mean(iona.p);
    let best = null, bestD = Infinity;
    for (let s = -o.L / 2; s <= o.L / 2; s += 2) {
      for (let t = -o.W / 2; t <= o.W / 2; t += 2) {
        const [x, z] = at(o, s, t);
        const c = { ...o, x, z };
        const ok = [[-7, -7], [7, -7], [7, 7], [-7, 7]].every(([ds, dt]) => inside(iona.p, ...at(c, ds, dt)));
        const d = Math.hypot(c.x - mx, c.z - mz);
        if (ok && d < bestD) { best = c; bestD = d; }
      }
    }
    if (best) {
      add(rect(best, -6, 6, -6, 6), 30, { st: 'gothic', y, mt: 'granite' });
      for (const [ds, dt] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) add(rect(best, ds * 6 - 1.4, ds * 6 + 1.4, dt * 6 - 1.4, dt * 6 + 1.4), 33.5, { st: 'gothic', y, mt: 'granite' });
      iona.lh = 36;
    }
  }

  const oab = byName('Old Administration Building');
  if (oab) Object.assign(oab, { H: 9.8, l: 2, st: 'standard', c: '#c9cbc7' });

  plan.gym = prepareGym(data);
  plan.beaty = prepareBeaty(data);
  plan.asian = prepareAsianCentre(data);
  plan.longhouse = prepareLonghouse(data);
  plan.pharm = preparePharm(data);
  plan.buchanan = prepareBuchanan(data);
  plan.forestry = prepareForestry(data);

  const chan = byName('Chan Centre for the Performing Arts');
  if (chan) {
    Object.assign(chan, { H: 9, st: 'modern', lh: CHAN_HALL.h + 2 });
    const y = baseOf(chan);
    add(circle(CHAN_HALL.x, CHAN_HALL.z, CHAN_HALL.r, 32), CHAN_HALL.h, { skip: true, y });
    plan.chan = { ...CHAN_HALL, y, lobby: chan.p };
  }

  const moa = byName('Museum of Anthropology');
  if (moa) {
    Object.assign(moa, { H: 8.5, st: 'standard', lh: 18 });
    const o = { ...facing(obb(moa.p), POND), y: baseOf(moa) };
    const s0 = (MOA_HALL[0] - o.x) * Math.cos(o.a) + (MOA_HALL[1] - o.z) * Math.sin(o.a);
    const front = frontEdge(o, moa.p, [s0 - 8, s0, s0 + 8]);
    plan.moa = { o, s0, t0: front - 8 };
    add(rect(o, s0 - 14, s0 + 14, front - 8, front + 5.2), 14, { skip: true, y: o.y });
  }

  const parts = data.buildings
    .filter((b) => !b.n && b.H >= 12 && Math.hypot(mean(b.p)[0] - NEST[0], mean(b.p)[1] - NEST[1]) < 30)
    .map((b) => { const o = obb(b.p); return { b, size: o.L * o.W }; })
    .sort((a, b) => b.size - a.size)
    .map((e) => e.b);
  if (parts.length) {
    Object.assign(parts[0], { n: 'AMS Student Nest', lh: parts[0].H + 4 });
    for (const b of parts) b.st = 'glass';
    plan.nest = parts.map((b) => ({ b, y: baseOf(b) }));
  }

  const bowl = data.areas.find((a) => a.n === 'Thunderbird Stadium');
  if (bowl) {
    const { x, z, r0, a0, a1 } = STAND;
    const inStand = (b) => {
      const [bx, bz] = mean(b.p), r = Math.hypot(bx - x, bz - z), a = Math.atan2(bz - z, bx - x);
      return !b.n && r > r0 && r < r0 + BACK_D + 2 && a > a0 && a < a1;
    };
    data.buildings = data.buildings.filter((b) => !inStand(b));
    const arc = (r, from, to) => Array.from({ length: 13 }, (_, i) => { const a = from + ((to - from) * i) / 12; return [x + Math.cos(a) * r, z + Math.sin(a) * r]; }).flat();
    const y = baseOf({ p: [...arc(r0, a0, a1), ...arc(r0 + BACK_D, a1, a0)] });
    add([...arc(r0 + ROOF_D, a0, a1), ...arc(r0 + BACK_D + 0.5, a1, a0)], ROOF_Y + 0.6, { m: ROOF_Y, skip: true, y });
    const field = data.areas.find((a) => a !== bowl && a.t === 'pitch' && inside(bowl.p, ...mean(a.p)));
    plan.stadium = { ...STAND, y, field: field && obb(field.p) };
  }

  const rose = data.areas.find((a) => a.n === 'Rose Garden');
  if (rose) {
    plan.rose = obb(rose.p);
    plan.rose.y = heightAt(plan.rose.x, plan.rose.z);
  }

  prepareNitobe(data);
  prepareAsianGarden(data);

  return {
    style: (b) => b.st || null,
    skip: (b) => !!b.skip,
    labelHeight: (b) => b.lh || b.H,
  };
};

const FLAG_WIND = [
  '#include <begin_vertex>',
  '{',
  '  vec3 windAnchor = modelMatrix[ 3 ].xyz;',
  '  vec3 windG = windInstanceSample( windAnchor, windId( windAnchor.xz ) );',
  '  float lift = clamp( 0.25 + 1.2 * uWindStrength + 0.6 * windG.x, 0.0, 1.0 );',
  '  float x = position.x, droop = ( 1.0 - lift ) * 1.25;',
  '  float wave = sin( x * 1.4 - 25.1327412287 * mod( uWindTime, ' + WIND_PERIOD.toFixed(1) + ' ) / ' + WIND_PERIOD.toFixed(1) + ' + windAnchor.x * 0.37 );',
  '  transformed.z = ( wave * ( 0.05 + 0.1 * lift + 0.06 * abs( windG.z ) ) + 0.25 * windG.y ) * x;',
  '  transformed.xy = vec2( x * cos( droop ), position.y - x * sin( droop ) );',
  '}',
].join('\n');

function flagWind(material) {
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, WIND);
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\n' + WIND_GLSL).replace('#include <begin_vertex>', FLAG_WIND);
  };
  material.customProgramCacheKey = () => 'wind-flag-' + material.type;
  return material;
}

function frameM(o) {
  return T(o.x, o.y, o.z, -o.a);
}

function canvasTex(w, h, draw, repeat) {
  const cv = document.createElement('canvas');
  cv.width = w;
  cv.height = h;
  draw(cv.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(...repeat);
  }
  return t;
}

const LEAF = [[0, -1], [0.12, -0.75], [0.28, -0.82], [0.22, -0.38], [0.5, -0.6], [0.56, -0.48], [0.82, -0.52], [0.72, -0.28], [0.86, -0.2], [0.52, 0.08], [0.6, 0.22], [0.08, 0.16], [0.06, 0.55], [-0.06, 0.55], [-0.08, 0.16], [-0.6, 0.22], [-0.52, 0.08], [-0.86, -0.2], [-0.72, -0.28], [-0.82, -0.52], [-0.56, -0.48], [-0.5, -0.6], [-0.22, -0.38], [-0.28, -0.82], [-0.12, -0.75]];

// Flags OSM leaves unnamed, by pole: the BC, Musqueam and UBC trio stands at the Irving K. Barber east entrance since
// the SUB North Plaza poles came down in 2022 (that plaza's stale pole is dropped), and the fire hall flies Canada's.
const FLAG_AT = [[-564.7, -799.7, 'ubc'], [-560.8, -792.8, 'musqueam'], [-476.5, -839.8, 'gone'], [451.1, 212.0, 'canada']];

const FLAGS = {
  canada: (g, w, h) => {
    g.fillStyle = '#d52b1e';
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#ffffff';
    g.fillRect(w / 4, 0, w / 2, h);
    g.fillStyle = '#d52b1e';
    g.beginPath();
    LEAF.forEach(([x, y], i) => g[i ? 'lineTo' : 'moveTo'](w / 2 + x * h * 0.36, h / 2 + y * h * 0.36));
    g.fill();
  },
  bc: (g, w, h) => {
    const top = h * 0.42;
    g.fillStyle = '#012169';
    g.fillRect(0, 0, w, top);
    g.lineWidth = top * 0.2;
    g.strokeStyle = '#ffffff';
    g.beginPath(); g.moveTo(0, 0); g.lineTo(w, top); g.moveTo(w, 0); g.lineTo(0, top); g.stroke();
    g.lineWidth = top * 0.07;
    g.strokeStyle = '#c8102e';
    g.stroke();
    g.fillStyle = '#ffffff';
    g.fillRect(w / 2 - top * 0.17, 0, top * 0.34, top);
    g.fillRect(0, top / 2 - top * 0.17, w, top * 0.34);
    g.fillStyle = '#c8102e';
    g.fillRect(w / 2 - top * 0.1, 0, top * 0.2, top);
    g.fillRect(0, top / 2 - top * 0.1, w, top * 0.2);
    g.fillStyle = '#f4b41a';
    g.fillRect(w / 2 - top * 0.2, top * 0.44, top * 0.4, top * 0.14);
    g.beginPath();
    for (let k = 0; k <= 4; k++) g.lineTo(w / 2 - top * 0.2 + (k * top * 0.4) / 4, top * (k % 2 ? 0.36 : 0.26));
    g.lineTo(w / 2 + top * 0.2, top * 0.46);
    g.lineTo(w / 2 - top * 0.2, top * 0.46);
    g.fill();
    g.fillStyle = '#ffffff';
    g.fillRect(0, top, w, h - top);
    const bands = 8, y0 = top + h * 0.04, bh = (h - y0) / bands;
    g.fillStyle = '#1a4fa0';
    for (let k = 0; k < bands; k += 2) {
      g.beginPath();
      for (let x = 0; x <= w; x += 4) g.lineTo(x, y0 + k * bh + Math.sin((x / w) * Math.PI * 5) * bh * 0.35);
      for (let x = w; x >= 0; x -= 4) g.lineTo(x, y0 + (k + 1) * bh + Math.sin((x / w) * Math.PI * 5) * bh * 0.35);
      g.fill();
    }
    g.fillStyle = '#f4b41a';
    g.beginPath();
    for (let k = 0; k <= 30; k++) {
      const a = Math.PI + (k / 30) * Math.PI, r = k % 2 ? h * 0.52 : h * 0.3;
      g.lineTo(w / 2 + Math.cos(a) * r, h + Math.sin(a) * r);
    }
    g.fill();
    g.beginPath();
    g.arc(w / 2, h, h * 0.27, Math.PI, 0);
    g.fill();
  },
  ubc: (g, w, h) => {
    g.fillStyle = '#002145';
    g.fillRect(0, 0, w, h);
    const sw = h * 0.5, sx = w * 0.12, sy = h * 0.2, sh = sw * 1.2;
    const shield = () => {
      g.beginPath();
      g.moveTo(sx, sy);
      g.lineTo(sx + sw, sy);
      g.lineTo(sx + sw, sy + sh * 0.55);
      g.quadraticCurveTo(sx + sw, sy + sh * 0.92, sx + sw / 2, sy + sh);
      g.quadraticCurveTo(sx, sy + sh * 0.92, sx, sy + sh * 0.55);
      g.closePath();
    };
    shield();
    g.fillStyle = '#ffffff';
    g.fill();
    g.save();
    shield();
    g.clip();
    g.fillStyle = '#002145';
    g.fillRect(sx, sy, sw, sh * 0.3);
    g.fillStyle = '#f2a900';
    g.fillRect(sx + sw * 0.22, sy + sh * 0.07, sw * 0.27, sh * 0.16);
    g.fillRect(sx + sw * 0.51, sy + sh * 0.07, sw * 0.27, sh * 0.16);
    g.fillStyle = '#002145';
    g.fillRect(sx + sw * 0.49, sy + sh * 0.06, sw * 0.02, sh * 0.18);
    g.fillStyle = '#f2a900';
    g.beginPath();
    g.arc(sx + sw / 2, sy + sh * 0.66, sw * 0.2, Math.PI, 0);
    g.fill();
    g.strokeStyle = '#f2a900';
    g.lineWidth = sw * 0.035;
    for (let k = 0; k < 9; k++) {
      const a = Math.PI + (k + 0.5) * (Math.PI / 9);
      g.beginPath();
      g.moveTo(sx + sw / 2 + Math.cos(a) * sw * 0.24, sy + sh * 0.66 + Math.sin(a) * sw * 0.24);
      g.lineTo(sx + sw / 2 + Math.cos(a) * sw * 0.34, sy + sh * 0.66 + Math.sin(a) * sw * 0.34);
      g.stroke();
    }
    for (let k = 0; k < 3; k++) {
      const y0 = sy + sh * (0.66 + k * 0.12);
      g.fillStyle = '#0055b7';
      g.beginPath();
      g.moveTo(sx, y0);
      for (let x = 0; x <= sw; x += 2) g.lineTo(sx + x, y0 + Math.sin((x / sw) * Math.PI * 4) * sh * 0.025);
      for (let x = sw; x >= 0; x -= 2) g.lineTo(sx + x, y0 + sh * 0.06 + Math.sin((x / sw) * Math.PI * 4) * sh * 0.025);
      g.fill();
    }
    g.restore();
    g.fillStyle = '#ffffff';
    g.textAlign = 'left';
    g.textBaseline = 'middle';
    g.font = Math.round(h * 0.085) + 'px Georgia, serif';
    g.fillText('THE UNIVERSITY OF', w * 0.42, h * 0.41);
    g.font = 'bold ' + Math.round(h * 0.11) + 'px Georgia, serif';
    g.fillText('BRITISH COLUMBIA', w * 0.42, h * 0.56);
  },
  musqueam: (g, w, h) => {
    const TEAL = '#138f9c';
    g.fillStyle = '#ffffff';
    g.fillRect(0, 0, w, h);
    g.fillStyle = TEAL;
    g.fillRect(0, 0, w * 0.25, h);
    g.fillRect(w * 0.75, 0, w * 0.25, h);
    const cx = w / 2, top = h * 0.17, bw = h * 0.5, bot = h * 0.86;
    const arrow = () => {
      g.beginPath();
      g.moveTo(cx - bw * 0.54, top - h * 0.04);
      g.quadraticCurveTo(cx - bw * 0.2, top + h * 0.02, cx, top + h * 0.12);
      g.quadraticCurveTo(cx + bw * 0.2, top + h * 0.02, cx + bw * 0.54, top - h * 0.04);
      g.lineTo(cx + bw / 2, top + h * 0.3);
      g.quadraticCurveTo(cx + bw * 0.48, bot - h * 0.12, cx, bot);
      g.quadraticCurveTo(cx - bw * 0.48, bot - h * 0.12, cx - bw / 2, top + h * 0.3);
      g.closePath();
    };
    arrow();
    g.fillStyle = TEAL;
    g.fill();
    g.save();
    arrow();
    g.clip();
    g.strokeStyle = '#ffffff';
    g.lineWidth = h * 0.012;
    const ny = top + h * 0.46;
    for (let r = 0; r < 6; r++) for (let c = -4; c <= 4; c++) {
      const x = cx + (c + (r % 2) * 0.5) * h * 0.06, y = ny + r * h * 0.045;
      g.beginPath();
      g.arc(x, y, h * 0.03, 0, Math.PI);
      g.stroke();
    }
    g.restore();
    g.fillStyle = '#ffffff';
    g.beginPath();
    g.moveTo(cx - bw * 0.3, top + h * 0.44);
    g.bezierCurveTo(cx - bw * 0.15, top + h * 0.2, cx + bw * 0.2, top + h * 0.12, cx + bw * 0.4, top + h * 0.2);
    g.bezierCurveTo(cx + bw * 0.3, top + h * 0.34, cx, top + h * 0.42, cx - bw * 0.22, top + h * 0.47);
    g.closePath();
    g.fill();
    g.beginPath();
    g.moveTo(cx - bw * 0.26, top + h * 0.45);
    g.lineTo(cx - bw * 0.46, top + h * 0.38);
    g.lineTo(cx - bw * 0.4, top + h * 0.55);
    g.closePath();
    g.fill();
    g.fillStyle = TEAL;
    g.beginPath();
    g.arc(cx + bw * 0.27, top + h * 0.21, h * 0.016, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = TEAL;
    g.lineWidth = h * 0.008;
    for (const k of [0, 1, 2, 3]) {
      g.beginPath();
      g.arc(cx + bw * (0.12 - k * 0.11), top + h * (0.29 + k * 0.025), h * 0.035, -0.9, 0.9);
      g.stroke();
    }
  },
};

export function addLandmarks({ data, group, paint }) {
  const M = (color, o = {}) => paint(new THREE.MeshStandardMaterial({ color, roughness: 0.85, ...o }));
  const mats = {
    darkConcrete: libraryMaterial('concrete-board', { color: '#c2bdb2', roughness: 0.92, far: true }),
    darkGlass: M('#2c3843', { roughness: 0.25, metalness: 0.3 }),
    pv: M('#36404c', { roughness: 0.35, metalness: 0.4 }),
    zinc: M('#79828a', { roughness: 0.5, metalness: 0.35 }),
    glulam: libraryMaterial('wood', { color: '#b98a55', roughness: 0.8, far: true }),
    teal: M('#5f8d99', { roughness: 0.2, metalness: 0.3 }),
    concrete: libraryMaterial('concrete-board', { color: '#dcd8cf', roughness: 0.9, far: true }),
    stone: libraryMaterial('stone', { color: '#cdc7bb', far: true }),
    metal: M('#b4bcc0', { roughness: 0.4, metalness: 0.55 }),
    darkMetal: M('#4b5257', { roughness: 0.5, metalness: 0.4 }),
    white: M('#f2f0ea', { roughness: 0.5 }),
    black: M('#1e1e1e', { roughness: 0.6 }),
    bronze: M('#8c6a3f', { metalness: 0.35, roughness: 0.45 }),
    wood: libraryMaterial('wood', { color: '#6d4d33', far: true }),
    hedge: M('#466f37', { roughness: 0.95, flatShading: true }),
    soil: M('#5b4636', { roughness: 1 }),
    paving: libraryMaterial('pavers', { color: '#d6d0c4', roughness: 0.95, far: true }),
    glass: withGlass(paint(new THREE.MeshStandardMaterial({ color: '#7fb4b8', roughness: 0.15, metalness: 0.1, transparent: true, opacity: 0.82 }))),
  };
  const skylight = new THREE.MeshStandardMaterial({ color: '#d6ecea', roughness: 0.1, metalness: 0.3, transparent: true, opacity: 0.5, side: THREE.DoubleSide, depthWrite: false });
  const clockFace = new THREE.MeshStandardMaterial({ color: '#f1ede2', roughness: 0.6, emissive: new THREE.Color('#fff1c8'), emissiveIntensity: 0 });
  const merges = new Map();
  const merge = (mat) => {
    if (!merges.has(mat)) merges.set(mat, new Merge());
    return merges.get(mat);
  };
  const mesh = (geo, mat, m, { cast = true } = {}) => {
    const me = new THREE.Mesh(geo, mat);
    if (m) me.applyMatrix4(m);
    me.castShadow = cast;
    me.receiveShadow = true;
    group.add(me);
    return me;
  };
  const updaters = [];
  let fountain = null;
  const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
  const solid = (o, s, t, hs, ht, y0, y1, f = ARCH, ry = 0) => {
    const [x, z] = at(o, s, t);
    colliders.obb(x, z, Math.cos(o.a - ry), Math.sin(o.a - ry), hs, ht, y0, y1, f);
  };

  if (plan.clock) {
    const o = plan.clock;
    const F = frameM(o);
    const D = merge(mats.darkConcrete), K = merge(mats.black);
    D.add(box(4.6, 29.6, 4.6), F.clone().multiply(T(0, 14.8, 0)));
    D.add(box(5.1, 2.6, 5.1), F.clone().multiply(T(0, 30.8, 0)));
    D.add(box(5.5, 0.6, 5.5), F.clone().multiply(T(0, KINDS.clock.h - 0.3, 0)));
    addAnchor('clock', o.x, o.y, o.z);
    D.add(box(5.0, 0.5, 5.0), F.clone().multiply(T(0, 0.25, 0)));
    solid(o, 0, 0, 2.5, 2.5, o.y, o.y + 0.5);
    solid(o, 0, 0, 2.75, 2.75, o.y + 29.5, o.y + 32.7);
    const faces = [];
    for (let k = 0; k < 4; k++) {
      const ry = (k * Math.PI) / 2;
      const out = T(0, 0, 0, ry);
      K.add(box(0.55, 18, 0.12), F.clone().multiply(out).multiply(T(0, 13, 2.31)));
      K.add(box(3.0, 4.0, 0.12), F.clone().multiply(out).multiply(T(0, 27.0, 2.31)));
      for (let j = 0; j < 6; j++) D.add(box(3.0, 0.12, 0.3), F.clone().multiply(out).multiply(T(0, 25.35 + j * 0.66, 2.3, 0, -0.5)));
      D.add(box(0.5, 29.6, 0.5), F.clone().multiply(out).multiply(T(2.2, 14.8, 2.2)));
      D.add(box(4.9, 0.35, 0.3), F.clone().multiply(out).multiply(T(0, 24.8, 2.35)));
      const at = F.clone().multiply(out).multiply(T(0, 30.8, 2.56));
      const face = new THREE.Group();
      face.applyMatrix4(at);
      merge(clockFace).add(new THREE.CircleGeometry(1.05, 28), at);
      const hands = [[0.12, 0.62], [0.08, 0.9]].map(([w, len]) => {
        const pivot = new THREE.Group();
        const hand = new THREE.Mesh(box(w, len, 0.04), mats.black);
        hand.position.set(0, len / 2 - 0.08, 0.04);
        pivot.add(hand);
        face.add(pivot);
        return pivot;
      });
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2;
        K.add(box(0.06, 0.16, 0.03), at.clone().multiply(T(Math.sin(a) * 0.88, Math.cos(a) * 0.88, 0.02, 0, 0, -a)));
      }
      group.add(face);
      faces.push(hands);
    }
    updaters.push((dt, time, hour) => {
      const h = hour ?? gameNow().hour;
      for (const [hh, mm] of faces) {
        hh.rotation.z = -((h % 12) / 12) * Math.PI * 2;
        mm.rotation.z = -(h % 1) * Math.PI * 2;
      }
    });
  }

  if (plan.koerner) {
    const o = plan.koerner, F = frameM(o), { L, W } = o;
    const Me = merge(mats.metal);
    for (const [H, inset] of [[10, 1.5], [14, 5.5], [18, 9.5]]) {
      Me.add(box(L - 5, 0.35, 1.8), F.clone().multiply(T(0, H + 0.18, W / 2 - inset + 0.5)));
      solid(o, 0, W / 2 - inset + 0.5, (L - 5) / 2, 0.9, o.y + H, o.y + H + 0.35);
      for (let s = -L / 2 + 5; s <= L / 2 - 5; s += 4.5) {
        Me.add(box(0.18, H - 4.6, 0.18), F.clone().multiply(T(s, 4.5 + (H - 4.6) / 2, W / 2 - inset + 0.12)));
        solid(o, s, W / 2 - inset + 0.12, 0.09, 0.09, o.y + 4.5, o.y + H - 0.1, POST);
      }
    }
    for (const s of [-1, 1]) {
      Me.add(new THREE.CylinderGeometry(4, 4, 19.5, 20), F.clone().multiply(T(s * (L / 2 - 3.5), 9.75, -W / 2 + 6)));
      merge(mats.darkMetal).add(new THREE.CylinderGeometry(4.15, 4.15, 0.5, 20), F.clone().multiply(T(s * (L / 2 - 3.5), 19.5, -W / 2 + 6)));
    }
    const ft = W / 2 - 0.5, pw = 14, pd = 11;
    merge(mats.glass).add(box(pw, 14.5, pd), F.clone().multiply(T(0, 4.5 + 7.25, ft - pd / 2)));
    const crown = new THREE.Shape();
    crown.moveTo(-pw / 2, 0);
    crown.bezierCurveTo(-pw / 2, 6, pw / 2, 6, pw / 2, 0);
    crown.closePath();
    merge(mats.glass).add(new THREE.ExtrudeGeometry(crown, { depth: pd, bevelEnabled: false, curveSegments: 10 }), F.clone().multiply(T(0, 19, ft - pd)));
    for (let k = 0; k <= 6; k++) Me.add(box(0.16, 14.5, 0.16), F.clone().multiply(T(-pw / 2 + (k * pw) / 6, 11.75, ft + 0.05)));
    for (const yy of [9.5, 14.25, 19]) Me.add(box(pw + 0.3, 0.3, 0.3), F.clone().multiply(T(0, yy, ft + 0.05)));
    solid(o, 0, ft - pd / 2, pw / 2, pd / 2, o.y + 4.5, o.y + 23.5);
    const t0 = -W / 2 + 0.9, t1 = W / 2 - 9.5, tc = (t0 + t1) / 2, r = (t1 - t0) / 2 - 0.4, len = L * 0.5;
    mesh(new THREE.CylinderGeometry(r, r, len, 18, 1, true, 0, Math.PI), skylight, F.clone().multiply(T(0, 18, tc, 0, 0, Math.PI / 2)), { cast: false });
    for (let s = -len / 2; s <= len / 2 + 0.01; s += len / 8) {
      Me.add(new THREE.TorusGeometry(r, 0.09, 4, 18, Math.PI), F.clone().multiply(T(s, 18, tc, Math.PI / 2)));
    }
  }

  if (plan.ikb) {
    const { o, front } = plan.ikb, F = frameM(o), z = front + 3;
    const St = merge(M('#bfc1bf')), G = merge(mats.darkGlass), Pl = merge(M('#d3d4d1', { roughness: 0.95 }));
    const arch = (w, sill, spring, apex) => {
      const sh = new THREE.Shape();
      sh.moveTo(-w / 2, sill);
      sh.lineTo(w / 2, sill);
      sh.lineTo(w / 2, spring);
      sh.quadraticCurveTo(w / 2, spring + (apex - spring) * 0.55, 0, apex);
      sh.quadraticCurveTo(-w / 2, spring + (apex - spring) * 0.55, -w / 2, spring);
      sh.closePath();
      return sh;
    };
    const slab = (sh, d) => new THREE.ExtrudeGeometry(sh, { depth: d, bevelEnabled: false, curveSegments: 6 });
    St.add(slab(arch(5.2, 7.6, 13.6, 17.6), 0.22), F.clone().multiply(T(0, 0, z)));
    G.add(slab(arch(4.2, 8.0, 13.6, 16.9), 0.12), F.clone().multiply(T(0, 0, z + 0.2)));
    for (const s of [-1.05, 0, 1.05]) St.add(box(0.16, 8.4, 0.14), F.clone().multiply(T(s, 12.2, z + 0.34)));
    for (const y of [10.4, 12.6]) St.add(box(4.2, 0.16, 0.14), F.clone().multiply(T(0, y, z + 0.34)));
    St.add(new THREE.TorusGeometry(0.7, 0.09, 4, 16), F.clone().multiply(T(0, 15.1, z + 0.34)));
    St.add(box(6.2, 0.35, 0.4), F.clone().multiply(T(0, 7.4, z + 0.15)));
    St.add(slab(arch(4.2, 0.5, 3.4, 5.4), 0.5), F.clone().multiply(T(0, 0, z - 0.1)));
    G.add(slab(arch(3.0, 0.5, 3.4, 4.7), 0.12), F.clone().multiply(T(0, 0, z + 0.42)));
    Pl.add(box(12.1, 19, 0.12), F.clone().multiply(T(0, 9.5, z - 0.04)));
    Pl.add(box(12.5, 0.5, 0.5), F.clone().multiply(T(0, 19.1, z + 0.1)));
    const gable = new THREE.Shape([new THREE.Vector2(-6.3, 19), new THREE.Vector2(6.3, 19), new THREE.Vector2(0, 24.2)]);
    St.add(slab(gable, 13.4), F.clone().multiply(T(0, 0, front - 10.2)));
    solid(o, 0, front - 3.5, 6.3, 6.7, o.y + 19, o.y + 21.4);
    for (const s of [-1, 1]) {
      St.add(box(8.5, 0.4, 0.6), F.clone().multiply(T(s * 3.1, 21.75, z + 0.15, 0, 0, -s * 0.69)));
      St.add(box(0.8, 2.0, 0.8), F.clone().multiply(T(s * 6.1, 19.8, z - 0.1)));
      const bx = s * 16.5, bz = front + 2.5;
      Pl.add(box(9.1, 15.5, 0.12), F.clone().multiply(T(bx, 7.75, bz + 0.06)));
      Pl.add(box(9.5, 0.5, 0.5), F.clone().multiply(T(bx, 15.6, bz + 0.15)));
      Pl.add(box(9.3, 0.3, 0.3), F.clone().multiply(T(bx, 7.4, bz + 0.15)));
      for (const k of [-1, 1]) G.add(slab(arch(1.1, 9.0, 12.6, 13.6), 0.1), F.clone().multiply(T(s * 4.3 + k * 0.7, 0, z + 0.08)));
      for (const [y0, y1, cols] of [[2.2, 6.4, 4], [8.2, 13.8, 5]]) {
        const h = y1 - y0, w = 6.4;
        St.add(box(w + 0.6, h + 0.6, 0.9), F.clone().multiply(T(bx, y0 + h / 2, bz + 0.45)));
        G.add(box(w, h, 0.1), F.clone().multiply(T(bx, y0 + h / 2, bz + 0.92)));
        for (let k = 1; k < cols; k++) St.add(box(0.16, h, 0.14), F.clone().multiply(T(bx - w / 2 + (k * w) / cols, y0 + h / 2, bz + 1.0)));
        for (let k = 1; k < 3; k++) St.add(box(w, 0.16, 0.14), F.clone().multiply(T(bx, y0 + (k * h) / 3, bz + 1.0)));
        solid(o, bx, bz + 0.45, w / 2 + 0.3, 0.45, o.y + y0 - 0.3, o.y + y1 + 0.3);
      }
    }
    St.add(box(0.7, 1.8, 0.7), F.clone().multiply(T(0, 24.6, z - 0.1)));
    const { p, H } = plan.ikb, [mx0, mz0] = mean(p), Bay = merge(mats.teal), Cap = merge(mats.metal);
    for (let i = 0, n = p.length / 2; i < n; i++) {
      const j = (i + 1) % n, ax = p[i * 2], az = p[i * 2 + 1], dx = p[j * 2] - ax, dz = p[j * 2 + 1] - az, len = Math.hypot(dx, dz);
      if (len < 14) continue;
      const ux = dx / len, uz = dz / len, cx = ax + dx / 2, cz = az + dz / 2;
      let nx = -uz, nz = ux;
      if ((cx - mx0) * nx + (cz - mz0) * nz < 0) { nx = -nx; nz = -nz; }
      const ry = Math.atan2(-uz, ux), cnt = Math.floor((len - 4) / 6.4);
      for (let k = 0; k < cnt; k++) {
        const u = -((cnt - 1) * 6.4) / 2 + k * 6.4, bx = cx + ux * u + nx * 0.7, bz = cz + uz * u + nz * 0.7;
        const ls = (bx - o.x) * Math.cos(o.a) + (bz - o.z) * Math.sin(o.a), lt = -(bx - o.x) * Math.sin(o.a) + (bz - o.z) * Math.cos(o.a);
        if (Math.abs(ls) < 24 && lt > front - 22) continue;
        Bay.add(box(5.4, H - 1.4, 1.4), T(bx, o.y + 0.2 + (H - 1.4) / 2, bz, ry));
        Cap.add(box(5.7, 0.35, 1.7), T(bx, o.y + H - 1.0, bz, ry));
        for (const f of [-1, 1]) Cap.add(box(0.14, H - 1.4, 1.5), T(bx + ux * f * 2.7, o.y + 0.2 + (H - 1.4) / 2, bz + uz * f * 2.7, ry));
        colliders.obb(bx, bz, ux, uz, 2.7, 0.7, o.y, o.y + H - 0.8, ARCH, 'landmark:ikb');
      }
    }
    for (let k = 0; k < 3; k++) {
      const d = 4.2 - k * 1.3, h = (k + 1) * 0.18;
      St.add(box(10 - k * 0.6, h, d), F.clone().multiply(T(0, h / 2, z + d / 2)));
      solid(o, 0, z + d / 2, 5 - k * 0.3, d / 2, o.y - 0.5, o.y + h);
    }
  }

  for (const [ni, { b, y }] of (plan.nest || []).entries()) {
    const p = b.p, n = p.length / 2, H = b.H;
    let area = 0;
    for (let i = 0; i < n; i++) { const j = (i + 1) % n; area += p[i * 2] * p[j * 2 + 1] - p[j * 2] * p[i * 2 + 1]; }
    const sgn = area > 0 ? 1 : -1;
    const tris = (list) => {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(list.flat(), 3));
      g.computeVertexNormals();
      return g;
    };
    const o = obb(p);
    if (Math.cos(o.a) <= 0) o.a += Math.PI;
    const ins = (s, t) => inside(p, ...at(o, s, t));
    const P = (s, yy, t) => { const [x, z] = at(o, s, t); return [x, yy, z]; };
    const top = y + H, rise = 1.6, D = 4.2, step = 2.5;
    const slope = [], glass = [];
    for (let ts = o.W / 2 - 2; ni === 0 && ts - D > -o.W / 2 + 2; ts -= D + 0.4) {
      const tn = ts - D;
      const xs = [];
      for (let s = -o.L / 2 + 2; s + step < o.L / 2 - 2; s += step) xs.push([s, [[s, tn - 1.2], [s + step, tn - 1.2], [s, ts + 1.2], [s + step, ts + 1.2]].every(([qs, qt]) => ins(qs, qt))]);
      xs.forEach(([s, keep], k) => {
        if (!keep) return;
        const s1 = s + step;
        slope.push(P(s, top, ts), P(s1, top, ts), P(s1, top + rise, tn), P(s, top, ts), P(s1, top + rise, tn), P(s, top + rise, tn));
        glass.push(P(s, top, tn), P(s1, top + rise, tn), P(s1, top, tn), P(s, top, tn), P(s, top + rise, tn), P(s1, top + rise, tn));
        if (!xs[k - 1]?.[1]) slope.push(P(s, top, ts), P(s, top + rise, tn), P(s, top, tn));
        if (!xs[k + 1]?.[1]) slope.push(P(s1, top, ts), P(s1, top, tn), P(s1, top + rise, tn));
      });
    }
    if (slope.length) {
      merge(mats.pv).add(tris(slope));
      merge(mats.teal).add(tris(glass));
    }
    const W = merge(mats.glulam), Z = merge(mats.zinc);
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      const ax = p[i * 2], az = p[i * 2 + 1], dx = p[j * 2] - ax, dz = p[j * 2 + 1] - az, len = Math.hypot(dx, dz);
      if (len < 8) continue;
      const ux = dx / len, uz = dz / len, nx = uz * sgn, nz = -ux * sgn;
      const yaw = -Math.atan2(uz, ux);
      if (nx < -0.75) {
        const cnt = Math.floor(len / 6);
        for (let k = 1; k < cnt; k++) {
          const u = (k * len) / cnt;
          for (const o of [-0.35, 0.35]) {
            W.add(box(0.24, H, 0.5), T(ax + ux * (u + o) + nx * 0.7, y + H / 2, az + uz * (u + o) + nz * 0.7, yaw));
            colliders.obb(ax + ux * (u + o) + nx * 0.7, az + uz * (u + o) + nz * 0.7, ux, uz, 0.12, 0.25, y, y + H, POST);
          }
        }
        W.add(box(len, 0.6, 0.6), T(ax + ux * len / 2 + nx * 0.7, y + H - 0.3, az + uz * len / 2 + nz * 0.7, yaw));
      } else if (nx > 0.6) {
        const th = 0.9, L = 6, dd = new THREE.Vector3(nx * Math.cos(th), -Math.sin(th), nz * Math.cos(th));
        const uu = new THREE.Vector3(ux, 0, uz), nn = new THREE.Vector3().crossVectors(dd, uu);
        const m = new THREE.Matrix4().makeBasis(uu, nn, dd).setPosition(ax + ux * len / 2 + dd.x * L / 2, top + 0.4 + dd.y * L / 2, az + uz * len / 2 + dd.z * L / 2);
        Z.add(box(len + 0.6, 0.3, L), m);
      }
    }
  }

  if (plan.chan) {
    const { x, z, r, h, y } = plan.chan;
    const shingles = canvasTex(256, 256, (g, w, hh) => {
      g.fillStyle = '#c6cdd1';
      g.fillRect(0, 0, w, hh);
      const n = 8, c = w / n;
      for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
        const v = 190 + ((i * 7 + j * 13 + i * j * 5) % 11) * 3;
        g.fillStyle = 'rgb(' + v + ',' + (v + 6) + ',' + (v + 10) + ')';
        g.beginPath();
        g.moveTo(i * c + c / 2, j * c + 1);
        g.lineTo(i * c + c - 1, j * c + c / 2);
        g.lineTo(i * c + c / 2, j * c + c - 1);
        g.lineTo(i * c + 1, j * c + c / 2);
        g.fill();
      }
    }, [10, 3]);
    const zinc = paint(new THREE.MeshStandardMaterial({ color: '#ffffff', map: shingles, roughness: 0.45, metalness: 0.15 }));
    mesh(new THREE.CylinderGeometry(r, r, h, 64, 1, true), zinc, T(x, y + h / 2, z));
    mesh(new THREE.CylinderGeometry(r + 0.3, r + 0.3, 1.3, 64, 1, true), mats.glass, T(x, y + h + 0.65, z), { cast: false });
    for (let i = 0; i < 32; i++) {
      const a = ((i + 0.5) / 32) * Math.PI * 2;
      colliders.obb(x + Math.cos(a) * (r + 0.3), z + Math.sin(a) * (r + 0.3), -Math.sin(a), Math.cos(a), (r + 0.3) * Math.sin(Math.PI / 32) + 0.05, 0.08, y + h, y + h + 1.3);
    }
    mesh(new THREE.CircleGeometry(r + 0.3, 64), mats.darkMetal, T(x, y + h + 1.25, z, 0, -Math.PI / 2));
    const [lx, lz] = mean(plan.chan.lobby), da = Math.atan2(lz - z, lx - x), dr = r * 0.62;
    const drum = [x + Math.cos(da) * r * 0.5, z + Math.sin(da) * r * 0.5];
    merge(mats.concrete).add(new THREE.CylinderGeometry(dr, dr, 11, 40), T(drum[0], y + 5.5, drum[1]));
    merge(mats.concrete).add(new THREE.CylinderGeometry(dr + 0.25, dr + 0.25, 0.6, 40), T(drum[0], y + 11.1, drum[1]));
    colliders.cyl(drum[0], drum[1], dr + 0.25, y, y + 11.4, ARCH);
    const fins = merge(mats.darkMetal);
    for (let i = 0; i < 40; i++) {
      const a = (i / 40) * Math.PI * 2;
      fins.add(box(0.25, 1.7, 1.2), T(x + Math.cos(a) * (r + 0.6), y + h + 0.6, z + Math.sin(a) * (r + 0.6), -a));
    }
  }

  if (plan.moa) {
    const { o, s0, t0 } = plan.moa, F = frameM(o);
    const C = merge(mats.concrete);
    const N = 6, step = 2.6;
    for (let k = 0; k < N; k++) {
      const t = t0 + k * step, H = 9.5 + k * 1.3;
      for (const s of [-13, 13]) C.add(box(1.25, H, 1.25), F.clone().multiply(T(s0 + s, H / 2, t)));
      C.add(box(28.2 + 2 * (1.5 + k * 0.5), 1.7, 1.25), F.clone().multiply(T(s0, H + 0.2, t)));
      for (let j = 1; j <= 2; j++) {
        const hj = H - j * 2.6;
        for (const side of [-1, 1]) {
          const s = s0 + side * (13 + j * 4.2);
          C.add(box(1.1, hj, 1.1), F.clone().multiply(T(s, hj / 2, t)));
          C.add(box(5.8, 1.4, 1.1), F.clone().multiply(T(s + side * 1.2, hj + 0.1, t)));
          solid(o, s, t, 0.55, 0.55, o.y, o.y + hj);
        }
      }
      if (k < N - 1) {
        const gh = H - 1.3;
        mesh(box(25.8, gh, step - 1.1), mats.glass, F.clone().multiply(T(s0, gh / 2, t + step / 2)), { cast: false });
      }
    }
    C.add(box(28.2, 1.0, (N - 1) * step + 1.1), F.clone().multiply(T(s0 - 13.6, 0.5, t0 + ((N - 1) * step) / 2)));
    solid(o, s0 - 13.6, t0 + ((N - 1) * step) / 2, 14.1, ((N - 1) * step + 1.1) / 2, o.y, o.y + 1.0);
  }

  if (plan.stadium) addStadium(plan.stadium, { M, mats, merge, mesh, box, paint });

  if (plan.rose) {
    const o = plan.rose, F = frameM(o);
    const { L, W } = o;
    const rel = (s, t) => heightAt(...at(o, s, t)) - o.y;
    const span = (pts) => { const h = pts.map(([s, t]) => rel(s, t)); return [Math.min(...h), Math.max(...h)]; };
    const pave = new THREE.PlaneGeometry(L - 2, W - 2, Math.ceil((L - 2) / 1.5), Math.ceil((W - 2) / 1.5)).rotateX(-Math.PI / 2);
    const pp = pave.attributes.position;
    for (let i = 0; i < pp.count; i++) pp.setY(i, rel(pp.getX(i), pp.getZ(i)) + 0.095);
    pave.computeVertexNormals();
    mesh(pave, mats.paving, F, { cast: false });
    const curb = merge(mats.stone), hedge = merge(mats.hedge), soil = merge(mats.soil);
    const roses = [], bushes = [];
    const rnd = (() => { let s = 7; return () => ((s = (s * 16807) % 2147483647) / 2147483647); })();
    const bed = (s, t, ry, w, d) => {
      const c = Math.cos(ry), n = Math.sin(ry);
      const [lo, hi] = span([[-1, -1], [1, -1], [1, 1], [-1, 1], [0, 0]].map(([a, b]) => [s + (a * w) / 2 * c + (b * d) / 2 * n, t - (a * w) / 2 * n + (b * d) / 2 * c]));
      const m = F.clone().multiply(T(s, 0, t, ry)), top = hi + 0.43, base = lo - 0.1;
      curb.add(box(w, top - base, d), m.clone().multiply(T(0, (top + base) / 2, 0)));
      for (const sz of [-1, 1]) hedge.add(box(w - 0.4, 0.42, 0.32), m.clone().multiply(T(0, top + 0.21, sz * (d / 2 - 0.36))));
      for (const sx of [-1, 1]) hedge.add(box(0.32, 0.42, d - 1.04), m.clone().multiply(T(sx * (w / 2 - 0.36), top + 0.21, 0)));
      soil.add(box(w - 1.0, 0.1, d - 1.0), m.clone().multiply(T(0, top + 0.05, 0)));
      solid(o, s, t, w / 2, d / 2, o.y + base, o.y + top + 0.42, ARCH, ry);
      for (let u = -(w - 1.6) / 2; u <= (w - 1.6) / 2 + 0.01; u += 0.75) for (let v = -(d - 1.6) / 2; v <= (d - 1.6) / 2 + 0.01; v += 0.75) {
        const b = new THREE.Vector3(u + (rnd() - 0.5) * 0.2, top + 0.32, v + (rnd() - 0.5) * 0.2).applyMatrix4(m);
        bushes.push(b);
        for (let i = 0; i < 4; i++) roses.push(new THREE.Vector3(b.x + (rnd() - 0.5) * 0.5, b.y + 0.22 + rnd() * 0.2, b.z + (rnd() - 0.5) * 0.5));
      }
    };
    for (let k = 0; k < 8; k++) {
      const phi = (k / 8) * Math.PI * 2 + Math.PI / 8;
      bed(Math.cos(phi) * 11.5, Math.sin(phi) * 11.5, Math.atan2(-Math.cos(phi), -Math.sin(phi)), 7, 3.2);
    }
    for (const [ds, dt] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) bed(ds * (L / 2 - 5.5), dt * (W / 2 - 5.5), Math.PI / 4 * ds * dt, 6, 6);
    const ring = (r) => Array.from({ length: 12 }, (_, i) => [Math.cos((i / 12) * Math.PI * 2) * r, Math.sin((i / 12) * Math.PI * 2) * r]);
    const [clo, chi] = span(ring(2.7)), ctop = chi + 0.59, cbase = clo - 0.1;
    curb.add(new THREE.CylinderGeometry(2.6, 2.7, ctop - cbase, 24), F.clone().multiply(T(0, (ctop + cbase) / 2, 0)));
    hedge.add(new THREE.CylinderGeometry(2.2, 2.2, 0.5, 18), F.clone().multiply(T(0, ctop + 0.21, 0)));
    colliders.cyl(o.x, o.z, 2.7, o.y + cbase, o.y + ctop + 0.46, ARCH);
    const [alo] = span(ring(3.4)), ay = alo + 0.1;
    const arch = merge(mats.white), GR = 3.1, top = ay + 2.6 + (chi - alo);
    const rib = (a0, b0) => {
      const d = new THREE.Vector3().subVectors(b0, a0), g = new THREE.CylinderGeometry(0.05, 0.05, d.length(), 5);
      g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize()));
      arch.add(g.translate((a0.x + b0.x) / 2, (a0.y + b0.y) / 2, (a0.z + b0.z) / 2), F);
    };
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * Math.PI * 2, c = Math.cos(a), n = Math.sin(a);
      arch.add(new THREE.CylinderGeometry(0.07, 0.09, top - ay + 0.1, 8), F.clone().multiply(T(c * GR, (top + ay) / 2 - 0.05, n * GR)));
      arch.add(new THREE.CylinderGeometry(0.16, 0.18, 0.2, 8), F.clone().multiply(T(c * GR, ay + 0.1, n * GR)));
      for (let j = 0; j < 5; j++) {
        const t0 = (j / 5) * Math.PI / 2, t1 = ((j + 1) / 5) * Math.PI / 2;
        rib(new THREE.Vector3(c * GR * Math.cos(t0), top + 1.4 * Math.sin(t0), n * GR * Math.cos(t0)), new THREE.Vector3(c * GR * Math.cos(t1), top + 1.4 * Math.sin(t1), n * GR * Math.cos(t1)));
      }
      const m = a + Math.PI / 6, chord = GR * Math.sin(Math.PI / 6);
      arch.add(new THREE.TorusGeometry(chord, 0.035, 4, 12, Math.PI), F.clone().multiply(T(Math.cos(m) * GR * 0.866, top - chord * 0.45, Math.sin(m) * GR * 0.866, -m + Math.PI / 2, 0, 0, 1, 0.45, 1)));
    }
    arch.add(new THREE.TorusGeometry(GR, 0.07, 5, 36), F.clone().multiply(T(0, top, 0, 0, Math.PI / 2)));
    arch.add(new THREE.SphereGeometry(0.16, 8, 6), F.clone().multiply(T(0, top + 1.48, 0)));
    arch.add(new THREE.ConeGeometry(0.06, 0.45, 6), F.clone().multiply(T(0, top + 1.75, 0)));
    for (let k = 0; k < 6; k++) { const a = (k / 6) * Math.PI * 2; colliders.cyl(...at(o, Math.cos(a) * GR, Math.sin(a) * GR), 0.12, o.y + ay, o.y + top, POST); }
    const colors = ['#c2253d', '#e0577a', '#f2a0b5', '#f6efe6', '#e8743b', '#a8122c', '#f7c948'].map((c) => new THREE.Color(c));
    const bm = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.34, 0), M('#3f5f32', { flatShading: true, roughness: 0.95 }), bushes.length);
    bushes.forEach((p, i) => bm.setMatrixAt(i, new THREE.Matrix4().compose(p, new THREE.Quaternion().setFromEuler(new THREE.Euler(0, rnd() * 6.28, 0)), new THREE.Vector3(1, 0.85, 1))));
    bm.computeBoundingSphere();
    bm.castShadow = bm.receiveShadow = true;
    group.add(bm);
    const rm = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.12, 0), M('#ffffff', { flatShading: true }), roses.length);
    const m4 = new THREE.Matrix4();
    roses.forEach((p, i) => {
      rm.setMatrixAt(i, m4.makeTranslation(p.x, p.y, p.z));
      rm.setColorAt(i, colors[Math.floor(rnd() * colors.length)]);
    });
    rm.computeBoundingSphere();
    rm.receiveShadow = true;
    group.add(rm);
  }

  const flagFor = (p) => (p.n === 'Canada' ? 'canada' : p.n === 'British Columbia' ? 'bc' : FLAG_AT.find(([x, z]) => Math.hypot(p.x - x, p.z - z) < 1.5)?.[2] || 'ubc');
  const flagMats = new Map();
  const flagMat = (kind) => {
    if (!flagMats.has(kind)) flagMats.set(kind, flagWind(new THREE.MeshStandardMaterial({ map: canvasTex(512, kind === 'bc' ? 307 : 256, FLAGS[kind]), roughness: 0.8, side: THREE.DoubleSide })));
    return flagMats.get(kind);
  };
  const flagDepth = flagWind(new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, side: THREE.DoubleSide }));
  for (const p of data.pois) {
    const name = p.n || '';
    const gy = heightAt(p.x, p.z);
    if (p.t === 'fountain' && name === 'Martha Piper Fountain') {
      const plaza = data.areas.find((a) => a.t === 'plaza' && inside(a.p, p.x, p.z));
      const axis = plaza ? Math.atan2(plaza.p[3] - plaza.p[1], plaza.p[2] - plaza.p[0]) : 0;
      fountain = addFountain({ p, base: gy, axis, plaza: plaza && plaza.p, group, paint });
      updaters.push(fountain.update);
    } else if (p.t === 'flagpole') {
      const kind = flagFor(p);
      if (kind === 'gone') continue;
      const H = name === 'Canada' ? 26 : KINDS.flagpole.h;
      addAnchor('flagpole', p.x, gy, p.z, H);
      const fh = H * 0.08, fw = fh * (kind === 'bc' ? 5 / 3 : 2);
      merge(name === 'Canada' ? mats.white : mats.metal).add(new THREE.CylinderGeometry(0.06, 0.13, H, 8), T(p.x, gy + H / 2, p.z)).add(new THREE.SphereGeometry(0.16, 10, 8), T(p.x, gy + H + 0.1, p.z));
      merge(mats.stone).add(new THREE.CylinderGeometry(0.5, 0.6, 0.4, 12), T(p.x, gy + 0.2, p.z));
      colliders.cyl(p.x, p.z, 0.6, gy - 0.2, gy + 0.4, ARCH);
      colliders.cyl(p.x, p.z, 0.13, gy, gy + H, POST);
      const geo = new THREE.PlaneGeometry(fw, fh, 14, 3).translate(fw / 2, 0, 0);
      const flag = mesh(geo, flagMat(kind), T(p.x, gy + H - fh / 2 - 0.2, p.z, Math.atan2(-WIND.uWindDir.value.z, WIND.uWindDir.value.x)));
      flag.customDepthMaterial = flagDepth;
    } else if (p.t === 'cairn') {
      colliders.cyl(p.x, p.z, /engineer/i.test(name) ? 0.75 : 1.1, gy - 0.2, gy + (/engineer/i.test(name) ? 2.5 : 3.4), POST);
      if (/engineer/i.test(name)) {
        mesh(new THREE.CylinderGeometry(0.45, 1.0, 2.5, 3), M('#f2f0ea', { flatShading: true }), T(p.x, gy + 1.25, p.z, Math.PI));
        const E = merge(M('#b8312f'));
        for (let k = 0; k < 3; k++) {
          const F = T(p.x, gy, p.z, (k * Math.PI * 2) / 3).multiply(T(0, 1.4, 0.35, 0, -0.11));
          E.add(box(0.09, 0.62, 0.04), F.clone().multiply(T(-0.17, 0, 0)));
          for (const [y, w] of [[0.27, 0.42], [0, 0.32], [-0.27, 0.42]]) E.add(box(w, 0.09, 0.04), F.clone().multiply(T(-0.17 + w / 2, y, 0)));
        }
      } else {
        const S = merge(M('#a39d90', { flatShading: true, roughness: 1 }));
        S.add(new THREE.CylinderGeometry(1.05, 1.3, 0.35, 4).rotateY(Math.PI / 4), T(p.x, gy + 0.17, p.z));
        S.add(new THREE.CylinderGeometry(0.74, 0.98, 3.0, 4).rotateY(Math.PI / 4), T(p.x, gy + 1.85, p.z));
        S.add(new THREE.CylinderGeometry(0.8, 0.76, 0.2, 4).rotateY(Math.PI / 4), T(p.x, gy + 3.44, p.z));
        const R = [merge(M('#b4aea0', { flatShading: true, roughness: 1 })), merge(M('#8e887c', { flatShading: true, roughness: 1 }))];
        for (let f = 0; f < 4; f++) for (let row = 0; row < 7; row++) for (let c = 0; c < 4; c++) {
          const k = f * 28 + row * 4 + c, j = Math.sin(k * 12.9898) * 43758.5453, r = j - Math.floor(j);
          const y = 0.55 + row * 0.42 + (r - 0.5) * 0.12, h = 0.69 - (y - 0.35) * 0.08, u = ((c + 0.5) / 4 - 0.5 + (row % 2) * 0.1) * 2 * h * 0.92;
          const [dx, dz, sx, sz] = [[h, u, 0.45, 1], [-h, u, 0.45, 1], [u, h, 1, 0.45], [u, -h, 1, 0.45]][f];
          R[k % 2].add(new THREE.IcosahedronGeometry(0.16 + r * 0.06, 0).scale(sx * 1.2, 0.75, sz * 1.2), T(p.x + dx, gy + y, p.z + dz));
        }
        merge(mats.bronze).add(box(0.05, 0.42, 0.6), T(p.x - 0.67, gy + 1.9, p.z));
      }
    }
  }
  addArtworks({ data, group, paint });

  const up = new THREE.Vector3(0, 1, 0), ra = new THREE.Vector3(), rb = new THREE.Vector3(), rx = new THREE.Vector3(), ry = new THREE.Vector3(), rz = new THREE.Vector3();
  for (const r of data.roads) {
    if (r.t !== 'steps') continue;
    const trail = /Trail|Admiralty/i.test(r.n || '');
    const S = merge(trail ? mats.wood : mats.stone), w = Math.min(Math.max(r.w, 1.4), 4);
    const rails = [[], []];
    let run = 0;
    for (let i = 0; i + 3 < r.p.length; i += 2) {
      const ax = r.p[i], az = r.p[i + 1], bx = r.p[i + 2], bz = r.p[i + 3], len = Math.hypot(bx - ax, bz - az);
      if (len < 0.2) continue;
      const ux = (bx - ax) / len, uz = (bz - az) / len, yaw = -Math.atan2(uz, ux), n = Math.max(1, Math.round(len / 0.5));
      for (let k = 0; k < n; k++) {
        const t = (k + 0.5) / n, x = ax + (bx - ax) * t, z = az + (bz - az) * t, y = heightAt(x, z) + 0.12;
        S.add(box(len / n + 0.02, 0.32, w), T(x, y - 0.16, z, yaw));
        colliders.obb(x, z, ux, uz, len / n / 2 + 0.01, w / 2, y - 0.32, y, RIM);
        if (!trail || (run += len / n) < 2.4) continue;
        run = 0;
        rails.forEach((list, side) => {
          const o = (side ? 1 : -1) * (w / 2 + 0.06), px = x - uz * o, pz = z + ux * o, py = heightAt(px, pz);
          S.add(box(0.1, 1.05, 0.1), T(px, py + 0.52, pz));
          colliders.box(px, pz, 0.05, 0.05, py - 0.2, py + 1.05, POST);
          list.push(new THREE.Vector3(px, py + 0.98, pz));
        });
      }
    }
    for (const list of rails) {
      for (let k = 1; k < list.length; k++) {
        ra.copy(list[k - 1]); rb.copy(list[k]);
        const L = ra.distanceTo(rb);
        if (L > 6) continue;
        rx.subVectors(rb, ra).normalize();
        rz.crossVectors(rx, up).normalize();
        ry.crossVectors(rz, rx);
        colliders.obb((ra.x + rb.x) / 2, (ra.z + rb.z) / 2, rb.x - ra.x, rb.z - ra.z, Math.hypot(rb.x - ra.x, rb.z - ra.z) / 2, 0.04, Math.min(ra.y, rb.y) - 0.45, Math.max(ra.y, rb.y) + 0.05, POST);
        S.add(box(L, 0.07, 0.07), new THREE.Matrix4().makeBasis(rx, ry, rz).setPosition(ra.add(rb).multiplyScalar(0.5)));
      }
    }
  }

  if (plan.gym) addGym(plan.gym, { group, merge, mats, M, paint });
  if (plan.beaty) addBeaty(plan.beaty, { group, merge, M, paint });
  if (plan.asian) addAsianCentre(plan.asian, { merge, M, mats });
  if (plan.longhouse) addLonghouse(plan.longhouse, { merge, M });
  if (plan.pharm) addPharm(plan.pharm, { merge, M, mats });
  if (plan.buchanan) addBuchanan(plan.buchanan, { merge, M, mats });
  addForestry(plan.forestry, { group, merge, M, mats, paint });

  for (const [mat, m] of merges) for (const t of tiled(group, m.geometry(), mat)) t.castShadow = true;
  const gardens = [addNitobe(data, group), addAsianGarden(data, group)].filter(Boolean);

  return {
    update(dt, time, hour, focus) {
      for (const u of updaters) u(dt, time, hour);
      for (const g of gardens) g.update(focus);
    },
    setGlow(v) {
      clockFace.emissiveIntensity = v * 1.4;
      if (fountain) fountain.setGlow(v);
    },
    fountain: fountain && fountain.physics,
  };
}

function addStadium(S, { M, mats, merge, mesh, box, paint }) {
  const N = 24, { y } = S;
  const navy = M('#002145', { roughness: 0.7 }), gold = M('#f2a900', { roughness: 0.45, metalness: 0.3 });
  const er = (a) => new THREE.Vector3(Math.cos(a), 0, Math.sin(a));
  const P = (r, a, h) => new THREE.Vector3(S.x + Math.cos(a) * r, y + h, S.z + Math.sin(a) * r);
  const UP = new THREE.Vector3(0, 1, 0), DOWN = new THREE.Vector3(0, -1, 0);
  const face = { up: () => UP, down: () => DOWN, in: (a) => er(a).negate(), out: (a) => er(a) };
  const tri = (pos, uv, pts, uvs, want) => {
    const n = new THREE.Vector3().subVectors(pts[1], pts[0]).cross(new THREE.Vector3().subVectors(pts[2], pts[0]));
    for (const i of n.dot(want) < 0 ? [0, 2, 1] : [0, 1, 2]) { pos.push(pts[i].x, pts[i].y, pts[i].z); uv.push(...uvs[i]); }
  };
  const strip = (r0, h0, r1, h1, dir, v0 = 0, v1 = 1, out = { pos: [], uv: [] }) => {
    for (let i = 0; i < N; i++) {
      const a = S.a0 + ((S.a1 - S.a0) * i) / N, b = S.a0 + ((S.a1 - S.a0) * (i + 1)) / N, want = face[dir]((a + b) / 2);
      const q = [P(r0, a, h0), P(r0, b, h0), P(r1, b, h1), P(r1, a, h1)], t = [[i / N, v0], [(i + 1) / N, v0], [(i + 1) / N, v1], [i / N, v1]];
      tri(out.pos, out.uv, [q[0], q[1], q[2]], [t[0], t[1], t[2]], want);
      tri(out.pos, out.uv, [q[0], q[2], q[3]], [t[0], t[2], t[3]], want);
    }
    return out;
  };
  const geo = ({ pos, uv }) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.computeVertexNormals();
    return g;
  };
  const r0 = S.r0, rowR = (k) => r0 + 1.6 + k * ROW_D, rowH = (k) => WALK_H + k * ROW_H, top = rowH(SEAT_ROWS), rb = r0 + BACK_D;

  const seats = { pos: [], uv: [] };
  for (let k = 0; k < SEAT_ROWS; k++) {
    strip(rowR(k), rowH(k), rowR(k), rowH(k + 1), 'in', k / SEAT_ROWS, (k + 1) / SEAT_ROWS, seats);
    strip(rowR(k), rowH(k + 1), rowR(k + 1), rowH(k + 1), 'up', (k + 1) / SEAT_ROWS, (k + 1) / SEAT_ROWS, seats);
  }
  const seatTex = canvasTex(2048, 256, (g, w, h) => {
    g.fillStyle = '#0b3d7a';
    g.fillRect(0, 0, w, h);
    const row = h / SEAT_ROWS;
    g.fillStyle = '#062a57';
    for (let k = 0; k < SEAT_ROWS; k++) g.fillRect(0, k * row + row * 0.7, w, row * 0.3);
    g.fillStyle = '#f2a900';
    g.font = 'bold ' + Math.round(h * 0.5) + 'px Arial, sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('THUNDERBIRDS', w / 2, h * 0.42);
    g.fillStyle = '#8f949a';
    for (let i = 1; i < 8; i++) if (i !== 4) g.fillRect((i / 8) * w - 10, 0, 20, h);
  });
  mesh(geo(seats), readable(paint(new THREE.MeshStandardMaterial({ map: seatTex, roughness: 0.75 })), 0.08));

  const C = merge(mats.concrete);
  const add = (m, part) => merge(m).add(geo(part));
  add(mats.concrete, strip(r0, -1.5, r0, WALK_H, 'in'));
  add(mats.concrete, strip(r0, WALK_H, rowR(0), WALK_H, 'up'));
  add(navy, strip(r0 - 0.02, WALK_H - 0.5, r0 - 0.02, WALK_H, 'in'));
  add(mats.concrete, strip(rowR(SEAT_ROWS), top, rowR(SEAT_ROWS), BOX_H, 'in'));
  add(mats.darkGlass, strip(rowR(SEAT_ROWS) - 0.05, top + 0.6, rowR(SEAT_ROWS) - 0.05, BOX_H - 0.5, 'in'));
  add(mats.concrete, strip(rowR(SEAT_ROWS), BOX_H, rb, BOX_H, 'up'));
  add(mats.concrete, strip(rb, -1.5, rb, BOX_H, 'out'));
  add(navy, strip(rb + 0.03, BOX_H - 2.2, rb + 0.03, BOX_H - 0.6, 'out'));
  add(gold, strip(rb + 0.04, BOX_H - 2.6, rb + 0.04, BOX_H - 2.2, 'out'));

  const prof = [[0, -1.5], [0, WALK_H], [1.6, WALK_H]];
  for (let k = 0; k < SEAT_ROWS; k++) prof.push([1.6 + k * ROW_D, rowH(k + 1)], [1.6 + (k + 1) * ROW_D, rowH(k + 1)]);
  prof.push([BACK_D - 8.3, BOX_H], [BACK_D, BOX_H], [BACK_D, -1.5]);
  const shape = prof.map(([d, h]) => new THREE.Vector2(d, h));
  const caps = { pos: [], uv: [] };
  for (const [a, sgn] of [[S.a0, -1], [S.a1, 1]]) {
    const want = new THREE.Vector3(-Math.sin(a) * sgn, 0, Math.cos(a) * sgn);
    for (const t of THREE.ShapeUtils.triangulateShape(shape, [])) tri(caps.pos, caps.uv, t.map((i) => P(r0 + shape[i].x, a, shape[i].y)), [[0, 0], [0, 0], [0, 0]], want);
  }
  C.add(geo(caps));

  const ry = ROOF_Y, rf = r0 + ROOF_D, rbk = rb + 0.5;
  add(mats.zinc, strip(rf, ry + 0.6, rbk, ry + 0.6, 'up'));
  add(mats.white, strip(rf, ry, rbk, ry, 'down'));
  add(mats.zinc, strip(rbk, ry, rbk, ry + 0.6, 'out'));
  const fasciaTex = canvasTex(2048, 48, (g, w, h) => {
    g.fillStyle = '#002145';
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#f2a900';
    g.fillRect(0, h - 6, w, 6);
    g.fillRect(0, 0, w, 3);
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.font = 'bold 30px Arial, sans-serif';
    g.fillStyle = '#ffffff';
    g.fillText('THUNDERBIRD STADIUM', w / 2, h / 2 - 1);
    g.fillStyle = '#f2a900';
    for (const u of [0.18, 0.82]) g.fillText('UBC', w * u, h / 2 - 1);
  });
  mesh(geo(strip(rf - 0.05, ry - 1.0, rf - 0.05, ry + 0.8, 'in')), readable(paint(new THREE.MeshStandardMaterial({ map: fasciaTex, roughness: 0.6 }))), null, { cast: false });
  add(mats.white, strip(rf - 0.05, ry - 1.0, rf, ry - 1.0, 'down'));

  const Dm = merge(mats.darkMetal);
  const beam = (p, q, w) => {
    const m = new THREE.Matrix4().lookAt(p, q, UP).setPosition(p.clone().add(q).multiplyScalar(0.5));
    Dm.add(box(w, w, p.distanceTo(q)), m);
  };
  const MAST = 25;
  for (let i = 0; i <= 8; i++) {
    const a = S.a0 + 0.012 + ((S.a1 - S.a0 - 0.024) * i) / 8, c = P(rb - 1.2, a, 0);
    Dm.add(box(0.6, ry - BOX_H, 0.6), T(c.x, y + (BOX_H + ry) / 2, c.z));
    Dm.add(box(0.5, MAST - ry, 0.5), T(c.x, y + (ry + MAST) / 2, c.z));
    colliders.cyl(c.x, c.z, 0.4, y + BOX_H, y + MAST, POST);
    const mt = P(rb - 1.2, a, MAST);
    for (const d of [ROOF_D + 1.5, 16, BACK_D + 0.5]) beam(mt, P(r0 + d, a, ry + 0.6), 0.18);
  }

  const NC = 12, half = (S.a1 - S.a0) / NC / 2;
  for (let i = 0; i < NC; i++) {
    const am = S.a0 + (2 * i + 1) * half, ux = -Math.sin(am), uz = Math.cos(am);
    const slab = (d0, d1, h) => {
      const rm = r0 + (d0 + d1) / 2;
      colliders.obb(S.x + Math.cos(am) * rm, S.z + Math.sin(am) * rm, ux, uz, Math.tan(half) * (r0 + d1) + 0.05, (d1 - d0) / 2, y - 1.5, y + h, ARCH);
    };
    slab(0, 1.6, WALK_H);
    for (let k = 0; k < SEAT_ROWS; k++) slab(1.6 + k * ROW_D, 1.6 + (k + 1) * ROW_D, rowH(k + 1));
    slab(1.6 + SEAT_ROWS * ROW_D, BACK_D, BOX_H);
  }

  if (!S.field) return;
  const o = { ...S.field, y: heightAt(S.field.x, S.field.z) }, F = frameM(o);
  const { L, W } = o, YD = 0.9144;
  const fieldTex = canvasTex(2048, 1024, (g, w, h) => {
    const px = w / L, fl = 150 * YD * px, fw = 65 * YD * px, x0 = (w - fl) / 2, z0 = (h - fw) / 2, yd = YD * px;
    g.fillStyle = '#3c8a3f';
    g.fillRect(0, 0, w, h);
    for (let k = 0; k < 22; k++) {
      g.fillStyle = k % 2 ? '#3f9243' : '#378139';
      g.fillRect(x0 + (20 + k * 5) * yd, z0, 5 * yd, fw);
    }
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    for (const side of [0, 1]) {
      const ex = side ? x0 + 130 * yd : x0;
      g.fillStyle = '#002145';
      g.fillRect(ex, z0, 20 * yd, fw);
      g.save();
      g.translate(ex + 10 * yd, h / 2);
      g.rotate(side ? Math.PI / 2 : -Math.PI / 2);
      g.fillStyle = '#f2a900';
      g.font = 'bold ' + Math.round(10 * yd) + 'px Arial, sans-serif';
      g.fillText('THUNDERBIRDS', 0, 0, fw * 0.9);
      g.restore();
    }
    g.strokeStyle = g.fillStyle = '#f4f4ee';
    g.lineWidth = Math.max(3, 0.25 * px);
    g.strokeRect(x0, z0, fl, fw);
    g.font = 'bold ' + Math.round(3.2 * yd) + 'px Arial, sans-serif';
    for (let k = 0; k <= 22; k++) {
      const lx = x0 + (20 + k * 5) * yd, yard = Math.min(k, 22 - k) * 5;
      g.lineWidth = Math.max(3, (k === 0 || k === 22 ? 0.4 : 0.2) * px);
      g.beginPath(); g.moveTo(lx, z0); g.lineTo(lx, z0 + fw); g.stroke();
      if (yard && yard % 10 === 0) for (const t of [z0 + 10 * yd, z0 + fw - 10 * yd]) g.fillText(String(yard), lx, t);
      if (k < 22) for (let j = 1; j < 5; j++) for (const t of [z0 + 24 * yd, z0 + fw - 24 * yd]) g.fillRect(lx + j * yd - 1.5, t - yd / 2, 3, yd);
    }
    g.fillStyle = '#f2a900';
    g.beginPath(); g.arc(w / 2, h / 2, 6 * yd, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#002145';
    g.font = 'bold ' + Math.round(5 * yd) + 'px Georgia, serif';
    g.fillText('UBC', w / 2, h / 2 + 2);
  });
  fieldTex.anisotropy = 8;
  const rel = (s, t) => heightAt(...at(o, s, t)) - o.y;
  const turf = new THREE.PlaneGeometry(L, W, Math.ceil(L / 3), Math.ceil(W / 3)).rotateX(-Math.PI / 2);
  const tp = turf.attributes.position;
  for (let i = 0; i < tp.count; i++) tp.setY(i, rel(tp.getX(i), tp.getZ(i)) + 0.09);
  turf.computeVertexNormals();
  mesh(turf, paint(new THREE.MeshStandardMaterial({ map: fieldTex, roughness: 0.95 })), F, { cast: false });

  const G = merge(gold);
  for (const side of [-1, 1]) {
    const s = side * 55 * YD, base = rel(s, 0), Fm = F.clone().multiply(T(s, base, 0));
    G.add(new THREE.CylinderGeometry(0.15, 0.18, 3.05, 8), Fm.clone().multiply(T(side * 1.2, 1.52, 0)));
    G.add(box(1.3, 0.18, 0.18), Fm.clone().multiply(T(side * 0.6, 2.96, 0)));
    G.add(box(0.14, 0.14, 5.64), Fm.clone().multiply(T(0, 3.05, 0)));
    for (const t of [-2.82, 2.82]) G.add(new THREE.CylinderGeometry(0.06, 0.06, 9, 6), Fm.clone().multiply(T(0, 7.55, t)));
    colliders.cyl(...at(o, s + side * 1.2, 0), 0.2, o.y + base, o.y + base + 3.05, POST);
  }
}
