import * as THREE from 'three';
import { heightAt } from './terrain.js';
import { isClear, reserve } from './clear.js';
import { colliders, POST, ARCH } from './colliders.js';
import { WIND } from '../render/wind.js';
import { TOUCH } from '../core/quality.js';
import { artCanvas, uploadOnce } from '../render/canvasart.js';
import { pointInRing } from './physics.js';
import { uploadUsed } from '../render/instanceupload.js';
import { tag } from './props.js';

const BANNER_ZONES = [/^Main Mall/, /^University Boulevard/, /^Crescent Road/, /^Northwest Marine Drive/];
const SPINES = /^(Main Mall|University Boulevard|East Mall)$/;
const CORE = [-1150, -1300, 250, 200];
const BLUE = '#002145', MID = '#0055b7', SKY = '#40b4e5', GOLD = '#f2a900', WHITE = '#ffffff', WAY = '#3a9be6', POLE = '#3e4246';
const CW = 256, CH = 640;
const PYLONS = 23;
const ID_W = 512, ID_H = 128, IDS = 64;
const BL_W = 512, BL_H = 96;
const TILE = 512;
const GROUP = 'signage';
const BANNER_RANGE = TOUCH ? 110 : 260;
const PYLON_RANGE = TOUCH ? 80 : 220;

const segDist = (x, z, ax, az, bx, bz) => {
  const dx = bx - ax, dz = bz - az, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
  return Math.hypot(x - ax - dx * t, z - az - dz * t);
};
const inCore = (x, z) => x > CORE[0] && x < CORE[2] && z > CORE[1] && z < CORE[3];
const short = (n) => n.replace(/\bBoulevard\b/, 'Blvd').replace(/\bRoad\b/, 'Rd').replace(/\bAvenue\b/, 'Ave').replace(/\bDrive\b/, 'Dr');

function bannerArt() {
  const cv = document.createElement('canvas');
  cv.width = CW * 4;
  cv.height = CH;
  const g = cv.getContext('2d');
  [[BLUE, WHITE, SKY], [MID, WHITE, BLUE], [BLUE, WHITE, GOLD], [WHITE, BLUE, MID]].forEach(([field, ink, band], k) => {
    g.save();
    g.translate(k * CW, 0);
    g.fillStyle = field;
    g.fillRect(0, 0, CW, CH);
    g.fillStyle = band;
    g.fillRect(0, CH - 140, CW, 10);
    g.strokeStyle = ink;
    g.lineWidth = 7;
    g.beginPath();
    g.moveTo(CW / 2 - 52, 96);
    g.lineTo(CW / 2 + 52, 96);
    g.lineTo(CW / 2 + 52, 176);
    g.quadraticCurveTo(CW / 2 + 50, 228, CW / 2, 250);
    g.quadraticCurveTo(CW / 2 - 50, 228, CW / 2 - 52, 176);
    g.closePath();
    g.stroke();
    g.fillStyle = ink;
    g.textAlign = 'center';
    g.font = 'bold 76px sans-serif';
    g.fillText('UBC', CW / 2, 352);
    g.font = '15px sans-serif';
    g.fillText('THE UNIVERSITY OF', CW / 2, 392);
    g.fillText('BRITISH COLUMBIA', CW / 2, 414);
    g.fillStyle = '#1b1f24';
    g.fillRect(0, CH - 24, CW, 24);
    g.restore();
  });
  return cv;
}

