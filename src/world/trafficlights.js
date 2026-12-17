import * as THREE from 'three';
import { Acc } from '../buildings/buildkit.js';
import { QUALITY } from '../core/quality.js';
import { addEmitter } from '../render/emitters.js';
import { paintMaterial } from '../render/paint.js';
import { heightAt } from './terrain.js';
import { KINDS, addAnchor } from './anchors.js';
import { colliders, POST } from './colliders.js';
import { box, prism } from './streetlights.js';
import { controllers, axisOf, light, walk, classWidth } from './signals.js';
import { claimUpload } from '../core/framebudget.js';
import { roadDepth } from './clear.js';
import { tag } from './props.js';

const TILE = 512, SLOTS = 12, ATTRS = { position: 3, normal: 3, color: 3, aSig: 3 };
const POLE_H = KINDS.signal.h, POLE_R = 0.14, ARM_Y = 6.05, PED_Y = 2.9, LENS_Y = [-0.94, -0.66, -0.38];
const KIND = { red: 1, amber: 2, green: 3, walk: 4, hand: 5 };
const GLOW = ['#38f0a8', '#ffb424', '#ff3a22'], WALK_GLOW = '#f2f4ff', HAND_GLOW = '#ff8a20';
const _m = new THREE.Matrix4();

/**
 * A knocked-over signal leg (world/props.js, kind 'signal'): its pole, arm and heads, cut from its junction's mesh and
 * drawn on its own from its base with the lenses dark. The methods are shared, so a leg's record holds only its own numbers.
 */
const LEG = {
  make() {
    const { P, a, b } = this.leg, n = b - a, pos = new Float32Array(n * 3), nrm = new Float32Array(P.nrm.slice(a * 3, b * 3)), col = new Float32Array(P.col.slice(a * 3, b * 3));
    for (let i = 0; i < n; i++) {
      pos[i * 3] = P.pos[(a + i) * 3] - this.x;
      pos[i * 3 + 1] = P.pos[(a + i) * 3 + 1] - this.y;
      pos[i * 3 + 2] = P.pos[(a + i) * 3 + 2] - this.z;
      if (P.sig[(a + i) * 2 + 1] > 0) for (let k = 0; k < 3; k++) col[i * 3 + k] *= 0.18;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.setAttribute('aSig', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    return new THREE.Mesh(g, this.leg.mat);
  },
  hide() {
    this.m ??= new THREE.Matrix4().makeTranslation(this.x, this.y, this.z);
    this.leg.down = true;
    this.leg.draw();
  },
  show() {
    this.leg.down = false;
    this.leg.draw();
  },
  drop(obj) {
    obj.geometry.dispose();
  },
};

const SIG_VERT = 'attribute vec3 aSig;\nvarying vec3 vSig;';
const SIG_FRAG = 'uniform vec4 uSig[' + SLOTS + '];\nvarying vec3 vSig;';
// Lens kinds read their channel's state: vehicle 0 green, 1 amber, 2 red; pedestrian 0 walk, 1 or 2 the hand, 3 dark.
const SIG_LIT = `
if ( vSig.z > 0.5 ) {
  vec4 st = uSig[ int( vSig.x + 0.5 ) ];
  float s = vSig.y < 0.5 ? st.x : vSig.y < 1.5 ? st.y : vSig.y < 2.5 ? st.z : st.w;
  float on = vSig.z < 1.5 ? float( abs( s - 2.0 ) < 0.5 ) : vSig.z < 2.5 ? float( abs( s - 1.0 ) < 0.5 )
    : vSig.z < 4.5 ? float( s < 0.5 ) : float( s > 0.5 && s < 2.5 );
  totalEmissiveRadiance += diffuseColor.rgb * on * 2.5;
  diffuseColor.rgb *= 0.18 + 0.82 * on;
}`;

function signalMaterial(uSig) {
  const mat = paintMaterial(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.35 }));
  const base = mat.onBeforeCompile, key = mat.customProgramCacheKey();
  mat.onBeforeCompile = (shader, renderer) => {
    base(shader, renderer);
    shader.uniforms.uSig = uSig;
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\n' + SIG_VERT).replace('#include <begin_vertex>', '#include <begin_vertex>\nvSig = aSig;');
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\n' + SIG_FRAG).replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n' + SIG_LIT);
  };
  mat.customProgramCacheKey = () => key + '-signal';
  return mat;
}

