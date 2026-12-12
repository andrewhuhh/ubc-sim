import * as THREE from 'three';
import { heightAt } from '../world/terrain.js';
import { colliders, ARCH } from '../world/colliders.js';
import { reserve, LANDMARK } from '../world/clear.js';

// The UBC letters at University Boulevard and Wesbrook Mall: three freestanding polished-chrome capitals about 3 m tall on a low plinth at the east end of the
// University Boulevard median beside the MacIsaac Health Building, side on to the lanes and facing the junction down the boulevard.
// Where the median's lawn meets its paved east nose, centred across the median between UBC's measured road outlines (UBC Geodata
// landscape, z -642.0 to -633.5 here); a geotagged photo (Dec 2023, from about (-82.5, -637), facing 292 degrees) puts the
// letters 14 to 17 m off at about 282 degrees, within its GPS error of this.
export const UBC_SIGN = { x: -99, z: -637.8, name: 'UBC Sign', face: [0.975, -0.223] };
const GROUP = 'landmark:ubcsign';
const H = 3, W = 1.9, S = 0.56, D = 0.5, GAP = 0.35, PLINTH_H = 0.25;

const arc = (cx, cy, rx, ry, a0, a1, n = 14) => Array.from({ length: n + 1 }, (_, i) => [cx + Math.cos(a0 + ((a1 - a0) * i) / n) * rx, cy + Math.sin(a0 + ((a1 - a0) * i) / n) * ry]);
const poly = (pts, Cls = THREE.Shape) => new Cls(pts.map(([x, y]) => new THREE.Vector2(x, y)));

const LETTERS = {
  U() {
    const r = W / 2, shape = new THREE.Shape();
    shape.moveTo(0, H);
    shape.lineTo(0, r);
    shape.absarc(r, r, r, Math.PI, Math.PI * 2, false);
    shape.lineTo(W, H);
    shape.lineTo(W - S, H);
    shape.lineTo(W - S, r);
    shape.absarc(r, r, r - S, 0, Math.PI, true);
    shape.lineTo(S, H);
    return shape;
  },
  B() {
    const yl = 0.54 * H, xl = W - 0.62, xu = W - 0.74, rl = W - xl, ru = W - xu;
    const outline = [[0, 0], [xl, 0], ...arc(xl, yl / 2, rl, yl / 2, -Math.PI / 2, Math.PI / 2), [xu, yl], ...arc(xu, (yl + H) / 2, ru, (H - yl) / 2, -Math.PI / 2, Math.PI / 2), [0, H]];
    const shape = poly(outline);
    const hole = (y0, y1, xr, rx) => poly([[S, y0], [xr, y0], ...arc(xr, (y0 + y1) / 2, rx, (y1 - y0) / 2, -Math.PI / 2, Math.PI / 2), [S, y1]], THREE.Path);
    shape.holes.push(hole(S, yl - S * 0.55, xl, rl - S), hole(yl + S * 0.55, H - S, xu, ru - S));
    return shape;
  },
  C() {
    const a0 = 0.62, a1 = Math.PI * 2 - 0.62, rx = W / 2, ry = H / 2;
    const outer = arc(rx, ry, rx, ry, a0, a1, 28), inner = arc(rx, ry, rx - S, ry - S, a1, a0, 28);
    return poly([...outer, ...inner]);
  },
};

export function prepareUbcSign(data) {
  data.pois.push({ t: 'sign', x: UBC_SIGN.x, z: UBC_SIGN.z, n: UBC_SIGN.name });
}

export function addUbcSign({ M, merge, T }) {
  const chrome = M('#eef2f5', { roughness: 0.18, metalness: 0.4, emissive: '#555c61' });
  const stone = M('#8d8f90', { roughness: 0.8 });
  const Ch = merge(chrome), St = merge(stone);
  const { x, z } = UBC_SIGN, yaw = Math.atan2(UBC_SIGN.face[0], UBC_SIGN.face[1]);
  const total = W * 3 + GAP * 2, ux = Math.cos(yaw), uz = -Math.sin(yaw);
  const y = heightAt(x, z);
  const lows = [];
  for (let i = 0; i < 3; i++) {
    const s = -total / 2 + i * (W + GAP), cx = x + ux * (s + W / 2), cz = z + uz * (s + W / 2);
    lows.push(heightAt(cx, cz));
  }
  const base = Math.max(y, ...lows);
  ['U', 'B', 'C'].forEach((ch, i) => {
    const s = -total / 2 + i * (W + GAP), cx = x + ux * (s + W / 2), cz = z + uz * (s + W / 2);
    const g = new THREE.ExtrudeGeometry(LETTERS[ch](), { depth: D, bevelEnabled: true, bevelThickness: 0.07, bevelSize: 0.07, bevelSegments: 2, curveSegments: 10 });
    g.translate(-W / 2, 0, -D / 2);
    Ch.add(g, T(cx, base + PLINTH_H, cz, yaw));
    St.add(new THREE.BoxGeometry(W + 0.3, PLINTH_H + 0.1, D + 0.5), T(cx, base + (PLINTH_H - 0.1) / 2 + 0.05, cz, yaw));
    colliders.obb(cx, cz, ux, uz, W / 2 + 0.15, D / 2 + 0.25, base - 0.3, base + PLINTH_H + H, ARCH, GROUP);
    reserve(cx, cz, W / 2 + 0.8, LANDMARK);
  });
}