/** One instance: two banners on arms either side of the pole, across the street, faces along it. */
function bannerGeometry() {
  const pos = [], nrm = [], uv = [];
  const u0 = 0, u1 = 0.25, vTop = 1, vBot = 24 / CH + 0.002, dark = [0.12, 0.012];
  const quad = (a, b, c, d, n, ua, ub, uc, ud) => {
    for (const [p, t] of [[a, ua], [b, ub], [c, uc], [a, ua], [c, uc], [d, ud]]) { pos.push(...p); nrm.push(...n); uv.push(...t); }
  };
  const y0 = 2.2, y1 = 3.77, gap = 0.1, w = 0.89;
  for (const s of [-1, 1]) {
    const xa = s * gap, xb = s * (gap + w);
    const L = Math.min(xa, xb), R = Math.max(xa, xb);
    quad([L, y0, 0.004], [R, y0, 0.004], [R, y1, 0.004], [L, y1, 0.004], [0, 0, 1], [u0, vBot], [u1, vBot], [u1, vTop], [u0, vTop]);
    quad([R, y0, -0.004], [L, y0, -0.004], [L, y1, -0.004], [R, y1, -0.004], [0, 0, -1], [u0, vBot], [u1, vBot], [u1, vTop], [u0, vTop]);
    for (const y of [y0 - 0.03, y1 + 0.03]) {
      quad([L - 0.02, y - 0.02, 0.02], [R + 0.02, y - 0.02, 0.02], [R + 0.02, y + 0.02, 0.02], [L - 0.02, y + 0.02, 0.02], [0, 0, 1], dark, dark, dark, dark);
      quad([R + 0.02, y - 0.02, -0.02], [L - 0.02, y - 0.02, -0.02], [L - 0.02, y + 0.02, -0.02], [R + 0.02, y + 0.02, -0.02], [0, 0, -1], dark, dark, dark, dark);
      quad([L - 0.02, y + 0.02, 0.02], [R + 0.02, y + 0.02, 0.02], [R + 0.02, y + 0.02, -0.02], [L - 0.02, y + 0.02, -0.02], [0, 1, 0], dark, dark, dark, dark);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  return g;
}

function addBanners(data, group, paint, lamps, own) {
  const roads = data.roads.filter((r) => r.n && BANNER_ZONES.some((z) => z.test(r.n)));
  const items = [];
  lamps.spots.forEach(([x, z], i) => {
    let best = null, bd = Infinity;
    for (const r of roads) {
      for (let k = 0; k + 3 < r.p.length; k += 2) {
        const d = segDist(x, z, r.p[k], r.p[k + 1], r.p[k + 2], r.p[k + 3]) - r.w / 2;
        if (d < bd) { bd = d; best = [r, k]; }
      }
    }
    if (!best || bd > 2) return;
    const [r, k] = best, dx = r.p[k + 2] - r.p[k], dz = r.p[k + 3] - r.p[k + 1];
    items.push({ i, x, z, a: Math.atan2(dx, dz), v: BANNER_ZONES.findIndex((z) => z.test(r.n)) });
  });
  if (!items.length) return { count: 0, update() {} };

  const map = uploadOnce(new THREE.CanvasTexture(bannerArt()));
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  const mat = paint(new THREE.MeshStandardMaterial({ map, roughness: 0.85, side: THREE.FrontSide }));
  const paintCompile = mat.onBeforeCompile;
  mat.onBeforeCompile = (shader, renderer) => {
    paintCompile(shader, renderer);
    shader.uniforms.uWindTime = WIND.uWindTime;
    shader.uniforms.uWindStrength = WIND.uWindStrength;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aVariant;\nuniform float uWindTime;\nuniform float uWindStrength;')
      .replace('#include <uv_vertex>', '#include <uv_vertex>\nvMapUv.x += aVariant * 0.25;')
      .replace('#include <begin_vertex>', [
        '#include <begin_vertex>',
        'float flap = max( abs( position.x ) - 0.1, 0.0 ) * step( 2.22, position.y ) * step( position.y, 3.83 );',
        'transformed.z += sin( uWindTime * 2.6 + instanceMatrix[3].x * 0.37 + instanceMatrix[3].z * 0.21 + position.y * 1.8 + position.x * 3.0 ) * flap * ( 0.05 + 0.14 * uWindStrength );',
      ].join('\n'));
  };
  mat.customProgramCacheKey = () => 'paint-banner';

  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), p = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1);
  const tiles = new Map();
  for (const it of items) {
    it.m = m4.compose(p.set(it.x, heightAt(it.x, it.z), it.z), q.setFromAxisAngle(up, it.a), one).clone();
    const k = tileKey(it.x, it.z);
    if (!tiles.has(k)) tiles.set(k, []);
    tiles.get(k).push(it);
  }
  const sets = [...tiles.values()].map((list) => {
    const geo = bannerGeometry(), variant = new Float32Array(list.length);
    geo.setAttribute('aVariant', new THREE.InstancedBufferAttribute(variant, 1));
    const mesh = new THREE.InstancedMesh(geo, mat, list.length);
    mesh.name = 'banners';
    mesh.receiveShadow = true;
    mesh.count = 0;
    mesh.visible = false;
    group.add(mesh);
    own.objects.push(mesh);
    return { list, mesh, variant };
  });
  let fx = Infinity, fz = Infinity, downs = -1;
  return {
    count: items.length,
    update(focus) {
      if (!focus) return;
      const moved = Math.abs(focus.x - fx) + Math.abs(focus.z - fz) > 10;
      if (!moved && lamps.down.size === downs) return;
      fx = focus.x;
      fz = focus.z;
      downs = lamps.down.size;
      for (const { list, mesh, variant } of sets) {
        let n = 0;
        for (const it of list) {
          if (lamps.down.has(it.i) || Math.abs(it.x - fx) > BANNER_RANGE || Math.abs(it.z - fz) > BANNER_RANGE) continue;
          mesh.setMatrixAt(n, it.m);
          variant[n++] = it.v;
        }
        mesh.visible = n > 0;
        if (!n && !mesh.count) continue;
        mesh.count = n;
        uploadUsed(mesh, mesh.geometry.attributes.aVariant);
        mesh.computeBoundingSphere();
      }
    },
  };
}

