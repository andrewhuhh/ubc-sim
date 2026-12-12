import * as THREE from 'three';
import { heightAt } from '../world/terrain.js';
import { colliders, ARCH } from '../world/colliders.js';
import { reserve, LANDMARK } from '../world/clear.js';
import { addEmitter } from '../render/emitters.js';
import { bake } from '../world/furniture.js';
import { TOUCH } from '../core/quality.js';
import { scatterShrubs } from '../world/vegetation.js';

const NAME = 'UBC River';
const POOLS = 7;
const CURB = 0.45;
const WEIR = 0.4;
const SPOUTS = 6;
const FOAM = new THREE.Color('#dcebef');
const GRANITE = new THREE.Color('#bdb7ab'), DARK = new THREE.Color('#8f8a80'), CAP = new THREE.Color('#d2cdc2');
const BLADE = [new THREE.Color('#6f8f45'), new THREE.Color('#8aa457'), new THREE.Color('#5c7a3c'), new THREE.Color('#a7a76a')];

const GROUP = 'terraces';

function frame(p) {
  let best = 0, ux = 1, uz = 0;
  for (let i = 0; i < p.length; i += 2) {
    const j = (i + 2) % p.length, dx = p[j] - p[i], dz = p[j + 1] - p[i + 1], l = Math.hypot(dx, dz);
    if (l > best) { best = l; ux = dx / l; uz = dz / l; }
  }
  let cx = 0, cz = 0;
  for (let i = 0; i < p.length; i += 2) { cx += p[i]; cz += p[i + 1]; }
  cx /= p.length / 2;
  cz /= p.length / 2;
  let s0 = Infinity, s1 = -Infinity, t0 = Infinity, t1 = -Infinity;
  for (let i = 0; i < p.length; i += 2) {
    const dx = p[i] - cx, dz = p[i + 1] - cz, s = dx * ux + dz * uz, t = -dx * uz + dz * ux;
    s0 = Math.min(s0, s); s1 = Math.max(s1, s); t0 = Math.min(t0, t); t1 = Math.max(t1, t);
  }
  const at = (s, t) => [cx + ux * s - uz * t, cz + uz * s + ux * t];
  if (heightAt(...at(s0, 0)) < heightAt(...at(s1, 0))) return { at: (s, t) => at(-s, -t), ux: -ux, uz: -uz, L: s1 - s0, W: t1 - t0, s0: -s1, t0: -t1 };
  return { at, ux, uz, L: s1 - s0, W: t1 - t0, s0, t0 };
}


function blades(parts, x, y, z, r, seed) {
  let s = seed;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const n = TOUCH ? 9 : 18;
  for (let k = 0; k < n; k++) {
    const a = rnd() * Math.PI * 2, d = rnd() * r, h = 1.0 + rnd() * 1.0, lean = 0.12 + rnd() * 0.25;
    const bx = x + Math.cos(a) * d, bz = z + Math.sin(a) * d, w = 0.05;
    const tx = bx + Math.cos(a) * lean, tz = bz + Math.sin(a) * lean;
    parts.push([[bx - Math.sin(a) * w, y, bz + Math.cos(a) * w], [bx + Math.sin(a) * w, y, bz - Math.cos(a) * w], [tx, y + h, tz], BLADE[k % 4], h, bx, bz]);
  }
}

