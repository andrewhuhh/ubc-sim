const LEAF = 6;

const STEP = 4096;

function centroids(pos, idx, cen, from, to) {
  for (let i = from; i < to; i++) {
    idx[i] = i;
    const o = i * 9;
    cen[i * 3] = (pos[o] + pos[o + 3] + pos[o + 6]) / 3;
    cen[i * 3 + 1] = (pos[o + 1] + pos[o + 4] + pos[o + 7]) / 3;
    cen[i * 3 + 2] = (pos[o + 2] + pos[o + 5] + pos[o + 8]) / 3;
  }
}

export class TriBVH {
  constructor(pos, tags = null) {
    for (const run = TriBVH.build(pos, tags, this); !run.next().done;);
  }

  /** Builds the same tree as the constructor in steps: a generator that yields after about STEP triangles of work and returns the tree. */
  static *build(pos, tags = null, bvh = Object.create(TriBVH.prototype)) {
    const n = Math.floor(pos.length / 9);
    bvh.pos = pos;
    bvh.tags = tags;
    const idx = new Uint32Array(n), cen = new Float32Array(n * 3);
    for (let i = 0; i < n; i += STEP) {
      centroids(pos, idx, cen, i, Math.min(n, i + STEP));
      if (i + STEP < n) yield;
    }
    const cap = 2 * n + 2;
    bvh.box = new Float32Array(cap * 6);
    bvh.node = new Uint32Array(cap * 2);
    bvh.idx = idx;
    bvh.count = 0;
    const todo = [[0, n, -1]];
    let work = 0;
    while (todo.length) {
      const [start, end, parent] = todo.pop();
      const id = bvh.count;
      if (parent >= 0) bvh.node[parent * 2 + 1] = id;
      const mid = bvh.split(start, end, cen);
      work += end - start;
      if (mid >= 0) todo.push([mid, end, id], [start, mid, -1]);
      if (work >= STEP) {
        work = 0;
        yield;
      }
    }
    bvh.box = bvh.box.slice(0, bvh.count * 6);
    bvh.node = bvh.node.slice(0, bvh.count * 2);
    bvh.stack = new Uint32Array(256);
    bvh.hit = { tri: -1, tag: 0, nx: 0, ny: 0, nz: 0 };
    return bvh;
  }

  /** Adds the node for [start, end): a leaf (returns -1) or an inner node whose children are [start, mid) and [mid, end) (returns mid). */
  split(start, end, cen) {
    const id = this.count++, { pos, idx, box, node } = this;
    let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
    let cx0 = Infinity, cy0 = Infinity, cz0 = Infinity, cx1 = -Infinity, cy1 = -Infinity, cz1 = -Infinity;
    for (let i = start; i < end; i++) {
      const t = idx[i], o = t * 9;
      for (let k = 0; k < 9; k += 3) {
        const x = pos[o + k], y = pos[o + k + 1], z = pos[o + k + 2];
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
        if (z < z0) z0 = z;
        if (z > z1) z1 = z;
      }
      const cx = cen[t * 3], cy = cen[t * 3 + 1], cz = cen[t * 3 + 2];
      if (cx < cx0) cx0 = cx;
      if (cx > cx1) cx1 = cx;
      if (cy < cy0) cy0 = cy;
      if (cy > cy1) cy1 = cy;
      if (cz < cz0) cz0 = cz;
      if (cz > cz1) cz1 = cz;
    }
    box.set([x0, y0, z0, x1, y1, z1], id * 6);
    const ex = cx1 - cx0, ey = cy1 - cy0, ez = cz1 - cz0;
    if (end - start <= LEAF || Math.max(ex, ey, ez) < 1e-4) {
      node[id * 2] = start;
      node[id * 2 + 1] = 0x80000000 | (end - start);
      return -1;
    }
    const axis = ex >= ey && ex >= ez ? 0 : ey >= ez ? 1 : 2;
    const mid = axis === 0 ? (cx0 + cx1) / 2 : axis === 1 ? (cy0 + cy1) / 2 : (cz0 + cz1) / 2;
    let i = start, j = end - 1;
    while (i <= j) {
      if (cen[idx[i] * 3 + axis] < mid) i++;
      else {
        const t = idx[i];
        idx[i] = idx[j];
        idx[j] = t;
        j--;
      }
    }
    if (i === start || i === end) i = (start + end) >> 1;
    return i;
  }

