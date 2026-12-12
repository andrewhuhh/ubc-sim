import * as THREE from 'three';
import { paintMaterial } from '../../render/paint.js';
import { FAUX } from '../../render/fauxroom.js';
import { HUBS, doorHeight } from '../../interiors/hubdata.js';
import { colliders, ARCH } from '../../world/colliders.js';

// The outside of a hub's doors while the hub opens as a realm (hubs.js): the building never opens in place, so the
// shell is holed at each door the way an open interior holes it (frontCuts, Interiors.cut), and a stand-in fills the
// hole: a dark metal frame deep enough to cover the facade's glass and fins, glass leaves with mullions, pulls and a
// sheen, and behind them an under-modelled lobby a few metres deep (floor, ceiling with lit strips, side and back walls, a
// column, a counter and a far doorway), unlit and tinted by the hour (frontTint): daylit by day, warm at night. The
// shell's own glass shows the same faux interior meanwhile (render/fauxroom.js). Built once from HUBS, two merged meshes
// for every hub. Where the ground outside a door falls away from its floor, steps lead down to it (frontSteps), as the
// interior lays its own stoops when it opens in place, with their colliders while the hub is shut (stepColliders).

const C = {
  frame: '#2b2e31', sheen: '#e4ecef', pull: '#b4bcc0', step: '#a7a59f',
  floor: '#a89a86', ceil: '#f2efe8', wall: '#e6ddcc', back: '#d4c7b0', strip: '#ffffff', column: '#f4f1ea', counter: '#9a6e48', top: '#efe9de', way: '#4a4440',
};
/** The lobby's tint by day; at night (glow 1) it shows warm. */
const DAY = new THREE.Color('#8e979c'), NIGHT = new THREE.Color('#ffe2b4');
/** The lobby behind the leaves: how deep (m), how far it reaches past either jamb, and its ceiling over the door head. */
const DEEP = 5, WIDE = 2.2, CEIL = 0.9;
/**
 * How far behind the door's plane (m) the lobby's floor, ceiling and side walls start past the door's own hole, so their
 * edges stay behind a facade that stands a little in front of or behind the door (the Nest's north door: 3-5 cm); the
 * strip of floor in the hole itself runs up to the door.
 */
const INSET = 0.25;
/** The frame's depth (m), from FRONT behind the door's plane to in front of the facade's glass and mullions. */
const FRAME = 0.42, FRONT = -0.1;
/** How far either side of a door's plane its hole in the shell reaches (interiors.js HOLE): past the facade's fins. */
const HOLE = 0.8;
/** Steps down from a door (interiors.js TREAD): each riser at most rise m, each tread run m; a drop of max m or more gets none. */
const TREAD = { rise: 0.28, run: 0.45, max: 4.5 };
/** The collider group of the steps while the hubs are shut. */
const STEPS = 'hub:steps';

/** Puts geometry g (door frame: x along the wall, y up, z out) at (x, y, z) turned ry, out m along the door's normal, of
 *  colour, or [near, far] shaded along its depth. */
function place(list, g, color, x, y, z, ry, out) {
  g = g.toNonIndexed();
  g.deleteAttribute('uv');
  const [near, far = near] = [].concat(color).map((c) => new THREE.Color(c)), p = g.attributes.position.array, n = p.length / 3, col = new Float32Array(n * 3);
  g.computeBoundingBox();
  const { min, max } = g.boundingBox, span = max.z - min.z;
  for (let i = 0; i < n; i++) {
    const f = span > 1e-3 ? (max.z - p[i * 3 + 2]) / span : 0;
    col.set([near.r + (far.r - near.r) * f, near.g + (far.g - near.g) * f, near.b + (far.b - near.b) * f], i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.applyMatrix4(new THREE.Matrix4().makeRotationY(ry).setPosition(x + Math.sin(ry) * out, y, z + Math.cos(ry) * out));
  list.push(g);
}

/** A box w by h by d. */
const piece = (list, color, w, h, d, ...at) => place(list, new THREE.BoxGeometry(w, h, d), color, ...at);

/** One face w by h (by d deep for a floor or ceiling) facing up, down, out, or across (+x or -x along the wall). */
const FACE = { up: (g) => g.rotateX(-Math.PI / 2), down: (g) => g.rotateX(Math.PI / 2), out: (g) => g, '+x': (g) => g.rotateY(Math.PI / 2), '-x': (g) => g.rotateY(-Math.PI / 2) };
const pane = (list, color, face, w, h, ...at) => place(list, FACE[face](new THREE.PlaneGeometry(w, h)), color, ...at);

function merge(list) {
  const out = new THREE.BufferGeometry();
  for (const name of ['position', 'normal', 'color']) {
    const arr = new Float32Array(list.reduce((t, g) => t + g.attributes[name].array.length, 0));
    let o = 0;
    for (const g of list) {
      arr.set(g.attributes[name].array, o);
      o += g.attributes[name].array.length;
    }
    out.setAttribute(name, new THREE.BufferAttribute(arr, 3));
  }
  out.computeBoundingSphere();
  return out;
}

/** Tints the lobby for the hour: glow 0 (day) to 1 (night), as main.js's lighting gives it; the shell's faux glass follows. */
export function frontTint(mats, glow) {
  const g = Math.max(0, Math.min(1, glow));
  mats.light.color.copy(DAY).lerp(NIGHT, g);
  FAUX.uFauxGlow.value = g;
}

/** The stand-ins' materials: the frame (lit by the scene) and the lobby (unlit, tinted by frontTint). */
export function frontMaterials() {
  const light = new THREE.MeshBasicMaterial({ vertexColors: true });
  const body = paintMaterial(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.3, metalness: 0.3 }), { snow: false });
  body.userData.plain = light.userData.plain = true;
  return { body, light };
}

