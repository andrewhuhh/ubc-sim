import * as THREE from 'three';

export const GROUND = 0.12;
export const WATER_LEVEL = -1.1;

export const AREA_STYLE = {
  farm: { color: '#b2bd85', y: 0.01 },
  grass: { color: '#92b46c', y: 0.016 },
  park: { color: '#89ae66', y: 0.022 },
  garden: { color: '#80ab61', y: 0.028 },
  scrub: { color: '#718e56', y: 0.034 },
  wood: { color: '#61814b', y: 0.04 },
  dirt: { color: '#ab987e', y: 0.046 },
  sand: { color: '#e4d4aa', y: 0.052 },
  pitch: { color: '#6aaa50', y: 0.058 },
  track: { color: '#b6654e', y: 0.064 },
  parking: { color: '#a2a2a0', y: 0.07 },
  plaza: { color: '#d4cec3', y: 0.076 },
  pool: { color: '#5cbfdd', y: 0.082 },
  water: { color: '#4e8caf', y: 0.088 },
};

export const ROAD_STYLE = {
  road: { color: '#5c6065', y: 0.1 },
  path: { color: '#dbd3c5', y: 0.108 },
  steps: { color: '#c2b9a8', y: 0.11 },
};

const LAND_COLOR = '#a6b68b';
const TILE_U = 3.4 * 8;
const TILE_V = 3.5 * 8;
const UP = [0, 1, 0];
const DOWN = [0, -1, 0];
const WALL_COLORS = ['#ddd6c8', '#cfc5b3', '#e8e5de', '#bcab92', '#a8685a', '#93604d', '#c7c1b6', '#a9b6bf', '#d9ccaa', '#b6b0a6', '#8d969c'];
const HOUSE_COLORS = ['#e9dfcc', '#c9d3d6', '#d9c2a3', '#b9c4b0', '#e2d0c0', '#a7b3bd', '#f0ece3'];
const ROOF_COLORS = ['#7a7c7e', '#6a6e72', '#85827c', '#5e6266', '#7b8a6a'];

export function rng(seed) {
  let s = seed >>> 0 || 1;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

class Builder {
  constructor(withUv = false) {
    this.p = [];
    this.n = [];
    this.c = [];
    this.u = withUv ? [] : null;
  }

  tri(a, b, c, n, col, ua, ub, uc) {
    const abx = b[0] - a[0], aby = b[1] - a[1], abz = b[2] - a[2];
    const acx = c[0] - a[0], acy = c[1] - a[1], acz = c[2] - a[2];
    const cx = aby * acz - abz * acy, cy = abz * acx - abx * acz, cz = abx * acy - aby * acx;
    if (cx * n[0] + cy * n[1] + cz * n[2] < 0) {
      [b, c] = [c, b];
      [ub, uc] = [uc, ub];
    }
    this.p.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
    for (let i = 0; i < 3; i++) {
      this.n.push(n[0], n[1], n[2]);
      this.c.push(col.r, col.g, col.b);
    }
    if (this.u) this.u.push(ua[0], ua[1], ub[0], ub[1], uc[0], uc[1]);
  }

  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    if (this.u) g.setAttribute('uv', new THREE.Float32BufferAttribute(this.u, 2));
    g.computeBoundingSphere();
    return g;
  }
}

function ringPoints(flat) {
  const pts = [];
  for (let i = 0; i < flat.length; i += 2) pts.push(new THREE.Vector2(flat[i], flat[i + 1]));
  return pts;
}

function signedArea(pts) {
  let a = 0;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i], q = pts[(i + 1) % pts.length];
    a += p.x * q.y - q.x * p.y;
  }
  return a / 2;
}

export function centroid(flat) {
  let x = 0, z = 0;
  const n = flat.length / 2;
  for (let i = 0; i < flat.length; i += 2) { x += flat[i]; z += flat[i + 1]; }
  return [x / n, z / n];
}

function fillPolygon(B, outer, holes, y, color, normal = UP) {
  const contour = ringPoints(outer);
  const hs = (holes || []).map(ringPoints);
  const faces = THREE.ShapeUtils.triangulateShape(contour, hs);
  const all = contour.concat(...hs);
  for (const [i, j, k] of faces) {
    B.tri([all[i].x, y, all[i].y], [all[j].x, y, all[j].y], [all[k].x, y, all[k].y], normal, color);
  }
}

