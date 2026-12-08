import * as THREE from 'three';
import { QUALITY } from '../core/quality.js';
import { fetchRelease } from '../core/loading.js';
import { decodeTerrain, rtinErrors, splitPath, unpackSplit } from './rtin.js';
import { applyGrade, GRADE } from './mainmallgrade.js';

export const WATER_LEVEL = -1.1;
export const GROUND = 0.12;
export const PLINTH = 1.5;

const MAX_ERROR = QUALITY.terrainError;
const SKIRT = 4;
const BUCKET = 16;
/** Terrain triangles a drape clipping step looks at between yields. */
const DRAPE_STEP = 64;
const DRY = WATER_LEVEL - 0.6;

let levels = [];

async function loadSplit(url, raw) {
  try {
    const res = await fetchRelease(splitPath(url, MAX_ERROR), true);
    if (!res.ok) return null;
    let buf = await res.arrayBuffer();
    if (new Uint8Array(buf, 0, 1)[0] === 0x1f) buf = await new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
    const { head, bits } = unpackSplit(buf);
    const sha = [...new Uint8Array(await crypto.subtle.digest('SHA-1', await raw))].map((b) => b.toString(16).padStart(2, '0')).join('');
    return head.src === sha && head.err === MAX_ERROR && (head.grade || '') === GRADE ? bits : null;
  } catch {
    return null;
  }
}

export async function loadTerrain(url = 'data/terrain.bin') {
  const raw = fetchRelease(url).then((res) => res.arrayBuffer()), split = loadSplit(url, raw);
  let buf = await raw;
  const magic = new Uint8Array(buf, 0, 2);
  if (magic[0] === 0x1f && magic[1] === 0x8b) buf = await new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  const info = decodeTerrain(buf, WATER_LEVEL);
  levels = info.levels;
  applyGrade(levels[0]);
  const bits = await split;
  if (bits && bits.length === (levels[0].n * levels[0].n + 7) >> 3) levels[0].split = bits;
  return info.head;
}

function sample(lv, x, z) {
  const fx = (x - lv.x0) / lv.step, fz = (z - lv.z0) / lv.step;
  const i = Math.min(lv.n - 2, Math.floor(fx)), j = Math.min(lv.n - 2, Math.floor(fz));
  const tx = fx - i, tz = fz - j, k = j * lv.n + i;
  if (!lv.s) {
    const h = lv.h;
    return (h[k] * (1 - tx) + h[k + 1] * tx) * (1 - tz) + (h[k + lv.n] * (1 - tx) + h[k + lv.n + 1] * tx) * tz;
  }
  const s = lv.s, a = s[k], b = s[k + 1], c = s[k + lv.n], d = s[k + lv.n + 1];
  if (lv.d && lv.d[j * (lv.n - 1) + i] === 2) return tx + tz <= 1 ? a + (b - a) * tx + (c - a) * tz : d + (c - d) * (1 - tx) + (b - d) * (1 - tz);
  return tx >= tz ? a + (b - a) * tx + (d - b) * tz : a + (c - a) * tz + (d - c) * tx;
}

export function terrainExtent() {
  const outer = levels[levels.length - 1];
  return outer ? [outer.x0, outer.z0, outer.x1, outer.z1] : null;
}

export function detailExtent() {
  const inner = levels[0];
  return inner ? [inner.x0, inner.z0, inner.x1, inner.z1] : [0, 0, 0, 0];
}

export function heightAt(x, z) {
  for (const lv of levels) {
    if (x >= lv.x0 && x <= lv.x1 && z >= lv.z0 && z <= lv.z1) return sample(lv, x, z);
  }
  return levels.length ? WATER_LEVEL - 9 : 0;
}

export function normalAt(x, z, out = new THREE.Vector3()) {
  const d = 1.9;
  return out.set(heightAt(x - d, z) - heightAt(x + d, z), 2 * d, heightAt(x, z - d) - heightAt(x, z + d)).normalize();
}

export function slopeAt(x, z, out = new THREE.Vector3()) {
  const d = 0.25;
  return out.set(heightAt(x - d, z) - heightAt(x + d, z), 2 * d, heightAt(x, z - d) - heightAt(x, z + d)).normalize();
}

function insideRing(r, x, z) {
  let s = false;
  for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) {
    if ((r[i + 1] > z) !== (r[j + 1] > z) && x < ((r[j] - r[i]) * (z - r[i + 1])) / (r[j + 1] - r[i + 1]) + r[i]) s = !s;
  }
  return s;
}