/**
 * Puts a hub building's faux glass in the scene in place of its plain glass (on), or back. glass: the landmark's
 * { faux, meshes, fauxes } (landmarks/nest.js); interiors holes the faux material like the shell the first time.
 */
export function swapGlass(glass, on, interiors) {
  if (!glass) return;
  if (on && !glass.holed) {
    interiors?.holed(glass.faux);
    glass.holed = true;
  }
  glass.meshes.forEach((m, i) => {
    const [out, into] = on ? [m, glass.fauxes[i]] : [glass.fauxes[i], m], parent = out.parent;
    if (!parent) return;
    parent.remove(out);
    parent.add(into);
  });
}

/** The holes in the shell the stand-ins fill, one per door of every hub, keyed: { key, c } with c as Interiors.cut takes it. */
export function frontCuts() {
  const out = [];
  for (const [k, hub] of Object.entries(HUBS)) {
    hub.doors.forEach((d, i) => {
      const H = doorHeight(d), lo = hub.y - 0.03, hi = hub.y + H + 0.12;
      out.push({ key: 'hub:' + k + ':' + i, c: { x: d.x, y: (lo + hi) / 2, z: d.z, ux: d.nz, uz: -d.nx, hs: d.w / 2 + 0.1, hy: (hi - lo) / 2, ht: HOLE } });
    });
  }
  return out;
}

/**
 * How far a door's floor at y stands above the ground its steps end on (0 at grade), ground(x, z) the walkable ground's
 * height: the drop 0.7 m out, then where the steps it needs would end (interiors.js stepRise).
 */
export function stepDrop(d, y, ground) {
  const drop = (r) => y - ground(d.x + d.nx * r, d.z + d.nz * r);
  let rise = drop(0.7);
  for (let k = 0; k < 2 && rise > 0.05; k++) rise = Math.max(rise, drop(1.3 + TREAD.run * Math.ceil(rise / TREAD.rise)));
  return Math.max(0, rise);
}

/**
 * The steps down from every hub door to the ground outside it: one box per tread, nested and widening outward like an
 * open interior's stoop (interiors.js frames), each { x, z, ux, uz (along the door), ry (the door's turn), hw (half
 * width), hd (half depth), y0, y1 } in world space. None where the door is at grade or the drop is past TREAD.max.
 */
export function frontSteps(ground) {
  const out = [];
  if (!ground) return out;
  for (const hub of Object.values(HUBS)) {
    for (const d of hub.doors) {
      const drop = stepDrop(d, hub.y, ground);
      if (drop <= 0.05 || drop >= TREAD.max) continue;
      const n = Math.ceil(drop / TREAD.rise);
      for (let k = 0; k < n; k++) {
        const top = (-drop * k) / n, o = 0.65 + (TREAD.run * k) / 2, w = d.w + 0.8 + TREAD.run * 2 * k, dep = 1.3 + TREAD.run * k;
        out.push({ x: d.x + d.nx * o, z: d.z + d.nz * o, ux: d.nz, uz: -d.nx, ry: Math.atan2(d.nx, d.nz), hw: w / 2, hd: dep / 2, y0: hub.y - drop - 0.3, y1: hub.y + top });
      }
    }
  }
  return out;
}

/** Puts the steps' colliders in (on) or takes them out: they stand only while the hubs are shut, as an open interior's stoops stand only while it is open. */
export function stepColliders(steps, on) {
  colliders.remove(STEPS);
  if (on) for (const s of steps) colliders.obb(s.x, s.z, s.ux, s.uz, s.hw, s.hd, s.y0, s.y1, ARCH, STEPS);
}

