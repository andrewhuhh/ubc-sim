import * as THREE from 'three';
import { paintMaterial } from '../../render/paint.js';
import { frontOf, faceDir, closetOf, switchOf } from './zones.js';
import { bedOf } from './decorfit.js';

// How a residence room looks in its realm (units.js; tools/capture.js ?unit= draws it alone). The realm is the whole
// frame while the player is in it, so the room spends what the outdoors can't: the plan's boxes (unitplan.js) bevelled
// and segmented, furniture given its parts (drawer fronts, wardrobe and cabinet doors, handles, heater fins, desk legs,
// skirting), textured wood, floor, walls and fabric, a contact shade where surfaces meet the walls, floor and ceiling,
// and a warm ceiling light and the window's daylight baked per vertex with soft shadows. No real lights and no new
// programs on entering: the materials and textures are made once and warmed behind the loader (units.js `materials`),
// and only the room's geometry is built on entering and disposed on leaving. Room-local metres: x = s - W/2, y up, z = -t.

/** The outer walls' thickness (m), the plaques the display hooks hang on (across, high). */
export const WALL = 0.12;
export const PLAQUE = [0.36, 0.44];
const FRAME = '#c8a57a', CEILING = '#f7f6f2', DOOR = '#c49a68', TRIM = '#d9d4ca', STEEL = '#9aa0a6', GLASS = '#a9c6d8';
/** A box's edge radius (m) by finish, capped at a third of its thinnest side. */
const BEVEL = { wood: 0.012, fabric: 0.05, plain: 0.01, metal: 0.006 };
/** Metres one texture repeat covers, by finish. */
const TILE = { wood: 1.2, planks: 2.4, carpet: 0.6, wall: 2, fabric: 0.3, plain: 2 };
/** The contact shade: the light left where a surface meets a wall, the floor or the ceiling, fading out over `span` m. */
const SHADE = { floor: 0.5, span: 0.45 };
/**
 * The baked lights, scaled per room by the materials: the warm ceiling light (strength, colour), `drop` m under the
 * ceiling in a `shade` m fitting, and the window's daylight at full sun, where `sun` is the sky's full sun intensity.
 */
const CEILING_LIGHT = { power: 7, color: '#ffd6a6', drop: 0.2, shade: 0.42 };
const DAYLIGHT = { power: 5, color: '#e6eeff', sun: 2.4 };
/**
 * The window's light through the day (roomSky): the warm low sun of dawn and dusk, around these hours (centre, half
 * width, h), and the moonlight that stays at night, a share of the daylight's power, so a dark room is dim, not black.
 * `pane` is the glass's sky colour by day, at golden hour and at night. OFF is the ceiling light's bake share when switched off.
 */
const WINDOW = { dawn: [6.5, 1.6], dusk: [18.8, 1.8], gold: '#ffb27a', moon: '#8fa3d6', moonPower: 0.1, pane: ['#cfe3f6', '#ffb37a', '#1c2a4a'] };
const OFF = { warm: 0.03, fixture: 0.03 };
/** The bake: shell cell size (m), the fitting's sample radius (m), and the falloff's softening (m²) near a source. */
const BAKE = { cell: 0.2, disc: 0.3, soft: 0.6 };
/** What the room gives off on its own, so corners the lights miss aren't black (units.js's flat look used #3a3832). */
const GLOW = '#24221e';
/** The paint's spreading edge (m): its soft blend and the darker wet band behind it. */
const PAINT_EDGE = { soft: 0.12, wet: 0.45 };
/** The storage doors: how far they swing open (rad) over `time` s, the dark inside's colour and depth (m) behind them. */
const CLOSET = { open: Math.PI * 0.5, time: 0.25, dark: '#2a241d', inside: 0.004 };

/** A plan box with the unit's paint, [s, t, y, w, h, d, colour, solid, part]; part names what it is (unitplan.js). */
export function roomBoxes(P, wall = P.wall) {
  const [W, D, H] = P.size, [ds, dw] = P.door, out = P.boxes.map((b) => (b[6] === 'wall' ? [...b.slice(0, 6), wall, b[7], b[8] ?? 'wall'] : b));
  out.push([W / 2, D / 2, -0.02, W + 2 * WALL, 0.02, D + 2 * WALL, P.floor, false, 'floor'], [W / 2, D / 2, H, W + 2 * WALL, 0.04, D + 2 * WALL, CEILING, false, 'ceiling']);
  out.push([-WALL / 2, D / 2, 0, WALL, H, D, wall, true, 'shell'], [W + WALL / 2, D / 2, 0, WALL, H, D, wall, true, 'shell'], [W / 2, D + WALL / 2, 0, W + 2 * WALL, H, WALL, wall, true, 'shell']);
  const l = ds - dw / 2, rgt = ds + dw / 2;
  out.push([l / 2, -WALL / 2, 0, l, H, WALL, wall, true, 'shell'], [(rgt + W) / 2, -WALL / 2, 0, W - rgt, H, WALL, wall, true, 'shell'], [ds, -WALL / 2, 2.1, dw, H - 2.1, WALL, wall, false, 'shell']);
  out.push([ds, -0.03, 0, dw - 0.04, 2.08, 0.05, DOOR, true, 'door'], [ds + dw / 2 - 0.16, 0.03, 1.0, 0.12, 0.03, 0.04, STEEL, false, 'handle']);
  out.push([l - 0.04, 0.01, 0, 0.08, 2.18, 0.02, TRIM, false], [rgt + 0.04, 0.01, 0, 0.08, 2.18, 0.02, TRIM, false], [ds, 0.01, 2.1, dw + 0.16, 0.08, 0.02, TRIM, false]);
  for (const [s, t, y, f] of P.hooks) out.push([s + f * 0.015, t - (f ? 0 : 0.015), y, f ? 0.03 : PLAQUE[0], PLAQUE[1], f ? PLAQUE[0] : 0.03, FRAME, false]);
  return out;
}

const _c = new THREE.Color(), _hsl = {};

