import * as THREE from 'three';
import { heightAt, WATER_LEVEL, GROUND } from '../world/terrain.js';
import { colliders, ARCH, POST } from '../world/colliders.js';
import { isClear } from '../world/clear.js';
import { Acc, PROTO, swayMaterial, place, rock } from '../world/beach.js';
import { paintMaterial, readable } from '../render/paint.js';
import { rng } from '../buildings/buildkit.js';
import { obb } from './landmarks.js';

// The north-shore fishing spots, shaped after photographs and aerial imagery of the real places:
// - Spanish Banks: the West concession with its washrooms and showers, lifeguard stands, the rows of logs the Park
//   Board lines up across the sand, and the downtown skyline across English Bay (lit at night).
// - Acadia Beach: the Metro Vancouver guidepost and park kiosk, the Foreshore Trail steps and driftwood jams under the bluff.
// - Tower Beach: the two WWII searchlight towers (C.A.S.L. #9 at the foot of Trail 3, #10 along the beach), graffiti
//   and all, the Trail 3 and Trail 4 stairs, granite boulders and cobbles.
// - Point Grey: the boulder spit at the tip, sandstone shelves, and trees slumped down the eroding cliffs.
// Each spot is one vertex-coloured mesh, one swaying mesh and a few sign planes; no lights. Positions come from OSM.
const SHOW = 560, SH = 6.5;
const SPOTS = {
  spanish: { at: [1580, -1905], r: 360, concession: [1584, -1881], guards: [1452, 1716], rows: [1262, 1884], sign: [1548, -1874] },
  acadia: { at: [150, -2118], r: 200, post: [41, -2112], kiosk: [208, -2098] },
  tower: { at: [-1020, -1340], r: 420, towers: [[-878, -1471, 9], [-1172, -1196, 10]] },
  tip: { at: [-1440, -500], r: 220 },
};
// lift: heights are drawn 1.8 times their true angle so the towers read at game scale.
/** Marks the OSM concession buildings at Spanish Banks so the generic building pass skips them for the modelled one. */
export function prepareNorthShore(data) {
  for (const b of data.buildings) {
    const o = obb(b.p);
    if (Math.hypot(o.x - SPOTS.spanish.concession[0], o.z - SPOTS.spanish.concession[1]) < 30) Object.assign(b, { skip: true, H: 4.2, shore: 'concession' });
  }
}

const SKY = { R: 4800, from: 63.5, to: 78, count: 46, lift: 1.8 };

const C = (h) => new THREE.Color(h);
const pick = (r, a) => a[Math.floor(r() * a.length)];
const DRIFT = ['#bcb1a1', '#a99c89', '#c9bfae', '#9b8d7b', '#b3a690'].map(C);
const GRANITE = ['#a19d95', '#8f8b84', '#b0aba1', '#7f7c76', '#96938c'].map(C);
const DARK = ['#5f5b55', '#6a655e', '#55514c'].map(C);
const SANDSTONE = ['#7b6c58', '#6e604e', '#877662', '#665a4a'].map(C);
const COBBLE = ['#8d8a84', '#a7a39b', '#6f6c67', '#b8b2a7', '#7d766b'].map(C);
const FERN = ['#3f5f34', '#4b6b3a', '#56733f'].map(C);
const BOX = new THREE.BoxGeometry(1, 1, 1).toNonIndexed();
const CYL = new THREE.CylinderGeometry(1, 1, 1, 8).toNonIndexed();
const DOME = new THREE.SphereGeometry(1, 8, 4, 0, Math.PI * 2, 0, Math.PI / 2).toNonIndexed();
const PEBBLE = new THREE.IcosahedronGeometry(1, 0).toNonIndexed();
const ROOF = new THREE.ConeGeometry(Math.SQRT1_2, 1, 4, 1).rotateY(Math.PI / 4).toNonIndexed();
const BOULDERS = [rock(3), rock(19), rock(31), rock(47)];
const ID = new THREE.Matrix4();

const elev = (x, z) => heightAt(x, z) - WATER_LEVEL;
const taken = (x, z, r) => {
  let hit = false;
  colliders.query(x - r, z - r, x + r, z + r, () => { hit = true; });
  return hit;
};

// Direction (unit x, z) toward the nearest open water within 150 m.
function seaward(x, z) {
  let best = null, bd = Infinity;
  for (let i = 0; i < 32; i++) {
    const a = (i / 32) * Math.PI * 2, dx = Math.sin(a), dz = Math.cos(a);
    for (let d = 2; d < Math.min(bd, 150); d += 2) if (heightAt(x + dx * d, z + dz * d) < WATER_LEVEL - 0.2) { bd = d; best = [dx, dz]; break; }
  }
  return best || [0, -1];
}

// The water's edge straight out from (x, z) along the seaward direction.
function shoreFrom(x, z, [dx, dz]) {
  for (let d = 0; d < 200; d += 0.5) if (heightAt(x + dx * d, z + dz * d) < WATER_LEVEL + 0.2) return [x + dx * d, z + dz * d];
  return [x, z];
}

// A local frame: +z faces the water (or yaw), lo and hi bound the ground under a w by d footprint.
function frameAt(x, z, w = 0, d = 0, yaw = Math.atan2(...seaward(x, z))) {
  const c = Math.cos(yaw), s = Math.sin(yaw);
  const pt = (lx, lz) => [x + lx * c + lz * s, z - lx * s + lz * c];
  let lo = Infinity, hi = -Infinity;
  for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1], [0, 0]]) {
    const h = heightAt(...pt((a * w) / 2, (b * d) / 2));
    lo = Math.min(lo, h);
    hi = Math.max(hi, h);
  }
  const at = (lx, lz, y) => { const [px, pz] = pt(lx, lz); return [px, y, pz]; };
  return { x, z, yaw, c, s, pt, at, lo, hi, ux: c, uz: -s };
}