function pylonSpots(data) {
  const ways = data.roads.filter((r) => r.n && inCore(r.p[0], r.p[1]));
  const spines = ways.filter((r) => SPINES.test(r.n));
  const trees = data.trees;
  const treeFree = (x, z) => !trees.some((t) => Math.abs(t[0] - x) < 2 && Math.abs(t[1] - z) < 2 && Math.hypot(t[0] - x, t[1] - z) < 1.8);
  const spots = [];
  const take = (x, z, a, title) => {
    if (!inCore(x, z) || spots.some((s) => Math.hypot(s.x - x, s.z - z) < 45)) return false;
    if (!isClear(x, z, 0.7) || !treeFree(x, z)) return false;
    spots.push({ x, z, a, title, post: spots.filter((q) => q.title).length % 2 === 1 });
    return true;
  };
  for (const s of spines) {
    for (let i = 0; i + 3 < s.p.length; i += 2) {
      const ax = s.p[i], az = s.p[i + 1], bx = s.p[i + 2], bz = s.p[i + 3], sl = Math.hypot(bx - ax, bz - az);
      if (sl < 0.5) continue;
      const ux = (bx - ax) / sl, uz = (bz - az) / sl;
      for (const o of ways) {
        if (o.n === s.n) continue;
        for (let j = 0; j + 3 < o.p.length; j += 2) {
          const cx = o.p[j], cz = o.p[j + 1], dx = o.p[j + 2], dz = o.p[j + 3];
          const rx = bx - ax, rz = bz - az, qx = dx - cx, qz = dz - cz, den = rx * qz - rz * qx;
          if (Math.abs(den) < 1e-6) continue;
          const t = ((cx - ax) * qz - (cz - az) * qx) / den, u = ((cx - ax) * rz - (cz - az) * rx) / den;
          if (t < 0 || t > 1 || u < 0 || u > 1) continue;
          const ql = Math.hypot(qx, qz) || 1;
          if (Math.abs(ux * qz / ql - uz * qx / ql) < 0.5) continue;
          const x = ax + rx * t, z = az + rz * t, title = short(s.n) + ' · ' + short(o.n);
          const back = o.w / 2 + 3, side = s.w / 2 + 1.1;
          for (const [f, l] of [[1, 1], [-1, -1], [1, -1], [-1, 1]]) {
            if (take(x + ux * back * f - uz * side * l, z + uz * back * f + ux * side * l, Math.atan2(ux, uz), title)) break;
          }
        }
      }
    }
  }
  const plazas = data.areas.filter((a) => a.t === 'plaza').map((a) => {
    let x = 0, z = 0, area = 0;
    for (let i = 0, j = a.p.length - 2; i < a.p.length; j = i, i += 2) area += a.p[j] * a.p[i + 1] - a.p[i] * a.p[j + 1];
    for (let i = 0; i < a.p.length; i += 2) { x += a.p[i]; z += a.p[i + 1]; }
    return { a, x: x / (a.p.length / 2), z: z / (a.p.length / 2), area: Math.abs(area) / 2 };
  }).filter((p) => p.area > 1200 && inCore(p.x, p.z)).sort((p, q) => q.area - p.area);
  for (const p of plazas) {
    for (let k = 0; k < 12; k++) {
      const ang = k * 2.399, r = 6 + k * 2, x = p.x + Math.cos(ang) * r, z = p.z + Math.sin(ang) * r;
      if (!pointInRing(p.a.p, x, z)) continue;
      if (spots.some((s) => Math.hypot(s.x - x, s.z - z) < 45) || !isClear(x, z, 0.7, p.a) || !treeFree(x, z)) continue;
      spots.push({ x, z, a: Math.atan2(p.x - x, p.z - z) + Math.PI / 2, title: null });
      break;
    }
  }
  return spots.slice(0, PYLONS);
}