/** The finish a box is drawn in: its part's, else read off its shape and colour. */
function finishOf(b) {
  const [, , y, w, h, d, col, , part] = b;
  if (part === 'floor' || part === 'ceiling' || part === 'shell' || part === 'wall') return part === 'ceiling' ? 'plain' : part === 'floor' ? 'floor' : 'wall';
  if (FINISH[part]) return FINISH[part];
  if (col === GLASS) return 'glass';
  if (h <= 0.015 && y <= 0.01) return 'fabric';
  _c.set(col).getHSL(_hsl);
  if (_hsl.h > 0.05 && _hsl.h < 0.13 && _hsl.s > 0.2 && _hsl.l > 0.2 && _hsl.l < 0.8) return 'wood';
  if (_hsl.s < 0.12 && _hsl.l > 0.45 && _hsl.l < 0.65 && Math.min(w, h, d) < 0.1) return 'metal';
  return 'plain';
}
const FINISH = { switch: 'plain', tin: 'metal', lid: 'wall', carton: 'plain', bed: 'wood', headboard: 'wood', mattress: 'fabric', duvet: 'fabric', pillow: 'fabric', cushion: 'fabric', sofa: 'fabric', rug: 'fabric', desk: 'wood', drawers: 'wood', wardrobe: 'wood', doors: 'wood', door: 'wood', cabinets: 'plain', uppers: 'plain', fridge: 'metal', heater: 'plain', handle: 'metal' };

/**
 * A box with rounded edges and corners (radius r), its faces cut into `seg` bands each side so the rounding has
 * vertices, centred on the origin (after three.js's RoundedBoxGeometry).
 */
function rounded(w, h, d, r, seg = 2) {
  r = Math.min(r, w / 3, h / 3, d / 3);
  if (r < 0.002) return new THREE.BoxGeometry(w, h, d);
  const n = seg * 2 + 1, g = new THREE.BoxGeometry(1, 1, 1, n, n, n), pos = g.attributes.position, nor = g.attributes.normal, half = 0.5 / n;
  const box = new THREE.Vector3(w / 2 - r, h / 2 - r, d / 2 - r), p = new THREE.Vector3(), q = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    p.fromBufferAttribute(pos, i);
    q.set(p.x - Math.sign(p.x) * half, p.y - Math.sign(p.y) * half, p.z - Math.sign(p.z) * half).normalize();
    pos.setXYZ(i, box.x * Math.sign(p.x) + q.x * r, box.y * Math.sign(p.y) + q.y * r, box.z * Math.sign(p.z) + q.z * r);
    nor.setXYZ(i, q.x, q.y, q.z);
  }
  return g;
}

/** Boxes on a piece's front face, as plan boxes: `along` (offset, width) across it and up (y, height), standing `out` m proud. */
function onFront(b, f, items) {
  const [s, t, , w, , d, , , ] = b, depth = f.axis === 's' ? w : d, out = [];
  for (const [u, uw, y, yh, out_, col, part] of items) {
    const n = (depth / 2 + out_ / 2) * f.sign;
    out.push(f.axis === 's' ? [s + n, t + u, y, out_, yh, uw, col, false, part] : [s + u, t + n, y, uw, yh, out_, col, false, part]);
  }
  return out;
}

/** The parts a tagged piece gains in the fine look (drawn only: colliders and decor rules keep the plan's boxes). */
function detail(P, b) {
  const [s, t, y, w, h, d, col, , part] = b, f = frontOf(P, s, t, w, d), long = f.axis === 's' ? d : w;
  if (part === 'desk') {
    const top = y + h, ends = f.axis === 's' ? [[s, t - d / 2 + 0.015, y, w - 0.04, h, 0.03], [s, t + d / 2 - 0.015, y, w - 0.04, h, 0.03]] : [[s - w / 2 + 0.015, t, y, 0.03, h, d - 0.04], [s + w / 2 - 0.015, t, y, 0.03, h, d - 0.04]];
    const back = f.axis === 's' ? [s - f.sign * (w / 2 - 0.03), t, top - 0.42, 0.02, 0.36, d - 0.06] : [s, t - f.sign * (d / 2 - 0.03), top - 0.42, w - 0.06, 0.36, 0.02];
    return { replace: true, add: [...ends.map((e) => [...e, col, false, 'wood']), [...back, col, false, 'wood']] };
  }
  if (part === 'drawers') {
    const fronts = [0, 1, 2].map((i) => [0, long - 0.04, y + 0.02 + (i * h) / 3, h / 3 - 0.015, 0.018, col, 'wood']);
    const pulls = [0, 1, 2].map((i) => [0, 0.14, y + ((i + 0.62) * h) / 3, 0.018, 0.022, STEEL, 'handle']);
    return { add: onFront(b, f, [...fronts, ...pulls]) };
  }
  if (part === 'doors') return doorLeaves(P, b, faceDir(P, b), long);
  if (part === 'cabinets' || part === 'uppers' || part === 'fridge') {
    const leaves = part === 'fridge' ? 1 : Math.max(1, Math.round(long / 0.55)), lw = long / leaves, items = [];
    const y0 = part === 'cabinets' ? y + 0.1 : y + 0.02, y1 = y + h - 0.02;
    for (let i = 0; i < leaves; i++) {
      const u = -long / 2 + lw * (i + 0.5), edge = i % 2 ? -lw / 2 + 0.06 : lw / 2 - 0.06;
      if (part !== 'fridge') items.push([u, lw - 0.008, y0, y1 - y0, 0.018, col, 'plain']);
      const hy = part === 'uppers' ? y + 0.06 : part === 'cabinets' ? y1 - 0.12 : y + Math.min(1.05, h * 0.5);
      items.push([u + (leaves > 1 || part === 'fridge' ? edge : 0), 0.016, hy, part === 'fridge' ? 0.32 : 0.1, 0.03, STEEL, 'handle']);
    }
    return { add: onFront(b, f, items) };
  }
  if (part === 'heater') {
    const n = Math.max(3, Math.floor(long / 0.06)), items = [];
    for (let i = 0; i < n; i++) items.push([-long / 2 + (long * (i + 0.5)) / n, 0.02, y + 0.01, h - 0.02, 0.012, col, 'plain']);
    return { add: onFront(b, f, items) };
  }
  return null;
}