function disc(A, cx, cy, z, r, c, kind) {
  const ex = [0, 0, kind];
  for (let k = 0; k < 10; k++) {
    const a0 = (k / 10) * Math.PI * 2, a1 = ((k + 1) / 10) * Math.PI * 2;
    A.tri([cx, cy, z], [cx + Math.cos(a0) * r, cy + Math.sin(a0) * r, z], [cx + Math.cos(a1) * r, cy + Math.sin(a1) * r, z], [0, 0, 1], c, ex, ex, ex);
  }
}

// Parts in a local frame: heads hang from y 0 with their lenses facing +z; the arm runs along +x for 1 m.
function templates() {
  const make = (fn) => {
    const A = new Acc(ATTRS);
    A.ex = [0, 0, 0];
    fn(A);
    return A.arrays();
  };
  const metal = new THREE.Color('#5d6266'), dark = new THREE.Color('#1b1d1f'), yellow = new THREE.Color('#c9a227');
  return {
    pole: make((A) => {
      prism(A, 0, 0, 0.16, 0.16, -0.1, 0.6, metal, 8, false);
      prism(A, 0, 0, 0.12, 0.1, 0.6, POLE_H, metal, 8);
    }),
    arm: make((A) => box(A, 0, 1, ARM_Y - 0.07, ARM_Y + 0.07, -0.06, 0.06, metal)),
    head: make((A) => {
      box(A, -0.04, 0.04, -0.12, 0, -0.04, 0.04, dark);
      box(A, -0.2, 0.2, -1.2, -0.12, -0.15, 0.13, yellow);
      box(A, -0.3, 0.3, -1.3, -0.02, -0.17, -0.15, dark);
      [['red', '#ff3a22', -0.38], ['amber', '#ffb424', -0.66], ['green', '#38f0a8', -0.94]].forEach(([k, c, y]) => {
        box(A, -0.15, 0.15, y + 0.1, y + 0.13, 0.13, 0.3, dark);
        disc(A, 0, y, 0.135, 0.11, new THREE.Color(c), KIND[k]);
      });
    }),
    ped: make((A) => {
      box(A, -0.2, 0.2, -0.3, 0.3, -0.12, 0.12, dark);
      A.ex = [0, 0, KIND.hand];
      box(A, -0.15, 0.15, 0.02, 0.26, 0.12, 0.125, new THREE.Color(HAND_GLOW));
      A.ex = [0, 0, KIND.walk];
      box(A, -0.15, 0.15, -0.26, -0.02, 0.12, 0.125, new THREE.Color(WALK_GLOW));
    }),
  };
}

/**
 * Where a leg's pole stands, as [along, kerb]: `along` m out along the leg (ux, uz) from (ax, az) and `kerb` m to the
 * right of it, stepped back from the junction, then out from the kerb, until it is off every carriageway (world/clear.js
 * roadDepth: a divided road's other half, a crossing road); null when nothing within reach is.
 */
function poleSpot(ax, az, ux, uz, along, kerb) {
  const clear = (a, k) => roadDepth(ax + ux * a + uz * k, az + uz * a - ux * k, POLE_R).d <= 0;
  for (let k = 0; k <= 3; k += 0.5) for (let a = 0; a <= 15; a += 0.5) if (clear(along + a, kerb + k)) return [along + a, kerb + k];
  return null;
}

/**
 * Traffic lights at the signalled junctions and pedestrian signals in `data.ctl` (world/signals.js): a pole on the right kerb
 * of every incoming leg at its stop line, a mast arm over the incoming lanes with a head per lane facing the traffic, and
 * a pedestrian head facing across the road. The controllers nearest the player (up to SLOTS, within the lamp range) share
 * one mesh rebuilt when that set changes, so they cost one draw; the lenses light in the shader from a uniform of each
 * controller's state, set from the server's clock. Each head has a glow-only emitter that takes its lit colour at night;
 * no lights of their own. Pole colliders are grouped per 512 m tile.
 */