function disc(B, x, z, r, y, color) {
  const s = 8;
  for (let k = 0; k < s; k++) {
    const a0 = (k / s) * Math.PI * 2, a1 = ((k + 1) / s) * Math.PI * 2;
    B.tri([x, y, z], [x + Math.cos(a0) * r, y, z + Math.sin(a0) * r], [x + Math.cos(a1) * r, y, z + Math.sin(a1) * r], UP, color);
  }
}

function ribbon(B, f, width, y, color) {
  const n = f.length / 2;
  if (n < 2) return;
  const hw = width / 2;
  const L = [], R = [];
  for (let i = 0; i < n; i++) {
    const x = f[i * 2], z = f[i * 2 + 1];
    let tx = 0, tz = 0;
    if (i > 0) {
      const dx = x - f[i * 2 - 2], dz = z - f[i * 2 - 1], l = Math.hypot(dx, dz) || 1;
      tx += dx / l; tz += dz / l;
    }
    let ox = 0, oz = 0;
    if (i < n - 1) {
      const dx = f[i * 2 + 2] - x, dz = f[i * 2 + 3] - z, l = Math.hypot(dx, dz) || 1;
      ox = dx / l; oz = dz / l;
      tx += ox; tz += oz;
    }
    const tl = Math.hypot(tx, tz) || 1;
    tx /= tl; tz /= tl;
    const nx = -tz, nz = tx;
    let scale = 1;
    if (i > 0 && i < n - 1) scale = 1 / Math.max(0.35, Math.abs(nx * -oz + nz * ox));
    L.push([x + nx * hw * scale, z + nz * hw * scale]);
    R.push([x - nx * hw * scale, z - nz * hw * scale]);
  }
  for (let i = 0; i < n - 1; i++) {
    B.tri([L[i][0], y, L[i][1]], [R[i][0], y, R[i][1]], [R[i + 1][0], y, R[i + 1][1]], UP, color);
    B.tri([L[i][0], y, L[i][1]], [R[i + 1][0], y, R[i + 1][1]], [L[i + 1][0], y, L[i + 1][1]], UP, color);
  }
  disc(B, f[0], f[1], hw, y, color);
  disc(B, f[f.length - 2], f[f.length - 1], hw, y, color);
}

function windowTextures(aniso) {
  const S = 512, N = 8, c = S / N;
  const make = () => {
    const cv = document.createElement('canvas');
    cv.width = cv.height = S;
    return [cv, cv.getContext('2d')];
  };
  const [baseCv, base] = make();
  const [litCv, lit] = make();
  const r = rng(2024);
  base.fillStyle = '#ffffff';
  base.fillRect(0, 0, S, S);
  lit.fillStyle = '#000000';
  lit.fillRect(0, 0, S, S);
  for (let i = 0; i < N; i++) {
    for (let j = 0; j < N; j++) {
      const x = i * c + 8, y = j * c + 12, w = c - 16, h = c - 26;
      base.fillStyle = '#eeeeee';
      base.fillRect(x - 2, y - 2, w + 4, h + 4);
      const grad = base.createLinearGradient(x, y, x + w, y + h);
      grad.addColorStop(0, '#5a6b7c');
      grad.addColorStop(1, '#34404d');
      base.fillStyle = grad;
      base.fillRect(x, y, w, h);
      base.fillStyle = 'rgba(255,255,255,0.18)';
      base.fillRect(x + w / 2 - 1, y, 2, h);
      const roll = r();
      if (roll < 0.42) {
        const warm = ['#ffd58c', '#ffe2a8', '#fff1d0', '#ffc878', '#d6e6ff'][Math.floor(r() * 5)];
        lit.fillStyle = warm;
        lit.globalAlpha = 0.6 + r() * 0.4;
        lit.fillRect(x, y, w, h);
        lit.globalAlpha = 1;
      }
    }
  }
  const tex = (cv, srgb) => {
    const t = new THREE.CanvasTexture(cv);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = aniso;
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    return t;
  };
  return { map: tex(baseCv, true), lit: tex(litCv, true) };
}