function walker(g, x, y, h) {
  g.save();
  g.strokeStyle = WHITE;
  g.fillStyle = WHITE;
  g.lineWidth = h * 0.09;
  g.lineCap = 'round';
  g.lineJoin = 'round';
  g.beginPath();
  g.arc(x + h * 0.06, y + h * 0.09, h * 0.09, 0, Math.PI * 2);
  g.fill();
  g.beginPath();
  g.moveTo(x - h * 0.16, y + h * 0.5);
  g.lineTo(x - h * 0.06, y + h * 0.27);
  g.lineTo(x + h * 0.08, y + h * 0.3);
  g.lineTo(x + h * 0.16, y + h * 0.48);
  g.moveTo(x + h * 0.02, y + h * 0.27);
  g.lineTo(x - h * 0.02, y + h * 0.6);
  g.lineTo(x - h * 0.17, y + h * 0.95);
  g.moveTo(x - h * 0.02, y + h * 0.6);
  g.lineTo(x + h * 0.12, y + h * 0.75);
  g.lineTo(x + h * 0.15, y + h * 0.95);
  g.stroke();
  g.restore();
}

function pylonArt(data, spots, ids) {
  const named = data.buildings.filter((b) => b.n).map((b) => {
    let x = 0, z = 0;
    for (let i = 0; i < b.p.length; i += 2) { x += b.p[i]; z += b.p[i + 1]; }
    return { n: b.n, x: x / (b.p.length / 2), z: z / (b.p.length / 2) };
  });
  const blades = [];
  for (const s of spots) {
    if (!s.post) continue;
    s.blades = [];
    const ax = Math.round(s.a / (Math.PI / 2)) * (Math.PI / 2);
    for (const a of [ax, ax + Math.PI]) {
      const q = ((Math.round(a / (Math.PI / 2)) % 4) + 4) % 4;
      s.blades.push({ a, text: ['SOUTH', 'EAST', 'NORTH', 'WEST'][q], cell: blades.length });
      blades.push({ fill: WAY, text: ['SOUTH', 'EAST', 'NORTH', 'WEST'][q], walk: true });
    }
    const near = named.map((b) => ({ ...b, d: Math.hypot(b.x - s.x, b.z - s.z) })).filter((b) => b.d > 40 && b.d < 450).sort((a, b) => a.d - b.d);
    for (const b of near) {
      const a = Math.atan2(b.x - s.x, b.z - s.z);
      if (s.blades.some((o) => Math.abs(Math.atan2(Math.sin(o.a - a), Math.cos(o.a - a))) < 0.6)) continue;
      s.blades.push({ a, cell: blades.length });
      blades.push({ fill: BLUE, text: b.n, sub: Math.max(1, Math.round(b.d / 80)) + ' min' });
      if (s.blades.length >= 4) break;
    }
  }
  const cols = 8, rows = Math.ceil((spots.length + 1) / cols), idRows = Math.ceil(ids.length / 4), blRows = Math.ceil(blades.length * 2 / 4);
  const W = CW * cols, H = CH * rows + ID_H * idRows + BL_H * blRows;
  const { cv, g } = artCanvas(W, H);
  const S = 0.95, R = 118;
  spots.forEach((s, k) => {
    if (s.post) return;
    const ox = (k % cols) * CW, oy = Math.floor(k / cols) * CH;
    g.save();
    g.translate(ox, oy);
    g.fillStyle = BLUE;
    g.fillRect(0, 0, CW, CH);
    g.fillStyle = WAY;
    g.fillRect(0, 0, CW, 74);
    walker(g, 34, 14, 50);
    g.fillStyle = WHITE;
    g.font = 'bold 30px sans-serif';
    g.textAlign = 'left';
    g.fillText('UBC', 66, 50);
    if (s.title) {
      g.font = '17px sans-serif';
      g.fillText(s.title, 18, 100, CW - 36);
    }
    const mx = 10, my = 112, mw = CW - 20;
    g.fillStyle = '#e9ecef';
    g.fillRect(mx, my, mw, mw);
    g.save();
    g.beginPath();
    g.rect(mx, my, mw, mw);
    g.clip();
    g.translate(mx + mw / 2, my + mw / 2);
    g.strokeStyle = '#ffffff';
    g.lineCap = 'round';
    for (const r of data.roads) {
      if (Math.abs(r.p[0] - s.x) > 400 || Math.abs(r.p[1] - s.z) > 400) continue;
      g.lineWidth = Math.max(2, r.w * S);
      g.strokeStyle = r.t === 'road' ? '#c9ced3' : '#ffffff';
      g.beginPath();
      for (let i = 0; i < r.p.length; i += 2) g.lineTo((r.p[i] - s.x) * S, (r.p[i + 1] - s.z) * S);
      g.stroke();
    }
    g.fillStyle = '#9aa7b4';
    for (const b of data.buildings) {
      if (Math.abs(b.p[0] - s.x) > R * 1.6 || Math.abs(b.p[1] - s.z) > R * 1.6) continue;
      g.beginPath();
      for (let i = 0; i < b.p.length; i += 2) g.lineTo((b.p[i] - s.x) * S, (b.p[i + 1] - s.z) * S);
      g.fill();
    }
    g.fillStyle = '#d6332b';
    g.beginPath();
    g.arc(0, 0, 7, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = WHITE;
    g.lineWidth = 2;
    g.stroke();
    g.restore();
    g.fillStyle = BLUE;
    g.font = 'bold 15px sans-serif';
    g.fillText('N', mx + 8, my + 20);
    const near = named.map((b) => ({ ...b, d: Math.hypot(b.x - s.x, b.z - s.z) })).filter((b) => b.d < 400).sort((a, b) => a.d - b.d);
    const seen = new Set();
    let y = my + mw + 36;
    g.font = '16px sans-serif';
    for (const b of near) {
      if (seen.has(b.n) || y > CH - 30) continue;
      seen.add(b.n);
      g.fillStyle = WHITE;
      g.fillText(b.n, 18, y, CW - 90);
      g.fillStyle = SKY;
      g.textAlign = 'right';
      g.fillText(Math.max(10, Math.round(b.d / 10) * 10) + ' m', CW - 16, y);
      g.textAlign = 'left';
      y += 30;
    }
    g.restore();
  });
  const k = spots.length, ox = (k % cols) * CW, oy = Math.floor(k / cols) * CH;
  g.fillStyle = BLUE;
  g.fillRect(ox, oy, CW / 3, CH);
  g.fillStyle = '#b9b4aa';
  g.fillRect(ox + CW / 3, oy, CW / 3, CH);
  g.fillStyle = POLE;
  g.fillRect(ox + CW * 2 / 3, oy, CW / 3, CH);
  const by = CH * rows + ID_H * idRows;
  const bladeUV = blades.map((b, i) => [0, 1].map((back) => {
    const k = i * 2 + back, px = (k % 4) * BL_W, py = by + Math.floor(k / 4) * BL_H, tip = back ? 0 : BL_W;
    g.fillStyle = b.fill;
    g.fillRect(px, py, BL_W, BL_H);
    g.fillStyle = WHITE;
    g.textAlign = back ? 'right' : 'left';
    const tx = back ? px + BL_W - 24 : px + 24, room = BL_W - (b.walk ? 110 : 48);
    if (b.walk) {
      walker(g, px + Math.abs(tip - 52), py + 18, 60);
      g.font = 'bold 44px sans-serif';
      g.fillText(b.text, tx, py + 64, room);
    } else {
      let size = 36;
      g.font = 'bold ' + size + 'px sans-serif';
      while (size > 20 && g.measureText(b.text).width > room - 90) g.font = 'bold ' + (size -= 2) + 'px sans-serif';
      g.fillText(b.text, tx, py + BL_H / 2 + size * 0.35, room - 90);
      g.font = '24px sans-serif';
      g.textAlign = back ? 'left' : 'right';
      g.fillText(b.sub, back ? px + 24 : px + BL_W - 24, py + BL_H / 2 + 9);
    }
    return [px / W, 1 - (py + BL_H) / H, (px + BL_W) / W, 1 - py / H];
  }));
  const plate = ids.map((b, i) => {
    const px = (i % 4) * ID_W, py = CH * rows + Math.floor(i / 4) * ID_H;
    g.fillStyle = BLUE;
    g.fillRect(px, py, ID_W, ID_H);
    g.fillStyle = GOLD;
    g.fillRect(px + 20, py + 18, 6, ID_H - 36);
    g.fillStyle = WHITE;
    g.textAlign = 'left';
    let size = 34;
    g.font = 'bold ' + size + 'px sans-serif';
    while (size > 18 && g.measureText(b.n).width > ID_W - 60) g.font = 'bold ' + (size -= 2) + 'px sans-serif';
    g.fillText(b.n, 42, py + ID_H / 2 + size * 0.35, ID_W - 60);
    return [px / W, 1 - (py + ID_H) / H, (px + ID_W) / W, 1 - py / H];
  });
  return { cv, h: H, cols, rows, plate, bladeUV, solid: [(ox + CW / 6) / W, 1 - (oy + CH / 2) / H], stone: [(ox + CW / 2) / W, 1 - (oy + CH / 2) / H], pole: [(ox + CW * 5 / 6) / W, 1 - (oy + CH / 2) / H] };
}

/** A building-name plate in front of the main entrance of each named building in the core. */
function idSpots(data, avoid) {
  const doors = [];
  for (const kind of ['main', 'yes']) {
    const a = data.entrances?.[kind] || [];
    for (let i = 0; i + 1 < a.length; i += 2) doors.push([a[i], a[i + 1]]);
  }
  const trees = data.trees;
  const out = [], named = new Set();
  for (const b of data.buildings) {
    if (!b.n || named.has(b.n) || b.skip) continue;
    const p = b.p;
    if (!inCore(p[0], p[1])) continue;
    let best = null;
    for (const [dx, dz] of doors) {
      if (Math.abs(dx - p[0]) > 200 || Math.abs(dz - p[1]) > 200) continue;
      for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) {
        const d = segDist(dx, dz, p[j], p[j + 1], p[i], p[i + 1]);
        if (d < 2 && (!best || d < best.d)) {
          const ex = p[i] - p[j], ez = p[i + 1] - p[j + 1], l = Math.hypot(ex, ez) || 1;
          let nx = -ez / l, nz = ex / l;
          if (pointInRing(p, dx + nx * 0.5, dz + nz * 0.5)) { nx = -nx; nz = -nz; }
          best = { d, dx, dz, nx, nz };
        }
      }
    }
    if (!best) continue;
    for (const off of [4, 5.5, 3]) {
      const x = best.dx + best.nx * off - best.nz * 2.2, z = best.dz + best.nz * off + best.nx * 2.2;
      if (!isClear(x, z, 0.9) || trees.some((t) => Math.abs(t[0] - x) < 1.6 && Math.abs(t[1] - z) < 1.6)) continue;
      if (avoid.some((s) => Math.hypot(s.x - x, s.z - z) < 6) || out.some((s) => Math.hypot(s.x - x, s.z - z) < 6)) continue;
      named.add(b.n);
      out.push({ x, z, a: Math.atan2(best.nx, best.nz), n: b.n });
      break;
    }
    if (out.length >= IDS) break;
  }
  return out;
}