function canvasTex(w, h, draw) {
  const cv = document.createElement('canvas');
  cv.width = w;
  cv.height = h;
  draw(cv.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

// A routed park sign: light letters cut into a stained board.
function boardTex(lines, { bg = '#5a3f2a', ink = '#efe3c4', w = 512, h = 192, edge = '#3d2a1b' } = {}) {
  return canvasTex(w, h, (g) => {
    g.fillStyle = bg;
    g.fillRect(0, 0, w, h);
    g.strokeStyle = edge;
    g.lineWidth = 10;
    g.strokeRect(5, 5, w - 10, h - 10);
    g.fillStyle = ink;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    lines.forEach(([text, size], i) => {
      g.font = '700 ' + size + 'px Georgia, serif';
      g.fillText(text, w / 2, (h * (i + 1)) / (lines.length + 1), w - 30);
    });
  });
}

// Weathered concrete with decades of graffiti up to about head height.
function graffitiTex(seed) {
  const r = rng(seed);
  const PAL = ['#e8573c', '#2f7fb6', '#f2d24a', '#7a4fa0', '#2fa38a', '#d9435e', '#f4efe2', '#1d1d1f', '#ff8c2a', '#5ec4e8', '#9bd04a'];
  const WORDS = ['CASL', 'UBC', '1941', 'TIDE', 'ZEN', 'WREK', 'SKY', 'RIP', 'OK', 'LUV', 'T-BIRD', 'NOVA', 'MOSS'];
  return canvasTex(256, 320, (g, w, h) => {
    g.fillStyle = '#9d9a93';
    g.fillRect(0, 0, w, h);
    for (let i = 0; i < 500; i++) {
      const v = 120 + Math.floor(r() * 50);
      g.fillStyle = 'rgba(' + v + ',' + (v - 3) + ',' + (v - 8) + ',0.3)';
      g.fillRect(r() * w, r() * h, 2 + r() * 12, 2 + r() * 12);
    }
    for (let i = 0; i < 36; i++) {
      g.fillStyle = 'rgba(55,50,45,' + (0.08 + r() * 0.1) + ')';
      g.fillRect(r() * w, 0, 1 + r() * 3, h * (0.15 + r() * 0.5));
    }
    const top = h * 0.38;
    for (let i = 0; i < 26; i++) {
      g.fillStyle = pick(r, PAL);
      g.globalAlpha = 0.75 + r() * 0.25;
      g.beginPath();
      g.ellipse(r() * w, top + 10 + r() * (h - top), 10 + r() * 34, 6 + r() * 20, r() * 3, 0, Math.PI * 2);
      g.fill();
    }
    g.globalAlpha = 1;
    g.lineJoin = 'round';
    for (let i = 0; i < 16; i++) {
      g.save();
      g.translate(r() * w, top + 20 + r() * (h - top - 24));
      g.rotate((r() - 0.5) * 0.5);
      g.font = '900 ' + Math.floor(26 + r() * 30) + 'px Impact, system-ui, sans-serif';
      g.textAlign = 'center';
      const word = pick(r, WORDS);
      g.lineWidth = 6;
      g.strokeStyle = r() < 0.7 ? '#1d1d1f' : '#f4efe2';
      g.strokeText(word, 0, 0);
      g.fillStyle = pick(r, PAL);
      g.fillText(word, 0, 0);
      g.restore();
    }
    for (let i = 0; i < 26; i++) {
      g.strokeStyle = pick(r, PAL);
      g.lineWidth = 1.5 + r() * 3;
      g.beginPath();
      const x = r() * w, y = top + r() * (h - top);
      g.moveTo(x, y);
      g.bezierCurveTo(x + (r() - 0.5) * 60, y + (r() - 0.5) * 40, x + (r() - 0.5) * 60, y + (r() - 0.5) * 40, x + (r() - 0.5) * 70, y + (r() - 0.5) * 30);
      g.stroke();
    }
  });
}

class Spot {
  constructor(id, def) {
    Object.assign(this, { id, x: def.at[0], z: def.at[1], r: def.r, def });
    this.still = new Acc();
    this.sway = new Acc();
    this.planes = [];
    this.meshes = [];
  }

  // A box w (frame x) by h by d (frame z) with its base at y0, centred at frame point (lx, lz).
  box(f, lx, lz, y0, w, h, d, hex, j = 0.06, yaw = 0, pitch = 0) {
    const [x, z] = f.pt(lx, lz);
    this.still.add(BOX, place(x, y0 + h / 2, z, f.yaw + yaw, w, h, d, pitch), typeof hex === 'string' ? C(hex) : hex, j);
  }

  post(x, y0, y1, z, r, hex, n = CYL) {
    this.still.add(n, place(x, (y0 + y1) / 2, z, 0, r, y1 - y0, r), C(hex), 0.05);
  }

  beam(a, b, w, h, hex, j = 0.05) {
    const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2], len = Math.hypot(dx, dy, dz);
    this.still.add(BOX, place((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2, Math.atan2(dx, dz), w, h, len, -Math.asin(dy / len)), C(hex), j);
  }

  plane(tex, w, h, x, y, z, yaw, k = 0.55) {
    this.planes.push({ tex, w, h, x, y, z, yaw, k });
  }

  // Plane on a frame's face: local (lx, lz) and the frame's yaw plus extra.
  sign(f, tex, w, h, lx, lz, y, extra = 0, k) {
    const [x, z] = f.pt(lx, lz);
    this.plane(tex, w, h, x, y, z, f.yaw + extra, k);
  }
}

// A driftwood log you can sit on, facing the water.
function log(S, x, z, yaw, len, rad, tint, seat = true) {
  const ux = Math.cos(yaw), uz = -Math.sin(yaw), h = heightAt(x, z);
  const y0 = Math.min(heightAt(x + (ux * len) / 2, z + (uz * len) / 2), heightAt(x - (ux * len) / 2, z - (uz * len) / 2), h);
  S.still.add(PROTO.log, place(x, y0 + rad * 0.6, z, yaw, len, rad, rad), tint, 0.18);
  const top = y0 + rad * 1.6, shape = colliders.obb(x, z, ux, uz, len / 2, rad, y0 - 0.3, top, ARCH);
  if (!seat || rad < 0.2 || rad > 0.5 || len < 2) return;
  const [dx, dz] = seaward(x, z), side = -uz * dx + ux * dz > 0 ? 1 : -1;
  shape.d = { seat: { x, z, ux, uz, half: Math.min(len / 2 - 0.4, 2.4), h: Math.atan2(-uz * side, ux * side), y: top + 0.02, ground: h + GROUND } };
}

function boulder(S, r, x, z, s, palette, solid = true) {
  const h = heightAt(x, z);
  S.still.add(pick(r, BOULDERS), place(x, h - s * 0.25, z, r() * 6.28, s * (1 + r() * 0.4), s * (0.6 + r() * 0.35), s), pick(r, palette), 0.14);
  if (solid && s > 0.55) colliders.cyl(x, z, s * 0.85, h - 0.3, h + s * 0.55, ARCH);
}

function pebbles(S, r, x, z, rad, n) {
  for (let i = 0; i < n; i++) {
    const a = r() * 6.28, d = Math.sqrt(r()) * rad, px = x + Math.cos(a) * d, pz = z + Math.sin(a) * d, s = 0.05 + r() * 0.12;
    if (elev(px, pz) < -0.3) continue;
    S.still.add(PEBBLE, place(px, heightAt(px, pz) - s * 0.15, pz, r() * 6.28, s * 1.3, s * 0.6, s), pick(r, COBBLE), 0.12);
  }
}

// Cobble shingle draped over the foreshore wherever keep(x, z) holds, a hand's width above the ground.
function shingle(S, x0, z0, x1, z1, keep) {
  const step = 1.6, pos = [], col = [];
  const y = (x, z) => heightAt(x, z) + 0.12;
  for (let x = x0; x < x1; x += step) {
    for (let z = z0; z < z1; z += step) {
      const c = [[x, z], [x + step, z], [x + step, z + step], [x, z + step]];
      if (!c.every(([cx, cz]) => keep(cx, cz))) continue;
      for (const i of [0, 2, 1, 0, 3, 2]) {
        const [cx, cz] = c[i], wet = Math.max(0, Math.min(1, 1 - elev(cx, cz) / 1.2));
        const n = 0.5 + 0.25 * (Math.sin(cx * 0.37 + cz * 0.11) + Math.sin(cz * 0.29 - cx * 0.17)), k = (0.4 + 0.14 * n) * (1 - 0.3 * wet);
        pos.push(cx, y(cx, cz), cz);
        col.push(k, k * 0.96, k * 0.9);
      }
    }
  }
  if (!pos.length) return;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  const c = new THREE.Color(1, 1, 1);
  const before = S.still.col.length;
  S.still.add(g, ID, c, 0.1);
  for (let i = 0; i < col.length; i++) S.still.col[before + i] *= col[i];
}

// Wooden stair treads and handrails along a path that climbs a bluff.
function stairs(S, pts) {
  let last = -Infinity, k = 0, rails = [null, null];
  for (let i = 1; i < pts.length; i++) {
    const [ax, az] = pts[i - 1], [bx, bz] = pts[i], len = Math.hypot(bx - ax, bz - az), yaw = Math.atan2(bx - ax, bz - az);
    const rx = Math.cos(yaw), rz = -Math.sin(yaw);
    for (let t = 0; t < len; t += 0.3) {
      const x = ax + ((bx - ax) * t) / len, z = az + ((bz - az) * t) / len, y = heightAt(x, z) + GROUND;
      if (Math.abs(y - last) < 0.18) continue;
      last = y;
      S.still.add(BOX, place(x, y + 0.03, z, yaw, 1.4, 0.08, 0.34), C(k++ % 2 ? '#7a5a3a' : '#6e5034'), 0.1);
      if (k % 10) continue;
      [-1, 1].forEach((side, j) => {
        const px = x + rx * 0.82 * side, pz = z + rz * 0.82 * side, py = heightAt(px, pz) + GROUND;
        S.post(px, py - 0.3, py + 1.0, pz, 0.05, '#5c4430');
        const top = [px, py + 0.95, pz];
        if (rails[j] && Math.hypot(rails[j][0] - px, rails[j][2] - pz) < 8) S.beam(rails[j], top, 0.07, 0.07, '#6b4b2e');
        rails[j] = top;
      });
    }
  }
}

function spanish(S, data) {
  const r = rng(1581), D = S.def;
  // The West concession on its OSM footprints: low cedar blocks under hip roofs, serving windows with striped awnings on
  // the largest, the washrooms beside it.
  const blocks = data.buildings.filter((b) => b.shore === 'concession').map((b) => {
    const o = obb(b.p), [sx, sz] = seaward(o.x, o.z);
    const axes = [0, 1, 2, 3].map((k) => o.a + (k * Math.PI) / 2);
    const yaw = axes.reduce((best, y) => (Math.cos(y) * sx + Math.sin(y) * sz > Math.cos(best) * sx + Math.sin(best) * sz ? y : best));
    const front = [Math.cos(yaw), Math.sin(yaw)], along = Math.abs(Math.cos(yaw - o.a)) > 0.5;
    const w = along ? o.W : o.L, d = along ? o.L : o.W;
    return { f: frameAt(o.x, o.z, w, d, Math.atan2(...front)), w, d, area: w * d };
  }).sort((p, q) => q.area - p.area);
  if (!blocks.length) blocks.push({ f: frameAt(...D.concession, 12, 7), w: 12, d: 7 });
  const y1 = Math.max(...blocks.map((k) => k.f.hi)) + 0.15;
  for (const { f, w, d } of blocks) {
    S.box(f, 0, 0, f.lo - 0.5, w + 0.6, y1 - f.lo + 0.5, d + 0.6, '#b8b2a6', 0.04);
    S.box(f, 0, 0, y1, w, 2.9, d, '#9c7752', 0.1);
    for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) S.box(f, (a * w) / 2, (b * d) / 2, y1, 0.3, 2.9, 0.3, '#efe6d2', 0.02);
    S.box(f, 0, 0, y1 + 2.75, w + 0.4, 0.4, d + 0.4, '#efe6d2', 0.02);
    const [rx, rz] = f.pt(0, 0);
    S.still.add(ROOF, place(rx, y1 + 3.15 + 0.7, rz, f.yaw, w + 1.2, 1.4, d + 1.2), C('#476654'), 0.05);
    colliders.obb(rx, rz, f.ux, f.uz, w / 2 + 0.3, d / 2 + 0.3, f.lo - 0.5, y1 + 3.15, ARCH);
  }
  const { f, w: W, d: Dp } = blocks[0];
  for (const lx of [-W / 4 - 0.6, W / 4 - 1]) {
    S.box(f, lx, Dp / 2 + 0.25, y1 + 0.95, 2.6, 0.08, 0.55, '#d8d2c4', 0.02);
    for (let i = 0; i < 6; i++) S.box(f, lx - 1.25 + i * 0.5 + 0.25, Dp / 2 + 0.45, y1 + 2.35, 0.5, 0.06, 1.0, i % 2 ? '#f1ece2' : '#2f7f8f', 0.02, 0, -0.38);
  }
  const glass = canvasTex(256, 128, (g, w, h) => {
    const gr = g.createLinearGradient(0, 0, 0, h);
    gr.addColorStop(0, '#f6d9a0');
    gr.addColorStop(1, '#c98f4a');
    g.fillStyle = gr;
    g.fillRect(0, 0, w, h);
    g.fillStyle = 'rgba(70,45,25,0.55)';
    for (let i = 0; i < 4; i++) g.fillRect(14 + i * 62, 30, 44, 6);
    g.fillStyle = '#2f4f3f';
    g.fillRect(0, 0, w, 8);
    g.fillRect(w / 2 - 3, 0, 6, h);
  });
  for (const lx of [-W / 4 - 0.6, W / 4 - 1]) S.sign(f, glass, 2.4, 1.15, lx, Dp / 2 + 0.02, y1 + 1.6, 0, 0.9);
  S.sign(f, boardTex([['SPANISH BANKS WEST', 64]], { bg: '#efe6d2', ink: '#2f4f3f', edge: '#d8cdb5', w: 1024, h: 128 }), 6, 0.36, 0, Dp / 2 + 0.21, y1 + 2.95);
  S.sign(f, boardTex([['FISH & CHIPS', 34], ['BURGERS', 34], ['ICE CREAM', 34], ['COFFEE', 34]], { bg: '#22302a', ink: '#f4f1e8', edge: '#121a16', w: 256, h: 256 }), 1.1, 1.1, W / 2 - 1.2, Dp / 2 + 0.02, y1 + 1.55);
  const wc = blocks[1] || blocks[0];
  S.sign(wc.f, boardTex([['WASHROOMS', 40]], { bg: '#2f4f3f', ink: '#f4f1e8', edge: '#1d3328', w: 384, h: 96 }), 1.4, 0.35, 0, wc.d / 2 + 0.02, y1 + 2.2);
  // Outdoor showers, a bike rack and picnic tables on the grass in front.
  const [sx, sz] = f.pt(W / 2 + 2, Dp / 2 - 1), sy = heightAt(sx, sz) + GROUND;
  S.post(sx, sy - 0.2, sy + 2.3, sz, 0.07, '#a7adb3');
  S.beam([sx, sy + 2.25, sz], f.at(W / 2 + 2, Dp / 2 - 0.45, sy + 2.25), 0.05, 0.05, '#a7adb3');
  colliders.cyl(sx, sz, 0.1, sy - 0.2, sy + 2.3, POST);
  for (let i = 0; i < 5; i++) {
    const [bx, bz] = f.pt(-W / 2 - 2.5, -1.5 + i * 0.7), by = heightAt(bx, bz) + GROUND;
    S.beam(f.at(-W / 2 - 2.9, -1.5 + i * 0.7, by + 0.75), [bx, by + 0.75, bz], 0.04, 0.04, '#3a6f4a');
  }
  for (const [lx, lz, t] of [[-4.5, Dp / 2 + 4.5, 0.1], [0.5, Dp / 2 + 5, -0.15], [5, Dp / 2 + 4.2, 0.2], [-8.5, Dp / 2 + 2.5, 1.2], [9, Dp / 2 + 2.2, -1.3]]) {
    const [tx, tz] = f.pt(lx, lz), ty = heightAt(tx, tz) + GROUND - 0.06, tf = { pt: (a, b) => [tx + a * Math.cos(f.yaw + t) + b * Math.sin(f.yaw + t), tz - a * Math.sin(f.yaw + t) + b * Math.cos(f.yaw + t)], yaw: f.yaw + t };
    S.box(tf, 0, 0, ty + 0.72, 1.9, 0.06, 0.8, '#8a6440', 0.12);
    for (const s of [-1, 1]) {
      S.box(tf, 0, s * 0.72, ty + 0.42, 1.9, 0.05, 0.28, '#8a6440', 0.12);
      S.box(tf, s * 0.75, 0, ty, 0.08, 0.72, 1.6, '#5c4430', 0.06);
    }
    const [cx, cz] = tf.pt(0, 0);
    colliders.obb(cx, cz, Math.cos(f.yaw + t), -Math.sin(f.yaw + t), 0.95, 0.85, ty - 0.2, ty + 0.78, ARCH);
  }
  const sp = frameAt(...D.sign);
  S.sign(sp, boardTex([['Spanish Banks', 58], ['WEST', 34]]), 2.4, 0.9, 0, 0, heightAt(...D.sign) + GROUND + 1.25);
  for (const s of [-1, 1]) {
    const [px, pz] = sp.pt(s * 1.1, -0.06);
    S.post(px, heightAt(px, pz) - 0.3, heightAt(px, pz) + GROUND + 1.75, pz, 0.08, '#4a3424', BOX);
    colliders.cyl(px, pz, 0.1, heightAt(px, pz) - 0.3, heightAt(px, pz) + 1.8, POST);
  }
  // Lifeguard stands at the water's edge, white with a red cross.
  const cross = canvasTex(128, 128, (g, w, h) => {
    g.fillStyle = '#f4f2ec';
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#c8102e';
    g.fillRect(w * 0.38, h * 0.14, w * 0.24, h * 0.72);
    g.fillRect(w * 0.14, h * 0.38, w * 0.72, h * 0.24);
  });
  for (const gx of D.guards) {
    let gz = D.at[1];
    for (let z = -1860; z > -2000; z -= 0.5) if (heightAt(gx, z) < WATER_LEVEL + 0.2) { gz = z + 11; break; }
    const g = frameAt(gx, gz, 2, 2), y = g.lo;
    for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) S.beam(g.at(a * 0.95, b * 0.95, y - 0.3), g.at(a * 0.55, b * 0.55, y + 2.3), 0.12, 0.12, '#f1efe9');
    S.box(g, 0, 0, y + 2.25, 1.4, 0.12, 1.4, '#f1efe9', 0.03);
    S.box(g, 0, -0.62, y + 2.37, 1.2, 0.9, 0.08, '#f1efe9', 0.03);
    S.box(g, 0, 0, y + 0.9, 1.6, 0.08, 0.1, '#f1efe9', 0.03);
    for (let i = 0; i < 6; i++) S.box(g, 0, 0.95 + i * 0.16, y + 0.3 * i, 0.7, 0.06, 0.22, '#f1efe9', 0.03);
    S.box(g, 1.25, 0.2, y + 0.1, 0.5, 0.08, 2.4, '#c8102e', 0.04, 0, -1.2);
    S.sign(g, cross, 0.6, 0.6, 0, -0.57, y + 2.55);
    const [cx, cz] = g.pt(0, 0);
    colliders.obb(cx, cz, g.ux, g.uz, 0.9, 0.9, y - 0.3, y + 2.4, ARCH);
  }
  // The log rows: long straight logs laid end to end in lines across the upper beach, facing the water.
  for (let x = D.rows[0]; x < D.rows[1]; x += 11 + r() * 3) {
    let z0 = null;
    for (let z = -1860; z > -2010; z -= 0.5) if (heightAt(x, z) < WATER_LEVEL + 0.2) { z0 = z; break; }
    if (z0 == null) continue;
    const zl = (xx) => { for (let z = -1860; z > -2010; z -= 0.5) if (heightAt(xx, z) < WATER_LEVEL + 0.2) return z; return z0; };
    const yaw = Math.atan2(-(zl(x + 8) - zl(x - 8)), 16);
    for (const row of [7, 12.5, 18]) {
      const lx = x + (r() - 0.5) * 2, lz = z0 + row + (r() - 0.5) * 1.2, len = 8 + r() * 3.5, rad = 0.34 + r() * 0.12;
      const e = elev(lx, lz);
      if (e < 0.6 || e > 5 || !isClear(lx, lz, 0.6) || taken(lx, lz, len / 2)) continue;
      log(S, lx, lz, yaw + (r() - 0.5) * 0.08, len, rad, pick(r, DRIFT));
    }
  }
}

