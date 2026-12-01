export const PERSON = { mass: 75, r: 0.36 };
export const RIDER = { mass: 90, r: 0.5 };

export function nearest(it, x, z) {
  const T = it.T, c = Math.cos(it.a), s = Math.sin(it.a), dx = x - it.x, dz = z - it.z;
  const lx = Math.max(-T.W / 2, Math.min(T.W / 2, dx * c - dz * s)), lz = Math.max(T.z0, Math.min(T.z1, dx * s + dz * c));
  return [it.x + lx * c + lz * s, it.z - lx * s + lz * c];
}

export function boxContact(it, x, z, r) {
  const T = it.T, c = Math.cos(it.a), s = Math.sin(it.a), dx = x - it.x, dz = z - it.z;
  const lx = dx * c - dz * s, lz = dx * s + dz * c, hx = T.W / 2;
  const qx = Math.max(-hx, Math.min(hx, lx)), qz = Math.max(T.z0, Math.min(T.z1, lz)), ox = lx - qx, oz = lz - qz, d2 = ox * ox + oz * oz;
  let nx, nz, depth;
  if (d2 > 1e-9) {
    if (d2 >= r * r) return null;
    const d = Math.sqrt(d2);
    nx = ox / d; nz = oz / d; depth = r - d;
  } else {
    const ex = hx - Math.abs(lx), ez = Math.min(lz - T.z0, T.z1 - lz);
    if (ex < ez) { nx = lx < 0 ? -1 : 1; nz = 0; depth = ex + r; } else { nx = 0; nz = lz - T.z0 < T.z1 - lz ? -1 : 1; depth = ez + r; }
  }
  return { nx: nx * c + nz * s, nz: -nx * s + nz * c, depth, cx: it.x + qx * c + qz * s, cz: it.z - qx * s + qz * c };
}

export function impulse(a, b, nx, nz, e) {
  const ca = a.I ? a.rz * nx - a.rx * nz : 0, cb = b.I ? b.rz * nx - b.rx * nz : 0;
  const vn = (a.vx - b.vx) * nx + (a.vz - b.vz) * nz + (a.w || 0) * ca - (b.w || 0) * cb;
  if (vn >= 0) return 0;
  const j = (-(1 + e) * vn) / (1 / a.m + 1 / b.m + (a.I ? (ca * ca) / a.I : 0) + (b.I ? (cb * cb) / b.I : 0));
  a.vx += (j * nx) / a.m;
  a.vz += (j * nz) / a.m;
  b.vx -= (j * nx) / b.m;
  b.vz -= (j * nz) / b.m;
  if (a.I) a.w += (j * ca) / a.I;
  if (b.I) b.w -= (j * cb) / b.I;
  return j;
}
