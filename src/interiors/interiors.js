import * as THREE from 'three';
import { paintMaterial } from '../render/paint.js';
import { INDOOR, setIndoor } from '../render/indoorlight.js';
import { QUALITY } from '../core/quality.js';
import { fetchRelease } from '../core/loading.js';
import { STEP } from '../world/physics.js';
import { heightAt, baseOf, GROUND } from '../world/terrain.js';
import { colliders, ARCH, MESH, SOLID } from '../world/colliders.js';
import { own, release } from '../world/owner.js';
import { bindings as K } from '../core/bindings.js';
import { typeOf, layoutFor, atGrade } from './templates.js';
import { Room, SLAB, DOOR, COLORS } from './room.js';
import { gisDoors } from '../buildings/doors.js';
import { inRing } from './clip.js';
import './index.js';
import { skinDetail } from './indoorskin.js';
import { LiftBank } from './lifts.js';
import { liveCanvas } from '../render/canvasart.js';

const INTERIORS = true;

const OPEN_R = 40;
const CLOSE_R = 52;
const BUILD_MS = 0.75;
// Bytes of interior geometry not yet on the GPU added to the scene per drawn frame (Room splits meshes to fit).
const UPLOAD = 256 << 10;
// Door panels per pooled panel mesh: two a door.
const PANELS = 64;
const KEEP = 3;
const MAX_OPEN = 2;
const REFRESH = 0.25;
const STOREY = 4;
const TREAD = { rise: 0.28, run: 0.45, max: 4.5 };
// Ramps for accessible doors standing above the ground: 1:12, a level landing at the door, up to max of rise (more takes steps).
const RAMP = { slope: 12, land: 1.5, max: 0.75, step: 0.08, rail: 0.9, width: 1.5 };
// A forecourt's stairs (room.forecourt): risers and treads of an outdoor stair, flights of at most flight risers over a mid landing.
const STAIR = { rise: 0.16, run: 0.35, flight: 3, mid: 1.2 };
const HEADROOM = 2.0;
// How far straight out of a door must be clear of other buildings for a walker to come back out through it.
const CLEAR = 3.2;
// Doors an interior takes from UBC GIS entrances (up to 7 for a building); from OSM entrances, 4.
const GIS_MAX = 6;
const CUT_N = 16;
// How far either side of a door's plane its hole in the shell and landmarks reaches: past a landmark's fins and piers
// standing off the wall (the Earth Sciences glulam fins stand 0.74 m out), so none is left across an open doorway.
export const HOLE = 0.8;
const DOOR_KINDS = new Set(['main', 'yes', 'secondary', 'shop', 'parking', 'exit']);
const SKIP_KINDS = new Set(['roof', 'bridge', 'shed', 'hut', 'greenhouse', 'grandstand', 'corridor', 'service', 'transportation', 'carport']);
const CUT = {
  uCutA: { value: Array.from({ length: CUT_N }, () => new THREE.Vector4()) },
  uCutB: { value: Array.from({ length: CUT_N }, () => new THREE.Vector4()) },
  uCutN: { value: 0 },
};
const CUT_DECL = 'uniform vec4 uCutA[ ' + CUT_N + ' ];\nuniform vec4 uCutB[ ' + CUT_N + ' ];\nuniform int uCutN;';
const CUT_FRAG = [
  'for ( int i = 0; i < ' + CUT_N + '; i++ ) {',
  '  if ( i >= uCutN ) break;',
  '  vec3 d = vPaintPos - uCutA[ i ].xyz;',
  '  vec2 q = vec2( d.x * uCutA[ i ].w + d.z * uCutB[ i ].w, d.z * uCutA[ i ].w - d.x * uCutB[ i ].w );',
  '  if ( abs( q.x ) < uCutB[ i ].x && abs( d.y ) < uCutB[ i ].y && abs( q.y ) < uCutB[ i ].z ) discard;',
  '}',
].join('\n');
// Open interiors hole the terrain: ground materials discard inside the footprints of the open interiors, from under a
// basement (or from just above the door-level floor) up to the roof, so neither a basement nor a footprint cut into a
// slope shows ground over its floors. An underground interior digs each of its parts only up to that part's roof (the
// ground over it stays), plus its aprons. Up to DIG_R rings of DIG_V corners in all: ring k is uDigP[uDigR[k].x] to
// uDigP[uDigR[k].y - 1], digs between uDigR[k].z and uDigR[k].w, and is skipped outside its bounds uDigB[k]. Two open
// neighbours (the Nest and the Life Building) both dig.
const DIG_V = 96;
const DIG_R = 8;
const DIG = {
  uDigP: { value: Array.from({ length: DIG_V }, () => new THREE.Vector2()) },
  uDigR: { value: Array.from({ length: DIG_R }, () => new THREE.Vector4()) },
  uDigB: { value: Array.from({ length: DIG_R }, () => new THREE.Vector4()) },
  uDigK: { value: 0 },
};
const DIG_DECL = 'uniform vec2 uDigP[ ' + DIG_V + ' ];\nuniform vec4 uDigR[ ' + DIG_R + ' ];\nuniform vec4 uDigB[ ' + DIG_R + ' ];\nuniform int uDigK;';
const DIG_FRAG = [
  'for ( int k = 0; k < ' + DIG_R + '; k++ ) {',
  '  if ( k >= uDigK ) break;',
  '  vec4 r = uDigR[ k ], bb = uDigB[ k ];',
  '  if ( vPaintPos.y <= r.z || vPaintPos.y >= r.w || vPaintPos.x < bb.x || vPaintPos.x > bb.z || vPaintPos.z < bb.y || vPaintPos.z > bb.w ) continue;',
  '  int a = int( r.x ), n = int( r.y );',
  '  bool dig = false;',
  '  for ( int i = 0; i < ' + DIG_V + '; i++ ) {',
  '    int j = a + i;',
  '    if ( j >= n ) break;',
  '    vec2 p = uDigP[ j ], q = uDigP[ j == a ? n - 1 : j - 1 ];',
  '    if ( ( p.y > vPaintPos.z ) != ( q.y > vPaintPos.z ) && vPaintPos.x < ( q.x - p.x ) * ( vPaintPos.z - p.y ) / ( q.y - p.y ) + p.x ) dig = !dig;',
  '  }',
  '  if ( dig ) discard;',
  '}',
].join('\n');

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');

function area(p) {
  let a = 0;
  for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) a += p[j] * p[i + 1] - p[i] * p[j + 1];
  return Math.abs(a) / 2;
}

/** The prop texture: book spines over a white band (tools/bake-gen-textures.mjs), half size on Low. */
const propTextureUrl = () => 'assets/gen/spines-' + (QUALITY.level === 0 ? 512 : 1024) + '.webp';

/** The indoor paint material; with map, the instanced props whose geometry has uvs (interior-props.js books). */
export function indoorMaterial(map = null) {
  const m = paintMaterial(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, map }), { snow: false });
  if (map) m.userData.instanced = true;
  const base = m.onBeforeCompile;
  m.onBeforeCompile = (shader, renderer) => {
    base(shader, renderer);
    shader.uniforms.uIndoor = INDOOR;
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec3 uIndoor;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * uIndoor;')
      .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\nreflectedLight.directDiffuse *= 0.5;\nreflectedLight.directSpecular *= 0.2;\nreflectedLight.indirectDiffuse *= 0.6;');
  };
  m.customProgramCacheKey = () => (map ? 'paint-indoor-map' : 'paint-indoor');
  return m;
}

const cut = new WeakSet();

function digMaterial(m) {
  cut.add(m);
  const key = m.customProgramCacheKey(), prev = m.onBeforeCompile;
  m.onBeforeCompile = (shader, renderer) => {
    prev.call(m, shader, renderer);
    Object.assign(shader.uniforms, DIG);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\n' + DIG_DECL)
      .replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\n' + DIG_FRAG);
  };
  m.customProgramCacheKey = () => key + '-dig';
  return m;
}

/** Let a paint material be holed by open interiors' doors (the shell, storefront glass and frames in front of a door). */
function cutMaterial(m) {
  const key = m.customProgramCacheKey();
  if (cut.has(m) || !key.startsWith('paint')) return m;
  if (m.defines?.PAINT_GROUND !== undefined) return digMaterial(m);
  cut.add(m);
  const prev = m.onBeforeCompile;
  m.onBeforeCompile = (shader, renderer) => {
    prev.call(m, shader, renderer);
    Object.assign(shader.uniforms, CUT);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\n' + CUT_DECL)
      .replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\n' + CUT_FRAG);
  };
  m.customProgramCacheKey = () => key + '-cut';
  return m;
}

