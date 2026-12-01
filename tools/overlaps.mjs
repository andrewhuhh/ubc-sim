const EPS = 0.12;

function ring(p) {
  let a = 0;
  for (let i = 0, n = p.length / 2; i < n; i++) {
    const j = (i + 1) % n;
    a += p[i * 2] * p[j * 2 + 1] - p[j * 2] * p[i * 2 + 1];
  }
  const pts = [];
  for (let i = 0; i < p.length; i += 2) pts.push([p[i], p[i + 1]]);
  return a < 0 ? pts.reverse() : pts;
}

function inside(pts, x, z) {
  let c = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, zi] = pts[i], [xj, zj] = pts[j];
    if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) c = !c;
  }
  return c;
}

function covered(a, b) {
  const s = Math.max(0.5, Math.sqrt((a.maxx - a.minx) * (a.maxz - a.minz)) / 24);
  let n = 0, k = 0;
  for (let x = a.minx + s / 2; x < a.maxx; x += s) {
    for (let z = a.minz + s / 2; z < a.maxz; z += s) {
      if (!inside(a.pts, x, z)) continue;
      n++;
      if (inside(b.pts, x, z)) k++;
    }
  }
  return n ? k / n : 0;
}

function shared(a, b) {
  let len = 0;
  for (let i = 0; i < a.pts.length; i++) {
    const [ax, az] = a.pts[i], [bx, bz] = a.pts[(i + 1) % a.pts.length];
    const L = Math.hypot(bx - ax, bz - az);
    if (L < 0.3) continue;
    const ux = (bx - ax) / L, uz = (bz - az) / L;
    for (let j = 0; j < b.pts.length; j++) {
      const [cx, cz] = b.pts[j], [dx, dz] = b.pts[(j + 1) % b.pts.length];
      const M = Math.hypot(dx - cx, dz - cz);
      if (M < 0.3 || ((dx - cx) * ux + (dz - cz) * uz) / M < 0.999) continue;
      if (Math.abs((cx - ax) * uz - (cz - az) * ux) > EPS || Math.abs((dx - ax) * uz - (dz - az) * ux) > EPS) continue;
      const t0 = Math.max(0, (cx - ax) * ux + (cz - az) * uz), t1 = Math.min(L, (dx - ax) * ux + (dz - az) * uz);
      if (t1 - t0 > 0.3) len += t1 - t0;
    }
  }
  return len;
}

export function findOverlaps(buildings, base = (b) => b.y ?? 0) {
  const recs = buildings.map((b, i) => {
    const pts = ring(b.p), y = base(b);
    let minx = Infinity, minz = Infinity, maxx = -Infinity, maxz = -Infinity;
    for (const [x, z] of pts) { minx = Math.min(minx, x); maxx = Math.max(maxx, x); minz = Math.min(minz, z); maxz = Math.max(maxz, z); }
    return { i, b, pts, minx, minz, maxx, maxz, bot: y + (b.m || 0), top: y + b.H };
  });
  const out = [];
  for (const a of recs) {
    for (const b of recs) {
      if (b.i <= a.i || b.minx > a.maxx + EPS || b.maxx < a.minx - EPS || b.minz > a.maxz + EPS || b.maxz < a.minz - EPS) continue;
      const vert = Math.min(a.top, b.top) - Math.max(a.bot, b.bot);
      if (vert <= 0.05) continue;
      const ca = covered(a, b), cb = covered(b, a), wall = shared(a, b);
      const roof = Math.abs(a.top - b.top) < 0.15 && (ca > 0.02 || cb > 0.02);
      const floor = Math.abs(a.bot - b.bot) < 0.15 && Math.max(a.b.m || 0, b.b.m || 0) > 0.5 && (ca > 0.02 || cb > 0.02);
      if (wall < 0.5 && !roof && !floor) continue;
      out.push({ a: a.i, b: b.i, an: a.b.n || a.b.k || '#' + a.b.id, bn: b.b.n || b.b.k || '#' + b.b.id, ca: +ca.toFixed(2), cb: +cb.toFixed(2), wall: +wall.toFixed(1), roof, floor, dh: +(a.top - b.top).toFixed(2) });
    }
  }
  return out;
}

if (typeof process !== 'undefined' && import.meta.url === 'file://' + process.argv[1]) {
  const { readFileSync } = await import('node:fs');
  const data = JSON.parse(readFileSync(process.argv[2] || new URL('../data/campus.json', import.meta.url), 'utf8'));
  const list = findOverlaps(data.buildings);
  for (const o of list) console.log(JSON.stringify(o));
  console.log(list.length + ' overlapping pairs');
}