function acadia(S, data) {
  const r = rng(170), D = S.def;
  // The Metro Vancouver guidepost at the trail foot and the Pacific Spirit kiosk above the beach.
  const g = frameAt(...D.post), gy = g.lo;
  S.box(g, 0, 0, gy - 0.4, 0.24, 2.1, 0.24, '#6b5038', 0.08);
  S.box(g, 0, 0, gy + 1.7, 0.32, 0.06, 0.32, '#4a3424', 0.05);
  const post = boardTex([['Acadia', 60], ['Beach', 60]], { w: 256, h: 256 });
  for (let i = 0; i < 4; i++) {
    const a = g.yaw + (i * Math.PI) / 2;
    S.plane(post, 0.22, 0.22, D.post[0] + Math.sin(a) * 0.125, gy + 1.35, D.post[1] + Math.cos(a) * 0.125, a);
  }
  colliders.cyl(D.post[0], D.post[1], 0.18, gy - 0.4, gy + 1.75, POST);
  const k = frameAt(...D.kiosk, 2.4, 1), ky = k.lo;
  for (const s of [-1, 1]) S.box(k, s * 1.05, 0, ky - 0.4, 0.16, 2.9, 0.16, '#5c4430', 0.08);
  S.box(k, 0, -0.06, ky + 0.7, 2.0, 1.35, 0.08, '#4a3424', 0.05);
  for (const s of [-1, 1]) S.box(k, 0, s * 0.32, ky + 2.55, 2.7, 0.06, 0.72, '#3f4a3a', 0.05, 0, s * 0.42);
  const map = canvasTex(512, 352, (g2, w, h) => {
    g2.fillStyle = '#efe7d2';
    g2.fillRect(0, 0, w, h);
    g2.fillStyle = '#2f5a3a';
    g2.fillRect(0, 0, w, 64);
    g2.fillStyle = '#f4f1e8';
    g2.font = '700 30px Georgia, serif';
    g2.textAlign = 'center';
    g2.fillText('Pacific Spirit Regional Park', w / 2, 43);
    g2.fillStyle = '#8fb37d';
    g2.beginPath();
    g2.moveTo(20, 90); g2.lineTo(330, 84); g2.lineTo(492, 140); g2.lineTo(470, 330); g2.lineTo(30, 330);
    g2.fill();
    g2.fillStyle = '#7fb3d0';
    g2.beginPath();
    g2.moveTo(20, 80); g2.lineTo(490, 80); g2.lineTo(492, 130); g2.lineTo(330, 92); g2.lineTo(20, 98);
    g2.fill();
    g2.strokeStyle = '#7a4a2a';
    g2.lineWidth = 3;
    g2.setLineDash([8, 6]);
    for (let i = 0; i < 5; i++) {
      g2.beginPath();
      g2.moveTo(40 + i * 90, 98);
      g2.bezierCurveTo(60 + i * 90, 170, 20 + i * 95, 240, 70 + i * 85, 320);
      g2.stroke();
    }
    g2.setLineDash([]);
    g2.fillStyle = '#c8102e';
    g2.beginPath();
    g2.arc(150, 104, 9, 0, Math.PI * 2);
    g2.fill();
  });
  S.sign(k, map, 1.85, 1.25, 0, -0.01, ky + 1.375, 0);
  const [kx, kz] = k.pt(0, 0);
  colliders.obb(kx, kz, k.ux, k.uz, 1.2, 0.2, ky - 0.4, ky + 2.6, POST);
  for (const road of data.roads) if (road.t === 'steps' && road.n === 'Foreshore Trail' && Math.hypot(road.p[0] - S.x, road.p[1] - S.z) < 200) stairs(S, Array.from({ length: road.p.length / 2 }, (_, i) => [road.p[i * 2], road.p[i * 2 + 1]]));
  // Driftwood jams piled against the foot of the bluff, and cobbles where the waves reach.
  for (let x = 0; x < 300; x += 16 + r() * 10) {
    let zf = null;
    for (let z = -2150; z < -2080; z += 0.5) if (elev(x, z) > 3.4) { zf = z; break; }
    if (zf == null || [D.post, D.kiosk, [178, -2118]].some(([px, pz]) => Math.hypot(px - x, pz - zf) < 8)) continue;
    const n = 4 + Math.floor(r() * 6);
    for (let i = 0; i < n; i++) {
      const lx = x + (r() - 0.5) * 9, lz = zf + (r() - 0.7) * 5, len = 4 + r() * 7, rad = 0.2 + r() * 0.3, yaw = (r() - 0.5) * 1.3;
      if (elev(lx, lz) < 1 || !isClear(lx, lz, 0.5)) continue;
      const tint = pick(r, DRIFT), ux = Math.cos(yaw), uz = -Math.sin(yaw), y0 = heightAt(lx, lz) + (i > n / 2 ? rad * 1.2 : 0);
      S.still.add(PROTO.log, place(lx, y0 + rad * 0.6, lz, yaw, len, rad, rad, 0, (r() - 0.5) * 0.25), tint, 0.18);
      if (r() < 0.35) S.still.add(PROTO.root, place(lx + (ux * len) / 2, y0 + rad, lz + (uz * len) / 2, r() * 6.28, rad * 2.2, rad * 1.8, rad * 2.2), tint, 0.25);
      if (rad > 0.3) colliders.obb(lx, lz, ux, uz, len / 2, rad, y0 - 0.3, y0 + rad * 1.6, ARCH);
    }
  }
  for (let x = 10; x < 300; x += 6) {
    for (let z = -2160; z < -2110; z += 0.5) {
      if (elev(x, z) < 0.1) continue;
      pebbles(S, r, x + (r() - 0.5) * 4, z + r() * 2, 2.6, 7);
      if (r() < 0.25) boulder(S, r, x + (r() - 0.5) * 5, z - r(), 0.3 + r() * 0.5, GRANITE, false);
      break;
    }
  }
}

