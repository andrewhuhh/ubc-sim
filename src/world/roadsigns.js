import * as THREE from 'three';
import { QUALITY } from '../core/quality.js';
import { paintMaterial, readable } from '../render/paint.js';
import { heightAt } from './terrain.js';
import { colliders, POST } from './colliders.js';
import { claimUpload } from '../core/framebudget.js';
import { roadDepth } from './clear.js';
import { tag } from './props.js';

const TILE = 512, MAX = 160, FACE_Y = 2.15, CELL = 40, POST_R = 0.05;
// Atlas regions (u0, v0, u1, v1): the stop face, the yield face, the "ALL WAY" tab and a plain grey patch for posts and backs.
const STOP = [0, 0.5, 0.5, 1], YIELD = [0.5, 0.5, 1, 1], TAB = [0, 0.34375, 0.5, 0.5], GREY = [0.6, 0.36, 0.64, 0.4];
// Speed limit faces (MAXIMUM, the number, km/h), 64 by 80 px each in two rows of four under the grey patch.
const SPEEDS = [20, 30, 40, 50, 60, 70, 80, 90];
const speedAt = (i) => [256 + (i % 4) * 64, 336 + Math.floor(i / 4) * 88];
const SPEED = SPEEDS.map((_, i) => { const [x, y] = speedAt(i); return [x / 512, 1 - (y + 80) / 512, (x + 64) / 512, 1 - y / 512]; });

