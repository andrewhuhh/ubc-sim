// What a club race meetup and its checkpoints are built from: tents, banners, racks, a trail map board, a folding
// table and a club flag at the meetup, and the checkpoint markers a course's `posts` style picks (cones: a marshal's
// flag stand and a cone pair; flag: a volunteer's flag stand; tape: flagging tape on painted stakes either side of a
// trail; stake: a ribboned stake and a chalk mark). Geometry goes into kit.parts ([geometry, colour] pairs the caller
// merges); text goes on its own sign planes, added to kit.scene with their materials in kit.materials.
import * as THREE from 'three';
import { ground, post, frame, solid, beam } from '../kit/clubkit.js';
import { signMaterial } from '../kit/socialkit.js';

export const ORANGE = '#e8702a', WHITE = '#f1eee6', STEEL = '#5f6469';
const TIRE = '#1b1b1d', WOOD = '#6b4a2b', STAKE = '#b89a6a';

/** Where a checkpoint marker stands for gate g: beside the nearest of roads, on the side level with it. */
export function verge(g, roads, gap = 2.4) {
  let best = null;
  for (const r of roads) for (let i = 0; i + 3 < r.p.length; i += 2) {
    const ax = r.p[i], az = r.p[i + 1], dx = r.p[i + 2] - ax, dz = r.p[i + 3] - az, L2 = dx * dx + dz * dz;
    if (!L2) continue;
    const t = Math.max(0, Math.min(1, ((g.x - ax) * dx + (g.z - az) * dz) / L2)), d = Math.hypot(ax + dx * t - g.x, az + dz * t - g.z);
    if (!best || d < best.d) best = { d, cx: ax + dx * t, cz: az + dz * t, ux: dx / Math.sqrt(L2), uz: dz / Math.sqrt(L2), w: r.w || 8 };
  }
  const { cx, cz, ux, uz, w } = best || { cx: g.x, cz: g.z, ux: 1, uz: 0, w: 8 }, y = ground(cx, cz);
  const sides = [1, -1].map((s) => {
    const x = cx + uz * s * (w / 2 + gap), z = cz - ux * s * (w / 2 + gap);
    return { s, x, z, nx: uz * s, nz: -ux * s, off: Math.abs(ground(x, z) - y) };
  }).sort((a, b) => a.off - b.off);
  return { ...sides[0], cx, cz, ux, uz, w };
}

/** A cloth sign w x h metres in the colour bg with text on it, centred at p and facing heading rot. */
function cloth(kit, text, bg, w, h, p, rot) {
  const mat = signMaterial(512, Math.round((512 * h) / w), (g, cw, ch) => {
    g.fillStyle = bg;
    g.fillRect(0, 0, cw, ch);
    g.fillStyle = WHITE;
    g.font = '700 ' + Math.round(Math.min(ch * 0.5, 40)) + 'px system-ui, sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(text.toUpperCase(), cw / 2, ch / 2 + 2, cw * 0.94);
  });
  kit.materials.push(mat);
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
  sign.position.copy(p);
  sign.rotation.y = rot;
  kit.scene.add(sign);
}

/** A folding table, d metres in front of at ([x, z, heading]), solid to walk into. */
export function table({ parts }, at, d = 0) {
  const f = frame([at[0], at[1]], at[2]), y = f.o.y, t = f.pt(0, d);
  parts.push([new THREE.BoxGeometry(1.8, 0.05, 0.7).rotateY(f.h).translate(t.x, y + 0.74, t.z), WHITE]);
  for (const a of [-0.8, 0.8]) {
    const p = f.pt(a, d);
    parts.push([post(p.x, p.y, y + 0.72, p.z, 0.02, 4), STEEL]);
  }
  solid(f, 0, d, 1.8, 0.7, y, y + 0.78);
  return { f, y };
}

/** A club's pop-up tent ([x, z, heading]): four legs, a peaked roof in the club colour with its name on the front valance, a folding table and a clipboard. */
export function canopy(kit, at, club, color) {
  const { parts } = kit, f = frame([at[0], at[1]], at[2]), y = f.o.y, S = 1.5;
  for (const [a, b] of [[-S, -S], [S, -S], [-S, S], [S, S]]) {
    const p = f.pt(a, b);
    parts.push([post(p.x, p.y - 0.1, y + 2.4, p.z, 0.035), STEEL]);
  }
  parts.push([new THREE.ConeGeometry(S * Math.SQRT2 + 0.05, 0.7, 4, 1).rotateY(Math.PI / 4 + f.h).translate(f.o.x, y + 2.75, f.o.z), color]);
  for (const [a, b, rot] of [[0, S, 0], [0, -S, 0], [S, 0, Math.PI / 2], [-S, 0, Math.PI / 2]]) {
    const p = f.pt(a, b);
    parts.push([new THREE.BoxGeometry(3, 0.28, 0.03).rotateY(f.h + rot).translate(p.x, y + 2.27, p.z), color]);
  }
  table(kit, at, 0.3);
  const clip = f.pt(0.3, 0.3);
  parts.push([new THREE.BoxGeometry(0.24, 0.02, 0.32).rotateY(f.h + 0.3).translate(clip.x, y + 0.775, clip.z), '#8a6a44']);
  const front = f.pt(0, S + 0.02);
  cloth(kit, club, color, 2.6, 0.26, new THREE.Vector3(front.x, y + 2.27, front.z), f.h);
}