// Door holes in the building shell: every paint material under the world group discards inside a few door-sized boxes.
function cutShell(root) {
  root.traverse((o) => {
    if (o.isMesh) for (const m of [].concat(o.material)) cutMaterial(m);
  });
}

// The minimum-area rectangle around a footprint (rotating calipers over its hull), as { x, z, a, L, W } with L >= W,
// so local axes follow the walls even on near-square footprints where a principal-axis fit tilts.
function frameOf(p) {
  const pts = [];
  for (let i = 0; i < p.length; i += 2) pts.push([p[i], p[i + 1]]);
  pts.sort((u, v) => u[0] - v[0] || u[1] - v[1]);
  const cross = (o, u, v) => (u[0] - o[0]) * (v[1] - o[1]) - (u[1] - o[1]) * (v[0] - o[0]);
  const lo = [], hi = [];
  for (const q of pts) { while (lo.length > 1 && cross(lo[lo.length - 2], lo[lo.length - 1], q) <= 0) lo.pop(); lo.push(q); }
  for (const q of pts.slice().reverse()) { while (hi.length > 1 && cross(hi[hi.length - 2], hi[hi.length - 1], q) <= 0) hi.pop(); hi.push(q); }
  const hull = lo.slice(0, -1).concat(hi.slice(0, -1));
  let best = null;
  for (let i = 0; i < hull.length; i++) {
    const [ax, az] = hull[i], [bx, bz] = hull[(i + 1) % hull.length], len = Math.hypot(bx - ax, bz - az);
    if (len < 1e-6) continue;
    const ux = (bx - ax) / len, uz = (bz - az) / len;
    let s0 = Infinity, s1 = -Infinity, t0 = Infinity, t1 = -Infinity;
    for (const [x, z] of hull) {
      const s = x * ux + z * uz, t = -x * uz + z * ux;
      s0 = Math.min(s0, s); s1 = Math.max(s1, s); t0 = Math.min(t0, t); t1 = Math.max(t1, t);
    }
    const area = (s1 - s0) * (t1 - t0);
    if (!best || area < best.area) best = { area, ux, uz, s0, s1, t0, t1 };
  }
  let { ux, uz, s0, s1, t0, t1 } = best;
  const sm = (s0 + s1) / 2, tm = (t0 + t1) / 2;
  const x = sm * ux - tm * uz, z = sm * uz + tm * ux;
  let a = Math.atan2(uz, ux), L = s1 - s0, W = t1 - t0;
  if (W > L) { [L, W] = [W, L]; a += Math.PI / 2; }
  if (Math.cos(a) < 0) a += Math.PI;
  return { x, z, a, L, W };
}

function inRect(r, s, t) {
  return s >= r[0] && s <= r[1] && t >= r[2] && t <= r[3];
}

/** How far a door's floor at y stands above the ground where its steps would end (0 at grade), or r m out. */
function stepRise(d, y, r = null) {
  const drop = (r) => y - heightAt(d.x + d.nx * r, d.z + d.nz * r) - GROUND;
  if (r != null) return Math.max(0, drop(r));
  let rise = drop(0.7);
  for (let k = 0; k < 2 && rise > 0.05; k++) rise = Math.max(rise, drop(1.3 + TREAD.run * Math.ceil(rise / TREAD.rise)));
  return Math.max(0, rise);
}

/**
 * How far out a ramp from accessible door d at y runs (its landing and slope) to meet the ground, or 0: none needed
 * (at grade), or more rise than a ramp takes. rise(d, y, r) is the drop to the ground r m out.
 */
function rampRun(d, y, rise) {
  let drop = rise(d, y, 0.7);
  if (drop <= 0.05) return 0;
  for (let k = 0; k < 3; k++) drop = Math.max(drop, rise(d, y, RAMP.land + drop * RAMP.slope));
  return drop > RAMP.max ? 0 : RAMP.land + drop * RAMP.slope;
}

/** A ramp out from door d (frame rot, outward ns, nt; floor y over the room): a landing, then run - land m falling drop to the ground, with its rails. */
function ramp(room, d, rot, ns, nt, y, run, drop) {
  const w = d.w + 0.6, at = (r) => [d.s - ns * r, d.t - nt * r];
  room.box(...at(RAMP.land / 2), y - drop - 0.3, w, drop + 0.3, RAMP.land, COLORS.concrete, { rot, outside: true, solid: true });
  const L = run - RAMP.land, n = Math.max(2, Math.ceil(drop / RAMP.step));
  // The walkable surface: n flat strips under the slope (each within RAMP.step / 2 of it), the slope itself drawn.
  for (let k = 0; k < n; k++) {
    const [s, t] = at(RAMP.land + ((k + 0.5) * L) / n), top = y - (drop * (k + 0.5)) / n;
    room.solid(s, t, y - drop - 0.3, top, w, L / n + 0.02, rot, ARCH, true);
  }
  const slope = () => {
    const g = new THREE.BoxGeometry(w, 1, L), p = g.attributes.position;
    for (let v = 0; v < p.count; v++) p.setY(v, p.getY(v) > 0 ? -drop * (p.getZ(v) / L + 0.5) : -drop - 0.3);
    g.computeVertexNormals();
    return g;
  };
  const [ms, mt] = at(RAMP.land + L / 2);
  const make = room.add(slope, COLORS.concrete, ms, y, mt, rot + Math.PI);
  if (make) room.free.add(make);
  for (const side of [-1, 1]) {
    const u = side * (w / 2 - 0.05), rail = () => new THREE.BoxGeometry(0.05, 0.05, Math.hypot(L, drop)).rotateX(Math.atan2(drop, L));
    const r = room.add(rail, COLORS.trim, ms + d.es * u, y - drop / 2 + RAMP.rail, mt + d.et * u, rot + Math.PI);
    if (r) room.free.add(r);
    for (let k = 0; k <= Math.ceil(L / 1.5); k++) {
      const f = k / Math.ceil(L / 1.5), [s, t] = at(RAMP.land + f * L);
      room.box(s + d.es * u, t + d.et * u, y - drop * f, 0.05, RAMP.rail, 0.05, COLORS.trim, { rot, outside: true, solid: false });
    }
  }
}

/**
 * A forecourt shared by a bank of doors on one wall (room.forecourt): a level landing land m deep in front of them, then
 * stairs the width of the doors down to the ground (risers of at most STAIR.rise, in two flights over a mid landing past
 * STAIR.flight of them) and a 1:12 ramp beside the stairs on one side (ramp: -1 toward the first door's start, 1 toward
 * its end), all with rails. ds are the court's doors; rot, ns, nt the first door's frame; y its floor over the room.
 */
