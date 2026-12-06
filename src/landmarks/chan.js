import * as THREE from 'three';
import { heightAt, baseOf, GROUND } from '../world/terrain.js';
import { inside } from './shapes.js';
import { CHAN, plan, toPlan, oval, ovalHalf, telusRing } from './chandata.js';

// Chan Centre for the Performing Arts: three drums on a low base (Revery/Bing Thom; photos in the Mapper drive,
// handoffs/UBCS-316). The building's own record is the low base (lobby, back of house, Royal Bank Cinema) up to its flat
// roof, drawn here: board-formed concrete, the glass lobby's wall toward the Dorothy Somerset Grove with its steel
// columns outside, the Telus block's dark gridded cladding and the cinema's grey block. On the roof stand the Rotunda
// (the entrance drum, ivy and a glass canopy over the main doors), the Telus Studio Theatre's block with its apse, and
// the concert hall: an oval drum in diamond-pattern zinc split by concrete pilasters, under a concrete crown on corbels
// carrying a pale glass sunshade ring. Each stands as its own building record from the low roof up, so the interior
// (interiors/places/chan.js) runs under all of them.

const ringOf = (pts) => pts.flatMap(([u, v]) => plan(u, v));
const circle = (u, v, r, k) => Array.from({ length: k }, (_, i) => [u + Math.cos((i / k) * Math.PI * 2) * r, v + Math.sin((i / k) * Math.PI * 2) * r]);

/** Sets the low base's height and adds the drums' records; returns what addChan draws from. */
export function prepareChan(data, add) {
  const b = data.buildings.find((x) => x.n === CHAN.name);
  if (!b) return null;
  const base = baseOf(b);
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity, top = base;
  for (let i = 0; i < b.p.length; i += 2) {
    x0 = Math.min(x0, b.p[i]); x1 = Math.max(x1, b.p[i]);
    z0 = Math.min(z0, b.p[i + 1]); z1 = Math.max(z1, b.p[i + 1]);
  }
  for (let x = x0; x <= x1; x += 1.5) for (let z = z0; z <= z1; z += 1.5) if (inside(b.p, x, z)) top = Math.max(top, heightAt(x, z) + 0.1);
  const door = top + GROUND, dy = door - base, H = CHAN.h, R = CHAN.rotunda;
  Object.assign(b, { shell: true, H: dy + H.low, lh: dy + H.drum + 2 });
  const k = { skip: true, y: base, m: dy + H.low };
  add(ringOf(oval(CHAN.drum, 72)), dy + H.drum, k);
  add(ringOf(circle(R.u, R.v, R.r, 32)), dy + H.rotunda, k);
  add(ringOf(telusRing()), dy + H.telus, k);
  return { p: b.p, door };
}

/** Which face of the base an outline edge at plan (u, v) belongs to. */
function faceOf(u, v) {
  const R = CHAN.rotunda, d = Math.hypot(u - R.u, v - R.v);
  if (d < R.r + 1.5) return Math.abs(Math.atan2(v - R.v, u - R.u)) > 2.4 ? 'curtain' : 'concrete';
  if (v < -ovalHalf(CHAN.drum, u) - 1 && u > -33 && u < 2.5) return 'glass';
  if (v < -22 && u > 1 && u < 34) return 'telus';
  if (u > 24.5 && v > 4) return 'block';
  return 'concrete';
}

/** A vertical strip along the world polyline pts (closed when loop) from y0 (a number, or a function of x, z) to y1, its
 *  faces outward (the outline counter-clockwise from above), with uvs in metres / tile. */