function atlas() {
  const c = document.createElement('canvas');
  c.width = c.height = 512;
  const g = c.getContext('2d');
  g.fillStyle = '#8d9296';
  g.fillRect(256, 256, 256, 256);
  const oct = (cx, cy, r) => {
    g.beginPath();
    for (let k = 0; k < 8; k++) {
      const a = ((k + 0.5) / 8) * Math.PI * 2;
      g[k ? 'lineTo' : 'moveTo'](cx + Math.cos(a) * r, cy + Math.sin(a) * r);
    }
    g.closePath();
  };
  g.fillStyle = '#ffffff';
  oct(128, 128, 128);
  g.fill();
  g.fillStyle = '#c4161c';
  oct(128, 128, 116);
  g.fill();
  g.fillStyle = '#ffffff';
  g.font = '800 82px system-ui, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText('STOP', 128, 134);
  const tri = (inset) => {
    g.beginPath();
    g.moveTo(256 + inset * 1.73, inset);
    g.lineTo(512 - inset * 1.73, inset);
    g.lineTo(384, 222 - inset * 2);
    g.closePath();
  };
  g.fillStyle = '#c4161c';
  tri(4);
  g.fill();
  g.fillStyle = '#ffffff';
  tri(34);
  g.fill();
  g.fillStyle = '#ffffff';
  g.fillRect(0, 256, 256, 80);
  g.strokeStyle = '#111111';
  g.lineWidth = 6;
  g.strokeRect(5, 261, 246, 70);
  g.fillStyle = '#111111';
  g.font = '800 46px system-ui, sans-serif';
  g.fillText('ALL WAY', 128, 298);
  SPEEDS.forEach((v, i) => {
    const [x, y] = speedAt(i);
    g.fillStyle = '#ffffff';
    g.fillRect(x + 1, y + 1, 62, 78);
    g.strokeStyle = '#111111';
    g.lineWidth = 3;
    g.strokeRect(x + 4, y + 4, 56, 72);
    g.fillStyle = '#111111';
    g.font = '700 10px system-ui, sans-serif';
    g.fillText('MAXIMUM', x + 32, y + 15);
    g.font = '800 34px system-ui, sans-serif';
    g.fillText(String(v), x + 32, y + 42);
    g.font = '700 11px system-ui, sans-serif';
    g.fillText('km/h', x + 32, y + 66);
  });
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

// One sign in a local frame: post at the origin, face toward +z. Pushes position, normal and uv triples.
function sign(out, kind, all) {
  const P = out.pos, N = out.nrm, U = out.uv;
  const tri = (a, b, c, n, ua, ub, uc) => {
    P.push(...a, ...b, ...c);
    N.push(...n, ...n, ...n);
    U.push(...ua, ...ub, ...uc);
  };
  const g = [(GREY[0] + GREY[2]) / 2, (GREY[1] + GREY[3]) / 2];
  const quad = (a, b, c, d, n, uv) => {
    tri(a, b, c, n, uv || g, uv || g, uv || g);
    tri(a, c, d, n, uv || g, uv || g, uv || g);
  };
  const w = 0.035, top = FACE_Y + 0.2;
  for (const [nx, nz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    const px = -nz * w, pz = nx * w, cx = nx * w, cz = nz * w;
    quad([cx - px, 0, cz - pz], [cx + px, 0, cz + pz], [cx + px, top, cz + pz], [cx - px, top, cz - pz], [nx, 0, nz]);
  }
  const face = (pts, reg) => {
    let minx = Infinity, maxx = -Infinity, miny = Infinity, maxy = -Infinity;
    for (const [x, y] of pts) { minx = Math.min(minx, x); maxx = Math.max(maxx, x); miny = Math.min(miny, y); maxy = Math.max(maxy, y); }
    const uv = ([x, y]) => [reg[0] + ((x - minx) / (maxx - minx)) * (reg[2] - reg[0]), reg[1] + ((y - miny) / (maxy - miny)) * (reg[3] - reg[1])];
    for (let k = 1; k + 1 < pts.length; k++) {
      const a = pts[0], b = pts[k], c = pts[k + 1];
      tri([a[0], a[1], w + 0.01], [b[0], b[1], w + 0.01], [c[0], c[1], w + 0.01], [0, 0, 1], uv(a), uv(b), uv(c));
      tri([a[0], a[1], w + 0.005], [c[0], c[1], w + 0.005], [b[0], b[1], w + 0.005], [0, 0, -1], g, g, g);
    }
  };
  if (kind === 'stop') {
    const r = 0.4;
    face(Array.from({ length: 8 }, (_, k) => {
      const a = ((k + 0.5) / 8) * Math.PI * 2;
      return [Math.cos(a) * r, FACE_Y + Math.sin(a) * r];
    }), STOP);
    if (all) face([[-0.3, FACE_Y - 0.47], [0.3, FACE_Y - 0.47], [0.3, FACE_Y - 0.66], [-0.3, FACE_Y - 0.66]], TAB);
  } else if (kind === 'yield') face([[-0.45, FACE_Y + 0.3], [0.45, FACE_Y + 0.3], [0, FACE_Y - 0.48]], YIELD);
  else face([[-0.3, FACE_Y - 0.375], [0.3, FACE_Y - 0.375], [0.3, FACE_Y + 0.375], [-0.3, FACE_Y + 0.375]], SPEED[SPEEDS.indexOf(kind)]);
}

/**
 * A knocked-over sign (world/props.js, kind 'sign'): its post and face cut from the shared mesh and drawn on their own
 * from the base. The methods are shared, so a sign's record holds only its own numbers.
 */
const SIGN = {
  make() {
    const S = this.sign, pos = new Float32Array(S.pos.length);
    for (let i = 0; i < pos.length; i += 3) {
      pos[i] = S.pos[i] - this.x;
      pos[i + 1] = S.pos[i + 1] - this.y;
      pos[i + 2] = S.pos[i + 2] - this.z;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(S.nrm, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(S.uv, 2));
    return new THREE.Mesh(g, S.mat);
  },
  hide() {
    this.m ??= new THREE.Matrix4().makeTranslation(this.x, this.y, this.z);
    this.sign.down = true;
    this.sign.draw();
  },
  show() {
    this.sign.down = false;
    this.sign.draw();
  },
  drop(obj) {
    obj.geometry.dispose();
  },
};

/**
 * A sign's post for traffic heading (hx, hz) at (x, z): `off` m to the right, stepped back up the approach, then out from
 * the kerb, until it is off every carriageway (world/clear.js roadDepth); null when nothing within reach is.
 */
function postSpot(x, z, hx, hz, off) {
  for (let k = 0; k <= 3; k += 0.5) for (let b = 0; b <= 15; b += 0.5) {
    const px = x - hx * b - hz * (off + k), pz = z - hz * b + hx * (off + k);
    if (roadDepth(px, pz, POST_R).d <= 0) return [px, pz];
  }
  return null;
}

/**
 * Stop, yield and speed limit signs at the OSM stop, give-way and maxspeed sign nodes in `data.ctl`: a post on the right
 * kerb of the controlled approach, facing the traffic it stops, with an "ALL WAY" tab on all-way stops. The signs nearest the player (up to MAX,
 * within the lamp range) share one mesh rebuilt when that set changes, so they cost one draw. Post colliders are grouped
 * per 512 m tile.
 */
export function addRoadSigns({ data, group }) {
  const ctl = data.ctl || {}, cells = new Map(), signs = [], groups = new Set();
  for (const r of data.roads) {
    if (r.t !== 'road') continue;
    for (let i = 0; i + 3 < r.p.length; i += 2) {
      const k = Math.floor((r.p[i] + r.p[i + 2]) / 2 / CELL) + ',' + Math.floor((r.p[i + 1] + r.p[i + 3]) / 2 / CELL);
      (cells.get(k) || cells.set(k, []).get(k)).push([r.p[i], r.p[i + 1], r.p[i + 2], r.p[i + 3], r.w]);
    }
  }
  const widthAt = (x, z) => {
    let best = 7, bd = Infinity;
    const cx = Math.floor(x / CELL), cz = Math.floor(z / CELL);
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const [ax, az, bx, bz, w] of cells.get(cx + i + ',' + (cz + j)) || []) {
      const dx = bx - ax, dz = bz - az, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1))), d = Math.hypot(x - ax - dx * t, z - az - dz * t);
      if (d < bd) { bd = d; best = w; }
    }
    return best;
  };
  const place = (x, z, hx, hz, kind, all) => {
    const spot = postSpot(x, z, hx, hz, widthAt(x, z) / 2 + 0.7);
    if (!spot) return;
    const [sx, sz] = spot, y = heightAt(sx, sz);
    const grp = 'roadsign:' + Math.floor(sx / TILE) + ',' + Math.floor(sz / TILE);
    groups.add(grp);
    const shape = colliders.cyl(sx, sz, POST_R, y - 0.2, y + FACE_Y + 0.2, POST, grp);
    const out = { pos: [], nrm: [], uv: [] };
    sign(out, kind, all);
    const m = new THREE.Matrix4().makeRotationY(Math.atan2(-hx, -hz)).setPosition(sx, y, sz), nm = new THREE.Matrix3().getNormalMatrix(m), v = new THREE.Vector3();
    for (let i = 0; i < out.pos.length; i += 3) {
      v.set(out.pos[i], out.pos[i + 1], out.pos[i + 2]).applyMatrix4(m);
      out.pos[i] = v.x; out.pos[i + 1] = v.y; out.pos[i + 2] = v.z;
      v.set(out.nrm[i], out.nrm[i + 1], out.nrm[i + 2]).applyMatrix3(nm).normalize();
      out.nrm[i] = v.x; out.nrm[i + 1] = v.y; out.nrm[i + 2] = v.z;
    }
    const S = { x: sx, z: sz, id: Math.round(sx * 10) * 7919 + Math.round(sz * 10), ...out, at: -1, down: false, mat: null, draw };
    signs.push(S);
    tag([shape], 'sign', { x: sx, y, z: sz, h: FACE_Y + 0.4, m: null, model: 'roadsign', sign: S, ...SIGN });
  };
  // A sign's vertices in the shared mesh, collapsed while it is knocked over.
  function draw() {
    if (this.at < 0) return;
    const attr = mesh.geometry.attributes.position;
    if (this.down) attr.array.fill(0, this.at, this.at + this.pos.length);
    else attr.array.set(this.pos, this.at);
    attr.addUpdateRange(this.at, this.pos.length);
    attr.needsUpdate = true;
  }
  const S = ctl.stop || [], G = ctl.give || [];
  for (let i = 0; i + 4 < S.length; i += 5) place(S[i], S[i + 1], S[i + 2], S[i + 3], 'stop', S[i + 4]);
  for (let i = 0; i + 3 < G.length; i += 4) place(G[i], G[i + 1], G[i + 2], G[i + 3], 'yield', 0);
  const V = ctl.speed || [];
  for (let i = 0; i + 4 < V.length; i += 5) if (SPEEDS.includes(V[i + 4])) place(V[i], V[i + 1], V[i + 2], V[i + 3], V[i + 4], 0);

  const mat = readable(paintMaterial(new THREE.MeshStandardMaterial({ map: atlas(), roughness: 0.55 })), 0.8);
  const mesh = new THREE.Mesh(new THREE.BufferGeometry(), mat);
  mat.userData.plain = true;
  mesh.name = 'road-signs';
  mesh.castShadow = true;
  mesh.customDepthMaterial = new THREE.MeshDepthMaterial();
  mesh.frustumCulled = false;
  mesh.visible = false;
  group.add(mesh);
  for (const s of signs) s.mat = mat;
  let fx = Infinity, fz = Infinity, key = '';
  return {
    count: signs.length,
    groups: [...groups],
    materials: [mat],
    update(focus) {
      if (!focus || Math.abs(focus.x - fx) + Math.abs(focus.z - fz) < 16) return;
      fx = focus.x;
      fz = focus.z;
      const R = QUALITY.lampFar, d = (s) => Math.hypot(s.x - fx, s.z - fz);
      const near = signs.filter((s) => d(s) < R).sort((a, b) => d(a) - d(b)).slice(0, MAX);
      const k = near.map((s) => s.id).join(',');
      if (k === key) return;
      if (!claimUpload(near.reduce((a, s) => a + s.pos.length + s.nrm.length + s.uv.length, 0) * 4)) { fx = Infinity; return; }
      key = k;
      const cat = (name) => {
        const arr = new Float32Array(near.reduce((a, s) => a + s[name].length, 0));
        let o = 0;
        for (const s of near) {
          if (name === 'pos') s.at = o;
          if (!s.down || name !== 'pos') arr.set(s[name], o);
          o += s[name].length;
        }
        return arr;
      };
      for (const s of signs) s.at = -1;
      mesh.geometry.dispose();
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(cat('pos'), 3));
      g.setAttribute('normal', new THREE.BufferAttribute(cat('nrm'), 3));
      g.setAttribute('uv', new THREE.BufferAttribute(cat('uv'), 2));
      mesh.geometry = g;
      mesh.visible = near.length > 0;
    },
  };
}
