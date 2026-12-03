// Parcels check: a parcel that is cancelled, finished or dropped frees its own geometry and materials, keeps the shared
// label texture, and leaves no discarded label lit by the night glow (render/paint.js setReadableGlow).
// node tools/parcels-check.mjs
import assert from 'node:assert/strict';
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

const src = (p) => import(pathToFileURL(path.join(ROOT, 'src', p)).href);
const { makeParcel } = await src('ui/parcels/parcelmodels.js');
const { Parcels } = await src('ui/parcels/parcels.js');
const { setReadableGlow } = await src('render/paint.js');
const { BOXES } = await src('player/cosmeticdata.js');

setReadableGlow(0);
const owned = (parcel) => {
  const out = new Set(parcel.materials);
  parcel.group.traverse((o) => o.isMesh && out.add(o.geometry).add(o.material));
  return [...out];
};
const freed = new Set(), kept = new Set(), labels = [];
const watch = (parcel) => {
  for (const r of owned(parcel)) r.addEventListener('dispose', () => freed.add(r));
  for (const m of parcel.materials) {
    if (!m.map || kept.has(m.map)) continue;
    kept.add(m.map);
    m.map.addEventListener('dispose', () => freed.add(m.map));
  }
  labels.push(...parcel.materials.filter((m) => m.userData.readable));
  return parcel;
};
const ids = BOXES.map((b) => b.id), all = [];
let n = 0;
const next = () => ids[n++ % ids.length];

const host = { focusEl: {}, local: null, open: false, carton: {}, prop: { clear() {}, add() {} } };
for (let i = 0; i < 100; i++) {
  const parcel = watch(makeParcel(next()));
  all.push(parcel);
  host.ready = { box: ids[0], parcel };
  assert.equal(Parcels.prototype.cancelReady.call(host), true);
}

for (const local of [true, false]) {
  const parcel = watch(makeParcel(next())), av = { prop: parcel.group, detachFromHands() { this.prop = null; } };
  all.push(parcel);
  Parcels.prototype.end.call({ ...host, ctx: {}, tryStage() {} }, { av, parcel, local });
  assert.equal(av.prop, local ? parcel.group : null, 'a peer\'s parcel leaves their hands');
}

for (let i = 0; i < ids.length; i++) {
  const parcel = watch(makeParcel(next()));
  all.push(parcel);
  parcel.group.userData.dispose();
}

setReadableGlow(1);
for (const parcel of all) for (const r of owned(parcel)) assert.ok(freed.has(r), 'a discarded parcel frees its ' + r.type);
for (const m of labels) assert.equal(m.emissiveIntensity, 0, 'a discarded label stays out of the night glow');
const fresh = makeParcel(ids[0]).materials.find((m) => m.userData.readable);
assert.ok(fresh.emissiveIntensity > 0, 'a live label still glows at night');
for (const t of kept) assert.ok(!freed.has(t), 'the shared label texture is kept');
console.log('parcels-check: ok (' + all.length + ' parcels, ' + labels.length + ' labels, ' + kept.size + ' shared textures)');
