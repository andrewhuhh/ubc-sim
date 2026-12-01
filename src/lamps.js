import * as THREE from 'three';
import { pointInRing } from './physics.js';
import { heightAt } from './terrain.js';
import { PAINT } from './paint.js';
import { colliders, POST } from './colliders.js';
import { QUALITY } from './quality.js';

function glowTexture() {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 128;
  const g = cv.getContext('2d');
  const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  for (let i = 0; i <= 16; i++) {
    const t = i / 16;
    grad.addColorStop(t, 'rgba(255,' + Math.round(222 - t * 40) + ',' + Math.round(170 - t * 60) + ',' + (1 / (1 + (t / 0.07) ** 2)) * (1 - t * t) ** 3 + ')');
  }
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function addLamps(data, group, paint) {
  const CELL = 40;
  const grid = new Map();
  for (const b of data.buildings) {
    let minx = Infinity, minz = Infinity, maxx = -Infinity, maxz = -Infinity;
    for (let i = 0; i < b.p.length; i += 2) {
      minx = Math.min(minx, b.p[i]); maxx = Math.max(maxx, b.p[i]);
      minz = Math.min(minz, b.p[i + 1]); maxz = Math.max(maxz, b.p[i + 1]);
    }
    for (let ix = Math.floor(minx / CELL); ix <= Math.floor(maxx / CELL); ix++) {
      for (let iz = Math.floor(minz / CELL); iz <= Math.floor(maxz / CELL); iz++) {
        const k = ix + ',' + iz;
        if (!grid.has(k)) grid.set(k, []);
        grid.get(k).push(b);
      }
    }
  }
  const blocked = (x, z) => (grid.get(Math.floor(x / CELL) + ',' + Math.floor(z / CELL)) || []).some((b) => pointInRing(b.p, x, z));
  const lanes = new Map();
  for (const road of data.roads) {
    if (road.t !== 'road') continue;
    const p = road.p, r = road.w / 2 + 0.6;
    for (let i = 2; i < p.length; i += 2) {
      const seg = [p[i - 2], p[i - 1], p[i], p[i + 1], r];
      for (let ix = Math.floor((Math.min(seg[0], seg[2]) - r) / CELL); ix <= Math.floor((Math.max(seg[0], seg[2]) + r) / CELL); ix++) {
        for (let iz = Math.floor((Math.min(seg[1], seg[3]) - r) / CELL); iz <= Math.floor((Math.max(seg[1], seg[3]) + r) / CELL); iz++) {
          const k = ix + ',' + iz;
          if (!lanes.has(k)) lanes.set(k, []);
          lanes.get(k).push(seg);
        }
      }
    }
  }
  const onRoad = (x, z) => (lanes.get(Math.floor(x / CELL) + ',' + Math.floor(z / CELL)) || []).some(([ax, az, bx, bz, r]) => {
    const dx = bx - ax, dz = bz - az, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
    return Math.hypot(x - ax - dx * t, z - az - dz * t) < r;
  });
  const fountains = data.pois.filter((p) => p.t === 'fountain').map((p) => [p.x, p.z, p.n === 'Martha Piper Fountain' ? 19 : 5]);
  const taken = new Set();
  const spots = [];
  for (const road of data.roads) {
    if (road.w < 7) continue;
    const p = road.p;
    let carry = 12, side = 1;
    for (let i = 2; i < p.length; i += 2) {
      const ax = p[i - 2], az = p[i - 1], dx = p[i] - ax, dz = p[i + 1] - az, len = Math.hypot(dx, dz);
      if (len < 0.01) continue;
      const nx = -dz / len, nz = dx / len;
      for (let d = carry; d < len; d += 30) {
        const off = road.w / 2 + 0.9;
        const x = ax + (dx * d) / len + nx * off * side, z = az + (dz * d) / len + nz * off * side;
        side = -side;
        const key = Math.round(x / 8) + ',' + Math.round(z / 8);
        if (taken.has(key) || blocked(x, z) || onRoad(x, z) || fountains.some(([fx, fz, r]) => Math.hypot(x - fx, z - fz) < r)) continue;
        taken.add(key);
        spots.push([x, z]);
      }
      carry = Math.max(0, carry - len) || ((30 - ((len - carry) % 30)) % 30);
    }
  }
  const post = (n) => new THREE.CylinderGeometry(0.045, 0.075, 4.2, n, 1, true).translate(0, 2.1, 0);
  const parts = [
    new THREE.CylinderGeometry(0.11, 0.14, 0.35, 10, 1, true).translate(0, 0.17, 0),
    new THREE.CylinderGeometry(0.075, 0.05, 0.1, 10, 1, true).translate(0, 4.22, 0),
    new THREE.ConeGeometry(0.2, 0.2, 10, 1, true).translate(0, 4.62, 0),
  ].map((g) => g.toNonIndexed());
  const trim = new THREE.BufferGeometry();
  for (const k of ['position', 'normal']) trim.setAttribute(k, new THREE.Float32BufferAttribute(parts.flatMap((g) => [...g.attributes[k].array]), 3));
  const head = (w, h) => new THREE.SphereGeometry(0.15, w, h).scale(1, 1.25, 1).translate(0, 4.42, 0);
  const metal = paint(new THREE.MeshStandardMaterial({ color: '#2b3034', roughness: 0.45, metalness: 0.55, side: THREE.DoubleSide }));
  const bulb = new THREE.MeshStandardMaterial({ color: '#f4ead8', emissive: new THREE.Color('#ff9d52'), emissiveIntensity: 0 });
  const haloMat = new THREE.MeshBasicMaterial({ map: glowTexture(), color: '#ffc68c', transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0 });
  haloMat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying float vHalo;')
      .replace('#include <project_vertex>', [
        'vec4 mvPosition = modelViewMatrix * instanceMatrix * vec4( 0.0, 0.0, 0.0, 1.0 );',
        'float haloS = max( 1.0, -mvPosition.z * 0.0035 );',
        'vHalo = 1.0 / ( haloS * haloS );',
        'mvPosition.xyz += normalize( -mvPosition.xyz ) * 0.35;',
        'mvPosition.xy += position.xy * haloS;',
        'gl_Position = projectionMatrix * mvPosition;',
      ].join('\n'));
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vHalo;')
      .replace('#include <alphamap_fragment>', '#include <alphamap_fragment>\ndiffuseColor.a *= vHalo;');
  };
  haloMat.customProgramCacheKey = () => 'lamp-halo';
  const tier = (parts, cast) => parts.map(([geo, mat]) => {
    const m = new THREE.InstancedMesh(geo, mat, spots.length);
    m.count = 0;
    m.castShadow = cast && mat === metal;
    m.receiveShadow = false;
    group.add(m);
    return m;
  });
  const near = tier([[post(10), metal], [trim, metal], [head(10, 8), bulb]], true), mid = tier([[post(5), metal], [head(5, 3), bulb]], false);
  const halo = new THREE.InstancedMesh(new THREE.PlaneGeometry(2.4, 2.4), haloMat, spots.length);
  halo.frustumCulled = false;
  halo.visible = false;
  group.add(halo);
  const heads = spots.map(([x, z]) => heightAt(x, z) + 4.27);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), one = new THREE.Vector3(1, 1, 1), pos = new THREE.Vector3();
  const cells = new Map();
  const placed = spots.map(([x, z], i) => {
    const y = heightAt(x, z);
    colliders.cyl(x, z, 0.09, y - 0.2, y + 4.45, POST);
    q.setFromAxisAngle(up, ((i * 2.399) % (Math.PI * 2)));
    halo.setMatrixAt(i, m4.makeTranslation(x, heads[i], z));
    const k = Math.floor(x / CELL) + ',' + Math.floor(z / CELL);
    if (!cells.has(k)) cells.set(k, []);
    cells.get(k).push(i);
    return m4.compose(pos.set(x, heads[i] - 4.42, z), q, one).clone();
  });
  halo.computeBoundingSphere();
  let cx = Infinity, cz = Infinity;
  const T = 2, R = 11;
  const x0 = Math.min(...spots.map((s) => s[0])) - R - T, z0 = Math.min(...spots.map((s) => s[1])) - R - T;
  const nx = Math.ceil((Math.max(...spots.map((s) => s[0])) + R + T - x0) / T), nz = Math.ceil((Math.max(...spots.map((s) => s[1])) + R + T - z0) / T);
  const y0 = Math.min(...heads) - 1, span = Math.max(...heads) + 1 - y0;
  const sum = new Float32Array(nx * nz), sx = new Float32Array(nx * nz), sz = new Float32Array(nx * nz), sy = new Float32Array(nx * nz);
  spots.forEach(([x, z], s) => {
    for (let j = Math.floor((z - R - z0) / T); j <= Math.ceil((z + R - z0) / T); j++) {
      for (let i = Math.floor((x - R - x0) / T); i <= Math.ceil((x + R - x0) / T); i++) {
        const px = x0 + (i + 0.5) * T - x, pz = z0 + (j + 0.5) * T - z, r2 = px * px + pz * pz;
        if (r2 >= R * R) continue;
        const f = Math.pow(1 + r2 / 22, -1.5) * (1 - r2 / (R * R)) ** 2, k = j * nx + i, d = Math.sqrt(r2 + 1);
        sum[k] += f;
        sx[k] -= (px / d) * f;
        sz[k] -= (pz / d) * f;
        sy[k] += heads[s] * f;
      }
    }
  });
  const texels = new Uint8Array(nx * nz * 4).fill(128);
  for (let k = 0; k < sum.length; k++) {
    const w = sum[k];
    if (w < 1e-3) {
      texels[k * 4] = 0;
      continue;
    }
    texels[k * 4] = blocked(x0 + ((k % nx) + 0.5) * T, z0 + (Math.floor(k / nx) + 0.5) * T) ? 0 : 255 * (1 - Math.exp(-1.3 * w));
    texels[k * 4 + 1] = 127.5 + (127.5 * sx[k]) / w;
    texels[k * 4 + 2] = 127.5 + (127.5 * sz[k]) / w;
    texels[k * 4 + 3] = (255 * (sy[k] / w - y0)) / span;
  }
  const lampTex = new THREE.DataTexture(texels, nx, nz, THREE.RGBAFormat);
  lampTex.magFilter = lampTex.minFilter = THREE.LinearFilter;
  lampTex.needsUpdate = true;
  PAINT.uLampTex.value = lampTex;
  PAINT.uLampBox.value.set(x0, z0, 1 / (nx * T), 1 / (nz * T));
  PAINT.uLampY.value.set(y0, span);
  const light = new THREE.Color('#ffd0a0');
  return {
    count: spots.length,
    update(focus) {
      if (!focus || Math.hypot(focus.x - cx, focus.z - cz) < 10) return;
      cx = focus.x;
      cz = focus.z;
      for (const m of [...near, ...mid]) m.count = 0;
      const c = Math.ceil(QUALITY.lampFar / CELL), ix = Math.floor(cx / CELL), iz = Math.floor(cz / CELL);
      for (let i = -c; i <= c; i++) {
        for (let j = -c; j <= c; j++) {
          for (const s of cells.get(ix + i + ',' + (iz + j)) || []) {
            const d = Math.hypot(spots[s][0] - cx, spots[s][1] - cz);
            if (d >= QUALITY.lampFar) continue;
            for (const m of d < QUALITY.lampNear ? near : mid) m.setMatrixAt(m.count++, placed[s]);
          }
        }
      }
      for (const m of [...near, ...mid]) {
        m.instanceMatrix.needsUpdate = true;
        m.computeBoundingSphere();
      }
    },
    setGlow(v) {
      bulb.emissiveIntensity = v * 0.9;
      haloMat.opacity = v * 1.3;
      halo.visible = v > 0.03;
      PAINT.uLampColor.value.copy(light).multiplyScalar(v * 1.8);
    },
  };
}