function forecourt(room, ds, c, rot, ns, nt, y, rise) {
  const d0 = ds[0], along = (d) => (d.s - d0.s) * d0.es + (d.t - d0.t) * d0.et;
  let u0 = Math.min(...ds.map((d) => along(d) - d.w / 2)) - c.margin, u1 = Math.max(...ds.map((d) => along(d) + d.w / 2)) + c.margin;
  const rw = c.width, [r0, r1] = c.ramp < 0 ? [u0 - rw, u0] : [u1, u1 + rw];
  const at = (u, r) => [d0.s + d0.es * u - ns * r, d0.t + d0.et * u - nt * r], xz = (u) => ({ x: d0.x + d0.ex * u, z: d0.z + d0.ez * u, y: d0.y, nx: d0.nx, nz: d0.nz });
  // The drop: the deepest ground under the stairs' foot and the ramp's, out from the landing (as stepRise settles it).
  let drop = 0;
  for (let k = 0; k < 3; k++) {
    const n = Math.ceil(drop / STAIR.rise), out = c.land + STAIR.run * (n + (n > STAIR.flight ? STAIR.mid / STAIR.run : 0)) + 0.3;
    for (let u = Math.min(u0, r0); u <= Math.max(u1, r1) + 0.01; u += 0.75) drop = Math.max(drop, rise(xz(u), d0.y, u >= r0 && u <= r1 ? c.land + drop * RAMP.slope : out));
  }
  if (c.ramp) [u0, u1] = [Math.min(u0, r0), Math.max(u1, r1)];
  const sm = (u0 + u1) / 2, base = y - drop - 0.3;
  room.box(...at(sm, c.land / 2), base, u1 - u0, drop + 0.3, c.land, COLORS.concrete, { rot, outside: true, solid: true });
  if (drop <= 0.05) return;
  // Stairs across the doors' span (less the ramp lane).
  const [a, b] = c.ramp < 0 ? [r1, u1] : c.ramp > 0 ? [u0, r0] : [u0, u1], n = Math.ceil(drop / STAIR.rise), h = drop / n, split = n > STAIR.flight ? Math.ceil(n / 2) : n;
  let out = c.land;
  for (let k = 1; k <= n; k++) {
    const top = y - h * k, dep = k === split && k < n ? STAIR.mid : k === n ? 0.3 : STAIR.run;
    if (k < n) {
      room.box(...at((a + b) / 2, out + dep / 2), base, b - a, top - base, dep, COLORS.concrete, { rot, outside: true });
      room.solid(...at((a + b) / 2, out + dep / 2), base, top, b - a, dep, rot, ARCH, true);
    }
    out += dep;
  }
  const run = out - c.land, rail = (u, r0, r1, y0, y1) => {
    const [ms, mt] = at(u, (r0 + r1) / 2), L = r1 - r0, g = () => new THREE.BoxGeometry(0.05, 0.05, Math.hypot(L, y0 - y1)).rotateX(Math.atan2(y0 - y1, L));
    const r = room.add(g, COLORS.steel, ms, (y0 + y1) / 2 + RAMP.rail, mt, rot + Math.PI);
    if (r) room.free.add(r);
    for (let k = 0; k <= Math.ceil(L / 1.5); k++) {
      const f = k / Math.ceil(L / 1.5);
      room.box(...at(u, r0 + f * L), y0 + (y1 - y0) * f, 0.05, RAMP.rail, 0.05, COLORS.steel, { rot, outside: true, solid: false });
    }
  };
  for (const u of [a + 0.1, (a + b) / 2, b - 0.1]) rail(u, c.land - 0.2, c.land + run - 0.2, y, y - drop);
  if (!c.ramp) return;
  // The ramp: a lane rw wide off the landing's edge, falling drop at 1:12 (walkable strips under the drawn slope).
  const L = drop * RAMP.slope, rm = (r0 + r1) / 2, m = Math.max(2, Math.ceil(drop / RAMP.step));
  for (let k = 0; k < m; k++) room.solid(...at(rm, c.land + ((k + 0.5) * L) / m), base, y - (drop * (k + 0.5)) / m, rw, L / m + 0.02, rot, ARCH, true);
  const slope = () => {
    const g = new THREE.BoxGeometry(rw, 1, L), p = g.attributes.position;
    for (let v = 0; v < p.count; v++) p.setY(v, p.getY(v) > 0 ? -drop * (p.getZ(v) / L + 0.5) : -drop - 0.3);
    g.computeVertexNormals();
    return g;
  };
  const [ms, mt] = at(rm, c.land + L / 2), make = room.add(slope, COLORS.concrete, ms, y, mt, rot + Math.PI);
  if (make) room.free.add(make);
  for (const u of [r0 + 0.05, r1 - 0.05]) rail(u, c.land, c.land + L, y, y - drop);
}

/**
 * Walkable interiors, built in place inside a building's footprint while the player is near (docs: interiors-api.md in
 * the fidelity handoffs, and the Interiors section of docs/ARCHITECTURE.md). Layouts come from the template registry
 * (src/interiors/templates.js); a building with no layout stays a solid shell.
 */