function colored(geo, hex) {
  const g = geo.index ? geo.toNonIndexed() : geo;
  const c = new THREE.Color(hex);
  const n = g.attributes.position.count;
  const arr = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) arr.set([c.r, c.g, c.b], i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  g.deleteAttribute('uv');
  return g;
}

function merge(list) {
  const out = new THREE.BufferGeometry();
  for (const name of ['position', 'normal', 'color']) {
    const total = list.reduce((s, g) => s + g.attributes[name].array.length, 0);
    const arr = new Float32Array(total);
    let o = 0;
    for (const g of list) { arr.set(g.attributes[name].array, o); o += g.attributes[name].array.length; }
    out.setAttribute(name, new THREE.BufferAttribute(arr, 3));
  }
  out.computeBoundingSphere();
  return out;
}

function treeGeometries() {
  const conifer = merge([
    colored(new THREE.CylinderGeometry(0.18, 0.3, 2.6, 6).translate(0, 1.3, 0), '#5e4330'),
    colored(new THREE.ConeGeometry(2.4, 5.2, 7).translate(0, 4.4, 0), '#2f5a3a'),
    colored(new THREE.ConeGeometry(1.8, 4.2, 7).translate(0, 7, 0), '#34633f'),
    colored(new THREE.ConeGeometry(1.1, 3.2, 7).translate(0, 9.4, 0), '#3a6c45'),
  ]);
  const leafy = merge([
    colored(new THREE.CylinderGeometry(0.2, 0.32, 3.4, 6).translate(0, 1.7, 0), '#6a4a33'),
    colored(new THREE.IcosahedronGeometry(2.7, 0).scale(1, 0.85, 1).translate(0, 5, 0), '#5d8a3e'),
    colored(new THREE.IcosahedronGeometry(1.8, 0).translate(1.3, 6.1, 0.6), '#679646'),
  ]);
  return [leafy, conifer];
}

function addTrees(group, trees) {
  const geos = treeGeometries();
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, flatShading: true });
  const byType = [[], []];
  for (const t of trees) byType[t[3]].push(t);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
  const col = new THREE.Color();
  const r = rng(77);
  const meshes = byType.map((list, type) => {
    const mesh = new THREE.InstancedMesh(geos[type], mat, list.length);
    list.forEach((t, i) => {
      q.setFromAxisAngle(up, r() * Math.PI * 2);
      s.set(t[2], t[2] * (0.9 + r() * 0.25), t[2]);
      p.set(t[0], GROUND - 0.05, t[1]);
      mesh.setMatrixAt(i, m4.compose(p, q, s));
      const v = 0.82 + r() * 0.3;
      mesh.setColorAt(i, col.setRGB(v, v * (0.95 + r() * 0.1), v));
    });
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.computeBoundingSphere();
    group.add(mesh);
    return mesh;
  });
  return meshes;
}