/** The door stand-ins of every hub in HUBS, in world space, as one group, with the steps (frontSteps) drawn. */
export function hubFronts(mats, steps = []) {
  const body = [], light = [];
  for (const s of steps) {
    const g = new THREE.BoxGeometry(s.hw * 2, s.y1 - s.y0, s.hd * 2);
    place(body, g, C.step, s.x, (s.y0 + s.y1) / 2, s.z, s.ry, 0);
  }
  for (const hub of Object.values(HUBS)) {
    for (const d of hub.doors) {
      const H = doorHeight(d), y = hub.y, ry = Math.atan2(d.nx, d.nz), leaves = d.w > 3 ? 4 : 2, fz = FRONT + FRAME / 2;
      const at = (u) => [d.x + Math.cos(ry) * u, d.z - Math.sin(ry) * u];
      const W = d.w + WIDE * 2, R = H + CEIL, LONG = DEEP - INSET + 0.05, mid = -INSET - LONG / 2;
      pane(light, [C.floor, C.back], 'up', W, LONG, d.x, y, d.z, ry, mid);
      pane(light, C.floor, 'up', d.w + 0.2, INSET - 0.05, d.x, y, d.z, ry, -(INSET + 0.05) / 2);
      pane(light, [C.ceil, C.wall], 'down', W, LONG, d.x, y + R, d.z, ry, mid);
      pane(light, C.back, 'out', W, R, d.x, y + R / 2, d.z, ry, -DEEP - 0.05);
      for (const s of [-1, 1]) {
        const [sx, sz] = at(s * W / 2), [lx, lz] = at(s * d.w * 0.22);
        pane(light, [C.wall, C.back], s < 0 ? '+x' : '-x', LONG, R, sx, y + R / 2, sz, ry, mid);
        pane(light, C.strip, 'down', 0.16, LONG - 0.8, lx, y + R - 0.02, lz, ry, mid - 0.2);
      }
      const [cx, cz] = at(-d.w * 0.3), [kx, kz] = at(d.w * 0.2), [wx, wz] = at(-d.w * 0.02), kw = Math.min(2.4, d.w * 0.55);
      piece(light, [C.column, C.wall], 0.45, R, 0.45, cx, y + R / 2, cz, ry, -1.6);
      piece(light, C.counter, kw, 1.02, 0.7, kx, y + 0.51, kz, ry, -2.9);
      piece(light, C.top, kw + 0.1, 0.06, 0.8, kx, y + 1.05, kz, ry, -2.9);
      pane(light, C.way, 'out', 1.5, 2.3, wx, y + 1.15, wz, ry, -DEEP - 0.04);
      for (const s of [-1, 1]) {
        const [jx, jz] = at(s * (d.w / 2 + 0.06));
        piece(body, C.frame, 0.12, H + 0.12, FRAME, jx, y + (H + 0.12) / 2, jz, ry, fz);
      }
      piece(body, C.frame, d.w + 0.24, 0.12, FRAME, d.x, y + H + 0.06, d.z, ry, fz);
      piece(body, C.frame, d.w, 0.08, 0.1, d.x, y + H - 0.36, d.z, ry, 0.08);
      piece(body, C.frame, d.w, 0.05, 0.1, d.x, y + 0.025, d.z, ry, 0.08);
      for (let k = 0; k < leaves; k++) {
        const u = -d.w / 2 + ((k + 0.5) * d.w) / leaves, [sx, sz] = at(u - d.w / leaves / 4);
        pane(body, C.sheen, 'out', 0.05, H - 0.6, sx, y + (H - 0.4) / 2, sz, ry, 0.09);
        if (k) {
          const [mx, mz] = at(-d.w / 2 + (k * d.w) / leaves);
          piece(body, C.frame, 0.06, H, 0.08, mx, y + H / 2, mz, ry, 0.06);
        }
      }
      for (let k = 1; k < leaves; k += 2) {
        const u = -d.w / 2 + (k * d.w) / leaves;
        for (const s of [-1, 1]) {
          const [px, pz] = at(u + s * 0.16);
          piece(body, C.pull, 0.03, 0.9, 0.03, px, y + 1.05, pz, ry, 0.12);
        }
      }
    }
  }
  const group = new THREE.Group();
  group.name = 'hub fronts';
  if (body.length) group.add(new THREE.Mesh(merge(body), mats.body), new THREE.Mesh(merge(light), mats.light));
  return group;
}
