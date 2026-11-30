import * as THREE from 'three';
import { pointInRing } from './physics.js';
import { heightAt, normalAt } from './terrain.js';
import { colliders, POST } from './colliders.js';

function glowTexture() {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 128;
  const g = cv.getContext('2d');
  const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  for (let i = 0; i <= 8; i++) {
    const t = i / 8;
    grad.addColorStop(t, 'rgba(255,' + Math.round(208 - t * 40) + ',' + Math.round(140 - t * 50) + ',' + Math.exp(-t * t * 4.5) * (1 - t) + ')');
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
        if (taken.has(key) || blocked(x, z) || fountains.some(([fx, fz, r]) => Math.hypot(x - fx, z - fz) < r)) continue;
        taken.add(key);
        spots.push([x, z]);
      }
      carry = Math.max(0, carry - len) || ((30 - ((len - carry) % 30)) % 30);
    }
  }
  const post = new THREE.CylinderGeometry(0.045, 0.075, 4.2, 6, 1, true).translate(0, 2.1, 0);
  const parts = [
    new THREE.CylinderGeometry(0.11, 0.14, 0.35, 6, 1, true).translate(0, 0.17, 0),
    new THREE.CylinderGeometry(0.075, 0.05, 0.1, 6, 1, true).translate(0, 4.22, 0),
    new THREE.ConeGeometry(0.2, 0.2, 6, 1, true).translate(0, 4.62, 0),
  ].map((g) => g.toNonIndexed());
  const trim = new THREE.BufferGeometry();
  for (const k of ['position', 'normal']) trim.setAttribute(k, new THREE.Float32BufferAttribute(parts.flatMap((g) => [...g.attributes[k].array]), 3));
  const head = new THREE.SphereGeometry(0.15, 6, 4).scale(1, 1.25, 1).translate(0, 4.42, 0);
  const metal = paint(new THREE.MeshStandardMaterial({ color: '#2b3034', roughness: 0.45, metalness: 0.55, side: THREE.DoubleSide }));
  const bulb = new THREE.MeshStandardMaterial({ color: '#f4ead8', emissive: new THREE.Color('#ffc983'), emissiveIntensity: 0 });
  const glow = glowTexture();
  const pool = new THREE.MeshBasicMaterial({ map: glow, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0, polygonOffset: true, polygonOffsetFactor: -2 });
  const poolGeo = new THREE.PlaneGeometry(12, 12).rotateX(-Math.PI / 2);
  const meshes = [[post, metal], [trim, metal], [head, bulb], [poolGeo, pool]].map(([geo, mat]) => {
    const m = new THREE.InstancedMesh(geo, mat, spots.length);
    m.castShadow = mat === metal;
    m.receiveShadow = false;
    group.add(m);
    return m;
  });
  const haloMat = new THREE.PointsMaterial({ map: glow, color: '#ffd9a0', size: 2.2, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0 });
  const halo = new THREE.Points(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(spots.flatMap(([x, z]) => [x, heightAt(x, z) + 4.27, z]), 3)), haloMat);
  halo.visible = false;
  group.add(halo);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), tilt = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), one = new THREE.Vector3(1, 1, 1), pos = new THREE.Vector3(), n = new THREE.Vector3();
  spots.forEach(([x, z], i) => {
    const y = heightAt(x, z);
    colliders.cyl(x, z, 0.09, y - 0.2, y + 4.45, POST);
    q.setFromAxisAngle(up, ((i * 2.399) % (Math.PI * 2)));
    tilt.setFromUnitVectors(up, normalAt(x, z, n)).multiply(q);
    for (const [k, m] of meshes.entries()) {
      pos.set(x, y + (k === 3 ? 0.3 : -0.15), z);
      m.setMatrixAt(i, m4.compose(pos, k === 3 ? tilt : q, one));
    }
  });
  for (const m of meshes) m.computeBoundingSphere();
  meshes[3].visible = false;
  return {
    count: spots.length,
    setGlow(v) {
      bulb.emissiveIntensity = v * 3.2;
      pool.opacity = v * 0.8;
      haloMat.opacity = v * 0.9;
      meshes[3].visible = halo.visible = v > 0.03;
    },
  };
}