function poiMeshes(group, pois) {
  const stone = new THREE.MeshStandardMaterial({ color: '#cfc8bb', roughness: 0.8 });
  const water = new THREE.MeshStandardMaterial({ color: '#6cc4e8', roughness: 0.1, metalness: 0.1, emissive: '#1d5f80', emissiveIntensity: 0.4 });
  const spray = new THREE.MeshStandardMaterial({ color: '#d8f1ff', transparent: true, opacity: 0.55, roughness: 0.1, depthWrite: false });
  const bronze = new THREE.MeshStandardMaterial({ color: '#8c6a3f', roughness: 0.35, metalness: 0.7 });
  const wood = new THREE.MeshStandardMaterial({ color: '#7b5a3c', roughness: 0.9 });
  const totemColors = ['#7a2e22', '#1f2a2e', '#2f6f6a', '#d8c49a'].map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.85 }));
  const add = (mesh, x, y, z) => {
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
    return mesh;
  };
  const r = rng(5);
  for (const p of pois) {
    const named = p.n || '';
    if (p.t === 'fountain') {
      const rad = named === 'Martha Piper Fountain' ? 7.5 : named ? 4 : 2.6;
      add(new THREE.Mesh(new THREE.CylinderGeometry(rad, rad * 1.04, 0.6, 32), stone), p.x, GROUND + 0.3, p.z);
      add(new THREE.Mesh(new THREE.CylinderGeometry(rad * 0.9, rad * 0.9, 0.06, 32), water), p.x, GROUND + 0.58, p.z);
      add(new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.45, 1.1, 12), stone), p.x, GROUND + 0.9, p.z);
      add(new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.22, 1.2 + rad * 0.25, 10, 1, true), spray), p.x, GROUND + 2 + rad * 0.125, p.z);
    } else if (p.t === 'totem_pole') {
      const g = new THREE.Group();
      for (let i = 0; i < 6; i++) {
        const seg = new THREE.Mesh(new THREE.BoxGeometry(0.85, 1.35, 0.85), totemColors[i % 4]);
        seg.position.y = 0.68 + i * 1.38;
        seg.castShadow = true;
        g.add(seg);
      }
      const wings = new THREE.Mesh(new THREE.BoxGeometry(3, 0.25, 0.5), totemColors[0]);
      wings.position.y = 7.4;
      wings.castShadow = true;
      g.add(wings);
      g.rotation.y = r() * Math.PI;
      add(g, p.x, GROUND, p.z);
    } else if (p.t === 'attraction' && /upside/i.test(named)) {
      const g = new THREE.Group();
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.35, 7, 8), wood);
      trunk.position.y = 3.5;
      g.add(trunk);
      for (let i = 0; i < 6; i++) {
        const root = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.22, 3, 6), wood);
        const a = (i / 6) * Math.PI * 2;
        root.position.set(Math.cos(a) * 1.1, 8, Math.sin(a) * 1.1);
        root.rotation.set(Math.sin(a) * 0.9, 0, -Math.cos(a) * 0.9);
        g.add(root);
      }
      g.traverse((o) => { o.castShadow = true; });
      add(g, p.x, GROUND, p.z);
    } else if (['sculpture', 'statue', 'installation', 'artwork'].includes(p.t)) {
      add(new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.8, 1.3), stone), p.x, GROUND + 0.4, p.z);
      const shape = p.t === 'statue'
        ? new THREE.CapsuleGeometry(0.35, 1.1, 4, 10)
        : new THREE.TorusKnotGeometry(0.55, 0.16, 64, 8, 2 + Math.floor(r() * 3), 3);
      add(new THREE.Mesh(shape, bronze), p.x, GROUND + 1.75, p.z).rotation.y = r() * Math.PI;
    }
  }
}