const tileKey = (x, z) => Math.floor(x / TILE) + '_' + Math.floor(z / TILE);

function addPylons(data, group, paint, own) {
  const spots = pylonSpots(data);
  const ids = idSpots(data, spots);
  const tiles = new Map();
  const bucket = (k) => tiles.get(k) || tiles.set(k, { spots: [], ids: [] }).get(k);
  for (const s of spots) bucket(tileKey(s.x, s.z)).spots.push(s);
  for (const s of ids) bucket(tileKey(s.x, s.z)).ids.push(s);
  for (const t of tiles.values()) pylonTile(data, group, paint, t.spots, t.ids, own);
  return spots.length + ids.length;
}

/**
 * A knocked-over wayfinding post (world/props.js, kind 'sign'): its pole and blades cut from its tile's mesh and drawn on
 * their own from the base. The methods are shared, so a post's record holds only its own numbers.
 */
const BLADE = {
  make() {
    const { mesh, a, b, keep } = this.post, A = mesh.geometry.attributes, pos = keep ? keep.slice() : A.position.array.slice(a * 3, b * 3);
    for (let i = 0; i < pos.length; i += 3) {
      pos[i] -= this.x;
      pos[i + 1] -= this.y;
      pos[i + 2] -= this.z;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(A.normal.array.slice(a * 3, b * 3), 3));
    g.setAttribute('uv', new THREE.BufferAttribute(A.uv.array.slice(a * 2, b * 2), 2));
    return new THREE.Mesh(g, mesh.material);
  },
  hide() {
    this.m ??= new THREE.Matrix4().makeTranslation(this.x, this.y, this.z);
    const P = this.post, attr = P.mesh.geometry.attributes.position;
    P.keep = attr.array.slice(P.a * 3, P.b * 3);
    attr.array.fill(0, P.a * 3, P.b * 3);
    attr.addUpdateRange(P.a * 3, (P.b - P.a) * 3);
    attr.needsUpdate = true;
  },
  show() {
    const P = this.post, attr = P.mesh.geometry.attributes.position;
    if (!P.keep) return;
    attr.array.set(P.keep, P.a * 3);
    P.keep = null;
    attr.addUpdateRange(P.a * 3, (P.b - P.a) * 3);
    attr.needsUpdate = true;
  },
  drop(obj) {
    obj.geometry.dispose();
  },
};

