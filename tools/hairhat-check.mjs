// Hair under headwear (player/hairdata.js, player/hair.js): walks every hair style against every piece of headwear in
// the registries and fails if hair shows through a covering crown.
// - Every style in HAIR has a builder and every builder a style, HAIR_LIST (the Closet order) holds each id once, the
//   ids saved looks already use are still there, and no style is over the triangle cap.
// - Every head-slot base, every legendary extra and every look hat that reaches the top of the head has a HEADWEAR entry.
// - Under a covering piece no hair vertex sits above the cut (TUCK.tol), and the hair gathered at the cut lies under
//   the piece's own mesh: a ray straight up and a ray outward (rising a little) from each gathered vertex both hit the headwear.
// - Under an open piece, and bare-headed, a style is untouched. Under a sealed piece ({ hide: true }) no hair is built.
// - A cut is at the piece's lower edge: not below it (a bald band) and not far above it (hair inside the crown).
// - From straight ahead, no hair style hides more than EYE_HIDE of the front of any eyes-slot base (fringe over frames).
// node tools/hairhat-check.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { register } from 'node:module';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const THREE_URL = pathToFileURL(path.join(ROOT, 'vendor/three.module.min.js')).href;
register('data:text/javascript,' + encodeURIComponent('export async function resolve(s, c, n) { return n(s === "three" ? ' + JSON.stringify(THREE_URL) + ' : s, c); }'));
const any = new Proxy(function () {}, {
  get: (t, k) => (k === Symbol.toPrimitive ? () => '' : k === Symbol.iterator ? function* () {} : k === 'then' ? undefined : any),
  apply: () => any,
  construct: () => any,
  set: () => true,
});
Object.assign(globalThis, {
  location: { search: '', hostname: 'localhost', href: 'http://localhost/' },
  localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
  window: globalThis, document: any, addEventListener() {}, innerWidth: 1280, innerHeight: 720, matchMedia: () => any, requestAnimationFrame() {},
});
try { globalThis.navigator ??= { userAgent: '', maxTouchPoints: 0 }; } catch { /* Node's own navigator */ }

const THREE = await import('three');
const { HAIR, HAIR_LIST, HEADWEAR, HEAD_Y, TUCK, coverOf } = await import('../src/player/hairdata.js');
const { HAIR_BUILD, buildHair } = await import('../src/player/hair.js');
const { buildBody, DEFAULT_LOOK } = await import('../src/player/look.js');
const { CATALOG, BASES, PIECE } = await import('../src/player/cosmeticdata.js');
const { resolveFit, dressFit } = await import('../src/player/garments.js');

assert.deepEqual(Object.keys(HAIR_BUILD).sort(), Object.keys(HAIR).sort(), 'every hair style has a builder and every builder a style');
assert.deepEqual([...HAIR_LIST].sort(), Object.keys(HAIR).sort(), 'HAIR_LIST holds every hair style once');
for (const id of ['short', 'long', 'bun', 'curly', 'ponytail', 'buzz', 'none']) assert.ok(HAIR[id], 'saved looks use the hair id ' + id);
const TRI_CAP = 450, trisOf = (g) => (g.index ? g.index.count : g.attributes.position.count) / 3;
for (const id of Object.keys(HAIR)) {
  const tris = HAIR_BUILD[id]().reduce((n, p) => n + trisOf(Array.isArray(p) ? p[0] : p), 0);
  assert.ok(tris <= TRI_CAP, id + ' is ' + tris + ' triangles, over the cap of ' + TRI_CAP);
}

function rig() {
  const av = { dims: { sh: 0.215, hip: 0.1, chest: 0.215, waist: 0.168 }, bones: [] };
  const b = (n) => { const o = { n }; av.bones.push(o); return o; };
  for (const n of ['hips', 'spine', 'chest', 'neck', 'head']) av[n] = b(n);
  for (const n of ['legs', 'shins', 'feet', 'arms', 'uppers', 'elbows', 'hands']) av[n] = [];
  for (let i = 0; i < 2; i++) for (const n of ['legs', 'shins', 'feet', 'arms', 'uppers', 'elbows', 'hands']) av[n].push(b(n + i));
  av.eyes = b('eyes'); av.brows = [b('b0'), b('b1')]; av.mouth = b('mouth');
  return av;
}
const HEAD_BONE = 4, SKIN = '#010203', skin = new THREE.Color(SKIN);

