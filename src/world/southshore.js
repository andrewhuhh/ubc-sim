import * as THREE from 'three';
import { paintMaterial } from '../render/paint.js';
import { heightAt, WATER_LEVEL as WL } from './terrain.js';
import { colliders, ARCH, POST } from './colliders.js';
import { isClear } from './clear.js';
import { rng } from '../buildings/buildkit.js';
import { Acc, PROTO, DRIFT, STONE, SHRUB, vnoise, grassClump, swayMaterial, place } from './beach.js';

// The south-west shore after photographs and aerials. Southwest beaches (Gay Beach, south of Trail 6): driftwood
// lean-tos under the bluff, boulders at the waterline, and the North Arm jetty offshore, a treed rubble wall that
// leaves the shore and runs out to sea, with a green light at its end. Fraser foreshore (the North Arm by the Booming
// Grounds): log booms moored offshore between pile dolphins, old pilings, sedge and cattail marsh on the mud, a
// driftwood line, brambles up the bank, and a concrete boat launch like McDonald Beach's across the river.
// Merged into two meshes per 128 m chunk like world/beach.js, with no lights.
export const SHORE = {
  southwest: { at: [-823, 503], sea: [-0.71, 0.71] },
  fraser: { at: [420, 1650], sea: [-0.5, 0.87] },
};
// Chunk size and show distances (still, swaying) per tier; marsh clumps use small chunks that drop out past ~70 m.
const NEAR = { id: 0, size: 128, show: 320, sway: 190 }, FAR = { id: 1, size: 128, show: 1400, sway: 700 }, MARSH = { id: 2, size: 32, show: 70, sway: 70 };
const C = (c) => new THREE.Color(c);
const BARK = ['#6b5a46', '#5e4f3d', '#7a6852', '#544536', '#9d8a6e'].map(C);
const SEDGE = ['#8f9a4a', '#a3a457', '#7f8c42', '#b0aa5e', '#9c9150'].map(C);
const CREOSOTE = ['#3b3128', '#4a3d31', '#33302b'].map(C);
const RUBBLE = C('#6f6a60'), CREST = C('#8b8270'), CONCRETE = C('#aaa69c'), GROOVE = C('#99958b'), CATTAIL = C('#5b4a2c'), TRUNK = C('#5d5548'), WHITE = C('#e9e6de'), CABLE = C('#2a2622');
const ID = new THREE.Matrix4();
/** The jetty's flanks split where the rubble is hull m under the surface: a boat's hull meets the part above it. */
const JETTY = { hull: -0.3 };
const pick = (r, list) => list[Math.floor(r() * list.length)];

const tube = new THREE.CylinderGeometry(1, 1, 1, 6, 1).toNonIndexed();
const ring = new THREE.CylinderGeometry(1, 1, 1, 10, 1, true).toNonIndexed();