/**
 * A wardrobe's or closet's doors (plan box b, its face): hinged leaves in pairs, each { boxes, hinge: [s, t], swing },
 * front the room-local way out of the face, swing the sign of the turn about y that takes its free edge into the room,
 * and the dark inside they shut over.
 */
function doorLeaves(P, b, f, long) {
  const [s, t, y, w, h, d, col] = b, depth = f.axis === 's' ? w : d, n = Math.max(1, Math.round(long / 1.0)) * 2, lw = long / n;
  const at = (u, o, uw, yy, yh, od) => (f.axis === 's' ? [s + o * f.sign, t + u, yy, od, yh, uw] : [s + u, t + o * f.sign, yy, uw, yh, od]);
  const leaves = [];
  for (let i = 0; i < n; i++) {
    const u = -long / 2 + lw * (i + 0.5), side = i % 2 ? 1 : -1, hu = u + (side * lw) / 2;
    const boxes = [[...at(u, CLOSET.inside / 2, lw - 0.006, y, h, depth - CLOSET.inside), col, false, 'doors'], ...onFront(b, f, [[u - side * (lw / 2 - 0.06), 0.016, y + Math.min(1.05, h * 0.5), 0.32, 0.03, STEEL, 'handle']])];
    const hinge = f.axis === 's' ? [s + (depth / 2) * f.sign, t + hu] : [s + hu, t + (depth / 2) * f.sign];
    const [ex, ez] = f.axis === 's' ? [0, side] : [-side, 0], [fx, fz] = f.axis === 's' ? [f.sign, 0] : [0, -f.sign];
    leaves.push({ boxes, hinge, front: [fx, fz], swing: Math.sign(ez * fx - ex * fz) });
  }
  return { replace: true, add: [[...at(0, (CLOSET.inside - depth) / 2, long, y, h, CLOSET.inside), CLOSET.dark, false]], leaves };
}

/** Skirting along the outer walls, broken at the entrance. */
function skirting(P) {
  const [W, D] = P.size, [ds, dw] = P.door, [sh, sd] = [0.08, 0.014], l = ds - dw / 2 - 0.08, r = ds + dw / 2 + 0.08;
  return [
    [sd / 2, D / 2, 0, sd, sh, D, TRIM, false, 'trim'], [W - sd / 2, D / 2, 0, sd, sh, D, TRIM, false, 'trim'], [W / 2, D - sd / 2, 0, W, sh, sd, TRIM, false, 'trim'],
    [l / 2, sd / 2, 0, l, sh, sd, TRIM, false, 'trim'], [(r + W) / 2, sd / 2, 0, W - r, sh, sd, TRIM, false, 'trim'],
  ].filter((b) => b[3] > 0.02 && b[5] > 0.01);
}

/** Appends geometry g (translated into place) to a bucket with colour hex and planar UVs in metres over `tile`. */
/** Vertices add() takes between yields when the room is built a slice at a time (fineRoomSteps). */
const STEP_VERTS = 128;

/** Runs a build generator to its end and returns its value. */
const drain = (it) => {
  for (;;) {
    const r = it.next();
    if (r.done) return r.value;
  }
};

function add(...args) {
  drain(adding(...args));
}

function* adding(bucket, g, hex, tile, grainAlongLong, light = null) {
  const pos = g.attributes.position, nor = g.attributes.normal, base = bucket.pos.length / 3;
  _c.set(hex || '#ffffff');
  g.computeBoundingBox();
  const size = g.boundingBox.getSize(new THREE.Vector3());
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i), nx = Math.abs(nor.getX(i)), ny = Math.abs(nor.getY(i)), nz = Math.abs(nor.getZ(i));
    bucket.pos.push(x, y, z);
    bucket.nor.push(nor.getX(i), nor.getY(i), nor.getZ(i));
    bucket.col.push(_c.r, _c.g, _c.b);
    bucket.bake.push(...(light ? light(x, y, z, nor.getX(i), nor.getY(i), nor.getZ(i)) : [0, 0]));
    let a, b, la, lb;
    if (nx >= ny && nx >= nz) [a, b, la, lb] = [z, y, size.z, size.y];
    else if (ny >= nz) [a, b, la, lb] = [x, z, size.x, size.z];
    else [a, b, la, lb] = [x, y, size.x, size.y];
    if (grainAlongLong && lb > la) [a, b] = [b, a];
    bucket.uv.push(a / tile, b / tile);
    if (i % STEP_VERTS === STEP_VERTS - 1) yield;
  }
  const idx = g.index ? g.index.array : Array.from({ length: pos.count }, (_, i) => i);
  for (let i = 0; i < idx.length; i++) bucket.idx.push(base + idx[i]);
  g.dispose();
}

