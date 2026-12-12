import * as THREE from 'three';
import { QUALITY } from '../core/quality.js';

// The four teaching and prototyping bays immediately east of 6088, seen through
// the glass. Order from a student on site. Furniture and service drops from
// https://www.patkau.ca/projects/ubc-gordon-b-shrum-building and
// https://architecture49.com/en/blog/laboratory-design-at-ubc/.
// Coordinates are metres from the bay centre, its floor and the window, into the room.
// These are lit displays inside the solid shell, with no walkable floor or controls.
const ivory = 0xfff4e2, steel = 0x929699, dark = 0x323336, rubber = 0x16171b;
const yellow = 0xffbd27, white = 0xffffff, blue = 0x3a86a8;

export function addStudios(group, { front, grade }, start, pitch) {
  // One vertex-coloured batch. Give the rooms their own electric light so that
  // the canopy and the lab floors above don't black out the displays at dusk.
  const pos = [], rgb = [], indices = [], palette = new Map(), fine = QUALITY.level >= 2;
  let centre, floor;
  const quad = (colour, a, b, c, d, bottom = 1, top = bottom) => {
    if (!palette.has(colour)) palette.set(colour, new THREE.Color(colour));
    const tint = palette.get(colour), i = pos.length / 3;
    for (const [x, y, z] of [a, b, c, d]) pos.push(...front.P(centre + x, floor + y, -z));
    for (const v of [bottom, bottom, top, top]) rgb.push(tint.r * v, tint.g * v, tint.b * v);
    indices.push(i, i + 1, i + 2, i, i + 2, i + 3);
  };
  function panel(c, x, y, z, w, h, lo, hi) {
    const l = x - w / 2, r = x + w / 2;
    quad(c, [l, y, z], [r, y, z], [r, y + h, z], [l, y + h, z], lo, hi);
  }
  function slab(c, x, y, z, w, d, lo, hi) {
    const l = x - w / 2, r = x + w / 2, a = z - d / 2, b = z + d / 2;
    quad(c, [l, y, a], [r, y, a], [r, y, b], [l, y, b], lo, hi);
  }
  // Front, ends and top. The backs face the building core.
  function block(c, x, y, z, w, h, d) {
    const a = z - d / 2, b = z + d / 2;
    panel(c, x, y, a, w, h, 0.66, 0.86);
    for (const s of [x - w / 2, x + w / 2]) {
      quad(c, [s, y, a], [s, y, b], [s, y + h, b], [s, y + h, a], 0.42, 0.6);
    }
    slab(c, x, y + h, z, w, d);
  }
  function reel(x, y, z, radius, c, core) {
    const count = fine ? 12 : 6;
    const at = (i, r) => [x + Math.cos(i * Math.PI * 2 / count) * r, y + Math.sin(i * Math.PI * 2 / count) * r, z];
    for (let i = 0; i < count; i++) quad(c, at(i, radius), at(i + 1, radius), at(i + 1, core), at(i, core));
  }
  const half = pitch / 2;
  const floors = [];
  for (let i = 0; i < 4; i++) {
    centre = start + (i + 0.5) * pitch;
    // The pavement falls more than a metre towards the door. Each floor is
    // level, with the change hidden by its masonry sill and dividing piers.
    const [x, , z] = front.P(centre - half + 0.45, 0, 0);
    floor = grade({ x, z, nx: front.nx, nz: front.nz }) + 0.22;
    floors.push(floor);
    room(i);
    if (i >= 2) classroom(i);
    else if (i === 1) printers();
    else workshop();
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(rgb, 3));
  geo.setIndex(indices);
  const mat = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide });
  group.add(new THREE.Mesh(geo, mat));
  return { levels: floors, light: mat.color };

  function room(i) {
    const w = pitch - 0.66, back = 4.49, h = 3.48;
    slab(0xc4bdb1, 0, 0, back / 2, w, back, 0.76, 0.5);
    slab(0xbcbab3, 0, h, back / 2, w, back, 0.44, 1.17);
    panel(ivory, 0, 0, back, w, h, 0.23, 1.65);
    panel(0x837f76, 0, 0, back - 0.01, w, 0.14);
    panel(0xc0bbb1, 0, 3.26, 4.44, w, 0.22, 1.4, 0.52);
    for (const x of [-w / 2, w / 2]) {
      quad(ivory, [x, 0, 0], [x, 0, back], [x, h, back], [x, h, 0], 0.42, 0.96);
    }
    // Upper shelves, white cupboards and a dark presentation screen.
    const side = i % 2 ? -1 : 1;
    for (let j = 0; j < 7; j++) {
      const x = side * (0.38 + j * 0.55);
      panel(0xf7f5f1, x, 0.18, 4.3, 0.525, 1.64, 0.56, 1.03);
      if (fine) {
        panel(steel, x, 0.95, 4.276, 0.525, 0.013);
        panel(steel, x - 0.16, 0.79, 4.27, 0.076, 0.031);
      }
      panel(0xaba593, x, 1.83, 4.32, 0.51, 0.55, 0.78, 0.56);
      panel(steel, x - 0.16, 1.63, 4.285, 0.076, 0.031);
      if (fine && (i + j) % 3 === 1) block(0xbca585, x, 1.84, 4.27, 0.38, 0.3, 0.21);
    }
    block(white, side * 2.04, 2.38, 4.32, 3.9, 0.056, 0.26);
    if (i > 1) {
      block(dark, side * -2.04, 1.28, 4.32, 1.96, 1.13, 0.1);
      panel(0x283644, side * -2.04, 1.34, 4.25, 1.84, 1.01, 0.48, 1.6);
    }
    // Suspended linear lights and ceiling cord reels.
    for (const x of [-2.85, 0, 2.85]) {
      slab(white, x, 3.17, 2.36, 0.15, 4, 2.8);
      panel(white, x, 3.17, 0.36, 0.15, 0.06, 2.4);
      if (fine) {
        slab(steel, x + 0.26, 3.35, 2.4, 0.095, 4.05);
        for (const z of [1.2, 3.2]) panel(steel, x, 3.17, z, 0.026, 0.31);
      }
    }
    for (const x of [-3.4, -1.14, 1.14, 3.4]) {
      const z = 2.6, y = 2.99;
      panel(dark, x, y, z, 0.05, 0.48);
      reel(x, y, z - 0.01, 0.145, dark, 0.028);
      if (i === 0 || (i === 1 && x < 0)) {
        panel(yellow, x, 1.4, z, 0.025, y - 1.4);
        block(yellow, x, 1.38, z, 0.128, 0.12, 0.074);
      }
    }
    block(0xc6c6c2, 0, 3.21, 3.84, w, 0.14, 0.24);
    if (fine) block(ivory, 0, 3.2, 2.65, w, 0.1, 0.14);
  }

  function desk(x, z, width, depth) {
    // Soft bands of shade anchor the bench legs to the polished concrete.
    slab(0xa0978d, x, 0.003, z, width, depth, 0.69, 0.38);
    block(0x515456, x, 0.87, z, width, 0.073, depth);
    panel(ivory, x, 0.785, z - depth / 2 + 0.07, width - 0.21, 0.084);
    for (const s of [-1, 1]) {
      const leg = x + s * (width / 2 - 0.12);
      for (const d of [-1, 1]) {
        const t = z + d * (depth / 2 - 0.08);
        if (QUALITY.level === 0) panel(ivory, leg, 0, t, 0.064, 0.87);
        else block(ivory, leg, 0, t, 0.064, 0.87, 0.064);
      }
      if (fine) slab(0x595652, leg, 0.004, z, 0.15, depth);
    }
  }

  function stool(x, z, yaw) {
    const a = Math.cos(yaw), b = Math.sin(yaw);
    const p = (s, h, t) => [x + a * s - b * t, h, z + a * t + b * s];
    // A chamfered contact shadow beneath the casters.
    const shade = (s, d) => [x + s, 0.009, z + d];
    slab(0x81786c, x, 0.009, z, 0.56, 0.26, 0.68, 0.6);
    for (const s of [-1, 1]) {
      quad(0x81786c, shade(-0.28, s * 0.13), shade(0.28, s * 0.13), shade(0.12, s * 0.24), shade(-0.12, s * 0.24), 0.64, 0.98);
    }
    panel(0x37383a, x, 0.045, z, 0.06, 0.6);
    for (const s of [-1, 1]) {
      const d = s * 0.24;
      quad(dark, [x, 0.075, z], [x + d, 0.03, z + s * 0.12], [x + d, 0.077, z + s * 0.12], [x, 0.13, z]);
      panel(rubber, x + d, 0.009, z + s * 0.12, 0.055, 0.057);
      if (fine) quad(rubber, [x - 0.023, 0.1, z], [x + 0.02, 0.1, z], [x + 0.1 * s + 0.024, 0.016, z - 0.24 * s], [x + 0.1 * s - 0.024, 0.016, z - 0.24 * s]);
    }
    quad(rubber, p(-0.22, 0.635, -0.2), p(0.22, 0.635, -0.2), p(0.22, 0.635, 0.2), p(-0.22, 0.635, 0.2));
    quad(dark, p(-0.22, 0.58, -0.2), p(0.22, 0.58, -0.2), p(0.22, 0.64, -0.2), p(-0.22, 0.64, -0.2));
    quad(dark, p(-0.027, 0.62, -0.19), p(0.027, 0.62, -0.19), p(0.027, 0.93, -0.24), p(-0.027, 0.93, -0.24));
    quad(dark, p(-0.19, 0.8, -0.22), p(0.19, 0.8, -0.22), p(0.215, 1.03, -0.24), p(-0.215, 1.03, -0.24));
    quad(dark, p(-0.215, 1.03, -0.24), p(0.215, 1.03, -0.24), p(0.152, 1.11, -0.24), p(-0.152, 1.11, -0.24));
    if (!fine) return;
    quad(0xbbbbb5, p(-0.055, 1.03, -0.247), p(0.055, 1.03, -0.247), p(0.055, 1.063, -0.247), p(-0.055, 1.063, -0.247));
    const pt = (i, y) => [x + 0.22 * Math.cos(i * Math.PI / 4), y, z + 0.22 * Math.sin(i * Math.PI / 4)];
    for (let i = 0; i < 8; i++) quad(dark, pt(i, 0.25), pt(i + 1, 0.25), pt(i + 1, 0.275), pt(i, 0.275));
  }

  function classroom(i) {
    for (const x of [-2.06, 2.06]) {
      desk(x, 2.1, 3.45, 1.24);
      for (let j = 0; j < 4; j++) {
        const s = x + (j - 1.5) * 0.81, twist = Math.sin(7 * s + i);
        stool(s, 1.16 + twist * 0.12, twist * 0.53);
        if (QUALITY.level > 0 || j % 2) stool(s + 0.13, 3.12, Math.PI - twist * 0.68);
      }
    }
  }

  function printers() {
    // Two banks of four open gantries. Reels, carriages and sample prints sit
    // at different depths so the row reads through the glass as you walk by.
    for (const side of [-1, 1]) {
      desk(side * 1.9, 1.44, 3.67, 0.81);
      desk(side * 1.9, 3.3, 3.28, 0.88);
      for (let j = 0; j < 4; j++) {
        const x = side * (0.48 + j * 0.846), n = j + (side > 0 ? 4 : 0);
        const filament = [0xe99132, 0x52a0a5, 0xf2efe3, 0x6d92df, 0xe99032, 0x54ab83, 0x9b8ed0, 0xffb35d][n];
        const y = 1.21 + (n % 3) * 0.07;
        block(rubber, x, 0.945, 1.45, 0.57, 0.096, 0.52);
        block(steel, x, 1.055, 1.42, 0.42, 0.035, 0.37);
        for (const dx of [-0.232, 0.232]) block(dark, x + dx, 1.025, 1.49, 0.047, 0.50, 0.057);
        block(dark, x, 1.5, 1.49, 0.548, 0.057, 0.069);
        panel(rubber, x, y, 1.43, 0.46, 0.036);
        block(dark, x + (n % 2 ? 0.08 : -0.09), y - 0.048, 1.4, 0.113, 0.115, 0.103);
        panel(dark, x, 1.55, 1.49, 0.042, 0.13);
        if (fine) {
          const a = x + (n % 2 ? 0.08 : -0.09);
          panel(steel, a, y - 0.064, 1.37, 0.036, 0.024);
          quad(rubber, [x, 1.68, 1.47], [x + 0.013, 1.68, 1.47], [a + 0.013, y, 1.42], [a, y, 1.42]);
        }
        reel(x, 1.69, 1.46, 0.13, rubber, 0.032);
        reel(x, 1.69, 1.45, 0.098, filament, 0.062);
        panel(blue, x + 0.12, 0.963, 1.18, 0.135, 0.057);
        if (n % 3) block(filament, x - 0.05, 1.09, 1.39, 0.13, 0.06 + (n % 3) * 0.035, 0.13);
        if (!fine) continue;
        panel(steel, x - 0.208, 1.04, 1.45, 0.009, 0.45);
        panel(yellow, x - 0.214, 0.966, 1.18, 0.052, 0.049);
        panel(white, x + 0.105, 1.0, 1.172, 0.068, 0.011);
        panel(steel, x + 0.42, 0.95, 1.92, 0.022, 1.16);
      }
    }
    for (const x of [-2.75, 0.75, 2.75]) stool(x, 2.56, x);
    panel(steel, 0, 2.1, 1.92, 7.62, 0.026);
  }

  function workshop() {
    // Ceiling-mounted extraction arm over the left bench.
    const z = 2.08;
    block(ivory, -2.72, 2.99, z, 0.12, 0.49, 0.12);
    quad(white, [-2.77, 2.96, z], [-2.04, 2.23, z], [-1.94, 2.31, z], [-2.67, 3.04, z], 0.29, 1.85);
    quad(white, [-2.04, 2.23, z], [-2.63, 1.74, z], [-2.53, 1.64, z], [-1.94, 2.31, z], 0.29, 1.85);
    for (const [x, y] of [[-2.72, 3], [-1.99, 2.27], [-2.58, 1.69]]) {
      reel(x, y, z - 0.07, 0.095, 0x65666a, 0.045);
    }
    quad(ivory, [-2.8, 1.48, z], [-2.36, 1.48, z], [-2.53, 1.69, z], [-2.63, 1.69, z], 0.21, 1.72);
    panel(dark, -2.58, 1.46, z, 0.44, 0.026);
    if (fine) {
      panel(0xa39786, -1.5, 1.49, 4.41, 2.25, 0.92, 0.85, 1.18);
      for (let i = 0; i < 8; i++) {
        const x = -2.39 + i * 0.25, y = 1.65 + (i % 3) * 0.06;
        panel(dark, x, y, 4.38, 0.033, 2.19 - y);
        panel([yellow, blue, dark][i % 3], x, y, 4.36, 0.08, 0.19);
      }
      panel(steel, -1.5, 2.12, 4.35, 2.22, 0.035);
    }
    desk(-1.95, 1.95, 3.42, 1.32);
    desk(1.95, 2.15, 3.42, 1.32);
    desk(0, 3.68, 7.75, 0.77);
    for (const x of [-3.12, -2.44, 2.38, 3.06]) {
      block(yellow, x, 0.075, 3.64, 0.66, 0.78, 0.71);
      for (let i = 1; i < 5; i++) panel(0x70552c, x, i * 0.158 + 0.07, 3.28, 0.6, 0.021);
    }
    for (const x of [-2.76, -1.14, 1.09, 2.74]) {
      const z = x < 0 ? 1.95 : 2.15;
      slab(blue, x, 0.95, z, 1.16, 0.81);
      if (fine) {
        for (let j = -4; j <= 4; j++) slab(0xa7bfbc, x + 0.12 * j, 0.953, z, 0.006, 0.81);
        for (let j = -3; j <= 3; j++) slab(0xa7bfbc, x, 0.953, z + 0.12 * j, 1.16, 0.006);
      }
      stool(x + 0.13, z - 0.98, Math.sin(x) * 0.95);
      block(white, x + 0.25, 0.95, z, 0.32, 0.065, 0.21);
      if (fine) {
        slab(yellow, x - 0.26, 0.954, z - 0.18, 0.28, 0.061);
        block(steel, x - 0.15, 0.95, z + 0.25, 0.15, 0.105, 0.13);
      }
    }
    for (const x of [-2.68, -1.96, 0.18, 1.94]) {
      block(0xb8b7b3, x, 0.944, 3.6, 0.58, 0.34, 0.41);
      panel(0x213749, x - 0.05, 1.001, 3.38, 0.34, 0.221);
      for (const y of [1.04, 1.16]) panel(white, x + 0.18, y, 3.37, 0.055, 0.05);
    }
  }
}