/** The University Boulevard stormwater terraces, built over OSM's flat "UBC River" sheet: stepped pools, weirs, river grass and seat walls. */
export function addTerraces({ data, group, paint }) {
  const own = { objects: [], emitters: [], reserves: [], colliders: GROUP };
  const area = data.areas.find((x) => x.n === NAME && x.t === 'water');
  if (!area) return own;
  const { at, ux, uz, L, W, s0, t0 } = frame(area.p);
  const step = L / POOLS, half = W / 2, inner = half - CURB;
  const tc = t0 + half;
  const stone = [], water = [], grass = [];
  const m4 = (x, y, z, a) => new THREE.Matrix4().makeRotationY(a).setPosition(x, y, z);
  const yaw = Math.atan2(ux, uz);
  const top = [];
  for (let k = 0; k < POOLS; k++) {
    const a = s0 + k * step, b = a + step;
    let hi = -Infinity;
    for (const s of [a, (a + b) / 2, b]) for (const t of [-inner, 0, inner]) hi = Math.max(hi, heightAt(...at(s, tc + t)));
    top.push(hi + 0.12);
  }
  for (let k = 1; k < POOLS; k++) top[k] = Math.min(top[k], top[k - 1] - 0.3);
  const lowest = (s, t) => Math.min(heightAt(...at(s - step / 2, t)), heightAt(...at(s + step / 2, t)), heightAt(...at(s, t)));
  for (let k = 0; k < POOLS; k++) {
    const a = s0 + k * step, b = a + step, mid = (a + b) / 2, L2 = top[k];
    for (const side of [-1, 1]) {
      const t = tc + side * (half - CURB / 2), [x, z] = at(mid, t), base = lowest(mid, t) - 0.3, h = L2 + 0.32 - base;
      stone.push([new THREE.BoxGeometry(CURB, h, step + 0.02), m4(x, base + h / 2, z, yaw), GRANITE]);
      stone.push([new THREE.BoxGeometry(CURB + 0.06, 0.06, step + 0.02), m4(x, L2 + 0.35, z, yaw), CAP]);
      colliders.obb(x, z, uz, -ux, CURB / 2, step / 2, base, L2 + 0.38, ARCH, GROUP);
    }
    const [wx, wz] = at(b, tc), wbase = lowest(b, tc) - 0.3, wtop = L2 + 0.04, wh = wtop - wbase;
    {
      stone.push([new THREE.BoxGeometry(W - 2 * CURB, wh, WEIR), m4(wx, wbase + wh / 2, wz, yaw), k % 2 ? GRANITE : DARK]);
      colliders.obb(wx, wz, uz, -ux, inner, WEIR / 2, wbase, wtop, ARCH, GROUP);
      const low = k < POOLS - 1 ? top[k + 1] : heightAt(wx + ux * 0.5, wz + uz * 0.5) + 0.05;
      const fh = wtop - low;
      if (fh > 0.05) {
        for (let j = 0; j < SPOUTS; j++) {
          const t = tc + (j - (SPOUTS - 1) / 2) * ((2 * inner) / SPOUTS), [sx, sz] = at(b + WEIR / 2 + 0.06, t), [fx, fz] = at(b + WEIR / 2 + 0.14, t);
          stone.push([new THREE.BoxGeometry(0.24, 0.05, 0.16), m4(sx, wtop - 0.06, sz, yaw), CAP]);
          stone.push([new THREE.BoxGeometry(0.2, fh, 0.05), m4(fx, low + fh / 2, fz, yaw), FOAM]);
        }
      }
    }
    const pts = [at(a + (k ? WEIR / 2 : 0), tc - inner), at(b - WEIR / 2, tc - inner), at(b - WEIR / 2, tc + inner), at(a + (k ? WEIR / 2 : 0), tc + inner)];
    water.push(pts.map(([x, z]) => [x, L2, z]));
    if (k === 0) {
      const [hx, hz] = at(a - WEIR / 2, tc), hb = lowest(a, tc) - 0.3, hh = L2 + 0.35 - hb;
      stone.push([new THREE.BoxGeometry(W, hh, WEIR), m4(hx, hb + hh / 2, hz, yaw), GRANITE]);
      colliders.obb(hx, hz, uz, -ux, half, WEIR / 2, hb, L2 + 0.35, ARCH, GROUP);
    }
    for (const row of [-0.8, -0.55, 0.05, 0.6, 0.85]) {
      for (let j = 0; j < (row ? 6 : 3); j++) {
        const s = a + step * (0.12 + j * 0.15 + (row > 0 ? 0.06 : 0)), t = tc + row * inner;
        const [gx, gz] = at(s, t);
        blades(grass, gx, L2 - 0.05, gz, 0.55, (k * 31 + j * 7 + Math.round(row * 10)) * 997 + 13);
      }
    }
    const [ex, ez] = at(mid, tc);
    if (k % 2 === 0) own.emitters.push(addEmitter({ x: ex, y: L2 + 0.3, z: ez, color: '#bfe3ff', power: 0.45, range: 9, rank: 0.4 }));
  }
  for (const side of [-1, 1]) {
    for (let s = s0 + step * 0.5; s < s0 + L; s += step * 1.5) {
      const t = tc + side * (half + 1.6), [x, z] = at(s, t), y = heightAt(x, z);
      stone.push([new THREE.BoxGeometry(0.55, 0.46, 3.2), m4(x, y + 0.23 - 0.1, z, yaw), GRANITE]);
      colliders.obb(x, z, uz, -ux, 0.28, 1.6, y - 0.2, y + 0.43, ARCH, GROUP);
      reserve(x, z, 1.8, LANDMARK);
      own.reserves.push([x, z, 1.8]);
    }
  }
  for (let s = s0; s <= s0 + L; s += 6) {
    const [x, z] = at(s, tc);
    reserve(x, z, half + 0.5, LANDMARK);
    own.reserves.push([x, z, half + 0.5]);
  }
  for (const side of [-1, 1]) {
    const a = tc + side * (half + 2.3), b = tc + side * (half + 14);
    scatterShrubs([...at(s0, a), ...at(s0 + L, a), ...at(s0 + L, b), ...at(s0, b)], 0.05, { seed: side > 0 ? 1241 : 1242, size: [0.35, 0.85], height: [0.5, 1.4] });
  }

  const stoneMesh = new THREE.Mesh(bake(stone), paint(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 })));
  stoneMesh.receiveShadow = true;
  stoneMesh.name = 'terraces';
  group.add(stoneMesh);
  own.objects.push(stoneMesh);

  const wp = [], wn = [];
  for (const q of water) for (const i of [0, 2, 1, 0, 3, 2]) { wp.push(...q[i]); wn.push(0, 1, 0); }
  const wg = new THREE.BufferGeometry();
  wg.setAttribute('position', new THREE.Float32BufferAttribute(wp, 3));
  wg.setAttribute('normal', new THREE.Float32BufferAttribute(wn, 3));
  const wm = new THREE.Mesh(wg, paint(new THREE.MeshStandardMaterial({ color: '#557a7c', roughness: 0.06, metalness: 0.1, emissive: '#1d4246', emissiveIntensity: 0.3 })));
  wm.receiveShadow = true;
  wm.name = 'terraces';
  group.add(wm);
  own.objects.push(wm);


  const gp = [], gn = [], gc = [], gw = [];
  for (const [a, b, c, col, h, bx, bz] of grass) {
    for (const v of [a, b, c, a, c, b]) {
      gp.push(...v);
      gn.push(0, 1, 0);
      gc.push(col.r, col.g, col.b);
      gw.push(v[1] - a[1], bx, bz);
    }
  }
  const gg = new THREE.BufferGeometry();
  gg.setAttribute('position', new THREE.Float32BufferAttribute(gp, 3));
  gg.setAttribute('normal', new THREE.Float32BufferAttribute(gn, 3));
  gg.setAttribute('color', new THREE.Float32BufferAttribute(gc, 3));
  gg.setAttribute('aWind', new THREE.Float32BufferAttribute(gw, 3));
  gg.computeBoundingSphere();
  const gm = new THREE.Mesh(gg, paint(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 }), { sway: true }));
  gm.receiveShadow = true;
  gm.name = 'terraces';
  group.add(gm);
  own.objects.push(gm);
  return own;
}