/** A club bike rack ([x, z, heading]): a steel rail on two legs with n road bikes side by side in the club colours. */
export function rack({ parts }, at, n, colors) {
  const f = frame([at[0], at[1]], at[2]), y = f.o.y, W = 0.75, x0 = (-(n - 1) * W) / 2;
  for (const a of [x0 - 0.5, -x0 + 0.5]) {
    const p = f.pt(a, 0.45);
    parts.push([post(p.x, y, y + 0.45, p.z, 0.025), STEEL]);
  }
  parts.push([beam(f.pt(x0 - 0.5, 0.45, y + 0.45), f.pt(-x0 + 0.5, 0.45, y + 0.45), 0.04, 0.04), STEEL]);
  solid(f, 0, 0, -2 * x0 + 1.2, 1.6, y, y + 1);
  for (let i = 0; i < n; i++) {
    const x = x0 + i * W, c = colors[i % colors.length], at3 = (d, h, s = 0) => f.pt(x + s, d, y + h);
    for (const d of [-0.52, 0.52]) {
      const p = at3(d, 0.34);
      parts.push([new THREE.TorusGeometry(0.33, 0.028, 6, 18).rotateY(Math.PI / 2 + f.h).translate(p.x, p.y, p.z), TIRE]);
    }
    const R = at3(-0.52, 0.34), F = at3(0.52, 0.34), BB = at3(-0.05, 0.32), S = at3(-0.2, 0.88), HT = at3(0.38, 0.92), HB = at3(0.43, 0.7);
    for (const [a, b] of [[BB, S], [S, HT], [BB, HB], [R, BB], [R, S], [HB, F], [HT, HB]]) parts.push([beam(a, b, 0.04, 0.04), c]);
    parts.push([beam(at3(0.36, 1.02, -0.22), at3(0.36, 1.02, 0.22), 0.03, 0.03), '#2b2e31']);
    const saddle = at3(-0.22, 0.95);
    parts.push([new THREE.BoxGeometry(0.13, 0.05, 0.26).rotateY(f.h).translate(saddle.x, saddle.y, saddle.z), '#222222']);
  }
}

/** A club banner strung between two poles ([x, z, heading]), facing the heading. */
export function bannerPoles(kit, at, club, color) {
  const f = frame([at[0], at[1]], at[2]), y = f.o.y;
  for (const a of [-1.7, 1.7]) {
    const p = f.pt(a, 0);
    kit.parts.push([post(p.x, p.y - 0.1, y + 2.6, p.z, 0.035), STEEL]);
  }
  kit.parts.push([new THREE.BoxGeometry(3.3, 0.7, 0.02).rotateY(f.h).translate(f.o.x - f.F.x * 0.02, y + 2.1, f.o.z - f.F.z * 0.02), color]);
  cloth(kit, club, color, 3.2, 0.62, new THREE.Vector3(f.o.x, y + 2.1, f.o.z), f.h);
}

/** A trail map board on two timber legs ([x, z, heading]): the loop drawn in orange over the forest trails. */
export function board(kit, at, title, color) {
  const f = frame([at[0], at[1]], at[2]), y = f.o.y;
  for (const a of [-0.6, 0.6]) {
    const p = f.pt(a, 0);
    kit.parts.push([new THREE.BoxGeometry(0.1, 2, 0.1).rotateY(f.h).translate(p.x, y + 1, p.z), WOOD]);
  }
  kit.parts.push([new THREE.BoxGeometry(1.5, 0.1, 0.3).rotateY(f.h).translate(f.o.x, y + 2.05, f.o.z), WOOD]);
  kit.parts.push([new THREE.BoxGeometry(1.3, 1, 0.05).rotateY(f.h).translate(f.o.x, y + 1.45, f.o.z), WOOD]);
  solid(f, 0, 0, 1.4, 0.2, y, y + 2);
  const mat = signMaterial(256, 192, (g, w, h) => {
    g.fillStyle = '#d9d3bf';
    g.fillRect(0, 0, w, h);
    g.fillStyle = color;
    g.fillRect(0, 0, w, 34);
    g.fillStyle = WHITE;
    g.font = '700 20px system-ui, sans-serif';
    g.textAlign = 'center';
    g.fillText(title.toUpperCase(), w / 2, 24, w - 12);
    g.strokeStyle = '#4d6b3c';
    g.lineWidth = 2;
    for (let i = 0; i < 9; i++) {
      g.beginPath();
      g.moveTo(10 + i * 30, 40);
      g.lineTo(20 + i * 26, h - 8);
      g.stroke();
    }
    g.strokeStyle = ORANGE;
    g.lineWidth = 5;
    g.beginPath();
    g.moveTo(60, 60);
    g.bezierCurveTo(220, 40, 230, 170, 140, 175);
    g.bezierCurveTo(30, 180, 120, 110, 60, 60);
    g.stroke();
  });
  kit.materials.push(mat);
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 0.9), mat);
  sign.position.set(f.o.x + f.F.x * 0.03, y + 1.45, f.o.z + f.F.z * 0.03);
  sign.rotation.y = f.h;
  kit.scene.add(sign);
}