function geometryOf(bucket) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(bucket.pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(bucket.nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(bucket.uv, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(bucket.col, 3));
  g.setAttribute('bake', new THREE.Float32BufferAttribute(bucket.bake, 2));
  g.setIndex(bucket.idx);
  g.computeBoundingSphere();
  return g;
}

// Textures: tileable greyscale detail (about 0.8 to 1) that multiplies the boxes' colours, drawn once per page.
const CANVASES = {};
function periodicNoise(size, cells, seed) {
  const grid = Array.from({ length: cells * cells }, (_, i) => fract(Math.sin((i + seed * 97.13) * 12.9898) * 43758.5453));
  const at = (i, j) => grid[(((j % cells) + cells) % cells) * cells + (((i % cells) + cells) % cells)];
  return (x, y) => {
    const u = (x / size) * cells, v = (y / size) * cells, i = Math.floor(u), j = Math.floor(v), fu = u - i, fv = v - j;
    const su = fu * fu * (3 - 2 * fu), sv = fv * fv * (3 - 2 * fv);
    return (at(i, j) * (1 - su) + at(i + 1, j) * su) * (1 - sv) + (at(i, j + 1) * (1 - su) + at(i + 1, j + 1) * su) * sv;
  };
}
const fract = (v) => v - Math.floor(v);
function canvasOf(kind) {
  if (CANVASES[kind]) return CANVASES[kind];
  const size = kind === 'wood' || kind === 'planks' ? 512 : 256, c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d'), img = g.createImageData(size, size), px = img.data;
  const n1 = periodicNoise(size, 4, 1), n2 = periodicNoise(size, 16, 2), n3 = periodicNoise(size, 64, 3), n4 = periodicNoise(size, 8, 4);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    let v;
    if (kind === 'wood' || kind === 'planks') {
      const rows = kind === 'planks' ? 13 : 1, row = Math.floor((y / size) * rows), shift = kind === 'planks' ? fract(row * 0.618) * size : 0, xx = (x + shift) % size;
      const ring = Math.sin(((y / size) * 38 + n1(xx, y) * 6 + n4(xx, y * 3) * 2) * Math.PI);
      v = 0.88 + 0.05 * ring + 0.05 * (n2(xx * 0.25, y) - 0.5) + 0.04 * (n3(xx * 0.125, y) - 0.5);
      if (kind === 'planks') {
        v *= 0.94 + 0.12 * fract(Math.sin(row * 78.233) * 4375.85);
        const inRow = fract((y / size) * rows), seam = Math.min(inRow, 1 - inRow) * (size / rows);
        if (seam < 1.2 || Math.abs(fract((x + shift) / size + row * 0.37) - 0.5) * size < 1) v *= 0.7;
      }
    } else if (kind === 'carpet') v = 0.86 + 0.08 * n1(x, y) + 0.1 * (fract(Math.sin((x * 13 + y * 7919) * 0.1031) * 43758.5) - 0.5);
    else if (kind === 'fabric') v = 0.9 + 0.05 * Math.sin((x * Math.PI) / 2) * Math.sin((y * Math.PI) / 2) + 0.06 * (n3(x, y) - 0.5) + 0.03 * n1(x, y);
    else v = 0.95 + 0.03 * n1(x, y) + 0.025 * (n3(x, y) - 0.5);
    const k = Math.max(0, Math.min(255, v * 255));
    px.set([k, k, k, 255], (y * size + x) * 4);
  }
  g.putImageData(img, 0, 0);
  return (CANVASES[kind] = c);
}
function textureOf(kind) {
  const t = new THREE.CanvasTexture(canvasOf(kind));
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  return t;
}

/** The contact shade, added to a paint material: indirect light (and a little direct) falls off near the room's bounds. No cloud shadows indoors. */
const SHADE_GLSL = `{
  reflectedLight.directDiffuse += diffuseColor.rgb * ( uWarm * vBake.x + uDay * vBake.y );
  vec3 rn = abs(normalize(vRoomN));
  float rd = 1e3;
  if (rn.x < 0.7) rd = min(rd, min(vRoomP.x + uRoom.x * 0.5, uRoom.x * 0.5 - vRoomP.x));
  if (rn.y < 0.7) rd = min(rd, min(vRoomP.y, uRoom.y - vRoomP.y));
  if (rn.z < 0.7) rd = min(rd, min(-vRoomP.z, uRoom.z + vRoomP.z));
  float roomShade = mix(${SHADE.floor.toFixed(2)}, 1.0, smoothstep(0.0, uRoom.w, max(rd, 0.0)));
  reflectedLight.indirectDiffuse *= roomShade;
  reflectedLight.indirectSpecular *= roomShade;
  reflectedLight.directDiffuse *= mix(1.0, roomShade, 0.35);
}`;
/**
 * The walls' paint over their baked vertex colour, for the paint tin (painting.js): while uPaintOn is set, the wall
 * shows uPaintTo within uPaintR (m) of uPaintAt and uPaintFrom beyond, with a soft wet edge, so a new colour spreads
 * from the roller across every wall, and a colour shows (preview, or bought since the room was built) without a rebuild.
 */
const PAINT_GLSL = `
  if (uPaintOn > 0.5) {
    float pd = distance(vRoomP, uPaintAt), pm = 1.0 - smoothstep(uPaintR - ${PAINT_EDGE.soft.toFixed(2)}, uPaintR, pd);
    float wet = pm * (1.0 - smoothstep(uPaintR - ${PAINT_EDGE.wet.toFixed(2)}, uPaintR - ${PAINT_EDGE.soft.toFixed(2)}, pd));
    diffuseColor.rgb = diffuseColor.rgb / max(vColor.rgb, vec3(1e-3)) * mix(uPaintFrom, uPaintTo, pm) * (1.0 - 0.12 * wet);
  }`;
/** The uniforms every room material shares: the room's size and shade span, the baked lights' colours times strength, and the walls' paint (PAINT_GLSL). */
const ROOM = {
  uRoom: { value: new THREE.Vector4(1, 1, 1, SHADE.span) }, uWarm: { value: new THREE.Color() }, uDay: { value: new THREE.Color() },
  uPaintOn: { value: 0 }, uPaintFrom: { value: new THREE.Color() }, uPaintTo: { value: new THREE.Color() }, uPaintAt: { value: new THREE.Vector3() }, uPaintR: { value: 0 },
};
/** Sets the walls' paint (PAINT_GLSL): from and to colours, the room-local point it spreads from and its radius (m); null hands the walls back to their baked colour. */
export function paintWalls(p) {
  ROOM.uPaintOn.value = p ? 1 : 0;
  if (!p) return;
  ROOM.uPaintFrom.value.set(p.from);
  ROOM.uPaintTo.value.set(p.to ?? p.from);
  if (p.at) ROOM.uPaintAt.value.fromArray(p.at);
  ROOM.uPaintR.value = p.r ?? 1e3;
}
/** The baked light alone, for a piece that hangs in the room in its own metres (hungMaterial): no contact shade, since its vertices are not the room's. */
const HUNG_GLSL = 'reflectedLight.directDiffuse += diffuseColor.rgb * ( uWarm * vBake.x + uDay * vBake.y );';
/**
 * Adds the room's light to a material. `wall` adds the paint (PAINT_GLSL); `image` scales the room's own glow by the
 * surface colour, so a picture's darks stay dark; `hung` takes the baked light from the material's own uniform
 * (userData.bake, a Vector2) instead of the geometry's `bake` attribute, for a shared model hung on a hook.
 */