export function addTrafficLights({ data, group }) {
  const list = controllers(data.ctl), T = templates(), parts = [], emitters = [], groups = new Set();
  const v = new THREE.Vector3(), n = new THREE.Vector3(), nm = new THREE.Matrix3(), m = new THREE.Matrix4(), s = new THREE.Matrix4();
  const turn = (fx, fz) => Math.atan2(fx, fz);
  for (const J of list) {
    const P = { J, pos: [], nrm: [], col: [], sig: [], heads: [], legs: [], at: -1 };
    const put = (tpl, mat, channel) => {
      nm.getNormalMatrix(mat);
      const p = tpl.position, q = tpl.normal, c = tpl.color, g = tpl.aSig;
      for (let i = 0; i < p.length; i += 3) {
        v.set(p[i], p[i + 1], p[i + 2]).applyMatrix4(mat);
        n.set(q[i], q[i + 1], q[i + 2]).applyMatrix3(nm).normalize();
        P.pos.push(v.x, v.y, v.z);
        P.nrm.push(n.x, n.y, n.z);
        P.col.push(c[i], c[i + 1], c[i + 2]);
        P.sig.push(channel, g[i + 2]);
      }
    };
    const grp = 'signal:' + Math.floor(J.x / TILE) + ',' + Math.floor(J.z / TILE);
    groups.add(grp);
    const legs = [];
    for (const l of J.legs) {
      if (!l[5] || (!J.ped && classWidth(l) < 6)) continue;
      if (legs.some((o) => o[2] * l[2] + o[3] * l[3] > 0.9 && Math.hypot(o[0] - l[0], o[1] - l[1]) < 8)) continue;
      legs.push(l);
    }
    for (const [ax, az, ux, uz, w] of legs) {
      const leg = { P, a: P.pos.length / 3, b: 0, down: false, mat: null, draw: null };
      const one = J.legs.some((o) => !o[5] && o[2] * ux + o[3] * uz > 0.9), rx = uz, rz = -ux;
      const spot = poleSpot(ax, az, ux, uz, Math.max(J.ped ? 3 : 4, J.r - ((ax - J.x) * ux + (az - J.z) * uz)), w / 2 + 0.9);
      if (!spot) continue;
      const [along, kerb] = spot, px = ax + ux * along + rx * kerb, pz = az + uz * along + rz * kerb, y = heightAt(px, pz);
      const offs = one ? (w >= 9 ? [w / 4, -w / 4] : [0]) : w >= 11 ? [w / 8, (3 * w) / 8] : [w / 4];
      const reach = kerb - Math.min(...offs) + 0.4, axis = axisOf(J, ux, uz);
      put(T.pole, m.makeTranslation(px, y, pz), 0);
      put(T.arm, m.makeRotationY(Math.atan2(rz, -rx)).premultiply(s.makeTranslation(px, y, pz)).multiply(s.makeScale(reach, 1, 1)), 0);
      for (const o of offs) {
        const hx = ax + ux * along + rx * o, hz = az + uz * along + rz * o, base = y + ARM_Y - 0.07;
        put(T.head, m.makeRotationY(turn(ux, uz)).premultiply(s.makeTranslation(hx, base, hz)), axis);
        const e = addEmitter({ x: hx + ux * 0.3, y: base - 0.38, z: hz + uz * 0.3, color: GLOW[2], power: 0, halo: 0.7, rank: 0.4, on: 0 });
        emitters.push(e);
        P.heads.push({ e, channel: axis, ped: false, base, leg });
      }
      const qx = px - rx * 0.25, qz = pz - rz * 0.25;
      put(T.ped, m.makeRotationY(turn(-rx, -rz)).premultiply(s.makeTranslation(qx, y + PED_Y, qz)), 2 + axis);
      const e = addEmitter({ x: qx - rx * 0.25, y: y + PED_Y, z: qz - rz * 0.25, color: HAND_GLOW, power: 0, halo: 0.4, rank: 0.3, on: 0 });
      emitters.push(e);
      P.heads.push({ e, channel: 2 + axis, ped: true, leg });
      leg.b = P.pos.length / 3;
      P.legs.push(leg);
      tag([colliders.cyl(px, pz, POLE_R, y - 0.2, y + POLE_H, POST, grp)], 'signal', { x: px, y, z: pz, h: POLE_H, m: null, model: 'signal', leg, ...LEG });
      addAnchor('signal', px, y, pz);
    }
    parts.push(P);
  }
  const uSig = { value: Array.from({ length: SLOTS }, () => new THREE.Vector4(2, 2, 2, 2)) };
  const mesh = new THREE.Mesh(new THREE.BufferGeometry(), signalMaterial(uSig));
  mesh.material.userData.plain = true;
  mesh.material.userData.plain = true;
  mesh.name = 'traffic-lights';
  mesh.castShadow = true;
  mesh.frustumCulled = false;
  mesh.visible = false;
  group.add(mesh);
  for (const P of parts) {
    for (const leg of P.legs) {
      leg.mat = mesh.material;
      leg.draw = () => {
        if (P.at < 0) return;
        const attr = mesh.geometry.attributes.position, o = (P.at + leg.a) * 3, n = (leg.b - leg.a) * 3;
        if (leg.down) attr.array.fill(0, o, o + n);
        else attr.array.set(P.pos.slice(leg.a * 3, leg.b * 3), o);
        attr.addUpdateRange(o, n);
        attr.needsUpdate = true;
      };
    }
  }
  let near = [], key = '';
  const rebuild = () => {
    const size = near.reduce((a, P) => a + P.pos.length, 0), pos = new Float32Array(size), nrm = new Float32Array(size), col = new Float32Array(size), sig = new Float32Array(size);
    let o = 0;
    for (const P of parts) P.at = -1;
    near.forEach((P, slot) => {
      pos.set(P.pos, o);
      P.at = o / 3;
      for (const leg of P.legs) if (leg.down) pos.fill(0, o + leg.a * 3, o + leg.b * 3);
      nrm.set(P.nrm, o);
      col.set(P.col, o);
      for (let i = 0, k = o; i < P.sig.length; i += 2, k += 3) sig.set([slot, P.sig[i], P.sig[i + 1]], k);
      o += P.pos.length;
    });
    mesh.geometry.dispose();
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.setAttribute('aSig', new THREE.BufferAttribute(sig, 3));
    mesh.geometry = g;
    mesh.visible = near.length > 0;
  };
  let fx = Infinity, fz = Infinity;
  return {
    count: list.length,
    emitters,
    groups: [...groups],
    materials: [mesh.material],
    /** Keeps the nearest controllers in the mesh and sets their lights from server time `ms`. */
    update(focus, ms) {
      if (!focus) return;
      if (Math.abs(focus.x - fx) + Math.abs(focus.z - fz) > 16) {
        fx = focus.x;
        fz = focus.z;
        const R = QUALITY.lampFar + 60, d = (P) => Math.hypot(P.J.x - fx, P.J.z - fz);
        const next = parts.filter((P) => d(P) < R).sort((a, b) => d(a) - d(b)).slice(0, SLOTS);
        const k = next.map((P) => P.J.id).join(',');
        if (k !== key) {
          if (claimUpload(next.reduce((a, P) => a + P.pos.length * 4, 0) * 4)) {
            for (const P of near) if (!next.includes(P)) for (const h of P.heads) h.e.on = 0;
            key = k;
            near = next;
            rebuild();
          } else fx = Infinity;
        }
      }
      const t = ms / 1000, blink = ms % 1000 < 500;
      near.forEach((P, i) => {
        const J = P.J, w0 = walk(J, 0, t), w1 = walk(J, 1, t), st = uSig.value[i];
        st.set(light(J, 0, t), light(J, 1, t), w0 === 1 && !blink ? 3 : w0, w1 === 1 && !blink ? 3 : w1);
        for (const h of P.heads) {
          if (h.leg.down) {
            h.e.on = 0;
            continue;
          }
          const c = st.getComponent(h.channel);
          if (h.ped) {
            h.e.on = c === 3 ? 0 : 1;
            h.e.color = c === 0 ? WALK_GLOW : HAND_GLOW;
          } else {
            h.e.on = 1;
            h.e.color = GLOW[c];
            h.e.y = h.base + LENS_Y[c];
          }
        }
      });
    },
  };
}