function tower(S, data) {
  const r = rng(1941), D = S.def;
  const shaft = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
  // The searchlight towers: a squat concrete shaft, a light room with its wide seaward slot and a flat roof slab.
  for (const [x, z, n] of D.towers) {
    const f = frameAt(x, z, 5, 5), y0 = f.lo - 0.3;
    S.box(f, 0, 0, y0 - 0.3, 5.3, f.hi - y0 + 0.9, 5.3, '#8d8a83', 0.12);
    const yb = f.hi + 0.3;
    const mat = paintMaterial(new THREE.MeshStandardMaterial({ map: graffitiTex(n * 7 + 3), roughness: 0.95 }));
    const m = new THREE.Mesh(shaft, mat);
    m.position.set(x, yb, z);
    m.rotation.y = f.yaw;
    m.scale.set(4.4, SH, 4.4);
    m.castShadow = m.receiveShadow = true;
    S.meshes.push(m);
    S.box(f, 0, 0, yb + SH, 5, 0.3, 5, '#a39f97', 0.12);
    S.box(f, 0, -0.4, yb + SH + 0.3, 4.6, 2.5, 3.8, '#a39f97', 0.14);
    for (const s of [-1, 1]) S.box(f, s * 1.95, 1.95, yb + SH + 0.3, 0.7, 2.5, 0.6, '#a39f97', 0.14);
    S.box(f, 0, 1.75, yb + SH + 0.8, 3.2, 1.5, 0.15, '#1d1c1a', 0.05);
    S.box(f, 0, 0, yb + SH + 2.8, 5.5, 0.4, 5.5, '#9a968e', 0.1);
    S.box(f, 0, 0, yb + SH + 3.2, 4.7, 0.25, 4.7, '#8e8a82', 0.1);
    S.box(f, 2.22, -0.8, yb, 0.06, 2.1, 1.0, '#151413', 0.04);
    for (let i = 0; i < 5; i++) S.box(f, -1.5 + i * 0.75, 2.53, yb + SH - 0.4 - r() * 1.4, 0.08, 0.6 + r() * 1.2, 0.03, '#5d4b3a', 0.2);
    colliders.obb(x, z, f.ux, f.uz, 2.75, 2.75, y0 - 0.3, yb + SH + 3.45, ARCH);
  }
  for (const road of data.roads) {
    if (road.t !== 'steps' || !['Trail 3', 'Trail 4'].includes(road.n)) continue;
    stairs(S, Array.from({ length: road.p.length / 2 }, (_, i) => [road.p[i * 2], road.p[i * 2 + 1]]));
  }
  // Rounded granite boulders and cobbles along the strip of beach between and around the towers.
  const [a, b] = D.towers;
  const seg = (x, z) => {
    const vx = b[0] - a[0], vz = b[1] - a[1], t = Math.max(-0.3, Math.min(1.3, ((x - a[0]) * vx + (z - a[1]) * vz) / (vx * vx + vz * vz)));
    return Math.hypot(x - a[0] - vx * t, z - a[1] - vz * t);
  };
  shingle(S, Math.min(a[0], b[0]) - 160, Math.min(a[1], b[1]) - 160, Math.max(a[0], b[0]) + 160, Math.max(a[1], b[1]) + 160, (x, z) => seg(x, z) < 60 && elev(x, z) > -0.35 && elev(x, z) < 3.5);
  for (let t = -0.25; t <= 1.25; t += 0.004) {
    const cx = a[0] + (b[0] - a[0]) * t, cz = a[1] + (b[1] - a[1]) * t, [dx, dz] = seaward(cx, cz), [sx, sz] = shoreFrom(cx, cz, [dx, dz]);
    const back = 2 + r() * 14, x = sx - dx * back + (r() - 0.5) * 6, z = sz - dz * back + (r() - 0.5) * 6, e = elev(x, z);
    if (e < -0.4 || e > 4 || D.towers.some(([tx, tz]) => Math.hypot(tx - x, tz - z) < 5) || taken(x, z, 0.8)) continue;
    if (r() < 0.45) boulder(S, r, x, z, 0.5 + r() * r() * 1.6, r() < 0.8 ? GRANITE : DARK);
    else pebbles(S, r, x, z, 2.2, 10);
  }
}