function shaded(material, { wall = false, image = false, hung = false } = {}) {
  const base = material.onBeforeCompile, key = material.customProgramCacheKey();
  material.onBeforeCompile = (shader, renderer) => {
    base(shader, renderer);
    Object.assign(shader.uniforms, ROOM);
    if (hung) {
      shader.uniforms.uBake = material.userData.bake;
      shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nuniform vec2 uBake;\nvarying vec2 vBake;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvBake = uBake;');
      shader.fragmentShader = shader.fragmentShader.replace(/paintCloud = 1\.0 - [^;]*;/, 'paintCloud = 1.0;').replace('#include <common>', '#include <common>\nvarying vec2 vBake;\nuniform vec3 uWarm, uDay;').replace('#include <aomap_fragment>', HUNG_GLSL + '\n#include <aomap_fragment>');
      return;
    }
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 bake;\nvarying vec2 vBake;\nvarying vec3 vRoomP;\nvarying vec3 vRoomN;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvBake = bake;\nvRoomP = position;\nvRoomN = normal;');
    shader.fragmentShader = shader.fragmentShader.replace(/paintCloud = 1\.0 - [^;]*;/, 'paintCloud = 1.0;').replace('#include <common>', '#include <common>\nvarying vec2 vBake;\nvarying vec3 vRoomP;\nvarying vec3 vRoomN;\nuniform vec4 uRoom;\nuniform vec3 uWarm, uDay;\nuniform float uPaintOn, uPaintR;\nuniform vec3 uPaintFrom, uPaintTo, uPaintAt;').replace('#include <aomap_fragment>', SHADE_GLSL + '\n#include <aomap_fragment>');
    if (wall) shader.fragmentShader = shader.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>' + PAINT_GLSL);
    if (image) shader.fragmentShader = shader.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance *= diffuseColor.rgb;');
  };
  material.customProgramCacheKey = () => key + (hung ? '-room-hung' : wall ? '-room-wall' : image ? '-room-image' : '-room');
  return material;
}

const _sky = { light: new THREE.Color(), pane: new THREE.Color(), power: 0 }, _a = new THREE.Color(), _b = new THREE.Color();
const bump = (h, [c, w]) => Math.max(0, 1 - Math.abs(h - c) / w);
/**
 * The window's light at game hour `hour` with daylight `day` (0 to 1, the sky's sun): its colour (daylight, warmed
 * towards WINDOW.gold around dawn and dusk, moonlight once the sun is down), its strength (never below the moon's) and
 * the glass's sky colour. Uniforms only: the room's materials don't change.
 */
export function roomSky(hour, day) {
  const gold = Math.max(bump(hour, WINDOW.dawn), bump(hour, WINDOW.dusk)), dusk = gold * gold * (3 - 2 * gold), night = 1 - Math.min(1, day * 4);
  _sky.light.set(DAYLIGHT.color).lerp(_a.set(WINDOW.gold), dusk * 0.8).lerp(_b.set(WINDOW.moon), night);
  _sky.power = Math.max(WINDOW.moonPower, day);
  _sky.pane.set(WINDOW.pane[0]).lerp(_a.set(WINDOW.pane[1]), dusk).lerp(_b.set(WINDOW.pane[2]), night);
  return _sky;
}

/** The room's finishes: [texture kind or null, MeshStandardMaterial options]. */
const LOOKS = {
  wood: ['wood', { roughness: 0.55, bump: 0.5 }],
  planks: ['planks', { roughness: 0.5, bump: 0.8 }],
  carpet: ['carpet', { roughness: 1, bump: 0.6 }],
  wall: ['wall', { roughness: 0.92, bump: 0.25 }],
  fabric: ['fabric', { roughness: 1, bump: 0.4 }],
  plain: ['plain', { roughness: 0.6 }],
  ceiling: ['plain', { roughness: 0.95, glow: '#3a3832' }],
  metal: [null, { roughness: 0.35, metalness: 0.7 }],
};

/** Whether a floor colour reads as boards (warm and light enough) rather than carpet. */
const boards = (hex) => (_c.set(hex).getHSL(_hsl), _hsl.h > 0.05 && _hsl.h < 0.14 && _hsl.s > 0.2);

/** Where the window's daylight comes from: the largest pane above a sill, and which way is in. */
function windowOf(P, all) {
  const [W, D] = P.size;
  let best = null;
  for (const b of all) {
    const [s, t, y, w, h, d, col] = b;
    if (col !== GLASS || y < 0.4 || h < 0.6) continue;
    const across = Math.max(w, d), area = across * h;
    if (!best || area > best.area) best = { s, t, y: y + h / 2, h, across, area, axis: w < d ? 's' : 't', sign: w < d ? (s > W / 2 ? -1 : 1) : (t > D / 2 ? -1 : 1) };
  }
  return best;
}

/** The boxes that shade the baked light: everything with a body but the room's own shell, glass and rugs. */
const occluders = (all, W) => all.filter(([, , y, w, h, d, col, , part]) => col && col !== GLASS && part !== 'shell' && part !== 'floor' && part !== 'ceiling' && Math.min(w, h, d) > 0.03 && h > 0.05)
  .map(([s, t, y, w, h, d]) => [s - W / 2 - w / 2, s - W / 2 + w / 2, y, y + h, -t - d / 2, -t + d / 2]);

/** Whether the segment from (px, py, pz) to (qx, qy, qz) passes through box o ([x0, x1, y0, y1, z0, z1]). */
function blocks(o, px, py, pz, qx, qy, qz) {
  let lo = 0, hi = 1;
  const p = [px, py, pz], d = [qx - px, qy - py, qz - pz];
  for (let a = 0; a < 3; a++) {
    const b0 = o[a * 2], b1 = o[a * 2 + 1];
    if (Math.abs(d[a]) < 1e-9) {
      if (p[a] < b0 || p[a] > b1) return false;
      continue;
    }
    let t0 = (b0 - p[a]) / d[a], t1 = (b1 - p[a]) / d[a];
    if (t0 > t1) [t0, t1] = [t1, t0];
    lo = Math.max(lo, t0);
    hi = Math.min(hi, t1);
    if (lo > hi) return false;
  }
  return true;
}