export function buildWorld(data, renderer) {
  const group = new THREE.Group();
  const aniso = renderer.capabilities.getMaxAnisotropy();

  const ocean = new THREE.Mesh(
    new THREE.PlaneGeometry(40000, 40000),
    new THREE.MeshStandardMaterial({ color: '#3f6e8a', roughness: 0.22, metalness: 0.2 }),
  );
  ocean.rotation.x = -Math.PI / 2;
  ocean.position.y = WATER_LEVEL;
  ocean.receiveShadow = true;
  group.add(ocean);

  const G = new Builder();
  fillPolygon(G, data.land.p, data.land.h, 0, new THREE.Color(LAND_COLOR));
  const cliff = new THREE.Color('#b8a47d');
  const shore = ringPoints(data.land.p);
  if (signedArea(shore) < 0) shore.reverse();
  for (let i = 0; i < shore.length; i++) {
    const a = shore[i], b = shore[(i + 1) % shore.length];
    const dx = b.x - a.x, dz = b.y - a.y, len = Math.hypot(dx, dz) || 1;
    const n = [dz / len, 0, -dx / len];
    G.tri([a.x, 0, a.y], [b.x, 0, b.y], [b.x, -6, b.y], n, cliff);
    G.tri([a.x, 0, a.y], [b.x, -6, b.y], [a.x, -6, a.y], n, cliff);
  }
  const areaColors = Object.fromEntries(Object.entries(AREA_STYLE).map(([k, v]) => [k, new THREE.Color(v.color)]));
  for (const a of data.areas) fillPolygon(G, a.p, a.h, AREA_STYLE[a.t].y, areaColors[a.t]);
  const roadColors = Object.fromEntries(Object.entries(ROAD_STYLE).map(([k, v]) => [k, new THREE.Color(v.color)]));
  for (const road of data.roads) ribbon(G, road.p, road.w, ROAD_STYLE[road.t].y, roadColors[road.t]);
  const ground = new THREE.Mesh(G.geometry(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 }));
  ground.receiveShadow = true;
  group.add(ground);

  const W = new Builder(true);
  const R = new Builder();
  const labels = [];
  for (const b of data.buildings) {
    const r = rng(b.id * 7919 + 13);
    const kind = b.k || 'yes';
    const house = ['house', 'detached', 'terrace', 'semidetached_house'].includes(kind) || (kind === 'residential' && b.H < 12);
    const palette = house ? HOUSE_COLORS : WALL_COLORS;
    const wall = new THREE.Color(kind === 'greenhouse' ? '#d4e6e2' : palette[Math.floor(r() * palette.length)]);
    const roof = new THREE.Color(ROOF_COLORS[Math.floor(r() * ROOF_COLORS.length)]);
    const m = b.m || 0, H = b.H;
    const plain = m > 0.5 || kind === 'roof' || kind === 'bridge' || H < 3;
    const rings = [ringPoints(b.p), ...(b.h || []).map(ringPoints)];
    rings.forEach((pts, i) => {
      if ((i === 0) === (signedArea(pts) < 0)) pts.reverse();
    });
    const vOff = Math.floor(r() * 8) * 3.5;
    for (const pts of rings) {
      let dist = r() * TILE_U;
      for (let i = 0; i < pts.length; i++) {
        const p = pts[i], q = pts[(i + 1) % pts.length];
        const dx = q.x - p.x, dz = q.y - p.y, len = Math.hypot(dx, dz);
        if (len < 0.01) continue;
        const n = [dz / len, 0, -dx / len];
        let u0 = dist / TILE_U, u1 = (dist + len) / TILE_U, v0 = (m + vOff) / TILE_V, v1 = (H + vOff) / TILE_V;
        if (plain) u0 = u1 = v0 = v1 = 0.002;
        W.tri([p.x, m, p.y], [q.x, m, q.y], [q.x, H, q.y], n, wall, [u0, v0], [u1, v0], [u1, v1]);
        W.tri([p.x, m, p.y], [q.x, H, q.y], [p.x, H, p.y], n, wall, [u0, v0], [u1, v1], [u0, v1]);
        dist += len;
      }
    }
    fillPolygon(R, b.p, b.h, H, roof);
    if (m > 0.3) fillPolygon(R, b.p, b.h, m, roof, DOWN);
    if (b.n) {
      const [x, z] = centroid(b.p);
      labels.push({ name: b.n, x, y: H + 2.5, z, size: Math.abs(signedArea(rings[0])), H });
    }
  }
  const { map, lit } = windowTextures(aniso);
  const wallMat = new THREE.MeshStandardMaterial({ vertexColors: true, map, emissiveMap: lit, emissive: new THREE.Color('#ffffff'), emissiveIntensity: 0, roughness: 0.82 });
  const walls = new THREE.Mesh(W.geometry(), wallMat);
  walls.castShadow = walls.receiveShadow = true;
  group.add(walls);
  const roofs = new THREE.Mesh(R.geometry(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 }));
  roofs.castShadow = roofs.receiveShadow = true;
  group.add(roofs);

  labels.sort((a, b) => b.size - a.size);
  const kept = [];
  for (const l of labels) {
    if (kept.some((k) => k.name === l.name && Math.hypot(k.x - l.x, k.z - l.z) < 120)) continue;
    kept.push(l);
  }

  addTrees(group, data.trees);
  poiMeshes(group, data.pois);

  const namedAreas = data.areas
    .filter((a) => a.n)
    .map((a) => {
      let minx = Infinity, minz = Infinity, maxx = -Infinity, maxz = -Infinity;
      for (let i = 0; i < a.p.length; i += 2) {
        minx = Math.min(minx, a.p[i]); maxx = Math.max(maxx, a.p[i]);
        minz = Math.min(minz, a.p[i + 1]); maxz = Math.max(maxz, a.p[i + 1]);
      }
      return { name: a.n, kind: a.t, rings: [a.p, ...(a.h || [])], minx, minz, maxx, maxz, size: (maxx - minx) * (maxz - minz) };
    })
    .sort((a, b) => a.size - b.size);

  return {
    group,
    labels: kept,
    namedAreas,
    namedRoads: data.roads.filter((r) => r.n),
    setWindowGlow(v) { wallMat.emissiveIntensity = v; },
  };
}