const meshOf = (out) => {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(out, 3));
  g.computeBoundingBox();
  return new THREE.Mesh(g, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
};

/** The headwear a look puts on the head bone, as a mesh: everything there that is not skin, with no hair. */
function headwearMesh(wear) {
  const { geo } = buildBody(rig(), { ...DEFAULT_LOOK, hair: 'none', skin: SKIN, hat: 'none', scarf: 'none', ...wear });
  const pos = geo.attributes.position, col = geo.attributes.color, si = geo.attributes.skinIndex, ix = geo.index.array, out = [];
  for (let t = 0; t < ix.length; t += 3) {
    const a = ix[t];
    if (si.getX(a) !== HEAD_BONE || (Math.abs(col.getX(a) - skin.r) < 1e-4 && Math.abs(col.getY(a) - skin.g) < 1e-4 && Math.abs(col.getZ(a) - skin.b) < 1e-4)) continue;
    for (let k = 0; k < 3; k++) out.push(pos.getX(ix[t + k]), pos.getY(ix[t + k]), pos.getZ(ix[t + k]));
  }
  return meshOf(out);
}

/** One legendary extra by itself on the head bone (the outfit's own head piece is checked under its base). */
function extraMesh(fit, name) {
  const F = resolveFit(fit), parts = [], out = [];
  dressFit(rig(), { extra: F.extra.filter(([n]) => n === name), outfit: null }, SKIN, parts, []);
  for (const [g0, bone] of parts) {
    if (bone !== HEAD_BONE) continue;
    const g = g0.index ? g0.toNonIndexed() : g0;
    out.push(...g.attributes.position.array);
  }
  return meshOf(out);
}

// Every way a look can put something on the head: head-slot bases, legendary extras, the look's own hats.
const sources = new Map();
for (const [base, [slot]] of Object.entries(BASES)) if (slot === 'head') sources.set(base, { fit: { head: [CATALOG.find((p) => p.slot === 'head' && p.base === base).id] } });
for (const p of CATALOG) if (p.slot === 'outfit') for (const x of p.parts.extra || []) if (!sources.has('extra:' + x)) sources.set('extra:' + x, { fit: { outfit: [p.id] }, only: x });
for (const hat of ['cap', 'toque']) sources.set('hat:' + hat, { hat });
const bare = headwearMesh({});
assert.equal(bare.geometry.attributes.position.count, 0, 'a bare head wears nothing on the head bone');

const TOP = HEAD_Y + 0.1, ray = new THREE.Raycaster(), from = new THREE.Vector3(), dir = new THREE.Vector3();
let pairs = 0, covering = 0;
const fail = [];
for (const [key, src] of sources) {
  const mesh = src.only ? extraMesh(src.fit, src.only) : headwearMesh(src);
  const reaches = mesh.geometry.attributes.position.count && mesh.geometry.boundingBox.max.y > TOP;
  if (!reaches) {
    assert.ok(!HEADWEAR[key] || HEADWEAR[key].open, key + ' does not reach the top of the head, so it cannot be a covering piece');
    continue;
  }
  const rule = HEADWEAR[key];
  if (!rule) { fail.push(key + ' reaches the top of the head and has no HEADWEAR entry (player/hairdata.js): say what it covers, or { open: true }'); continue; }
  mesh.updateMatrixWorld(true);
  const cover = coverOf([key]);
  if (cover?.hide) {
    covering++;
    for (const hair of Object.keys(HAIR)) { pairs++; if (buildHair(hair, cover).length) fail.push(hair + ' under ' + key + ': a sealed piece hides all hair'); }
    continue;
  }
  if (cover) {
    covering++;
    const edge = mesh.geometry.boundingBox.min.y - HEAD_Y;
    if (cover.cut < edge - 0.012 || cover.cut > edge + 0.04) fail.push(key + ': cut ' + cover.cut + ' is not at the lower edge of the piece (' + edge.toFixed(3) + ')');
  }
  for (const hair of Object.keys(HAIR)) {
    pairs++;
    const whole = HAIR_BUILD[hair]().map((p) => (Array.isArray(p) ? p[0] : p)), worn = buildHair(hair, cover).map(([g]) => g);
    const count = (list) => list.reduce((s, g) => s + g.attributes.position.count, 0);
    if (!cover) {
      if (count(worn) !== count(whole)) fail.push(hair + ' under ' + key + ': an open piece changed the hair');
      continue;
    }
    let above = 0, bare = 0, worst = 0;
    for (const g of worn) {
      const pos = g.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        const y = pos.getY(i) - HEAD_Y - cover.cut;
        if (y > TUCK.tol) { above++; worst = Math.max(worst, y); }
        if (y < -1e-5) continue;
        // Off the vertex by a hair's width: a ray from exactly x = 0 runs along the seam between two triangles and can miss both.
        from.set(pos.getX(i) + 1.3e-4, pos.getY(i) + 0.002, pos.getZ(i) + 0.7e-4);
        const d = Math.hypot(from.x, from.z) || 1;
        for (const [ox, oy, oz] of [[0, 1, 0], [from.x / d, 0.15, from.z / d]]) {
          ray.set(from, dir.set(ox, oy, oz).normalize());
          if (!ray.intersectObject(mesh).length) { bare++; break; }
        }
      }
    }
    if (above) fail.push(hair + ' under ' + key + ': ' + above + ' hair vertices above the cut, by up to ' + (worst * 1000).toFixed(1) + ' mm');
    if (bare) fail.push(hair + ' under ' + key + ': ' + bare + ' gathered hair vertices are not under the piece (r ' + cover.r + ' is outside its crown)');
  }
}
for (const key of Object.keys(HEADWEAR)) assert.ok(sources.has(key), 'HEADWEAR.' + key + ' names headwear the catalog has');