function tip(S, data) {
  const r = rng(4489);
  shingle(S, S.x - 120, S.z - 140, S.x + 120, S.z + 140, (x, z) => Math.hypot(x - S.x, (z - S.z) / 1.3) < 110 && elev(x, z) > -0.35 && elev(x, z) < 3);
  // A spit of boulders runs out to the point, with sandstone shelves at the waterline.
  for (let i = 0; i < 900; i++) {
    const a = r() * 6.28, d = Math.sqrt(r()) * 95, x = S.x + Math.cos(a) * d, z = S.z + Math.sin(a) * d * 1.3, e = elev(x, z);
    if (e < -0.5 || e > 3.5 || taken(x, z, 0.6)) continue;
    const roll = r();
    if (roll < 0.06 && e < 1) {
      const yaw = r() * 6.28, w = 2 + r() * 3, d2 = 1.4 + r() * 2, h = heightAt(x, z);
      S.still.add(BOX, place(x, h - 0.05, z, yaw, w, 0.35 + r() * 0.3, d2, (r() - 0.5) * 0.12, (r() - 0.5) * 0.12), pick(r, SANDSTONE), 0.16);
      colliders.obb(x, z, Math.cos(yaw), -Math.sin(yaw), w / 2, d2 / 2, h - 0.3, h + 0.25, ARCH);
    } else if (roll < 0.5) boulder(S, r, x, z, 0.35 + r() * r() * 1.9, r() < 0.7 ? GRANITE : DARK);
    else if (roll < 0.62) pebbles(S, r, x, z, 1.8, 8);
  }
  // Under the cliffs: sand talus fans, slumped trees with their root plates, and sword ferns.
  for (let i = 0; i < 260; i++) {
    const a = r() * 6.28, d = 25 + Math.sqrt(r()) * 150, x = S.x + Math.cos(a) * d, z = S.z + Math.sin(a) * d, e = elev(x, z);
    if (e < 3 || e > 14) continue;
    const [dx, dz] = seaward(x, z), h = heightAt(x, z), uphill = Math.atan2(-dx, -dz);
    if (taken(x, z, 1)) continue;
    const roll = r();
    if (roll < 0.2) {
      const s = 2 + r() * 3;
      S.still.add(DOME, place(x, h - 0.4, z, r() * 6.28, s * 1.4, s * 0.45, s), C(r() < 0.5 ? '#b9a27c' : '#a8916b'), 0.1);
    } else if (roll < 0.32) {
      const len = 9 + r() * 8, rad = 0.25 + r() * 0.2, yaw = uphill + Math.PI / 2 + (r() - 0.5) * 0.8, ux = Math.cos(yaw), uz = -Math.sin(yaw);
      const pitch = Math.atan2(heightAt(x + ux * len * 0.4, z + uz * len * 0.4) - heightAt(x - ux * len * 0.4, z - uz * len * 0.4), len * 0.8);
      S.still.add(PROTO.log, place(x, h + rad * 0.8, z, yaw, len, rad, rad, 0, pitch), C(r() < 0.5 ? '#5b4a3c' : '#6b5948'), 0.15);
      const top = pitch > 0 ? 1 : -1;
      S.still.add(PROTO.root, place(x + (ux * len * top) / 2, heightAt(x + (ux * len * top) / 2, z + (uz * len * top) / 2) + rad * 2, z + (uz * len * top) / 2, yaw, 0.5, rad * 6, rad * 6), C('#6b5a45'), 0.25);
      colliders.obb(x, z, ux, uz, len / 2, rad, h - 0.3, h + rad * 1.8, ARCH);
    } else if (roll < 0.7) {
      const s = 0.7 + r() * 0.6;
      S.sway.add(PROTO.grass[Math.floor(r() * 3)], place(x, h - 0.02, z, r() * 6.28, s * 1.4, s, s * 1.4), pick(r, FERN), 0.2, { x, z, amp: 0.25, tip: false });
    }
  }
}

