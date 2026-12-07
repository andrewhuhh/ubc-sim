import * as THREE from 'three';

// One near-building mesh's vertex pool (buildings.js): a geometry allocated once at its full capacity, so streaming
// never creates a buffer after boot. A cell's part may be scattered over several free extents (the geometry is
// unindexed and every extent holds whole triangles), so freed space is always reusable. Parts are written a slice at
// a time (`write`) and stay hidden (left out of the draw groups) until `show`; freed space stays hidden until `zero`
// has collapsed its triangles, so both can trail over several frames under an upload budget.

function clearRanges() {
  this.clearUpdateRanges();
}

export class NearPool {
  constructor(key, mesh, spec, cap) {
    this.key = key;
    this.mesh = mesh;
    this.spec = spec;
    this.bpv = Object.values(spec).reduce((s, n) => s + n, 0) * 4;
    this.slots = new Map();
    this.make(Math.ceil(cap / 3) * 3);
  }

  make(cap, from = null) {
    const g = new THREE.BufferGeometry();
    for (const [name, size] of Object.entries(this.spec)) {
      const arr = new Float32Array(cap * size);
      if (from) arr.set(from.attributes[name].array);
      const a = new THREE.BufferAttribute(arr, size).setUsage(THREE.DynamicDrawUsage);
      a.onUploadCallback = clearRanges;
      g.setAttribute(name, a);
    }
    if (from) {
      from.dispose();
      this.free.push([this.cap, cap - this.cap, false]);
      this.merge();
    } else this.free = [[0, cap, false]];
    this.cap = cap;
    this.mesh.geometry = g;
    this.dirty = true;
  }

  /** Last resort when a part can't fit even after the caller freed everything it could: a bigger geometry, uploaded whole. */
  grow(need) {
    const cap = Math.ceil(((this.cap + need) * 1.25) / 3) * 3;
    console.warn('[buildings] near pool ' + this.key + ' grows from ' + this.cap + ' to ' + cap + ' vertices; raise NEAR_CAP (node tools/near-cells-check.mjs --write)');
    this.make(cap, this.mesh.geometry);
  }

  room() {
    let n = 0;
    for (const f of this.free) n += f[1];
    return n;
  }

  /** Reserves space for a cell's part (hidden until shown); false if the pool hasn't that much free. */
  alloc(k, part) {
    const count = part.position.length / 3;
    if (count > this.room()) return false;
    const ext = [];
    let need = count;
    while (need > 0) {
      const f = this.free[0], take = Math.min(need, f[1]);
      ext.push([f[0], take]);
      if (take === f[1]) this.free.shift();
      else {
        f[0] += take;
        f[1] -= take;
      }
      need -= take;
    }
    this.slots.set(k, { ext, part, count, done: 0, live: false });
    this.dirty = true;
    return true;
  }

  pending(k) {
    const s = this.slots.get(k);
    return !!s && s.done < s.count;
  }

  /** Copies up to `max` more vertices of a reserved part into the buffers and returns how many it wrote. */
  write(k, max) {
    const s = this.slots.get(k), attrs = this.mesh.geometry.attributes;
    let left = Math.min(max, s.count - s.done), wrote = 0;
    for (let i = 0, base = 0; i < s.ext.length && left > 0; base += s.ext[i][1], i++) {
      const [start, count] = s.ext[i];
      if (s.done >= base + count) continue;
      const off = s.done - base, n = Math.min(count - off, left);
      for (const [name, size] of Object.entries(this.spec)) {
        const a = attrs[name];
        a.array.set(s.part[name].subarray(s.done * size, (s.done + n) * size), (start + off) * size);
        a.addUpdateRange((start + off) * size, n * size);
        a.needsUpdate = true;
      }
      s.done += n;
      left -= n;
      wrote += n;
    }
    if (s.done === s.count) s.part = null;
    return wrote;
  }

  show(k) {
    const s = this.slots.get(k);
    if (s && !s.live) {
      s.live = true;
      this.dirty = true;
    }
  }

  /** Frees a cell's space; it stays hidden until `zero` reaches it, or until another part overwrites it. */
  release(k) {
    const s = this.slots.get(k);
    if (!s) return;
    this.slots.delete(k);
    for (const [start, count] of s.ext) this.free.push([start, count, true]);
    this.merge();
    this.dirty = true;
  }

  merge() {
    this.free.sort((a, b) => a[0] - b[0]);
    const out = [];
    for (const f of this.free) {
      const last = out[out.length - 1];
      if (last && last[0] + last[1] === f[0] && last[2] === f[2]) last[1] += f[1];
      else out.push(f);
    }
    this.free = out;
  }

  hasDirty() {
    return this.free.some((f) => f[2]);
  }

  /** Collapses up to `max` vertices of freed space to the origin (degenerate triangles) and returns how many. */
  zero(max) {
    const pos = this.mesh.geometry.attributes.position;
    let done = 0;
    for (const f of this.free) {
      if (!f[2]) continue;
      const n = Math.min(f[1], Math.floor((max - done) / 3) * 3);
      if (n <= 0) break;
      pos.array.fill(0, f[0] * 3, (f[0] + n) * 3);
      pos.addUpdateRange(f[0] * 3, n * 3);
      pos.needsUpdate = true;
      if (n < f[1]) {
        this.free.push([f[0] + n, f[1] - n, true]);
        f[1] = n;
      }
      f[2] = false;
      done += n;
    }
    if (done) {
      this.merge();
      this.dirty = true;
    }
    return done;
  }

  /** Draws every shown part and the zeroed free space between them, leaving out hidden parts and unzeroed free space. */
  refresh() {
    if (!this.dirty) return;
    this.dirty = false;
    const hide = this.free.filter((f) => f[2]).map(([s, c]) => [s, c]);
    let end = 0;
    for (const s of this.slots.values()) {
      for (const [start, count] of s.ext) {
        if (s.live) end = Math.max(end, start + count);
        else hide.push([start, count]);
      }
    }
    hide.sort((a, b) => a[0] - b[0]);
    const g = this.mesh.geometry;
    g.clearGroups();
    let at = 0;
    for (const [s, c] of hide) {
      if (s >= end) break;
      if (s > at) g.addGroup(at, s - at, 0);
      at = Math.max(at, s + c);
    }
    if (end > at) g.addGroup(at, end - at, 0);
    if (!g.groups.length) g.addGroup(0, 0, 0);
  }
}