/**
 * The room's baked light: per vertex, how much the ceiling light and the window reach it (falloff and facing; on the
 * floor, walls and ceiling, also how much of each the furniture hides, sampled over the fitting and the pane, so the
 * shadows come out soft). The materials scale it by uWarm and uDay, so nothing here is a real light.
 */
function baker(P, all, W, H, D) {
  const [bs, bt] = P.bed, [ls, lt] = P.lamp, cx = (bs + ls + W / 2) / 3 - W / 2, cz = -(bt + lt + D / 2) / 3, cy = H - CEILING_LIGHT.drop;
  const warm = [[cx, cy, cz], ...[0, 1, 2, 3].map((i) => [cx + Math.cos(i * 1.571) * BAKE.disc, cy, cz + Math.sin(i * 1.571) * BAKE.disc])];
  const win = windowOf(P, all), day = [];
  let inward = null;
  if (win) {
    inward = win.axis === 's' ? [win.sign, 0, 0] : [0, 0, -win.sign];
    for (const u of [-0.25, 0.25]) for (const v of [-0.25, 0.25]) {
      const across = u * win.across, up = win.y + v * win.h;
      day.push(win.axis === 's' ? [win.s - W / 2 + win.sign * 0.1, up, -(win.t + across)] : [win.s - W / 2 + across, up, -(win.t + win.sign * 0.1)]);
    }
  }
  const occ = occluders(all, W);
  const reach = (x, y, z, nx, ny, nz, pts, shade, dir) => {
    let sum = 0;
    const ox = x + nx * 0.02, oy = y + ny * 0.02, oz = z + nz * 0.02;
    for (const [qx, qy, qz] of pts) {
      const dx = qx - x, dy = qy - y, dz = qz - z, d2 = dx * dx + dy * dy + dz * dz, d = Math.sqrt(d2);
      const facing = (nx * dx + ny * dy + nz * dz) / d;
      if (facing <= 0) continue;
      const cone = dir ? Math.max(0, -(dir[0] * dx + dir[1] * dy + dir[2] * dz) / d) : 1;
      if (!cone) continue;
      if (shade && occ.some((o) => blocks(o, ox, oy, oz, qx, qy, qz))) continue;
      sum += (facing * cone) / (d2 + BAKE.soft);
    }
    return sum / pts.length;
  };
  return {
    fixture: [cx, cz],
    at: (x, y, z, nx, ny, nz, shade) => [reach(x, y, z, nx, ny, nz, warm, shade, null), day.length ? reach(x, y, z, nx, ny, nz, day, shade, inward) : 0],
  };
}

/** The shell's faces cut into cells of about BAKE.cell m, so the baked light has vertices to vary over. */
const cells = (v) => Math.max(1, Math.min(64, Math.ceil(v / BAKE.cell)));

/** The room's materials, made once (units.js lists them for the loader's warm-up) and shared by every room. */
let MATERIALS = null;
export function roomMaterials() {
  if (MATERIALS) return MATERIALS;
  const kinds = {};
  for (const [kind, [tex, o]] of Object.entries(LOOKS)) {
    const map = tex ? textureOf(tex) : null;
    kinds[kind] = shaded(paintMaterial(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: o.roughness, metalness: o.metalness ?? 0, emissive: o.glow ?? GLOW, map, bumpMap: o.bump ? map : null, bumpScale: o.bump ?? 1 }), { snow: false }), { wall: kind === 'wall' });
  }
  const pane = new THREE.MeshStandardMaterial({ color: '#d6e6f2', roughness: 0.08, transparent: true, opacity: 0.55, emissive: DAYLIGHT.color, emissiveIntensity: 0, depthWrite: false });
  const fixture = new THREE.MeshStandardMaterial({ color: '#fff6e8', emissive: CEILING_LIGHT.color, emissiveIntensity: 1.4 });
  const list = [...Object.values(kinds), pane, fixture];
  for (const m of list) m.userData.plain = true;
  return (MATERIALS = { kinds, pane, fixture, list });
}

/**
 * Decor's materials, made once and shared by every room (units.js lists them for the loader's warm-up): `placed`, the
 * flat-shaded vertex-colour paint material of the entrance; `lit`, the same with the room's baked light, which the
 * pieces that are out merge into (decorMesh); `ghost`, the see-through piece in hand while decorating (decor.js), tinted
 * by its colour so a blocked spot compiles nothing; and one print face and one hung find, which warm the programs
 * printMaterial and hungMaterial share.
 */
/** Outdoors the entrance has no room light, so it carries a little of its own. */
const ROOM_GLOW = '#3a3832';
/** What a hung find is made of when it takes the room's light: the carried items' flat vertex-colour look (carry/carrymodels.js, fishing/fishmodels.js). */
const HUNG = { vertexColors: true, roughness: 0.6, flatShading: true, side: THREE.DoubleSide };
let DECOR_MATERIALS = null, BLANK = null;
/** A print's face showing `map` (a blank frame's dark grey without one), lit as the wall behind it is. */
export function printMaterial(map = null) {
  if (!map && !BLANK) {
    BLANK = new THREE.DataTexture(new Uint8Array([40, 40, 44, 255]), 1, 1);
    BLANK.needsUpdate = true;
  }
  return shaded(paintMaterial(new THREE.MeshStandardMaterial({ map: map ?? BLANK, roughness: 0.85, emissive: GLOW }), { snow: false }), { image: true });
}
/** A hung find's material: `bake` (a Vector2: the ceiling light's and the window's reach at its hook) is its own uniform, the program is shared. */
export function hungMaterial(bake = new THREE.Vector2()) {
  const m = new THREE.MeshStandardMaterial({ ...HUNG, emissive: GLOW });
  m.userData.bake = { value: bake };
  return shaded(paintMaterial(m, { snow: false }), { hung: true });
}
export function decorMaterials() {
  if (DECOR_MATERIALS) return DECOR_MATERIALS;
  const placed = paintMaterial(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, flatShading: true, emissive: ROOM_GLOW }), { snow: false });
  const lit = shaded(paintMaterial(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, flatShading: true, emissive: GLOW }), { snow: false }));
  const ghost = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.75, depthWrite: false });
  const print = printMaterial(), hung = hungMaterial();
  for (const m of [placed, lit, ghost, print]) m.userData.plain = true;
  return (DECOR_MATERIALS = { placed, lit, ghost, print, hung, list: [placed, lit, ghost, print, hung] });
}