// Downtown across English Bay: towers on the horizon in front of the sky's far ridges, windows lit after dark.
function skyline(ridge) {
  const r = rng(1886), pos = [], nor = [], uv = [], box = [];
  const add = (geo, w, h, seed) => {
    const g = geo.toNonIndexed();
    pos.push(...g.attributes.position.array);
    nor.push(...g.attributes.normal.array);
    uv.push(...g.attributes.uv.array);
    for (let i = 0; i < g.attributes.position.count; i++) box.push(w, h, seed);
  };
  const at = (deg, w, h, d = w) => {
    const a = (deg * Math.PI) / 180, k = SKY.R * Math.PI / 180, W = w * k, H = Math.tan((h * Math.PI) / 180) * SKY.R + 40;
    return [new THREE.BoxGeometry(W, H, d * k).translate(0, H / 2 - 40, 0).rotateY(-a).translate(Math.sin(a) * SKY.R, 0, -Math.cos(a) * SKY.R), W, H];
  };
  for (let i = 0; i < SKY.count; i++) {
    const u = r(), deg = SKY.from + (SKY.to - SKY.from) * (0.5 + 0.5 * Math.sign(u - 0.5) * Math.pow(Math.abs(u * 2 - 1), 1.4));
    const core = 1 - Math.min(1, Math.abs(deg - 71.5) / 7), h = (0.18 + core * (0.25 + r() * r() * 1.1)) * SKY.lift, w = 0.16 + r() * 0.32;
    const [g, W, H] = at(deg, w, h);
    add(g, W, H, r());
  }
  const [hc, hw, hh] = at(73.2, 0.12, 1.05 * SKY.lift);
  add(hc, hw, hh, 0.5);
  const a = (73.2 * Math.PI) / 180, top = Math.tan((1.05 * SKY.lift * Math.PI) / 180) * SKY.R - 40;
  add(new THREE.CylinderGeometry(22, 18, 18, 16).translate(Math.sin(a) * SKY.R, top - 6, -Math.cos(a) * SKY.R), 40, 18, 0.9);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setAttribute('aBox', new THREE.Float32BufferAttribute(box, 3));
  const mesh = new THREE.Mesh(geo, new THREE.ShaderMaterial({
    uniforms: { uHorizon: ridge.uHorizon, uDay: ridge.uDay, uHaze: ridge.uHaze },
    vertexShader: 'attribute vec3 aBox; varying vec2 vUv; varying vec3 vBox; varying float vSide;\nvoid main() { vUv = uv; vBox = aBox; vSide = abs( normal.y ) > 0.5 ? 0.0 : 0.6 + 0.4 * abs( normal.x ); gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 ); }',
    fragmentShader: [
      'uniform vec3 uHorizon; uniform float uDay; uniform float uHaze;',
      'varying vec2 vUv; varying vec3 vBox; varying float vSide;',
      'float h21( vec2 p ) { return fract( sin( dot( p, vec2( 127.1, 311.7 ) ) ) * 43758.5453 ); }',
      'void main() {',
      '  vec3 body = mix( vec3( 0.3, 0.36, 0.44 ), vec3( 0.2, 0.24, 0.3 ), vBox.z ) * mix( 0.85, 1.1, vSide ) * mix( 0.07, 1.0, uDay );',
      '  vec3 col = mix( uHorizon, body, 0.7 * ( 1.0 - uHaze ) );',
      '  vec2 cell = floor( vUv * vec2( max( 2.0, vBox.x / 6.0 ), max( 2.0, vBox.y / 5.0 ) ) );',
      '  float on = step( 0.58, h21( cell + vBox.z * 31.0 ) ) * ( 1.0 - smoothstep( 0.12, 0.45, uDay ) ) * step( 0.1, vSide );',
      '  col += vec3( 1.0, 0.74, 0.42 ) * on * 0.7 * ( 1.0 - 0.8 * uHaze );',
      '  gl_FragColor = vec4( col, 1.0 );',
      '  #include <colorspace_fragment>',
      '}',
    ].join('\n'),
    fog: false,
  }));
  mesh.frustumCulled = false;
  mesh.renderOrder = -7;
  return mesh;
}