export class Interiors {
  constructor(data, world, physics, scene) {
    this.physics = physics;
    this.scene = scene;
    this.open = new Map();
    this.pending = null;
    this.hub = null;
    this.hubPaint = null;
    this.kept = new Map();
    this.entries = new Map();
    this.inside = null;
    this.prompt = '';
    this.action = null;
    this.listeners = { open: [], close: [] };
    /** Whether a building stays shut in place (a hub opening as a realm of its own, activities/hubs/); set by main.js. */
    this.shut = () => false;
    /** Top-level groups that draw only in interiors (venue casts, shop staff): a hub realm keeps them in its scene. */
    this.riders = [];
    this.tick = 0;
    this.materials = [];
    this.extraCuts = new Map();
    if (!INTERIORS) return;
    const dev = ['localhost', '127.0.0.1'].includes(location.hostname) ? new URLSearchParams(location.search) : new URLSearchParams();
    this.fallback = dev.get('interiors') === 'all' ? 'shell' : null;
    this.byRec = new Map(physics.list.map((rec, i) => [rec, i]));
    this.under = physics.list.filter((rec) => rec.under);
    this.data = data;
    this.ents = [];
    for (const [kind, flat] of Object.entries(data.entrances || {})) {
      if (!DOOR_KINDS.has(kind)) continue;
      for (let i = 0; i + 1 < flat.length; i += 2) this.ents.push([flat[i], flat[i + 1], kind === 'main' ? 2 : 1]);
    }
    const paint = indoorMaterial();
    this.propMap = liveCanvas(new THREE.Texture());
    this.propMap.colorSpace = THREE.SRGBColorSpace;
    this.propMap.wrapS = THREE.RepeatWrapping;
    this.propMap.flipY = false;
    this.propMap.anisotropy = 4;
    this.mats = {
      paint,
      prop: paint,
      propTex: indoorMaterial(this.propMap),
      glow: new THREE.MeshBasicMaterial({ vertexColors: true }),
      glass: new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.16, depthWrite: false }),
      panel: new THREE.MeshBasicMaterial({ color: '#b9d3df', transparent: true, opacity: 0.28, depthWrite: false }),
    };
    this.mats.glow.userData.plain = this.mats.glass.userData.plain = true;
    this.mats.propTex.userData.instanced = this.mats.panel.userData.instanced = true;
    this.materials = Object.values(this.mats).filter((m, i, a) => a.indexOf(m) === i);
    this.panelGeo = new THREE.BoxGeometry(1, 1, 1);
    this.panelPool = Array.from({ length: MAX_OPEN }, () => this.panelMesh(PANELS));
    this.drawn = new WeakSet();
    const drawn = this.drawn;
    this.onDrawn = function (renderer, scene, camera, geometry) {
      drawn.add(this);
      drawn.add(geometry);
    };
    physics.extra.push(this);
    physics.interiors = this;
    cutShell(world.group);
  }

  /**
   * Fetches, decodes and uploads the prop texture. Awaited in the boot chain before the warm-up, so nothing about it
   * is left for play. If it can't be had, textured props draw with the plain prop material.
   */
  async loadTextures(renderer) {
    if (!this.propMap) return;
    try {
      const res = await fetchRelease(propTextureUrl(), true);
      if (!res.ok) throw new Error('prop texture ' + res.status);
      this.propMap.image = await createImageBitmap(await res.blob(), { imageOrientation: 'flipY' });
      this.propMap.needsUpdate = true;
      renderer.initTexture(this.propMap);
    } catch (e) {
      if (e?.gone) throw e;
      this.materials = this.materials.filter((m) => m !== this.mats.propTex);
      this.mats.propTex = null;
    }
  }

  on(kind, fn) {
    this.listeners[kind].push(fn);
  }

  entry(rec) {
    if (this.entries.has(rec)) return this.entries.get(rec);
    const i = this.byRec.get(rec), b = rec.under ? rec.src : this.data.buildings[i];
    let e = null;
    const ok = b && !b.skip && !b.wingOf && (b.m || 0) < 0.5 && b.H >= 2.8 && !SKIP_KINDS.has(b.k || 'yes') && area(b.p) >= 35;
    if (ok) {
      const name = b.n || (b.k === 'parking' ? 'Parkade' : 'Building');
      e = { id: b.id ?? i, b, rec, name, type: typeOf(b), seed: ((b.id ?? i) * 7919 + 17) >>> 0 };
      e.build = layoutFor(e, (x, z) => this.physics.contains(rec, x, z), this.fallback);
      if (!e.build) e = null;
    }
    this.entries.set(rec, e);
    return e;
  }

  /** Lay out an entry's frame, levels and doors the first time it opens. */
  prepare(e) {
    for (const it = this.preparing(e); !it.next().done; );
    return e;
  }

  /** prepare() in steps. */
  *preparing(e) {
    if (e.frame) return;
    const { b, rec } = e, o = b.frame || frameOf(b.p);
    yield;
    if (b.under) {
      // Underground (data.under): the record carries its door level, levels and parts; its layout places every door.
      Object.assign(e, { frame: o, under: true, y: b.door, H: rec.H - b.door, levels: b.levels.slice(), doors: [], blocks: b.blocks, aprons: b.aprons, walled: () => false });
      return;
    }
    if (b.wings) {
      e.p = b.ip;
      e.wings = b.wings.map((w) => this.physics.list.find((r) => r.src === w)).filter(Boolean);
    }
    e.walled = (d) => this.walled(rec, d);
    const base = baseOf(b);
    e.H = b.H;
    const n = Math.max(1, Math.floor((Math.min(b.H, b.ih ?? Infinity) - 0.5) / STOREY));
    e.levels = Array.from({ length: n }, (_, k) => k * STOREY);
    // Doors: UBC GIS's main and secondary entrances (buildings/doors.js), else OSM entrances, else the longest walls.
    const near = [];
    const d2max = 9;
    for (const g of gisDoors(b) || []) {
      yield;
      const [cx, cz, d2] = this.physics.closest(rec, g.x, g.z);
      if (d2 > d2max || near.some((p) => Math.hypot(p.x - cx, p.z - cz) < (p.w + g.w) / 2 + 0.6) || this.blockedOutside(rec, cx, cz)) continue;
      near.push({ ...g, x: cx, z: cz });
    }
    if (!near.length) {
      for (const [x, z, rank] of this.ents) {
        if (x < rec.minx - 3 || x > rec.maxx + 3 || z < rec.minz - 3 || z > rec.maxz + 3) continue;
        yield;
        const [cx, cz, d2] = this.physics.closest(rec, x, z);
        if (d2 > d2max || near.some((p) => Math.hypot(p.x - cx, p.z - cz) < 5) || this.blockedOutside(rec, cx, cz)) continue;
        near.push({ x: cx, z: cz, rank });
      }
      near.sort((p, q) => q.rank - p.rank);
    }
    let doors = near.slice(0, near[0]?.type ? GIS_MAX : 4);
    if (!doors.length) doors = this.deriveDoors(e);
    yield;
    let top = base;
    // At grade (atGrade: templates, opted-in places) with UBC's entrances: the floor is level with the highest
    // entrance's threshold and terrain above it inside the footprint is dug out (dug, floorUnder); lower accessible
    // entrances get ramps, others steps. Otherwise the floor clears the highest ground under the footprint.
    const grade = doors[0]?.type && atGrade(e.build);
    if (grade) for (const d of doors) top = Math.max(top, heightAt(d.x + d.nx * 0.7, d.z + d.nz * 0.7));
    else for (const d of doors) top = Math.max(top, this.outsideGround(rec, d.x, d.z));
    for (let s = -o.L / 2 + 1; s < o.L / 2 && !grade; s += 3) {
      yield;
      for (let t = -o.W / 2 + 1; t < o.W / 2; t += 3) {
        const x = o.x + Math.cos(o.a) * s - Math.sin(o.a) * t, z = o.z + Math.sin(o.a) * s + Math.cos(o.a) * t;
        if (this.physics.contains(rec, x, z)) top = Math.max(top, heightAt(x, z) + 0.1);
      }
    }
    // A landmark that lays the building out on its own plan sets its door level (b.door, landmarks/blvd.js: the Bookstore).
    e.y = b.door ?? top + GROUND;
    e.H = Math.max(2.8, Math.min(rec.H, b.ih != null ? base + b.ih : Infinity) - e.y);
    e.levels = e.levels.filter((y, i) => i === 0 || y < e.H - 2.2);
    e.doors = doors.map((d) => (d.type ? { x: d.x, z: d.z, w: d.w, h: d.h, leaves: d.leaves, acc: d.acc } : { x: d.x, z: d.z, w: DOOR.w, h: DOOR.h }));
    if (e.wings) e.blocks = [{ p: b.p, lo: -Infinity, hi: Infinity }, ...e.wings.map((w) => ({ p: w.src.p, lo: (w.src.m || 0) > 0.5 ? w.m - e.y : -Infinity, hi: w.top - e.y }))];
    e.frame = o;
  }

  blockedOutside(rec, x, z) {
    const cx = (rec.minx + rec.maxx) / 2, cz = (rec.minz + rec.maxz) / 2, d = Math.hypot(x - cx, z - cz) || 1;
    const px = x + ((x - cx) / d) * 1.5, pz = z + ((z - cz) / d) * 1.5, other = this.physics.buildingAt(px, pz), y = heightAt(px, pz) + GROUND;
    if (other && other !== rec && other.m - y < HEADROOM) return true;
    return this.walled(rec, { x, z, nx: (x - cx) / d, nz: (z - cz) / d, y });
  }

  /** Whether a door is unusable: something other than the building's own shell (a landmark wall, a neighbour) stands in its way, or the ground outside is further down than steps can reach. */
  walled(rec, d) {
    const rise = stepRise(d, d.y);
    if (rise >= TREAD.max) return true;
    // An accessible door takes a ramp where its run is clear, else steps like any other.
    if (d.acc && d.ramp == null) {
      const run = rampRun(d, d.y, stepRise);
      d.ramp = run > 0 && !this.blocks(rec, d, run + 0.4, d.w / 2 + 0.6, rise);
    }
    const n = rise > 0.05 && !d.ramp ? Math.ceil(rise / TREAD.rise) - 1 : 0, out = Math.max(1.6, 1.3 + TREAD.run * n), hw = (d.w ?? DOOR.w) / 2 + 0.4 + TREAD.run * n;
    return this.blocks(rec, d, out, hw, rise) || this.faces(rec, d, rise);
  }

  /** Whether a building, its own included (a notch in its footprint), stands within CLEAR m straight out of door d. */
  faces(rec, d, rise) {
    for (let r = 0.3; r <= CLEAR; r += 0.25) {
      const b = this.physics.buildingAt(d.x + d.nx * r, d.z + d.nz * r);
      if (b && (b === rec || !b.open) && b.top > d.y - rise + 0.5 && b.m < d.y + 1.8) return true;
    }
    return false;
  }

  /** Whether something other than the building's own shell stands in the strip out m from door d, hw either side. */
  blocks(rec, d, out, hw, rise) {
    const ex = -d.nz, ez = d.nx, y0 = d.y - rise, y1 = d.y + 1.8;
    let hit = false;
    for (let r = -0.3; r <= out && !hit; r += 0.3) {
      for (let u = r > 0.3 ? -hw : 0; u <= (r > 0.3 ? hw : 0) && !hit; u += 0.5) {
        const x = d.x + d.nx * r + ex * u, z = d.z + d.nz * r + ez * u;
        this.physics.query(x - 0.4, z - 0.4, x + 0.4, z + 0.4, (b) => {
          if (b !== rec && !b.open && b.top > y0 + 0.5 && b.m < y1 && this.physics.closest(b, x, z)[2] < (this.physics.contains(b, x, z) ? Infinity : 0.16)) hit = true;
        });
        colliders.query(x - 0.6, z - 0.6, x + 0.6, z + 0.6, (c) => {
          if (!(c.f & MESH) && c.y1 > y0 + 0.5 && c.y0 < y1 && colliders.inside(c, x, z, 0.4)) hit = true;
        }, SOLID);
      }
    }
    return hit;
  }

  outsideGround(rec, x, z) {
    const cx = (rec.minx + rec.maxx) / 2, cz = (rec.minz + rec.maxz) / 2, d = Math.hypot(x - cx, z - cz) || 1;
    return heightAt(x + ((x - cx) / d) * 1.5, z + ((z - cz) / d) * 1.5);
  }

  deriveDoors(e) {
    const p = e.b.p, n = p.length / 2, out = [];
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n, ax = p[i * 2], az = p[i * 2 + 1], dx = p[j * 2] - ax, dz = p[j * 2 + 1] - az, len = Math.hypot(dx, dz);
      if (len < DOOR.w + 2) continue;
      let nx = dz / len, nz = -dx / len;
      const mx = ax + dx / 2, mz = az + dz / 2;
      if (this.physics.contains(e.rec, mx + nx * 0.5, mz + nz * 0.5)) { nx = -nx; nz = -nz; }
      const qx = mx + nx * 2, qz = mz + nz * 2, other = this.physics.buildingAt(qx, qz);
      if (other && other !== e.rec) continue;
      out.push({ x: mx, z: mz, w: len });
    }
    out.sort((a, b) => b.w - a.w);
    return out.slice(0, area(p) > 1500 ? 2 : 1);
  }

  find(match) {
    const recs = match.at ? [this.physics.buildingAt(match.at[0], match.at[1])].filter(Boolean) : this.physics.list;
    for (const rec of recs) {
      const e = this.entry(rec);
      if (!e) continue;
      if (match.id != null && e.b.id !== match.id) continue;
      if (match.name && (match.name instanceof RegExp ? !match.name.test(e.name) : match.name !== e.name)) continue;
      return this.prepare(e);
    }
    return null;
  }

  /**
   * Opens e over the next frames: pump lays it out (colliders, spots, levels) and builds its meshes (or takes the ones
   * kept from a recent visit) a millisecond or so a frame, then stage adds the meshes to the scene a budget of uploads a
   * frame and opens the doors once all of them have drawn. Its doors stay shut until then. now does it all at once (tools).
   */
  openEntry(e, now = false) {
    const st = { e, key: 'interior:' + e.id, kept: this.kept.get(e.id) || null };
    this.kept.delete(e.id);
    st.build = this.opening(st);
    this.pending = st;
    if (now) this.pump(Infinity, true);
  }

  *opening(st) {
    const { e } = st;
    yield* this.preparing(e);
    yield;
    const room = new Room(e, { materials: st.mats || this.mats, group: st.key, draws: !st.kept });
    yield;
    yield* room.laying(e.build, e);
    e.levels = room.levels;
    this.frames(room);
    yield;
    const portals = this.portals(e, room);
    Object.assign(st, { room, doors: room.doors.map((d) => ({ ...d, k: 0 })), portals, cuts: [...room.cuts, ...portals.map((d) => d.cut).filter(Boolean)], spots: room.spots, seats: room.seats, y: room.y });
    if (st.kept) {
      room.settle();
      return st.kept;
    }
    yield;
    return yield* room.building();
  }

  /** Runs the pending interior's build for up to ms (a step starts only when one as long as the last still fits), then stages it (or, at once, shows it). */
  pump(ms, now = false) {
    const st = this.pending, t0 = performance.now();
    if (!st?.build) return;
    for (;;) {
      const s0 = performance.now();
      const r = own(st.key, () => st.build.next());
      if (r.done) {
        st.build = null;
        st.group = r.value;
        if (now) {
          this.pending = null;
          this.scene.add(st.group);
          return this.show(st);
        }
        st.wait = st.group.children.filter((o) => o.isMesh);
        st.added = [];
        for (const m of st.wait) st.group.remove(m);
        this.scene.add(st.group);
        return;
      }
      const t = performance.now();
      if (t - t0 + (t - s0) > ms) return;
    }
  }

  /** Bytes a mesh would upload at its first draw: its geometry and instances, unless drawn before. */
  uploadOf(m) {
    let n = 0;
    if (!this.drawn.has(m.geometry)) {
      for (const a of Object.values(m.geometry.attributes)) n += a.array.byteLength;
      if (m.geometry.index) n += m.geometry.index.array.byteLength;
    }
    if (m.isInstancedMesh && !this.drawn.has(m)) n += m.instanceMatrix.array.byteLength + (m.instanceColor?.array.byteLength || 0);
    return n;
  }

  /**
   * Adds the pending interior's built meshes to the scene, up to bytes of uploads a frame and only once the ones added
   * before have drawn (so a frame the scene isn't drawn adds nothing). Undrawn meshes draw unculled, so each uploads in
   * the frame it's added; once every one has drawn the interior shows.
   */
  stage(bytes) {
    const st = this.pending;
    if (st.added.some((m) => !this.drawn.has(m))) return;
    let used = 0;
    while (st.wait.length) {
      const m = st.wait[0], n = this.uploadOf(m);
      if (used && used + n > bytes) break;
      used += n;
      st.wait.shift();
      m.frustumCulled = false;
      m.onBeforeRender = this.onDrawn;
      st.group.add(m);
      st.added.push(m);
    }
    if (st.wait.length || st.added.some((m) => !this.drawn.has(m))) return;
    this.unstage(st);
    this.pending = null;
    this.show(st);
  }

  unstage(st) {
    for (const m of st.added) {
      m.frustumCulled = true;
      delete m.onBeforeRender;
    }
    for (const m of st.wait) st.group.add(m);
    st.wait = st.added = null;
  }

  /** Drops the pending interior (the player left before it opened), keeping its meshes when it has them. */
  drop() {
    const st = this.pending;
    this.pending = null;
    release(st.key);
    colliders.remove(st.key);
    if (st.wait) this.unstage(st);
    if (st.group) this.scene.remove(st.group);
    const group = st.group || st.kept;
    if (group) this.keep(st.e.id, group);
  }

  panelMesh(n) {
    const m = new THREE.InstancedMesh(this.panelGeo, this.mats.panel, n);
    m.frustumCulled = false;
    m.count = 0;
    return m;
  }

  show(st) {
    const e = st.e, n = st.doors.length * 2;
    st.panels = (n <= PANELS && this.panelPool.pop()) || this.panelMesh(Math.max(n, PANELS));
    st.panels.count = n;
    st.group.add(st.panels);
    e.rec.open = true;
    e.rec.doors = [...st.doors, ...st.portals];
    for (const w of e.wings || []) {
      w.open = true;
      w.doors = st.portals;
    }
    st.knocked = new Set();
    this.clearDoors(st);
    e.spots = st.spots;
    st.bank = st.room.lifts.length ? LiftBank.of(st.room, st.group, st.y) : null;
    this.open.set(e.rec, st);
    this.posePanels(st, 0);
    this.updateCuts();
    for (const fn of this.listeners.open) fn(e, st);
  }

  /**
   * Wings: a footprint part a building's interior spreads into (b.wings, with b.ip the joined footprint), kept as its
   * own building for its own roof and underside. Every edge a wing shares with the building or another wing is an
   * opening where both stand: from the lowest level (or an overhang's soffit) to a door's height above the lower roof,
   * a doorway in both buildings' outer walls (physics), so the layout's own walls decide where a floor opens. Where one
   * side is a plain shell its walls are holed too, one cut per straight run of edges; a landmark that draws no wall there
   * marks the building `seamless` and keeps its facade whole.
   */
  portals(e, room) {
    const out = [], y0 = room.y + room.levels[0] - 1, recs = [e.rec, ...(e.wings || [])];
    const floor = (r) => ((r.src.m || 0) > 0.5 ? r.m : y0);
    const on = (p, x, z) => {
      for (let i = 0; i < p.length; i += 2) {
        const ax = p[i], az = p[i + 1], bx = p[(i + 2) % p.length], bz = p[(i + 3) % p.length], dx = bx - ax, dz = bz - az;
        const f = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)));
        if (Math.hypot(ax + dx * f - x, az + dz * f - z) < 0.3) return true;
      }
      return false;
    };
    for (const w of e.wings || []) {
      const q = w.src.p;
      let run = null;
      for (let i = 0; i < q.length; i += 2) {
        const ax = q[i], az = q[i + 1], bx = q[(i + 2) % q.length], bz = q[(i + 3) % q.length], len = Math.hypot(bx - ax, bz - az);
        const x = (ax + bx) / 2, z = (az + bz) / 2, o = len < 0.5 ? null : recs.find((r) => r !== w && on(r.src.p, x, z));
        const lo = o ? Math.max(floor(w), floor(o)) : 0, hi = o ? Math.min(w.top, o.top) : 0;
        if (!o || (o !== e.rec && recs.indexOf(o) < recs.indexOf(w)) || hi - lo < 0.5) { run = null; continue; }
        const ex = (bx - ax) / len, ez = (bz - az) / len, d = { portal: true, x, z, ex, ez, nx: ez, nz: -ex, y: lo, h: hi - lo + DOOR.h, w: len + 0.6, cut: null };
        out.push(d);
        if ((o.src.skip || o.src.seamless) && w.src.skip) { run = null; continue; }
        // A straight run of edges (within 0.8 m of one chord) shares one cut: cuts are few (CUT_N) and a wing can wrap a corner.
        const pts = run && run.lo === lo && run.hi === hi && Math.hypot(run.pts.at(-1)[0] - ax, run.pts.at(-1)[1] - az) < 0.05 ? [...run.pts, [bx, bz]] : null;
        const off = ([px, pz]) => Math.abs((px - pts[0][0]) * (bz - pts[0][1]) - (pz - pts[0][1]) * (bx - pts[0][0])) / Math.hypot(bx - pts[0][0], bz - pts[0][1]);
        const dev = pts ? Math.max(...pts.map(off)) : Infinity;
        if (dev < 0.8) Object.assign(run, { pts, dev });
        else run = { lo, hi, pts: [[ax, az], [bx, bz]], dev: 0, d };
        const [sx, sz] = run.pts[0], l = Math.hypot(bx - sx, bz - sz);
        run.d.cut = { x: (sx + bx) / 2, y: (lo + hi) / 2, z: (sz + bz) / 2, ux: (bx - sx) / l, uz: (bz - sz) / l, hs: l / 2 + 0.3, hy: (hi - lo) / 2 - 0.05, ht: 0.7 + run.dev };
      }
    }
    return out;
  }

  /** Keeps a closed interior's meshes for the next visit, the latest KEEP of them. */
  keep(id, group) {
    this.kept.set(id, group);
    for (const [k, g] of this.kept) {
      if (this.kept.size <= KEEP) break;
      this.kept.delete(k);
      g.traverse((o) => { if (o.isMesh && !o.userData.shared) o.geometry.dispose(); });
    }
  }

  /** Door frames (a storefront door brings its own), the outside stoop up to the floor and its step (rise: the drop at a door, from the terrain). */
  frames(room, rise = stepRise) {
    // A door a layout placed itself is accessible where UBC GIS lists an accessible entrance within 4 m of it.
    const gis = room.entry?.b ? gisDoors(room.entry.b) : null;
    for (const c of room.courts) {
      const ds = room.doors.filter((d) => d.court === c);
      if (ds.length) forecourt(room, ds, c, Math.atan2(-ds[0].et, ds[0].es), -ds[0].et, ds[0].es, ds[0].y - room.y, rise);
    }
    for (const d of room.doors) {
      const rot = Math.atan2(-d.et, d.es), ns = -d.et, nt = d.es, y = d.y - room.y;
      if (d.frame) {
        for (const side of [-1, 1]) {
          const u = side * (d.w / 2 + 0.06);
          room.box(d.s + d.es * u + ns * 0.2, d.t + d.et * u + nt * 0.2, y, 0.12, d.h + 0.12, 0.62, COLORS.trim, { rot, outside: true });
        }
        room.box(d.s + ns * 0.2, d.t + nt * 0.2, y + d.h, d.w + 0.24, 0.12, 0.62, COLORS.trim, { rot, outside: true });
        room.box(d.s + ns * 0.2, d.t + nt * 0.2, y - 0.02, d.w + 0.1, 0.04, 0.62, COLORS.steel, { rot, outside: true });
      }
      if (d.canopy) room.box(d.s - ns * (d.canopy / 2 - 0.1), d.t - nt * (d.canopy / 2 - 0.1), y + d.h + 0.3, d.w + 1.6, 0.3, d.canopy, COLORS.trim, { rot, outside: true, solid: false });
      // An accessible door at grade: a ramp at 1:12 straight out where the ground falls away from it (rampRun).
      if (d.acc == null) d.acc = !!gis?.some((g) => g.acc && Math.hypot(g.x - d.x, g.z - d.z) < 4);
      if (d.court) continue;
      const run = d.steps === false || !d.acc || d.ramp === false ? 0 : rampRun(d, d.y, rise);
      if (run > 0) {
        ramp(room, d, rot, ns, nt, y, run, (run - RAMP.land) / RAMP.slope);
        continue;
      }
      // Steps down to the outside ground, as many treads as the drop at their foot needs, wrapping round the sides.
      const drop = d.steps === false ? 0 : rise(d, d.y);
      if (drop > 0.05 && drop < TREAD.max) {
        const n = Math.ceil(drop / TREAD.rise);
        for (let k = 0; k < n; k++) {
          const top = (-drop * k) / n, out = 0.65 + (TREAD.run * k) / 2, w = d.w + 0.8 + TREAD.run * 2 * k, dep = 1.3 + TREAD.run * k;
          room.box(d.s - ns * out, d.t - nt * out, y - drop - 0.3, w, top + drop + 0.3, dep, COLORS.concrete, { rot, outside: true });
          room.solid(d.s - ns * out, d.t - nt * out, y - drop - 0.3, y + top, w, dep, rot, ARCH, true);
        }
      }
    }
  }

  posePanels(st, dt) {
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), sc = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
    const pos = this.player;
    st.doors.forEach((d, i) => {
      const near = pos && Math.hypot(pos.x - d.x, pos.z - d.z) < 3.2 && Math.abs(pos.y - d.y) < 2.5;
      d.k = Math.max(0, Math.min(1, d.k + (near ? dt * 2.5 : -dt * 1.5)));
      const rot = Math.atan2(-d.et, d.es), ns = -d.et, nt = d.es, k = d.k * d.k * (3 - 2 * d.k);
      q.setFromAxisAngle(up, rot);
      for (const side of [-1, 1]) {
        if (!d.panels) { st.panels.setMatrixAt(i * 2 + (side > 0 ? 1 : 0), m4.makeScale(0, 0, 0)); continue; }
        const u = side * (d.w / 4 + k * d.w * 0.45);
        p.set(d.s + d.es * u + ns * 0.05, d.y - st.y + d.h / 2, d.t + d.et * u + nt * 0.05);
        sc.set(d.w / 2, d.h, 0.04);
        st.panels.setMatrixAt(i * 2 + (side > 0 ? 1 : 0), m4.compose(p, q, sc));
      }
    });
    if (!st.doors.length) return;
    const im = st.panels.instanceMatrix;
    im.clearUpdateRanges();
    im.addUpdateRange(0, st.doors.length * 32);
    im.needsUpdate = true;
  }

  /**
   * The shell's own colliders (parkade parapets, plinths and trims, streamed in with its cell) stand across a door the
   * interior opened; set them aside while it is open. Called again on refresh, as cells stream colliders back in.
   */
  clearDoors(st) {
    for (const d of st.doors) {
      const hw = d.w / 2 - 0.1, x0 = d.x - Math.abs(d.ex) * hw - 1, x1 = d.x + Math.abs(d.ex) * hw + 1, z0 = d.z - Math.abs(d.ez) * hw - 1, z1 = d.z + Math.abs(d.ez) * hw + 1;
      colliders.query(x0, z0, x1, z1, (c) => {
        if (!(c.f & MESH) || c.y1 < d.y - 0.3 || c.y0 > d.y + d.h - 0.3) return;
        for (const u of [-hw, 0, hw]) {
          for (const v of [-0.6, 0, 0.6]) {
            if (!colliders.inside(c, d.x + d.ex * u + d.nx * v, d.z + d.ez * u + d.nz * v, 0.4)) continue;
            colliders.knock(c);
            st.knocked.add(c);
            return;
          }
        }
      }, SOLID);
    }
  }

  close(st) {
    for (const c of st.knocked) colliders.restore(c);
    for (const fn of this.listeners.close) fn(st.e, st);
    release(st.key);
    colliders.remove(st.key);
    this.scene.remove(st.group);
    st.group.remove(st.panels);
    if (st.panels.instanceMatrix.count === PANELS) this.panelPool.push(st.panels);
    else st.panels.dispose();
    this.keep(st.e.id, st.group);
    st.e.rec.open = false;
    st.e.rec.doors = null;
    for (const w of st.e.wings || []) {
      w.open = false;
      w.doors = null;
    }
    st.e.spots = null;
    this.open.delete(st.e.rec);
    if (this.inside === st.e) this.inside = null;
    this.updateCuts();
  }

  dist(rec, pos) {
    return this.physics.contains(rec, pos.x, pos.z) ? 0 : Math.sqrt(this.physics.closest(rec, pos.x, pos.z)[2]);
  }

  refresh(pos) {
    const want = [];
    if (this.pending && this.dist(this.pending.e.rec, pos) > CLOSE_R) this.drop();
    this.physics.query(pos.x - OPEN_R, pos.z - OPEN_R, pos.x + OPEN_R, pos.z + OPEN_R, (rec) => {
      if (this.open.has(rec) || rec.open || rec === this.pending?.e.rec) return;
      const d = this.dist(rec, pos);
      if (d < OPEN_R && this.entry(rec) && !this.shut(this.entries.get(rec).id)) want.push([d, rec]);
    });
    for (const rec of this.under) {
      if (this.open.has(rec) || rec === this.pending?.e.rec || rec.maxx < pos.x - OPEN_R || rec.minx > pos.x + OPEN_R || rec.maxz < pos.z - OPEN_R || rec.minz > pos.z + OPEN_R) continue;
      const d = this.dist(rec, pos);
      if (d < OPEN_R && this.entry(rec)) want.push([d, rec]);
    }
    for (const st of [...this.open.values()]) if (st.e !== this.inside && (this.dist(st.e.rec, pos) > CLOSE_R || this.shut(st.e.id))) this.close(st);
    for (const st of this.open.values()) this.clearDoors(st);
    want.sort((a, b) => a[0] - b[0]);
    if (this.pending) return;
    for (const [d, rec] of want) {
      if (this.open.size >= MAX_OPEN) {
        let far = null;
        for (const st of this.open.values()) if (st.e !== this.inside && (!far || this.dist(st.e.rec, pos) > this.dist(far.e.rec, pos))) far = st;
        if (!far || this.dist(far.e.rec, pos) <= d + 4) break;
        this.close(far);
      }
      this.openEntry(this.entries.get(rec));
      return true;
    }
    return false;
  }

  stateAt(x, y, z) {
    for (const st of this.rooms()) {
      if (this.physics.lent(st.e.rec, x, z, y)) continue;
      const [s, t] = st.room.local(x, z);
      if (y > st.y + Math.min(0, st.room.levels[0]) - 1.5 && y < st.y + st.room.H && st.room.within(s, t, y - st.y)) return [st, s, t];
    }
    return null;
  }

  update(dt, pos, glow) {
    if (!INTERIORS) return;
    this.player = pos;
    setIndoor(glow);
    this.tick -= dt;
    let opened = false;
    if (this.tick <= 0) {
      this.tick = REFRESH;
      opened = this.refresh(pos);
    }
    if (!opened && this.pending) {
      if (this.pending.wait) this.stage(UPLOAD);
      else this.pump(BUILD_MS);
    }
    this.inside = this.stateAt(pos.x, pos.y, pos.z)?.[0].e || null;
    for (const st of this.open.values()) {
      this.posePanels(st, dt);
      st.bank?.update(dt, pos);
    }
    this.updatePrompt(pos);
  }

  /** The interiors the physics hooks and the player's whereabouts look at: a hub realm's alone while one is shown. */
  rooms() {
    return this.hub ? [this.hub] : this.open.values();
  }

  /**
   * A hub realm's interior (activities/hubs/): e's layout built on its own with its Level 1 floor at height y, off the
   * map, so nothing of the campus is touched (no shell cuts, no digs, no stoops: the ground outside its doors is far
   * below). A generator: each step is one of the build's own, so the caller runs it a time budget a frame behind its
   * loading scene; it returns the interior's state for showHub. kept is the group a previous visit built (its meshes
   * are reused, the layout runs again for the colliders and spots). Once built, the state carries e itself, so the open
   * listeners and Interiors.inside see the building they know (a venue's Site, shop staff), at the realm's height.
   */
  *hubBuild(e, y, kept = null) {
    yield* this.preparing(e);
    const rec = Object.assign(Object.create(e.rec), { H: e.rec.H + y - e.y, top: e.rec.top + y - e.y, m: e.rec.m + y - e.y });
    const he = { ...e, rec, y, doors: e.doors.map((d) => ({ ...d, y })), hub: true };
    const st = { e: he, key: 'hub:' + e.id, kept, mats: this.hubMats() };
    st.group = yield* this.opening(st);
    st.e = e;
    return st;
  }

  /** A hub realm's materials: the interiors' own, with surface detail on the plain paint (indoorskin.js). */
  hubMats() {
    if (!this.hubPaint) this.hubPaint = skinDetail(indoorMaterial());
    return { ...this.mats, paint: this.hubPaint, prop: this.hubPaint };
  }

  /** Runs a hubBuild (it, for the building id) for up to ms, a step starting only when one as long as the last still fits; returns its state once built, else null. */
  hubPump(it, id, ms) {
    const t0 = performance.now(), key = 'hub:' + id;
    for (;;) {
      const s0 = performance.now(), r = own(key, () => it.next());
      if (r.done) return r.value;
      const t = performance.now();
      if (t - t0 + (t - s0) > ms) return null;
    }
  }

  /** Stops a hubBuild (it, for the building id) before it is shown: the generator ends and its colliders go. */
  hubDrop(it, id) {
    it.return();
    release('hub:' + id);
    colliders.remove('hub:' + id);
  }

  /** Shows a hub realm's interior built by hubBuild: its doors, its spots, the open listeners (venues, shop staff). */
  showHub(st) {
    const n = st.doors.length * 2;
    st.panels = (n <= PANELS && this.panelPool.pop()) || this.panelMesh(Math.max(n, PANELS));
    st.panels.count = n;
    st.group.add(st.panels);
    st.knocked = new Set();
    st.e.spots = st.spots;
    st.bank = st.room.lifts.length ? LiftBank.of(st.room, st.group, st.y) : null;
    this.hub = st;
    this.inside = st.e;
    this.posePanels(st, 0);
    for (const fn of this.listeners.open) fn(st.e, st);
  }

  /** Takes a hub realm's interior down again; returns its group to keep for the next visit. */
  hideHub() {
    const st = this.hub;
    if (!st) return null;
    for (const fn of this.listeners.close) fn(st.e, st);
    release(st.key);
    colliders.remove(st.key);
    st.group.removeFromParent();
    st.group.remove(st.panels);
    if (st.panels.instanceMatrix.count === PANELS) this.panelPool.push(st.panels);
    else st.panels.dispose();
    st.e.spots = null;
    this.hub = null;
    this.inside = null;
    return st.group;
  }

  /** A hub realm's frame, in place of update while one is shown: its door panels, where the player is, the lift prompt. */
  hubUpdate(dt, pos, glow) {
    const st = this.hub;
    if (!st) return;
    this.player = pos;
    setIndoor(glow);
    this.inside = this.stateAt(pos.x, pos.y, pos.z)?.[0].e || null;
    this.posePanels(st, dt);
    st.bank?.update(dt, pos);
    this.updatePrompt(pos);
  }

  /** Lets a material that joins the world group after boot (the Nest's faux glass, activities/hubs/) be holed like the shell. */
  holed(m) {
    return cutMaterial(m);
  }

  /** Holes the shell for a door that isn't an interior's own (a residence unit's entrance): c as a room cut, in world space. */
  cut(key, c) {
    if (c) this.extraCuts.set(key, c);
    else this.extraCuts.delete(key);
    this.updateCuts();
  }

  updateCuts() {
    const A = CUT.uCutA.value, B = CUT.uCutB.value;
    let n = 0;
    for (const st of this.open.values()) {
      for (const d of st.doors) {
        if (n >= CUT_N) break;
        A[n].set(d.x, d.y + d.h / 2, d.z, d.ex);
        B[n].set(d.w / 2, d.h / 2, HOLE, d.ez);
        n++;
      }
      for (const c of st.cuts) {
        if (n >= CUT_N) break;
        A[n].set(c.x, c.y, c.z, c.ux);
        B[n].set(c.hs, c.hy, c.ht, c.uz);
        n++;
      }
    }
    for (const c of this.extraCuts.values()) {
      if (n >= CUT_N) break;
      A[n].set(c.x, c.y, c.z, c.ux);
      B[n].set(c.hs, c.hy, c.ht, c.uz);
      n++;
    }
    CUT.uCutN.value = n;
    let k = 0, v = 0;
    for (const st of this.open.values()) {
      const R = st.room, digs = this.digsOf(st), n = digs.reduce((a, d) => a + d.ring.length / 2, 0);
      st.dug = k + digs.length <= DIG_R && v + n <= DIG_V;
      if (!st.dug) continue;
      for (const d of digs) {
        const r = d.ring, m = r.length / 2, b = [Infinity, Infinity, -Infinity, -Infinity];
        for (let i = 0; i < m; i++) {
          const [x, z] = R.at(r[2 * i], r[2 * i + 1]);
          DIG.uDigP.value[v + i].set(x, z);
          b[0] = Math.min(b[0], x); b[1] = Math.min(b[1], z); b[2] = Math.max(b[2], x); b[3] = Math.max(b[3], z);
        }
        DIG.uDigR.value[k].set(v, v + m, d.y0, d.y1);
        DIG.uDigB.value[k].set(...b);
        v += m;
        k++;
      }
    }
    DIG.uDigK.value = k;
  }

  /** The rings an open interior digs, each with the world heights it digs between: an underground one's parts and aprons, else its footprint. */
  digsOf(st) {
    const R = st.room;
    if (R.digs) return R.digs.map((d) => ({ ring: d.ring, y0: st.y + d.lo - 1, y1: st.y + d.hi }));
    return [{ ring: R.dig, y0: R.levels[0] < 0 ? st.y + R.levels[0] - SLAB - 1 : st.y + 0.01, y1: R.roof }];
  }

  levelOf(st, y) {
    const L = st.room.levels;
    let f = 0;
    for (let i = 0; i < L.length; i++) if (y - st.y >= L[i] - 0.6) f = i;
    return f;
  }

  level(pos) {
    const hit = this.stateAt(pos.x, pos.y, pos.z);
    return hit ? this.levelOf(hit[0], pos.y) : -1;
  }

  levelName(st, f) {
    return st.room.names?.[f] || (f === 0 ? 'Ground floor' : 'Level ' + (f + 1));
  }

  // Physics hooks (physics.extra): slabs and ramps are the floors, walls are ordinary colliders.
  /**
   * The bottom of the basement an open interior digs at (x, z), or null: below-grade levels clear the terrain. Under an
   * underground interior's roof the ground is dug only for a body below that roof (y; without one, as if below it).
   */
  dug(x, z, y) {
    for (const st of this.rooms()) {
      const R = st.room, [s, t] = R.local(x, z);
      if (!R.digs) {
        if (inRing(R.dig, s, t)) return this.floorUnder(st);
        continue;
      }
      for (const d of R.digs) if ((y == null || y < st.y + d.hi) && inRing(d.ring, s, t)) return st.y + d.lo;
    }
    return null;
  }

  /** Whether (x, y, z) is in the space an open interior encloses (the camera keeps out of it from outside). */
  holds(x, y, z) {
    if (this.hub) {
      const [s, t] = this.hub.room.local(x, z);
      return this.hub.room.within(s, t, y - this.hub.y);
    }
    for (const [rec, st] of this.open) {
      if (!rec.under) {
        if (y < rec.H + 0.3 && y > rec.m - 0.3 && this.physics.contains(rec, x, z)) return true;
        continue;
      }
      const [s, t] = st.room.local(x, z);
      if (st.room.within(s, t, y - st.y)) return true;
    }
    return false;
  }

  /**
   * How low the terrain goes inside an open interior's footprint: under its basement, or down to the door-level floor.
   * Terrain rising above the floor (a footprint cut into a slope) is neither drawn nor walked on inside it (the dig in
   * updateCuts), so the interior's own floors carry the walker and no ground shows through them.
   */
  floorUnder(st) {
    return st.y + Math.min(0, st.room.levels[0] - SLAB);
  }

  groundAt(x, z, y, h) {
    for (const st of this.rooms()) {
      if (this.physics.lent(st.e.rec, x, z, y)) continue;
      const R = st.room, [s, t] = R.local(x, z);
      if (R.digs) {
        for (const d of R.digs) if (y < st.y + d.hi && inRing(d.ring, s, t)) { h = Math.min(h, st.y + d.lo); break; }
      }
      if (R.inside(s, t)) {
        if (!R.digs && h < R.roof && inRing(R.dig, s, t)) h = Math.min(h, this.floorUnder(st));
        for (const sl of R.slabs) {
          const top = st.y + sl.y;
          if (top > y + STEP || top <= h) continue;
          if (sl.rect ? !inRect(sl.rect, s, t) : sl.poly && !inRing(sl.poly, s, t)) continue;
          if (R.holed(sl.level, s, t)) continue;
          h = top;
        }
      }
      if (st.bank) h = st.bank.ground(s, t, y, h, STEP);
      for (const r of R.ramps) {
        if (!inRect(r.rect, s, t)) continue;
        const [s0, s1, t0, t1] = r.rect, along = r.dir[1] === 's';
        let f = along ? (s - s0) / (s1 - s0) : (t - t0) / (t1 - t0);
        if (r.dir[0] === '-') f = 1 - f;
        const top = st.y + r.y0 + (r.y1 - r.y0) * f;
        if (top <= y + STEP && top > h) h = top;
      }
    }
    return h;
  }

  /** The lowest underside of a slab, or of a ramp with open space under it, at or above y (stairs are solid to the floor). */
  ceilingAt(x, z, y, c) {
    for (const st of this.rooms()) {
      if (this.physics.lent(st.e.rec, x, z, y)) continue;
      const R = st.room, [s, t] = R.local(x, z);
      if (R.inside(s, t)) {
        const soffit = R.soffitAt(s, t);
        if (soffit != null && st.y + soffit >= y && st.y + soffit < c) c = st.y + soffit;
        for (const sl of R.slabs) {
          const under = st.y + sl.y - SLAB;
          if (under < y || under >= c) continue;
          if (sl.rect ? !inRect(sl.rect, s, t) : sl.poly && !inRing(sl.poly, s, t)) continue;
          if (R.holed(sl.level, s, t)) continue;
          c = under;
        }
      }
      if (st.bank) c = st.bank.ceiling(s, t, y, c);
      for (const r of R.ramps) {
        if (!r.thick || !inRect(r.rect, s, t)) continue;
        const [s0, s1, t0, t1] = r.rect, along = r.dir[1] === 's';
        let f = along ? (s - s0) / (s1 - s0) : (t - t0) / (t1 - t0);
        if (r.dir[0] === '-') f = 1 - f;
        const under = st.y + r.y0 + (r.y1 - r.y0) * f - r.thick;
        if (under >= y && under < c) c = under;
      }
    }
    return c;
  }

  resolve() {
    return null;
  }

  blocked(x, y, z) {
    for (const st of this.rooms()) {
      if (this.physics.lent(st.e.rec, x, z, y)) continue;
      const R = st.room, [s, t] = R.local(x, z);
      if (!R.inside(s, t)) continue;
      for (const sl of R.slabs) {
        const top = st.y + sl.y;
        if (y > top || y < top - SLAB) continue;
        if (sl.rect && !inRect(sl.rect, s, t)) continue;
        if (R.holed(sl.level, s, t)) continue;
        return true;
      }
    }
    return false;
  }

  /** The prompt line for the lifts (lifts.js LiftBank.target): Call elevator at a landing, the floor picked inside a car, Doors closing once it commits. */
  updatePrompt(pos) {
    this.prompt = '';
    this.action = null;
    const hit = this.inside && this.stateAt(pos.x, pos.y, pos.z);
    const st = hit?.[0], a = st?.bank?.target(pos, this.levelOf(st, pos.y));
    if (!a) return;
    const hint = K.hint('interact'), floor = a.f != null && esc(this.levelName(st, a.f));
    this.action = a.kind === 'riding' || a.kind === 'closing' ? null : { st, a };
    this.prompt = a.kind === 'call' ? hint + ' Call elevator' : a.kind === 'ride' ? hint + ' Ride to ' + floor : a.kind === 'armed' ? floor + ' · ' + hint + ' Next floor' : a.kind === 'closing' ? 'Doors closing' : 'Ride to ' + floor;
  }

  act() {
    const a = this.action;
    return !!a && a.st.bank.act(a.a);
  }

  /** Whether the player rides a lift (they are held in its car until it arrives). */
  get riding() {
    for (const st of this.rooms()) if (st.bank?.ride) return true;
    return false;
  }

  /** One physics step of a lift ride (main.js step): holds the player in the car; false when they ride none. */
  hold(P, avatar, dt) {
    for (const st of this.rooms()) if (st.bank?.hold(P, avatar, dt)) return true;
    return false;
  }

  locate(pos) {
    const hit = this.stateAt(pos.x, pos.y, pos.z);
    if (!hit) return null;
    const [st, s, t] = hit, f = this.levelOf(st, pos.y);
    const room = [...st.room.labels].reverse().find((l) => l.level === f && inRect(l.rect, s, t));
    return { name: st.e.name, sub: room ? room.name : this.levelName(st, f) };
  }
}