  ray(ax, ay, az, dx, dy, dz, best = 1, skip = null) {
    const { box, node, idx, pos, tags, stack, hit } = this;
    const ix = 1 / dx, iy = 1 / dy, iz = 1 / dz;
    hit.tri = -1;
    let sp = 0;
    stack[sp++] = 0;
    while (sp) {
      const id = stack[--sp], b = id * 6;
      let t0 = ((ix >= 0 ? box[b] : box[b + 3]) - ax) * ix, t1 = ((ix >= 0 ? box[b + 3] : box[b]) - ax) * ix;
      const ty0 = ((iy >= 0 ? box[b + 1] : box[b + 4]) - ay) * iy, ty1 = ((iy >= 0 ? box[b + 4] : box[b + 1]) - ay) * iy;
      if (ty0 > t0) t0 = ty0;
      if (ty1 < t1) t1 = ty1;
      const tz0 = ((iz >= 0 ? box[b + 2] : box[b + 5]) - az) * iz, tz1 = ((iz >= 0 ? box[b + 5] : box[b + 2]) - az) * iz;
      if (tz0 > t0) t0 = tz0;
      if (tz1 < t1) t1 = tz1;
      if (!(t0 <= t1) || t1 < 0 || t0 > best) continue;
      const info = node[id * 2 + 1];
      if (!(info & 0x80000000)) {
        stack[sp++] = info;
        stack[sp++] = id + 1;
        continue;
      }
      for (let k = node[id * 2], e = k + (info & 0x7fffffff); k < e; k++) {
        const t = idx[k];
        if (skip && skip(tags[t])) continue;
        const o = t * 9;
        const e1x = pos[o + 3] - pos[o], e1y = pos[o + 4] - pos[o + 1], e1z = pos[o + 5] - pos[o + 2];
        const e2x = pos[o + 6] - pos[o], e2y = pos[o + 7] - pos[o + 1], e2z = pos[o + 8] - pos[o + 2];
        const px = dy * e2z - dz * e2y, py = dz * e2x - dx * e2z, pz = dx * e2y - dy * e2x;
        const det = e1x * px + e1y * py + e1z * pz;
        if (Math.abs(det) < 1e-12) continue;
        const inv = 1 / det, sx = ax - pos[o], sy = ay - pos[o + 1], sz = az - pos[o + 2];
        const u = (sx * px + sy * py + sz * pz) * inv;
        if (u < 0 || u > 1) continue;
        const qx = sy * e1z - sz * e1y, qy = sz * e1x - sx * e1z, qz = sx * e1y - sy * e1x;
        const v = (dx * qx + dy * qy + dz * qz) * inv;
        if (v < 0 || u + v > 1) continue;
        const tt = (e2x * qx + e2y * qy + e2z * qz) * inv;
        if (tt < 0 || tt >= best) continue;
        best = tt;
        const nx = e1y * e2z - e1z * e2y, ny = e1z * e2x - e1x * e2z, nz = e1x * e2y - e1y * e2x;
        const l = Math.hypot(nx, ny, nz) || 1, s = nx * dx + ny * dy + nz * dz > 0 ? -1 / l : 1 / l;
        hit.tri = t;
        hit.tag = tags ? tags[t] : 0;
        hit.nx = nx * s;
        hit.ny = ny * s;
        hit.nz = nz * s;
      }
    }
    return best;
  }
}