/** A club flag on a pole ([x, z, heading]) with the club's name on the cloth. */
export function clubFlag(kit, at, club, color) {
  const f = frame([at[0], at[1]], at[2]), y = f.o.y;
  kit.parts.push([post(f.o.x, y - 0.1, y + 3.4, f.o.z, 0.03), STEEL]);
  kit.parts.push([new THREE.BoxGeometry(0.5, 0.06, 0.5).translate(f.o.x, y + 0.03, f.o.z), '#3a3d40']);
  const p = f.pt(0.9, 0, y + 2.85);
  cloth(kit, club, color, 1.7, 0.9, p, f.h);
  const back = p.clone().addScaledVector(f.F, -0.01);
  kit.parts.push([new THREE.BoxGeometry(1.7, 0.9, 0.005).rotateY(f.h).translate(back.x, back.y, back.z), color]);
}

/** Checkpoint markers by style, each given the verge point v from verge() and the course's colour. */
export const POSTS = {
  /** A car meet's marshal post: an orange flag stand and a cone pair at the road's edge. */
  cones(parts, v) {
    POSTS.flag(parts, v, ORANGE);
    for (const s of [-1.6, 1.6]) {
      const x = v.x - v.nx * 1.4 + v.ux * s, z = v.z - v.nz * 1.4 + v.uz * s, cy = ground(x, z);
      parts.push([new THREE.ConeGeometry(0.16, 0.46, 8).translate(x, cy + 0.23, z), ORANGE]);
      parts.push([new THREE.CylinderGeometry(0.095, 0.115, 0.07, 8).translate(x, cy + 0.27, z), WHITE]);
    }
  },
  /** A volunteer's flag stand on the verge, flying the club colour. */
  flag(parts, v, color) {
    const y = ground(v.x, v.z);
    parts.push([post(v.x, y - 0.1, y + 2.1, v.z, 0.03), STEEL]);
    parts.push([new THREE.BoxGeometry(0.5, 0.06, 0.5).translate(v.x, y + 0.03, v.z), '#3a3d40']);
    parts.push([new THREE.BoxGeometry(0.02, 0.4, 0.62).rotateY(Math.atan2(v.ux, v.uz)).translate(v.x + v.ux * 0.32, y + 1.86, v.z + v.uz * 0.32), color]);
  },
  /** Orange flagging tape between two painted stakes on each edge of the trail. */
  tape(parts, v, color) {
    for (const s of [1, -1]) {
      const ex = v.cx + v.nx * s * (v.w / 2 + 0.5), ez = v.cz + v.nz * s * (v.w / 2 + 0.5), ends = [];
      for (const a of [-0.7, 0.7]) {
        const x = ex + v.ux * a, z = ez + v.uz * a, y = ground(x, z);
        parts.push([new THREE.BoxGeometry(0.06, 1.2, 0.06).translate(x, y + 0.5, z), STAKE]);
        parts.push([new THREE.BoxGeometry(0.07, 0.18, 0.07).translate(x, y + 1.02, z), color]);
        ends.push(new THREE.Vector3(x, y + 0.95, z));
      }
      parts.push([beam(ends[0], ends[1], 0.01, 0.05), ORANGE]);
    }
  },
  /** A ribboned stake on the verge and a chalk line across the path. */
  stake(parts, v, color) {
    const y = ground(v.x, v.z), a = Math.atan2(v.ux, v.uz);
    parts.push([new THREE.BoxGeometry(0.06, 1.1, 0.06).translate(v.x, y + 0.45, v.z), STAKE]);
    parts.push([new THREE.BoxGeometry(0.02, 0.3, 0.14).rotateY(a).translate(v.x + v.ux * 0.08, y + 0.82, v.z + v.uz * 0.08), color]);
    parts.push([new THREE.BoxGeometry(Math.min(v.w, 3) * 0.8, 0.015, 0.12).rotateY(a + Math.PI / 2).translate(v.cx, ground(v.cx, v.cz) + 0.02, v.cz), WHITE]);
  },
};