// Hair over eyewear: from straight ahead, no style's fringe hides more than EYE_HIDE of a frame's front.
const EYE_HIDE = 0.35, front = new THREE.Vector3(0, 0, -1), tri = new THREE.Triangle(), mid = new THREE.Vector3();
let eyePairs = 0;
for (const [base, [slot]] of Object.entries(BASES)) {
  if (slot !== 'eyes') continue;
  const id = 'check.eyes.' + base;
  PIECE[id] = { id, slot, base, pattern: 'solid', c: ['#111111', '#222222'], name: base };
  const frame = headwearMesh({ fit: { eyes: [id, null, 0, 0] } }), pos = frame.geometry.attributes.position, pts = [];
  for (let i = 0; i < pos.count; i += 3) {
    tri.set(new THREE.Vector3().fromBufferAttribute(pos, i), new THREE.Vector3().fromBufferAttribute(pos, i + 1), new THREE.Vector3().fromBufferAttribute(pos, i + 2)).getMidpoint(mid);
    if (mid.z > 0.13 && Math.abs(mid.x) < 0.11) pts.push(mid.clone());
  }
  assert.ok(pts.length >= 4, base + ' has a front to look at');
  for (const hair of Object.keys(HAIR)) {
    eyePairs++;
    const out = [];
    for (const [g0] of buildHair(hair, null)) out.push(...(g0.index ? g0.toNonIndexed() : g0).attributes.position.array);
    if (!out.length) continue;
    const mesh = meshOf(out);
    mesh.updateMatrixWorld(true);
    let hidden = 0;
    for (const p of pts) {
      ray.set(from.set(p.x + 1.3e-4, p.y + 0.7e-4, p.z + 0.5), front);
      const hit = ray.intersectObject(mesh)[0];
      if (hit && hit.distance < 0.5 - 0.001) hidden++;
    }
    if (hidden / pts.length > EYE_HIDE) fail.push(hair + ' over ' + base + ': hair hides ' + Math.round((hidden / pts.length) * 100) + '% of the frame from the front (limit ' + EYE_HIDE * 100 + '%)');
  }
}
assert.deepEqual(coverOf([]), null);
assert.deepEqual(coverOf(['headband', 'visor']), null, 'open pieces cover nothing');
assert.match(fs.readFileSync(path.join(ROOT, 'src/player/look.js'), 'utf8'), /buildHair\(hair, coverOf\(worn\)\)/, 'buildBody builds hair through the rule');
if (fail.length) {
  console.error('hairhat-check: ' + fail.length + ' failure(s)\n  ' + fail.join('\n  '));
  process.exit(1);
}
console.log('hairhat-check: ' + Object.keys(HAIR).length + ' styles x ' + [...sources.keys()].filter((k) => HEADWEAR[k]).length + ' headwear (' + covering + ' covering), ' + pairs + ' pairs; ' + eyePairs + ' hair and eyewear pairs: ok');