const LIGHTS = new WeakMap();
/**
 * The baked light at a point of plan P's room: (x, y, z, nx, ny, nz) in room-local metres to [the ceiling light's reach,
 * the window's], unshadowed as the furniture's is. What decor, print faces and hung finds are lit by, so they follow
 * the light switch and the window as the walls do.
 */
export function roomLight(P) {
  let at = LIGHTS.get(P);
  if (!at) {
    const [W, D, H] = P.size, bake = baker(P, roomBoxes(P), W, H, D);
    LIGHTS.set(P, (at = (x, y, z, nx, ny, nz) => bake.at(x, y, z, nx, ny, nz, false)));
  }
  return at;
}

/** Gives a room-local geometry its `bake` attribute (roomLight per vertex). */
function bakeInto(g, P) {
  const at = roomLight(P), pos = g.attributes.position, nor = g.attributes.normal, bake = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) bake.set(at(pos.getX(i), pos.getY(i), pos.getZ(i), nor.getX(i), nor.getY(i), nor.getZ(i)), i * 2);
  g.setAttribute('bake', new THREE.BufferAttribute(bake, 2));
  return g;
}

/** The decor that is out as one mesh: `geometry` in room-local metres with vertex colours (units.js furnish), lit by the room. */
export function decorMesh(P, geometry) {
  const mesh = new THREE.Mesh(bakeInto(geometry, P), decorMaterials().lit);
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
}

/** A print's face: a w x h m plane showing `map`, centred on room-local (x, y, z) and facing the room at `yaw`, lit as the wall behind it. */
export function printFace(P, map, w, h, x, y, z, yaw) {
  const mesh = new THREE.Mesh(bakeInto(new THREE.PlaneGeometry(w, h).rotateY(yaw).translate(x, y, z), P), printMaterial(map));
  mesh.receiveShadow = true;
  return mesh;
}

const plainColours = (m) => m.isMeshStandardMaterial && !m.isMeshPhysicalMaterial && m.vertexColors && m.flatShading && !m.map && !m.envMap && !m.metalness;
/**
 * Lights a find hung at room-local (x, y, z) on a wall facing (nx, nz): its plain vertex-colour meshes (a trophy's
 * plaque, a catch, a trinket) take the room's light there through one hungMaterial; gilded and opal finishes and photo
 * cards keep their own. Returns that material (dispose it with the find), or null when nothing took it.
 */
export function lightHung(P, object, x, y, z, nx, nz) {
  let mat = null;
  object.traverse((m) => {
    if (!m.isMesh || Array.isArray(m.material) || !plainColours(m.material)) return;
    m.material = mat ??= hungMaterial(new THREE.Vector2(...roomLight(P)(x, y, z, nx, 0, nz)));
    m.receiveShadow = true;
  });
  return mat;
}

/** The light a prop carries in the room: a fixed share of the ceiling light and the daylight, since it moves through the bake. */
const PROP_LIGHT = [0.45, 0.2];
/**
 * A small prop in the room's own materials (the paint roller and tin, painting.js), so it compiles nothing: boxes
 * [x, y, z, w, h, d, colour, finish] in its own metres, x right, y up, z forward, centred on x, y, z.
 */
export function roomProp(boxes) {
  const mats = roomMaterials(), into = {}, group = new THREE.Group();
  for (const [x, y, z, w, h, d, col, kind] of boxes) {
    const bucket = (into[kind] ??= { kind, pos: [], nor: [], uv: [], col: [], bake: [], idx: [] });
    add(bucket, rounded(w, h, d, BEVEL[kind] ?? 0.004).translate(x, y, z), col, TILE[kind] ?? 1, false, () => PROP_LIGHT);
  }
  for (const bucket of Object.values(into)) group.add(Object.assign(new THREE.Mesh(geometryOf(bucket), mats.kinds[bucket.kind]), { castShadow: true, receiveShadow: true }));
  return group;
}

/**
 * The fine room for plan P in wall colour `paint`: { group (room-local, under the realm's scaled group), objects, update(sun)
 * (the sky's sun intensity: the window's daylight follows it; the closet doors swing), doors(open), dispose() }. Only geometry is made here: the materials
 * are roomMaterials()'s and the light is baked, so entering compiles nothing.
 */
/** The room's look built in one go: fineRoomSteps run to its end. */
export const fineRoom = (P, paint) => drain(fineRoomSteps(P, paint));

/**
 * The room's look as a generator that yields between small slices of work (a box, a few hundred vertices, one mesh), so
 * a caller can build it over many frames within a per-frame budget (units.js prepare); it returns what fineRoom does.
 */