export function baseOf(b) {
  if (b.y != null) return b.y;
  let lo = Infinity, minx = Infinity, minz = Infinity, maxx = -Infinity, maxz = -Infinity;
  for (let i = 0; i < b.p.length; i += 2) {
    lo = Math.min(lo, heightAt(b.p[i], b.p[i + 1]));
    minx = Math.min(minx, b.p[i]); maxx = Math.max(maxx, b.p[i]);
    minz = Math.min(minz, b.p[i + 1]); maxz = Math.max(maxz, b.p[i + 1]);
  }
  const s = levels[0] ? levels[0].step : 4;
  for (let x = Math.ceil(minx / s) * s; x < maxx; x += s) {
    for (let z = Math.ceil(minz / s) * s; z < maxz; z += s) {
      if (insideRing(b.p, x, z)) lo = Math.min(lo, heightAt(x, z));
    }
  }
  b.y = Number.isFinite(lo) ? lo : heightAt(minx, minz);
  return b.y;
}

export function buildTerrain(colorAt) {
  const [inner, outer] = levels;
  const pos = [], nor = [], col = [], index = [];
  const color = new THREE.Color(), n = new THREE.Vector3();
  const vertex = (x, y, z, nx, ny, nz) => {
    pos.push(x, y, z);
    nor.push(nx, ny, nz);
    colorAt(x, z, y, ny, color);
    col.push(color.r, color.g, color.b);
    return pos.length / 3 - 1;
  };
  const gridVertex = (lv, ids, i, j) => {
    const k = j * lv.n + i;
    if (ids[k] < 0) {
      const x = lv.x0 + i * lv.step, z = lv.z0 + j * lv.step;
      normalAt(x, z, n);
      ids[k] = vertex(x, lv.h[k], z, n.x, n.y, n.z);
    }
    return ids[k];
  };
  const skirt = (a, b) => {
    const ax = pos[a * 3], az = pos[a * 3 + 2], bx = pos[b * 3], bz = pos[b * 3 + 2];
    const a2 = vertex(ax, pos[a * 3 + 1] - SKIRT, az, nor[a * 3], nor[a * 3 + 1], nor[a * 3 + 2]);
    const b2 = vertex(bx, pos[b * 3 + 1] - SKIRT, bz, nor[b * 3], nor[b * 3 + 1], nor[b * 3 + 2]);
    index.push(a, a2, b2, a, b2, b);
    index.push(a, b2, a2, a, b, b2);
  };

  const g = inner.n, t = g - 1, h = inner.h;
  const bits = inner.split, errors = bits ? null : rtinErrors(inner);
  const splits = bits ? (k) => (bits[k >> 3] >> (k & 7)) & 1 : (k) => errors[k] > MAX_ERROR;
  const ids = new Int32Array(g * g).fill(-1);
  const tris = [];
  const emit = (ax, ay, bx, by, cx, cy) => {
    if (h[ay * g + ax] < DRY && h[by * g + bx] < DRY && h[cy * g + cx] < DRY) return;
    if ((by - ay) * (cx - ax) - (bx - ax) * (cy - ay) < 0) [bx, by, cx, cy] = [cx, cy, bx, by];
    const a = gridVertex(inner, ids, ax, ay), b = gridVertex(inner, ids, bx, by), c = gridVertex(inner, ids, cx, cy);
    index.push(a, b, c);
    tris.push(a, b, c);
    for (const [p, q, pi, pj, qi, qj] of [[a, b, ax, ay, bx, by], [b, c, bx, by, cx, cy], [c, a, cx, cy, ax, ay]]) {
      if ((pi === qi && (pi === 0 || pi === t)) || (pj === qj && (pj === 0 || pj === t))) skirt(p, q);
    }
  };
  const surface = Float32Array.from(h), diag = new Uint8Array(t * t);
  const fit = (ax, ay, bx, by, cx, cy) => {
    const ha = h[ay * g + ax], ex = bx - ax, ey = by - ay, fx = cx - ax, fy = cy - ay, det = ex * fy - ey * fx;
    const db = (h[by * g + bx] - ha) / det, dc = (h[cy * g + cx] - ha) / det;
    for (let y = Math.min(ay, by, cy); y <= Math.max(ay, by, cy); y++) {
      for (let x = Math.min(ax, bx, cx); x <= Math.max(ax, bx, cx); x++) {
        const px = x - ax, py = y - ay, u = (px * fy - py * fx) / det, v = (ex * py - ey * px) / det;
        if (u >= -1e-9 && v >= -1e-9 && u + v <= 1 + 1e-9) surface[y * g + x] = ha + (px * fy - py * fx) * db + (ex * py - ey * px) * dc;
      }
    }
    for (const [px, py, qx, qy] of [[ax, ay, bx, by], [bx, by, cx, cy], [cx, cy, ax, ay]]) {
      const sx = Math.sign(qx - px), sy = Math.sign(qy - py);
      if (!sx || !sy) continue;
      for (let x = px, y = py; x !== qx; x += sx, y += sy) diag[Math.min(y, y + sy) * t + Math.min(x, x + sx)] = sx === sy ? 1 : 2;
    }
  };
  const split = (ax, ay, bx, by, cx, cy) => {
    const mx = (ax + bx) >> 1, my = (ay + by) >> 1;
    if (Math.abs(ax - cx) + Math.abs(ay - cy) > 1 && splits(my * g + mx)) {
      split(cx, cy, ax, ay, mx, my);
      split(bx, by, cx, cy, mx, my);
    } else {
      fit(ax, ay, bx, by, cx, cy);
      emit(ax, ay, bx, by, cx, cy);
    }
  };
  split(0, 0, t, t, t, 0);
  split(t, t, 0, 0, 0, t);

  const og = outer.n, oids = new Int32Array(og * og).fill(-1);
  const i0 = Math.round((inner.x0 - outer.x0) / outer.step), i1 = Math.round((inner.x1 - outer.x0) / outer.step);
  const j0 = Math.round((inner.z0 - outer.z0) / outer.step), j1 = Math.round((inner.z1 - outer.z0) / outer.step);
  for (let j = 0; j < og - 1; j++) {
    for (let i = 0; i < og - 1; i++) {
      if (i >= i0 && i < i1 && j >= j0 && j < j1) continue;
      const k = j * og + i;
      if (outer.h[k] < DRY && outer.h[k + 1] < DRY && outer.h[k + og] < DRY && outer.h[k + og + 1] < DRY) continue;
      const a = gridVertex(outer, oids, i, j), b = gridVertex(outer, oids, i + 1, j), c = gridVertex(outer, oids, i + 1, j + 1), d = gridVertex(outer, oids, i, j + 1);
      index.push(a, c, b, a, d, c);
      if (i === 0) skirt(d, a);
      if (j === 0) skirt(a, b);
      if (i === og - 2) skirt(b, c);
      if (j === og - 2) skirt(c, d);
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geometry.setIndex(index);
  geometry.computeBoundingSphere();
  inner.s = surface;
  inner.d = diag;
  outer.s = outer.h;

  const cells = Math.ceil((inner.x1 - inner.x0) / BUCKET);
  const counts = new Uint32Array(cells * cells + 1);
  const bucketRange = (k, fn) => {
    let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
    for (let v = 0; v < 3; v++) {
      const p = tris[k + v] * 3;
      x0 = Math.min(x0, pos[p]); x1 = Math.max(x1, pos[p]);
      z0 = Math.min(z0, pos[p + 2]); z1 = Math.max(z1, pos[p + 2]);
    }
    const ci0 = Math.max(0, Math.floor((x0 - inner.x0) / BUCKET)), ci1 = Math.min(cells - 1, Math.floor((x1 - inner.x0) / BUCKET));
    const cj0 = Math.max(0, Math.floor((z0 - inner.z0) / BUCKET)), cj1 = Math.min(cells - 1, Math.floor((z1 - inner.z0) / BUCKET));
    for (let cj = cj0; cj <= cj1; cj++) for (let ci = ci0; ci <= ci1; ci++) fn(cj * cells + ci);
  };
  for (let k = 0; k < tris.length; k += 3) bucketRange(k, (c) => { counts[c + 1]++; });
  for (let c = 0; c < cells * cells; c++) counts[c + 1] += counts[c];
  const fill = counts.slice(0, cells * cells);
  const bucket = new Uint32Array(counts[cells * cells]);
  for (let k = 0; k < tris.length; k += 3) bucketRange(k, (c) => { bucket[fill[c]++] = k; });

  const side = (ax, az, bx, bz, px, pz) => (bz - az) * (px - ax) - (bx - ax) * (pz - az);
  const clip = (poly, ax, az, bx, bz) => {
    const out = [];
    for (let i = 0; i < poly.length; i++) {
      const p = poly[i], q = poly[(i + 1) % poly.length];
      const sp = side(ax, az, bx, bz, p[0], p[1]), sq = side(ax, az, bx, bz, q[0], q[1]);
      if (sp >= 0) out.push(p);
      if ((sp >= 0) !== (sq >= 0)) {
        const f = sp / (sp - sq);
        out.push([p[0] + (q[0] - p[0]) * f, p[1] + (q[1] - p[1]) * f]);
      }
    }
    return out;
  };

  const convex = (pts) => {
    let sign = 0;
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i], b = pts[(i + 1) % pts.length], c = pts[(i + 2) % pts.length];
      const s = side(a[0], a[2], b[0], b[2], c[0], c[2]);
      if (Math.abs(s) < 1e-9) continue;
      if (sign && Math.sign(s) !== sign) return false;
      sign = Math.sign(s);
    }
    return true;
  };

  // win, [x0, z0, size]: skips the pieces wholly outside that square, which a Builder.clip to it would drop. later, an
  // array: each piece's clipping is pushed to it as a step function (run in order, each a generator yielding every
  // DRAPE_STEP terrain triangles, target holding whole triangles at each yield) instead of being done now.
  const drape = (target, win = null, later = null) => ({
    poly(pts, normal, col) {
      if (pts.length === 3 || convex(pts)) return this.clip(pts, col);
      for (let i = 1; i < pts.length - 1; i++) this.clip([pts[0], pts[i], pts[i + 1]], col);
    },
    tri(a, b, c, normal, col) {
      this.clip([a, b, c], col);
    },
    clip(pts, col) {
      if (later) later.push(() => this.clipping(pts, col));
      else for (const it = this.clipping(pts, col); !it.next().done; );
    },
    *clipping(pts, col) {
      const off = pts[0][1];
      let area = 0;
      for (let i = 0; i < pts.length; i++) area += side(0, 0, pts[i][0], pts[i][2], pts[(i + 1) % pts.length][0], pts[(i + 1) % pts.length][2]);
      const subject = pts.map((p) => [p[0], p[2]]);
      if (area < 0) subject.reverse();
      const xs = subject.map((p) => p[0]), zs = subject.map((p) => p[1]);
      const x0 = Math.min(...xs), x1 = Math.max(...xs), z0 = Math.min(...zs), z1 = Math.max(...zs);
      if (win && (x1 < win[0] || x0 >= win[0] + win[2] || z1 < win[1] || z0 >= win[1] + win[2])) return;
      const ci0 = Math.max(0, Math.floor((x0 - inner.x0) / BUCKET)), ci1 = Math.min(cells - 1, Math.floor((x1 - inner.x0) / BUCKET));
      const cj0 = Math.max(0, Math.floor((z0 - inner.z0) / BUCKET)), cj1 = Math.min(cells - 1, Math.floor((z1 - inner.z0) / BUCKET));
      let work = 0;
      for (let cj = cj0; cj <= cj1; cj++) {
        for (let ci = ci0; ci <= ci1; ci++) {
          const cell = cj * cells + ci;
          for (let s = counts[cell]; s < counts[cell + 1]; s++) {
            if (++work > DRAPE_STEP) {
              work = 0;
              yield;
            }
            const k = bucket[s];
            let A = tris[k] * 3, B = tris[k + 1] * 3, C = tris[k + 2] * 3;
            const tx0 = Math.min(pos[A], pos[B], pos[C]), tz0 = Math.min(pos[A + 2], pos[B + 2], pos[C + 2]);
            // A triangle in several of these cells is clipped in the first one the loop reaches.
            if (ci !== Math.max(ci0, Math.floor((tx0 - inner.x0) / BUCKET)) || cj !== Math.max(cj0, Math.floor((tz0 - inner.z0) / BUCKET))) continue;
            if (Math.max(pos[A], pos[B], pos[C]) < x0 || tx0 > x1) continue;
            if (Math.max(pos[A + 2], pos[B + 2], pos[C + 2]) < z0 || tz0 > z1) continue;
            if (side(pos[A], pos[A + 2], pos[B], pos[B + 2], pos[C], pos[C + 2]) < 0) [B, C] = [C, B];
            let poly = subject;
            for (const [P, Q] of [[A, B], [B, C], [C, A]]) {
              poly = clip(poly, pos[P], pos[P + 2], pos[Q], pos[Q + 2]);
              if (poly.length < 3) break;
            }
            if (poly.length < 3) continue;
            const ex = pos[B] - pos[A], ey = pos[B + 1] - pos[A + 1], ez = pos[B + 2] - pos[A + 2];
            const fx = pos[C] - pos[A], fy = pos[C + 1] - pos[A + 1], fz = pos[C + 2] - pos[A + 2];
            const det = ex * fz - ez * fx;
            if (Math.abs(det) < 1e-9) continue;
            const yAt = (x, z) => {
              const dx = x - pos[A], dz = z - pos[A + 2];
              return pos[A + 1] + ((dx * fz - dz * fx) * ey + (ex * dz - ez * dx) * fy) / det + off;
            };
            const vs = poly.map(([x, z]) => {
              normalAt(x, z, n);
              return [x, yAt(x, z), z, n.x, n.y, n.z];
            });
            for (let v = 1; v < vs.length - 1; v++) {
              for (const p of [vs[0], vs[v], vs[v + 1]]) {
                target.p.push(p[0], p[1], p[2]);
                target.n.push(p[3], p[4], p[5]);
                target.c.push(col.r, col.g, col.b);
              }
            }
          }
        }
      }
    },
  });

  return { geometry, drape };
}