/** One 512 m tile's pylons and plates: a canvas atlas and one merged mesh. */
function pylonTile(data, group, paint, spots, ids, own) {
  const art = pylonArt(data, spots, ids);
  const pos = [], nrm = [], uv = [];
  const box = (m, w, h, d, cy, t) => {
    const g = new THREE.BoxGeometry(w, h, d).toNonIndexed().translate(0, cy, 0).applyMatrix4(m);
    const p = g.attributes.position.array, n = g.attributes.normal.array;
    for (let i = 0; i < p.length / 3; i++) { pos.push(p[i * 3], p[i * 3 + 1], p[i * 3 + 2]); nrm.push(n[i * 3], n[i * 3 + 1], n[i * 3 + 2]); uv.push(...t); }
  };
  const face = (m, k, z) => {
    const u0 = (k % art.cols) / art.cols, u1 = u0 + 1 / art.cols, v1 = 1 - Math.floor(k / art.cols) * CH / art.h, v0 = v1 - CH / art.h;
    const g = new THREE.PlaneGeometry(0.72, 1.8).toNonIndexed();
    if (z < 0) g.rotateY(Math.PI);
    g.translate(0, 1.35, z).applyMatrix4(m);
    const p = g.attributes.position.array, n = g.attributes.normal.array, t = g.attributes.uv.array;
    for (let i = 0; i < p.length / 3; i++) {
      pos.push(p[i * 3], p[i * 3 + 1], p[i * 3 + 2]);
      nrm.push(n[i * 3], n[i * 3 + 1], n[i * 3 + 2]);
      uv.push(u0 + t[i * 2] * (u1 - u0), v0 + t[i * 2 + 1] * (v1 - v0));
    }
  };
  const q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), one = new THREE.Vector3(1, 1, 1), p = new THREE.Vector3();
  const quad = (m, w, h, cx, cy, z, [u0, v0, u1, v1]) => {
    const g = new THREE.PlaneGeometry(w, h).toNonIndexed();
    if (z < 0) g.rotateY(Math.PI);
    g.translate(cx, cy, z).applyMatrix4(m);
    const pp = g.attributes.position.array, n = g.attributes.normal.array, t = g.attributes.uv.array;
    for (let i = 0; i < pp.length / 3; i++) {
      pos.push(pp[i * 3], pp[i * 3 + 1], pp[i * 3 + 2]);
      nrm.push(n[i * 3], n[i * 3 + 1], n[i * 3 + 2]);
      uv.push(u0 + t[i * 2] * (u1 - u0), v0 + t[i * 2 + 1] * (v1 - v0));
    }
  };
  const posts = [];
  spots.forEach((s, k) => {
    const y = heightAt(s.x, s.z);
    if (s.post) {
      const a = pos.length / 3;
      box(new THREE.Matrix4().makeTranslation(s.x, y, s.z), 0.11, 3.5, 0.11, 1.75, art.pole);
      box(new THREE.Matrix4().makeTranslation(s.x, y, s.z), 0.14, 0.06, 0.14, 3.5, art.pole);
      s.blades.forEach((b, i) => {
        const m = new THREE.Matrix4().compose(p.set(s.x, y + 3.15 - i * 0.27, s.z), q.setFromAxisAngle(up, b.a - Math.PI / 2), one);
        box(m, 0.12, 0.26, 0.12, 0, art.pole);
        const bm = m.clone().multiply(new THREE.Matrix4().makeTranslation(0.62, 0, 0));
        box(bm, 1.05, 0.2, 0.024, 0, art.solid);
        quad(bm, 1.05, 0.2, 0, 0, 0.0125, art.bladeUV[b.cell][0]);
        quad(bm, 1.05, 0.2, 0, 0, -0.0125, art.bladeUV[b.cell][1]);
      });
      posts.push({ shape: colliders.obb(s.x, s.z, 1, 0, 0.08, 0.08, y - 0.2, y + 3.5, POST, GROUP), a, b: pos.length / 3, x: s.x, y, z: s.z });
      reserve(s.x, s.z, 0.8);
      own.reserves.push([s.x, s.z, 0.8]);
      return;
    }
    const m = new THREE.Matrix4().compose(p.set(s.x, y, s.z), q.setFromAxisAngle(up, s.a), one);
    box(m, 0.95, 0.16, 0.42, 0.06, art.stone);
    box(m, 0.82, 2.35, 0.2, 1.2, art.solid);
    box(m, 0.86, 0.06, 0.24, 2.4, art.solid);
    face(m, k, 0.101);
    face(m, k, -0.101);
    colliders.obb(s.x, s.z, Math.cos(s.a), -Math.sin(s.a), 0.45, 0.14, y - 0.2, y + 2.45, POST, GROUP);
    reserve(s.x, s.z, 1.2);
    own.reserves.push([s.x, s.z, 1.2]);
  });
  ids.forEach((s, k) => {
    const y = heightAt(s.x, s.z), m = new THREE.Matrix4().compose(p.set(s.x, y, s.z), q.setFromAxisAngle(up, s.a), one);
    box(m, 1.9, 0.95, 0.32, 0.4, art.stone);
    const [u0, v0, u1, v1] = art.plate[k];
    for (const side of [1, -1]) {
      const g = new THREE.PlaneGeometry(1.8, 0.45).toNonIndexed();
      if (side < 0) g.rotateY(Math.PI);
      g.translate(0, 0.58, 0.161 * side).applyMatrix4(m);
      const pp = g.attributes.position.array, n = g.attributes.normal.array, t = g.attributes.uv.array;
      for (let i = 0; i < pp.length / 3; i++) {
        pos.push(pp[i * 3], pp[i * 3 + 1], pp[i * 3 + 2]);
        nrm.push(n[i * 3], n[i * 3 + 1], n[i * 3 + 2]);
        uv.push(u0 + t[i * 2] * (u1 - u0), v0 + t[i * 2 + 1] * (v1 - v0));
      }
    }
    colliders.obb(s.x, s.z, Math.cos(s.a), -Math.sin(s.a), 0.95, 0.16, y - 0.2, y + 0.88, ARCH, GROUP);
    reserve(s.x, s.z, 1.4);
    own.reserves.push([s.x, s.z, 1.4]);
  });
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.computeBoundingSphere();
  const map = uploadOnce(new THREE.CanvasTexture(art.cv));
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  const mesh = new THREE.Mesh(geo, paint(new THREE.MeshStandardMaterial({ map, roughness: 0.6 })));
  mesh.material.userData.plain = true;
  mesh.name = 'wayfinding';
  mesh.visible = false;
  mesh.receiveShadow = true;
  mesh.userData.at = [...spots, ...ids].map((s) => [s.x, s.z]);
  group.add(mesh);
  own.objects.push(mesh);
  own.pylons.push(mesh);
  for (const { shape, a, b, x, y, z } of posts) tag([shape], 'sign', { x, y, z, h: 3.6, m: null, model: 'wayfinding', post: { mesh, a, b, keep: null }, ...BLADE });
}

/** Campus pole banners on the lamps of the main malls and streets, wayfinding pylons at spine crossings and big plazas, and name plates at building entrances. */
export function addSignage({ data, group, paint, lamps }) {
  const own = { objects: [], reserves: [], colliders: GROUP, pylons: [] };
  const count = addPylons(data, group, paint, own);
  const banners = addBanners(data, group, paint, lamps, own);
  let fx = Infinity, fz = Infinity;
  return {
    objects: own.objects, reserves: own.reserves, colliders: GROUP, count, banners: banners.count,
    /** What the warm-up compiles (main.js warmMaterials): the pylon tiles' materials, which a knocked blade post falls on. */
    materials: own.pylons.map((m) => m.material),
    update(focus) {
      banners.update(focus);
      if (!focus || Math.abs(focus.x - fx) + Math.abs(focus.z - fz) < 10) return;
      fx = focus.x;
      fz = focus.z;
      for (const m of own.pylons) {
        m.visible = m.userData.at.some(([x, z]) => Math.hypot(x - fx, z - fz) < PYLON_RANGE);
      }
    },
  };
}