export function* fineRoomSteps(P, paint) {
  const [W, D, H] = P.size, group = new THREE.Group(), all = [...roomBoxes(P, paint), ...skirting(P)], buckets = {}, glass = [], mats = roomMaterials();
  paintWalls(null);
  group.name = 'room-fine';
  const floorKind = boards(P.floor) ? 'planks' : 'carpet', bake = baker(P, all, W, H, D);
  const bucketOf = (kind, into = buckets) => (into[kind] ??= { kind, pos: [], nor: [], uv: [], col: [], bake: [], idx: [] });
  const closet = closetOf(P), bed = bedOf(P), objectOf = (b) => {
    const [s, t, y, , , , , , part] = b;
    if (closet && (b === closet.face || b === closet.body)) return 'closet';
    if (part === 'door' || (part === 'handle' && t < 0.1)) return 'leave';
    if (part === 'tin' || part === 'lid') return 'paint';
    if (part === 'carton') return 'decor';
    if (bed && y < 1 && Math.abs(s - bed.s) <= bed.w / 2 + 0.05 && Math.abs(t - bed.t) <= bed.d / 2 + 0.05) return 'bed';
    return null;
  };
  const draw = function* (b, into, front) {
    const [s, t, y, w, h, d, col, , part] = b;
    if (!col) return;
    let kind = finishOf(b);
    if (kind === 'glass') return glass.push(b);
    const shell = part === 'floor' || part === 'ceiling' || part === 'shell' || part === 'wall';
    if (kind === 'floor') kind = floorKind;
    if (part === 'ceiling') kind = 'ceiling';
    const g = shell ? new THREE.BoxGeometry(w, h, d, cells(w), cells(h), cells(d)) : rounded(w, h, d, part === 'pillow' || part === 'mattress' || part === 'duvet' ? Math.min(0.08, h / 2) : BEVEL[kind] ?? 0.01);
    g.translate(s - W / 2, y + h / 2, -t);
    yield;
    yield* adding(bucketOf(kind, into), g, col, TILE[kind] ?? 1, kind === 'wood', (x, yy, z, nx, ny, nz) => (front && nx * front[0] + nz * front[1] < 0 ? bake.at(x, yy, z, -nx, ny, -nz, shell) : bake.at(x, yy, z, nx, ny, nz, shell)));
  };
  const hinged = [], parts = {};
  for (const b of all) {
    const key = objectOf(b), into = key ? (parts[key] ??= {}) : buckets, more = b[8] && detail(P, b);
    if (!more?.replace) yield* draw(b, into);
    for (const x of more?.add ?? []) yield* draw(x, into);
    for (const leaf of more?.leaves ?? []) {
      const swings = b === closet?.face, own = swings ? {} : into;
      for (const x of leaf.boxes) yield* draw(x, own, swings ? leaf.front : null);
      if (swings) hinged.push({ ...leaf, buckets: own });
    }
  }
  const meshes = [], put = function* (into, parent) {
    for (const bucket of Object.values(into)) {
      yield;
      const mesh = new THREE.Mesh(geometryOf(bucket), mats.kinds[bucket.kind]);
      mesh.castShadow = mesh.receiveShadow = true;
      meshes.push(mesh);
      parent.add(mesh);
    }
  };
  yield* put(buckets, group);
  const sw = switchOf(P);
  parts.switch = {};
  for (const b of [[sw.s, 0.008, sw.y - 0.065, 0.085, 0.13, 0.016, '#f3f1ea', false, 'switch'], [sw.s, 0.02, sw.y - 0.02, 0.022, 0.04, 0.012, '#dcd8ce', false, 'switch']]) yield* draw(b, parts.switch);
  const objects = {};
  for (const key of ['leave', 'switch', 'closet', 'bed', 'paint', 'decor']) {
    if (!parts[key] && !(key === 'closet' && hinged.length)) continue;
    objects[key] = new THREE.Group();
    objects[key].name = 'room-' + key;
    yield* put(parts[key] ?? {}, objects[key]);
    group.add(objects[key]);
  }
  const doors = [];
  for (const { hinge: [hs, ht], swing, buckets: into } of hinged) {
    const pivot = new THREE.Group(), inner = new THREE.Group();
    pivot.position.set(hs - W / 2, 0, -ht);
    inner.position.set(W / 2 - hs, 0, ht);
    pivot.add(inner);
    yield* put(into, inner);
    objects.closet.add(pivot);
    doors.push({ pivot, swing });
  }
  let open = false, k = 0, last = 0;
  if (glass.length) {
    const bucket = { pos: [], nor: [], uv: [], col: [], bake: [], idx: [] };
    yield;
    for (const [s, t, y, w, h, d] of glass) yield* adding(bucket, new THREE.BoxGeometry(w, h, d).translate(s - W / 2, y + h / 2, -t), '#ffffff', 1);
    const mesh = new THREE.Mesh(geometryOf(bucket), mats.pane);
    meshes.push(mesh);
    group.add(mesh);
  }
  const [fx, fz] = bake.fixture, fixture = new THREE.Mesh(new THREE.CylinderGeometry(CEILING_LIGHT.shade / 2, CEILING_LIGHT.shade / 2.4, 0.08, 32).translate(fx, H - 0.04, fz), mats.fixture);
  meshes.push(fixture);
  group.add(fixture);

  return {
    group,
    /** The room's interactive objects (zones.js keys: leave, closet, bed, paint, decor), each its own group for the pick's outline. */
    objects,
    /** Points the shared uniforms at this room (one room is drawn at a time) and lets the window follow the sun. */
    /** `lights` false dims the ceiling light to a trace; `hour` (the game clock) colours the window's light and its glass. */
    update(sun, { lights = true, hour = 12 } = {}) {
      const t = performance.now() / 1000, dt = last ? Math.min(0.1, t - last) : 0;
      last = t;
      const was = k;
      k = Math.max(0, Math.min(1, k + ((open ? 1 : -1) * dt) / CLOSET.time));
      if (k !== was) for (const d of doors) d.pivot.rotation.y = d.swing * CLOSET.open * (k * k * (3 - 2 * k));
      const day = Math.max(0, Math.min(1, sun / DAYLIGHT.sun)), sky = roomSky(hour, day);
      ROOM.uRoom.value.set(W, H, D, SHADE.span);
      ROOM.uWarm.value.set(CEILING_LIGHT.color).multiplyScalar(CEILING_LIGHT.power * (lights ? 1 : OFF.warm));
      ROOM.uDay.value.copy(sky.light).multiplyScalar(DAYLIGHT.power * sky.power);
      mats.pane.emissive.copy(sky.pane);
      mats.pane.emissiveIntensity = 0.2 + 0.35 * day;
      mats.fixture.emissiveIntensity = lights ? 1.4 : OFF.fixture;
    },
    /** Swings the closet's doors open (true) or shut over CLOSET.time; update() moves them. */
    doors(on) {
      open = !!on;
    },
    dispose() {
      group.removeFromParent();
      for (const m of meshes) m.geometry.dispose();
    },
  };
}