function strip(pts, y0, y1, { loop = true, out = 0, tile = 1 } = {}) {
  const pos = [], uv = [], n = pts.length, edges = loop ? n : n - 1;
  let along = 0;
  const lo = typeof y0 === 'function' ? y0 : () => y0;
  for (let i = 0; i < edges; i++) {
    const [ax, az] = pts[i], [bx, bz] = pts[(i + 1) % n], len = Math.hypot(bx - ax, bz - az);
    if (len < 1e-3) continue;
    const nx = -(bz - az) / len, nz = (bx - ax) / len, a = [ax + nx * out, az + nz * out], c = [bx + nx * out, bz + nz * out];
    const ya = lo(ax, az), yb = lo(bx, bz), u0 = along / tile, u1 = (along + len) / tile;
    pos.push(a[0], ya, a[1], c[0], yb, c[1], c[0], y1, c[1], a[0], ya, a[1], c[0], y1, c[1], a[0], y1, a[1]);
    uv.push(u0, ya / tile, u1, yb / tile, u1, y1 / tile, u0, ya / tile, u1, y1 / tile, u0, y1 / tile);
    along += len;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.computeVertexNormals();
  return g;
}

/** A flat face at y over the world ring, minus holes (world rings), facing up (or down). */
function flat(ring, y, holes = [], down = false) {
  const v2 = (r) => r.map(([x, z]) => new THREE.Vector2(x, down ? z : -z));
  const shape = new THREE.Shape(v2(ring));
  for (const h of holes) shape.holes.push(new THREE.Path(v2(h)));
  return new THREE.ShapeGeometry(shape).rotateX(down ? Math.PI / 2 : -Math.PI / 2).translate(0, y, 0);
}

const ccw = (pts) => {
  let a = 0;
  for (let i = 0; i < pts.length; i++) { const [x0, z0] = pts[i], [x1, z1] = pts[(i + 1) % pts.length]; a += x0 * z1 - x1 * z0; }
  return a < 0 ? pts : pts.slice().reverse();
};

export function addChan(P, { M, mats, merge, mesh, paint, canvasTex }) {
  const H = CHAN.h, y = (h) => P.door + h, foot = [];
  for (let i = 0; i < P.p.length; i += 2) foot.push([P.p[i], P.p[i + 1]]);
  const outline = ccw(foot), ground = (x, z) => heightAt(x, z) - 0.6, w = (pts) => ccw(pts.map(([u, v]) => plan(u, v)));
  const drum = w(oval(CHAN.drum, 120)), R = CHAN.rotunda, rot = w(circle(R.u, R.v, R.r, 48)), telus = w(telusRing(20));

  const zincTex = canvasTex(256, 256, (g, s) => {
    g.fillStyle = '#5e676d';
    g.fillRect(0, 0, s, s);
    for (const [cx, cy] of [[0, 0], [s, 0], [0, s], [s, s], [s / 2, s / 2]]) {
      const gr = g.createLinearGradient(cx - s / 2, cy - s / 2, cx + s / 2, cy + s / 2);
      gr.addColorStop(0, '#aab0b4');
      gr.addColorStop(0.5, '#8e989f');
      gr.addColorStop(1, '#78838a');
      g.fillStyle = gr;
      g.beginPath();
      g.moveTo(cx, cy - s / 2 + 4); g.lineTo(cx + s / 2 - 4, cy); g.lineTo(cx, cy + s / 2 - 4); g.lineTo(cx - s / 2 + 4, cy);
      g.fill();
    }
  });
  const gridTex = canvasTex(256, 256, (g, s) => {
    g.fillStyle = '#7c7e7a';
    g.fillRect(0, 0, s, s);
    g.fillStyle = '#6a6c69';
    for (let i = 0; i <= 4; i++) { g.fillRect(i * (s / 4) - 2, 0, 4, s); }
    g.fillStyle = '#4b4f55';
    g.fillRect(0, s - 26, s, 26);
    g.fillStyle = '#a7a9a0';
    g.fillRect(0, s - 30, s, 4);
  });
  const zinc = paint(new THREE.MeshStandardMaterial({ color: '#ffffff', map: zincTex, roughness: 0.42, metalness: 0.35 }));
  const grid = paint(new THREE.MeshStandardMaterial({ color: '#ffffff', map: gridTex, roughness: 0.85 }));
  const membrane = M('#6f6f70', { roughness: 0.95 }), steel = M('#3e4656', { roughness: 0.5, metalness: 0.4 });
  const sunshade = new THREE.MeshStandardMaterial({ color: '#badae5', roughness: 0.15, metalness: 0.1, transparent: true, opacity: 0.55, side: THREE.DoubleSide, depthWrite: false });
  const conc = merge(mats.concrete), dark = merge(steel);

  // The base: each outline edge in its face's finish, the lobby's glass under a steel fascia; its flat roof round the drums.
  for (let i = 0; i < outline.length; i++) {
    const a = outline[i], b = outline[(i + 1) % outline.length], [u, v] = toPlan((a[0] + b[0]) / 2, (a[1] + b[1]) / 2), face = faceOf(u, v);
    if (face === 'glass' || face === 'curtain') {
      const head = face === 'glass' ? 2.6 : 3.4;
      mesh(strip([a, b], ground, y(head), { loop: false }), mats.glass, null, { cast: false });
      dark.add(strip([a, b], y(head), y(H.low), { loop: false }));
      for (let k = 0; k * 1.5 < Math.hypot(b[0] - a[0], b[1] - a[1]); k++) {
        const f = (k * 1.5) / Math.hypot(b[0] - a[0], b[1] - a[1]), x = a[0] + (b[0] - a[0]) * f, z = a[1] + (b[1] - a[1]) * f;
        dark.add(new THREE.BoxGeometry(0.08, y(head) - ground(x, z), 0.08).translate(x, (y(head) + ground(x, z)) / 2, z));
      }
    } else if (face === 'telus' || face === 'block') mesh(strip([a, b], ground, y(H.low), { loop: false, tile: 2 }), grid);
    else conc.add(strip([a, b], ground, y(H.low), { loop: false }));
  }
  // The lobby's raked steel columns, 1.4 m outside the glass, every 4.5 m.
  for (let i = 0; i < outline.length; i++) {
    const a = outline[i], b = outline[(i + 1) % outline.length], len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (faceOf(...toPlan((a[0] + b[0]) / 2, (a[1] + b[1]) / 2)) !== 'glass') continue;
    const nx = -(b[1] - a[1]) / len, nz = (b[0] - a[0]) / len;
    for (let d = 2; d < len - 1; d += 4.5) {
      const x = a[0] + ((b[0] - a[0]) * d) / len + nx * 1.4, z = a[1] + ((b[1] - a[1]) * d) / len + nz * 1.4, g0 = heightAt(x, z), hh = y(H.low) - g0;
      dark.add(new THREE.CylinderGeometry(0.17, 0.17, hh, 10).translate(x, g0 + hh / 2, z));
      dark.add(new THREE.BoxGeometry(0.1, 0.1, 1.2).lookAt(new THREE.Vector3(nx, 0, nz)).translate(x - nx * 0.75, y(H.low) - 0.6, z - nz * 0.75));
    }
  }
  mesh(flat(outline, y(H.low), [drum, rot, telus]), membrane, null, { cast: false });
  conc.add(strip(outline, y(H.low), y(H.low) + 0.45, { out: 0.02 }));

  // The Rotunda: board-formed concrete over the base, ivy beside the entrance, a flat roof; the glass canopy over the
  // main doors with its stainless lettering on raked steel outriggers.
  conc.add(strip(rot, y(H.low), y(H.rotunda)));
  conc.add(strip(rot, y(H.rotunda) - 0.5, y(H.rotunda) + 0.1, { out: 0.15 }));
  mesh(flat(rot, y(H.rotunda) - 0.2), membrane, null, { cast: false });
  const ivy = merge(mats.hedge);
  for (const [q, dh, hh, ww] of [[-2.3, 0.5, 6.5, 2.6], [-2.0, 2.5, 5, 2.2], [2.5, 0.2, 5.5, 3], [2.8, 3.5, 3.5, 2], [1.9, 1, 4, 1.8], [-1.6, 4, 3.5, 2.4]]) {
    const ang = Math.atan2(...(() => { const [x0, z0] = plan(R.u + Math.cos(q), R.v + Math.sin(q)), [x2, z2] = plan(R.u + Math.cos(q + 0.01), R.v + Math.sin(q + 0.01)); return [z2 - z0, x2 - x0]; })());
    let rb = R.r;
    while (rb < R.r + 2 && inside(P.p, ...plan(R.u + Math.cos(q) * rb, R.v + Math.sin(q) * rb))) rb += 0.05;
    const y0 = y(H.low - 2.5 + dh), y1 = y0 + hh, cut = y(H.low);
    for (const [a, b, r] of [[y0, Math.min(y1, cut), rb + 0.15], [Math.max(y0, cut), y1, R.r + 0.12]]) {
      if (b - a < 0.1) continue;
      const [x, z] = plan(R.u + Math.cos(q) * r, R.v + Math.sin(q) * r);
      ivy.add(new THREE.BoxGeometry(ww, b - a, 0.25).rotateY(-ang).translate(x, (a + b) / 2, z));
    }
  }
  const mid = Math.atan2(-5.3, -8.5);
  const nrm = (q) => { const [x0, z0] = plan(R.u, R.v), [x1, z1] = plan(R.u + Math.cos(q), R.v + Math.sin(q)); return [x1 - x0, z1 - z0]; };
  {
    const [nx, nz] = nrm(mid), [ex, ez] = [-nz, nx], [cx, cz] = plan(R.u + Math.cos(mid) * (R.r + 0.4), R.v + Math.sin(mid) * (R.r + 0.4));
    const yc = y(H.l1 + 3.5), a = Math.atan2(-nz, nx), deep = 3, wide = 7;
    mesh(new THREE.BoxGeometry(deep, 0.06, wide).rotateY(a).translate(cx + nx * (deep / 2 + 0.3), yc, cz + nz * (deep / 2 + 0.3)), mats.glass, null, { cast: false });
    for (let k = -3; k <= 3; k++) {
      const ox = cx + ex * k, oz = cz + ez * k;
      dark.add(new THREE.BoxGeometry(deep + 0.6, 0.14, 0.12).rotateZ(-0.35).rotateY(a).translate(ox + nx * (deep / 2), yc + 0.35, oz + nz * (deep / 2)));
    }
    const sign = canvasTex(2048, 96, (g, w, h) => {
      g.clearRect(0, 0, w, h);
      g.font = '600 64px sans-serif';
      g.fillStyle = '#e4e6e8';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      if ('letterSpacing' in g) g.letterSpacing = '18px';
      g.fillText('CHAN CENTRE FOR THE PERFORMING ARTS', w / 2, h / 2);
    });
    const letters = new THREE.MeshStandardMaterial({ map: sign, transparent: true, alphaTest: 0.4, roughness: 0.3, metalness: 0.7, side: THREE.DoubleSide });
    mesh(new THREE.PlaneGeometry(wide, wide * (96 / 2048) * 1.2).rotateY(a + Math.PI / 2).translate(cx + nx * (deep + 0.3), yc + 0.25, cz + nz * (deep + 0.3)), letters, null, { cast: false });
  }

  // The Telus Studio Theatre's block: dark gridded cladding with shadow ledges, a thin dark coping.
  mesh(strip(telus, y(H.low), y(H.telus), { tile: 2 }), grid);
  dark.add(strip(telus, y(H.telus) - 0.3, y(H.telus) + 0.05, { out: 0.05 }));
  mesh(flat(telus, y(H.telus) - 0.1), membrane, null, { cast: false });

  // The concert hall drum: a concrete plinth on the roof, zinc lozenges to the crown, eight concrete pilasters; the crown
  // ring projects on corbels that carry the sunshade's glass ring.
  const crown = y(H.drum) - 1.9;
  conc.add(strip(drum, y(H.low), y(H.low) + 1.2, { out: 0.06 }));
  mesh(strip(drum, y(H.low) + 1.2, crown, { tile: 1.6 }), zinc);
  const big = w(oval(CHAN.drum, 120, 0.6));
  conc.add(strip(big, crown, y(H.drum)));
  conc.add(flat(big, crown, [drum], true));
  mesh(flat(big, y(H.drum)), membrane, null, { cast: false });
  mesh(flat(w(oval(CHAN.drum, 120, 1.6)), crown - 0.35, [w(oval(CHAN.drum, 120, 0.35))]), sunshade, null, { cast: false });
  const pts = oval(CHAN.drum, 48);
  pts.forEach(([u, v], i) => {
    const [x, z] = plan(u, v), [x2, z2] = plan(...pts[(i + 1) % pts.length]), a = Math.atan2(-(z2 - z), x2 - x);
    conc.add(new THREE.BoxGeometry(0.35, 0.9, 0.9).rotateY(a).translate(...(() => { const l = Math.hypot(x2 - x, z2 - z), nx = (z2 - z) / l, nz = -(x2 - x) / l; return [x + nx * 0.45, crown - 0.45, z + nz * 0.45]; })()));
    if (i % 6 === 3) {
      const l = Math.hypot(x2 - x, z2 - z), nx = (z2 - z) / l, nz = -(x2 - x) / l;
      conc.add(new THREE.BoxGeometry(1.0, crown - y(H.low) - 1.2, 0.5).rotateY(a).translate(x + nx * 0.2, (crown + y(H.low) + 1.2) / 2, z + nz * 0.2));
    }
  });
}