function cattails(seed) {
  const r = rng(seed), parts = [];
  for (let k = 0; k < 5; k++) {
    const x = (r() - 0.5) * 0.5, z = (r() - 0.5) * 0.5, h = 1.3 + r() * 0.5;
    parts.push(new THREE.CylinderGeometry(0.012, 0.015, h, 3).translate(x, h / 2, z).toNonIndexed());
    parts.push(new THREE.CylinderGeometry(0.045, 0.045, 0.24, 5).translate(x, h - 0.2, z).toNonIndexed());
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(parts.flatMap((p) => [...p.attributes.position.array]), 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(parts.flatMap((p) => [...p.attributes.normal.array]), 3));
  return g;
}
const REED = [grassClump(31, 14, 1.15), grassClump(37, 11, 0.95), grassClump(43, 16, 1.3)];
const LEAVES = grassClump(53, 9, 1.75);
const TAILS = [cattails(61), cattails(67)];

// A flat-shaded triangle list from quads [a, b, c, d] of [x, y, z] corners.
function quads(list) {
  const pos = [];
  for (const [a, b, c, d] of list) pos.push(...a, ...b, ...c, ...a, ...c, ...d);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
}

function glowTexture() {
  const cv = document.createElement('canvas'), g = cv.getContext('2d');
  cv.width = cv.height = 64;
  const r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  r.addColorStop(0, 'rgba(255,255,255,1)');
  r.addColorStop(0.25, 'rgba(255,255,255,0.45)');
  r.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = r;
  g.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// keep: [x, z, r] circles to leave bare (the fish buyers' stalls).
export function addSouthShore(group, keep = []) {
  const chunks = new Map(), lights = [];
  const chunk = (x, z, { id, size, show, sway } = NEAR) => {
    const i = Math.floor(x / size), j = Math.floor(z / size), k = id + ':' + i + ':' + j;
    if (!chunks.has(k)) chunks.set(k, { still: new Acc(), sway: new Acc(), x: (i + 0.5) * size, z: (j + 0.5) * size, show: show + size * 0.71, showSway: sway + size * 0.71 });
    return chunks.get(k);
  };
  const taken = (x, z, r) => {
    let hit = false;
    colliders.query(x - r, z - r, x + r, z + r, () => { hit = true; });
    return hit;
  };
  const free = (x, z, r) => !keep.some(([kx, kz, kr]) => Math.hypot(x - kx, z - kz) < kr + r) && isClear(x, z, r) && !taken(x, z, r);
  const elev = (x, z) => heightAt(x, z) - WL;
  const log = (acc, a, b, rad, color, jitter = 0.18) => {
    const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2], flat = Math.hypot(dx, dz);
    acc.add(PROTO.log, place((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2, Math.atan2(-dz, dx), Math.hypot(flat, dy), rad, rad, 0, Math.atan2(dy, flat)), color, jitter);
  };
  const pile = (acc, x, z, r, y0, y1, color, lean = 0, dir = 0) => acc.add(tube, place(x, (y0 + y1) / 2, z, dir, r, y1 - y0, r, lean, 0), color, 0.15);

  // Each shore is laid out in (u, v): u along the shore, v out to sea from its fishing spot.
  const frameOf = ({ at: [ax, az], sea: [sx, sz] }) => {
    const tx = -sz, tz = sx;
    const pt = (u, v) => [ax + tx * u + sx * v, az + tz * u + sz * v];
    const waterline = (u) => {
      for (let v = -80; v < 400; v += 1) if (elev(...pt(u, v)) < 0) return v;
      return null;
    };
    return { pt, waterline, sx, sz, tx, tz };
  };

  {
    const { pt, waterline, sx, sz, tx, tz } = frameOf(SHORE.southwest), r = rng(503);
    // The North Arm jetty: 90 m out at the south-east end, running out to sea, about 200 m off Gay Beach.
    const line = [];
    for (let u = 330; u >= -520; u -= 6) {
      const w = waterline(u);
      if (w !== null) line.push(pt(u, w + 90 + (330 - u) * 0.32));
    }
    // Each point's section is mitred (the two segments' normals averaged, stretched to keep the width), so a bend leaves no notch.
    const across = (j) => { const [ax, az] = line[j], [bx, bz] = line[j + 1], l = Math.hypot(bx - ax, bz - az); return [-(bz - az) / l, (bx - ax) / l]; };
    const miter = line.map((_, i) => {
      const [ax, az] = across(Math.max(0, i - 1)), [bx, bz] = across(Math.min(line.length - 2, i)), mx = ax + bx, mz = az + bz, k = 2 / (mx * mx + mz * mz);
      return [mx * k, mz * k];
    });
    for (let i = 1; i < line.length; i++) {
      const [x0, z0] = line[i - 1], [x1, z1] = line[i], dx = x1 - x0, dz = z1 - z0, l = Math.hypot(dx, dz), nx = -dz / l, nz = dx / l;
      const c = chunk((x0 + x1) / 2, (z0 + z1) / 2, FAR), n = (x, z, k) => (vnoise(x / 5 + k * 7, z / 5) - 0.5) * 0.9;
      const sec = (x, z, [mx, mz]) => [[-8.5, -2.6], [-3.2, 1.5], [3.2, 1.6], [8.5, -2.6]].map(([o, y], k) => [x + mx * (o + n(x, z, k)), WL + y + n(z, x, k) * 0.6, z + mz * (o + n(x, z, k + 3))]);
      const a = sec(x0, z0, miter[i - 1]), b = sec(x1, z1, miter[i]), bed = (p) => [p[0], heightAt(p[0], p[2]) - 0.3, p[2]];
      c.still.add(quads([[a[0], a[1], b[1], b[0]], [a[2], a[3], b[3], b[2]], [bed(a[0]), a[0], b[0], bed(b[0])], [a[3], bed(a[3]), bed(b[3]), b[3]]]), ID, RUBBLE, 0.25);
      c.still.add(quads([[a[1], a[2], b[2], b[1]]]), ID, CREST, 0.2);
      // Solid down to the sea floor (the rubble's toe drops to it), with each flank a slope a swimmer wades up and a boat
      // meets where the rubble breaks the surface; the flank under that line is too low for a hull to touch. Each box runs
      // on past its ends by the mitre's reach at its outer edge, so the outside of a bend stays closed.
      const mx = (x0 + x1) / 2, mz = (z0 + z1) / 2, floor = Math.min(...[a[0], a[3], b[0], b[3]].map((p) => bed(p)[1]));
      const bend = Math.sqrt(Math.max(0, ...[miter[i - 1], miter[i]].map(([ex, ez]) => ex * ex + ez * ez - 1))), half = (o) => l / 2 + 0.4 + o * bend;
      colliders.obb(mx, mz, dx / l, dz / l, half(3.4), 3.4, floor, WL + 1.55, ARCH);
      for (const [s, y] of [[-1, 1.5], [1, 1.6]]) {
        const k = (-2.6 - y) / 5.3, wet = 3.2 + (y - JETTY.hull) / -k;
        for (const [o0, o1] of [[3.4, wet], [wet, 8.5]]) {
          const oc = (o0 + o1) / 2;
          colliders.roof(mx + nx * s * oc, mz + nz * s * oc, (s * dx) / l, (s * dz) / l, half(o1), (o1 - o0) / 2, floor, [0, k, WL + y + k * (oc - 3.2)]);
        }
      }
      for (const side of [-1, 1]) {
        if (r() < 0.45) continue;
        const o = side * (4.5 + r() * 3), x = x0 + nx * o + dx * r(), z = z0 + nz * o + dz * r(), s = 0.7 + r() * 0.9;
        c.still.add(pick(r, PROTO.rocks), place(x, WL + 1.4 - Math.abs(o) * 0.55 + s * 0.2, z, r() * 6.28, s * 1.3, s * 0.8, s), pick(r, STONE), 0.15);
      }
      const x = x0 + dx * r(), z = z0 + dz * r(), y = WL + 1.55;
      if (r() < 0.55) c.sway.add(PROTO.shrub, place(x + nx * (r() - 0.5) * 4, y + 0.3, z + nz * (r() - 0.5) * 4, r() * 6.28, 1.4 + r(), 0.9 + r() * 0.5, 1.3 + r()), pick(r, SHRUB), 0.3, { x, z, amp: 0.08, tip: false });
      if (i % 5 === 2 && r() < 0.7) {
        const h = 6 + r() * 5;
        c.still.add(tube, place(x, y + h / 2, z, 0, 0.22, h, 0.22), TRUNK, 0.15);
        for (let k = 0; k < 3; k++) c.sway.add(PROTO.shrub, place(x + (r() - 0.5) * 2, y + h * (0.65 + k * 0.17), z + (r() - 0.5) * 2, r() * 6.28, 2.2 - k * 0.4, 1.8 - k * 0.3, 2 - k * 0.4), SHRUB[k % SHRUB.length], 0.25, { x, z, amp: 0.25, tip: false });
      }
      if (i % 4 === 0 && r() < 0.6) log(c.still, [x0 + nx * 2, y + 0.2, z0 + nz * 2], [x1 + nx * (r() * 3 - 1), y + 0.25, z1 + nz * (r() * 3 - 1)], 0.3, pick(r, DRIFT));
    }
    const [ex, ez] = line[line.length - 1], c = chunk(ex, ez, FAR);
    c.still.add(tube, place(ex, WL + 3.4, ez, 0, 0.55, 3.8, 0.55), WHITE, 0.05);
    c.still.add(tube, place(ex, WL + 5.45, ez, 0, 0.75, 0.3, 0.75), WHITE, 0.05);
    lights.push({ x: ex, y: WL + 5.9, z: ez, color: '#3cff7a', period: 4, on: 0.5 });

    // Driftwood lean-tos on the upper beach, open to the water.
    for (const [u, v] of [[-17, -24], [21, -27], [-46, -16]]) {
      const [cx, cz] = pt(u, v), y = heightAt(cx, cz), c = chunk(cx, cz);
      if (elev(cx, cz) < 2.5 || !free(cx, cz, 3.2)) continue;
      const half = 2.1, rh = 1.85, tint = pick(r, DRIFT);
      const at = (a, b, h) => [cx + tx * a - sx * b, h, cz + tz * a - sz * b];
      log(c.still, at(-half - 0.3, 0, y + rh), at(half + 0.3, 0, y + rh), 0.14, tint);
      for (const k of [-1, 1]) {
        const p = at(k * half, 0, y - 0.2);
        log(c.still, p, at(k * half, 0.15, y + rh + 0.25), 0.12, tint);
        colliders.cyl(p[0], p[2], 0.15, y - 0.3, y + rh + 0.2, POST);
        log(c.still, at(k * half, -0.1, y + rh), at(k * (half - 0.3), -1.6, y - 0.1), 0.08, tint);
      }
      for (let a = -half; a <= half + 0.01; a += 0.42) log(c.still, at(a + (r() - 0.5) * 0.15, 0.1, y + rh + 0.1), at(a + (r() - 0.5) * 0.3, 2 + r() * 0.3, y - 0.1), 0.06 + r() * 0.05, pick(r, DRIFT), 0.25);
      const back = at(0, 1.05, 0), seat = at(0, -2.6, 0);
      colliders.obb(back[0], back[2], tx, tz, half, 0.9, y - 0.2, y + 1.1, POST);
      log(c.still, at(-1.3, -2.6, y + 0.22), at(1.3, -2.6, y + 0.22), 0.24, pick(r, DRIFT));
      colliders.obb(seat[0], seat[2], tx, tz, 1.3, 0.26, y - 0.2, y + 0.45, ARCH);
    }

    // Granite boulders at the waterline to cast from.
    for (const [u, dv, s] of [[-7, -2, 1.5], [4, -3, 1.2], [12, -1, 1.8], [-15, -4, 1.1]]) {
      const w = waterline(u);
      if (w === null) continue;
      const [x, z] = pt(u, w + dv), y = heightAt(x, z);
      if (!free(x, z, s)) continue;
      chunk(x, z).still.add(pick(r, PROTO.rocks), place(x, y - s * 0.15, z, r() * 6.28, s * 1.3, s * 0.75, s), pick(r, STONE), 0.15);
      colliders.cyl(x, z, s * 1.05, y - 0.4, y + s * 0.53, ARCH);
    }
  }

  {
    const { pt, waterline, sx, sz, tx, tz } = frameOf(SHORE.fraser), r = rng(1650);
    // Log booms moored 45 to 57 m out, with pile dolphins between them; open water in front of the fishing spot.
    const dolphins = new Set();
    for (const uc of [-178, -136, -94, 64, 106, 148]) {
      const w = waterline(uc);
      if (w === null) continue;
      const vc = w + 51, [bx, bz] = pt(uc, vc), c = chunk(bx, bz);
      if (elev(...pt(uc - 18, vc)) > -0.6 || elev(...pt(uc + 18, vc)) > -0.6) continue;
      const along = (u, v, y) => { const [x, z] = pt(uc + u, vc + v); return [x, y, z]; };
      for (let seg = -1; seg <= 1; seg++) {
        for (let k = 0; k < 13; k++) {
          const v = -5 + k * 0.83 + (r() - 0.5) * 0.12, len = 10.4 + r() * 1.1, rad = 0.28 + r() * 0.14, u = seg * 11.6 + (r() - 0.5) * 0.6, tilt = (r() - 0.5) * 0.3;
          log(c.still, along(u - len / 2, v - tilt, WL + rad * 0.3), along(u + len / 2, v + tilt, WL + rad * 0.3), rad, pick(r, BARK), 0.22);
        }
      }
      for (const v of [-5.75, 5.75]) for (const u of [-9, 9]) log(c.still, along(u - 8.9, v, WL + 0.15), along(u + 8.9, v, WL + 0.15), 0.46, BARK[1], 0.15);
      for (const u of [-17.9, 17.9]) log(c.still, along(u, -6, WL + 0.15), along(u, 6, WL + 0.15), 0.46, BARK[3], 0.15);
      // From the logs' undersides (a diver passes beneath) to their crowns, above where a heaving hull meets anything.
      colliders.obb(bx, bz, tx, tz, 18.35, 6.2, WL - 0.35, WL + 0.5, ARCH);
      dolphins.add(uc - 21).add(uc + 21);
    }
    for (const ud of dolphins) {
      const w = waterline(ud);
      if (w === null) continue;
      const [x, z] = pt(ud, w + 51), c = chunk(x, z), top = WL + 2.6 + r() * 0.6, bed = heightAt(x, z) - 0.3;
      if (elev(x, z) > -0.8) continue;
      pile(c.still, x, z, 0.2, bed, top + 0.3, CREOSOTE[0]);
      for (let k = 0; k < 6; k++) {
        const a = (k / 6) * Math.PI * 2 + 0.3;
        pile(c.still, x + Math.cos(a) * 0.42, z + Math.sin(a) * 0.42, 0.17, bed, top - r() * 0.4, CREOSOTE[k % CREOSOTE.length]);
      }
      c.still.add(ring, place(x, top - 0.55, z, 0, 0.66, 0.35, 0.66), CABLE, 0.1);
      colliders.cyl(x, z, 0.7, bed, top, POST);
    }
    // A broken row of old pilings between the shore and the booms.
    for (let u = -34; u <= -4; u += 3.4) {
      const w = waterline(u);
      if (w === null || r() < 0.25) continue;
      const [x, z] = pt(u + (r() - 0.5), w + 40 + (r() - 0.5) * 1.5), top = WL + 0.6 + r() * 1.8, rad = 0.18 + r() * 0.06, tint = pick(r, CREOSOTE), lean = (r() - 0.5) * 0.2, dir = r() * 6.28;
      const bed = heightAt(x, z) - 0.3, mid = (bed + top) / 2, k = Math.tan(lean);
      pile(chunk(x, z).still, x, z, rad, bed, top, tint, lean, dir);
      // The leaning pile in two upright pieces, above and below the surface, each around the stretch of its axis it holds.
      for (const [y0, y1] of [[bed, WL], [WL, top]]) {
        const o = k * ((y0 + y1) / 2 - mid);
        colliders.cyl(x + Math.sin(dir) * o, z + Math.cos(dir) * o, rad + (Math.abs(k) * (y1 - y0)) / 2, y0, y1, POST);
      }
    }

    // A concrete boat launch with two mooring piles, grooved every half metre.
    const ru = 40, rw = waterline(ru), clear = [], slabs = [];
    if (rw !== null) {
      const c = chunk(...pt(ru, rw - 4)), q = [];
      const edge = (v) => [-2.6, 2.6].map((o) => { const [x, z] = pt(ru + o, rw + v); return [x, heightAt(x, z) + 0.07, z]; });
      for (let v = -16, k = 0; v < 7; v += 0.5, k++) {
        const [a, b] = edge(v), [n0, n1] = edge(v + 0.5), y = Math.max(a[1], b[1]), yn = Math.max(n0[1], n1[1]);
        q.push([[[a[0], y, a[2]], [b[0], y, b[2]], [n1[0], yn, n1[2]], [n0[0], yn, n0[2]]], k % 4 === 3]);
        slabs.push([...pt(ru, rw + v + 0.25), y, yn]);
      }
      const drop = (p) => [p[0], p[1] - 0.35, p[2]];
      c.still.add(quads(q.filter((e) => !e[1]).map((e) => e[0])), ID, CONCRETE, 0.08);
      c.still.add(quads(q.filter((e) => e[1]).map((e) => e[0])), ID, GROOVE, 0.08);
      c.still.add(quads(q.flatMap(([[a, b, n1, n0]]) => [[a, n0, drop(n0), drop(a)], [n1, b, drop(b), drop(n1)]])), ID, GROOVE, 0.08);
      for (const o of [-4, 4]) {
        const [x, z] = pt(ru + o, rw + 2), y = heightAt(x, z);
        pile(c.still, x, z, 0.16, y - 0.5, WL + 2.2, CREOSOTE[1]);
        colliders.cyl(x, z, 0.2, y - 0.5, WL + 2.2, POST);
      }
      clear.push([...pt(ru, rw - 4), 14]);
    }

    // Sedge and cattails on the mud, a driftwood line, and brambles up the bank.
    const drift = Math.atan2(tz, -tx);
    for (let u = -290; u <= 290; u += 1.4) {
      const w = waterline(u);
      if (w === null) continue;
      for (let v = w - 45; v <= w + 4; v += 1.4) {
        const [x, z] = pt(u + (r() - 0.5) * 1.4, v + (r() - 0.5) * 1.4), e = elev(x, z), roll = r(), cl = vnoise(x / 16, z / 16), y = heightAt(x, z);
        if (clear.some(([kx, kz, kr]) => Math.hypot(x - kx, z - kz) < kr)) continue;
        const c = chunk(x, z);
        if (e > -0.35 && e < 1.9) {
          const m = chunk(x, z, MARSH);
          const marsh = e < 1.2, tall = !marsh && roll < 0.12 * cl;
          if (roll > (marsh ? 0.5 + 0.5 * cl : 0.12 * cl + 0.35) || !free(x, z, tall ? 0.5 : 0.3)) continue;
          if (tall) {
            const s = 0.9 + r() * 0.4;
            m.sway.add(LEAVES, place(x, y - 0.02, z, r() * 6.28, s, s, s), SEDGE[2], 0.2, { x, z, amp: 0.4, tip: true });
            m.sway.add(pick(r, TAILS), place(x, y - 0.02, z, r() * 6.28, s, s, s), CATTAIL, 0.2, { x, z, amp: 0.35, tip: false });
            continue;
          }
          const s = (marsh ? 1.15 : 0.8) + r() * 0.45;
          m.sway.add(pick(r, REED), place(x, y - 0.02, z, r() * 6.28, s * 1.4, s, s * 1.4), pick(r, SEDGE), 0.2, { x, z, amp: 0.32, tip: true });
          continue;
        }
        if (e < 3.2 && roll < 0.035) {
          const big = r() < 0.35, len = big ? 5 + r() * 6 : 2 + r() * 3, rad = big ? 0.3 + r() * 0.2 : 0.15 + r() * 0.15, yaw = drift + (r() - 0.5) * 0.9;
          const ux = Math.cos(yaw), uz = -Math.sin(yaw);
          if (!free(x, z, len / 2 + 0.4)) continue;
          const y0 = Math.min(heightAt(x + ux * len / 2, z + uz * len / 2), heightAt(x - ux * len / 2, z - uz * len / 2), y);
          c.still.add(PROTO.log, place(x, y0 + rad * 0.6, z, yaw, len, rad, rad), pick(r, DRIFT), 0.2);
          colliders.obb(x, z, ux, uz, len / 2, rad, y0 - 0.3, y0 + rad * 1.6, ARCH);
          continue;
        }
        if (e >= 2.6 && e < 14 && roll < 0.1 * (0.4 + cl) && free(x, z, 0.8)) {
          const s = 0.6 + r() * 0.7;
          c.sway.add(PROTO.shrub, place(x, y + s * 0.2, z, r() * 6.28, s * 1.6, s * 0.75, s * 1.4), pick(r, SHRUB), 0.3, { x, z, amp: 0.06, tip: false });
        }
      }
    }
    // The launch's slabs stand up to 0.14 m proud of the sand on a cross slope: walk on what is drawn (after the dressing,
    // which leaves the launch bare already and so places the same).
    for (const [x, z, y, yn] of slabs) colliders.roof(x, z, tx, tz, 2.6, 0.25, Math.min(y, yn) - 0.35, [0, (y - yn) * 2, (y + yn) / 2]);
  }

  const still = paintMaterial(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.93, flatShading: true }));
  const sway = swayMaterial();
  const meshes = [];
  for (const c of chunks.values()) {
    const a = c.still.mesh(still, false), b = c.sway.mesh(sway, true);
    if (a) {
      a.castShadow = a.receiveShadow = true;
      group.add(a);
      meshes.push({ mesh: a, x: c.x, z: c.z, show: c.show });
    }
    if (b) {
      b.receiveShadow = true;
      group.add(b);
      meshes.push({ mesh: b, x: c.x, z: c.z, show: c.showSway });
    }
  }
  const glow = glowTexture();
  const beacons = lights.map((l) => {
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.22, 8, 6), new THREE.MeshBasicMaterial({ color: l.color }));
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow, color: l.color, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
    bulb.position.set(l.x, l.y, l.z);
    halo.position.set(l.x, l.y, l.z);
    halo.scale.setScalar(7);
    group.add(bulb, halo);
    return { ...l, bulb, halo };
  });
  return {
    // night: 0 by day to 1 after dark; time: seconds.
    update(focus, night, time) {
      if (!focus) return;
      for (const m of meshes) m.mesh.visible = Math.hypot(m.x - focus.x, m.z - focus.z) < m.show;
      for (const b of beacons) {
        const on = time % b.period < b.on;
        b.halo.visible = night > 0.15 && on;
        b.halo.material.opacity = Math.min(1, night * 1.4);
        b.bulb.material.color.set(on ? b.color : '#1d3b26');
      }
    },
  };
}