/** Builds the north-shore spots into scene; update(focus, camera) shows the near ones and keeps the skyline on the horizon. */
export function addNorthShore({ data, scene, ridge }) {
  const builders = { spanish, acadia, tower, tip };
  const still = paintMaterial(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, flatShading: true }));
  const sway = swayMaterial();
  const spots = Object.entries(SPOTS).map(([id, def]) => {
    const S = new Spot(id, def);
    builders[id](S, data);
    const a = S.still.mesh(still, false), b = S.sway.mesh(sway, true);
    if (a) {
      a.castShadow = a.receiveShadow = true;
      S.meshes.push(a);
    }
    if (b) {
      b.receiveShadow = true;
      S.meshes.push(b);
    }
    for (const p of S.planes) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(p.w, p.h), readable(paintMaterial(new THREE.MeshStandardMaterial({ map: p.tex, roughness: 0.8 })), p.k));
      m.position.set(p.x, p.y, p.z);
      m.rotation.y = p.yaw;
      S.meshes.push(m);
    }
    for (const m of S.meshes) scene.add(m);
    return S;
  });
  const city = skyline(ridge);
  scene.add(city);
  return {
    update(focus, camera) {
      if (focus) for (const S of spots) {
        const on = Math.hypot(S.x - focus.x, S.z - focus.z) < SHOW + S.r;
        for (const m of S.meshes) m.visible = on;
      }
      city.position.set(camera.position.x, 0, camera.position.z);
    },
  };
}
