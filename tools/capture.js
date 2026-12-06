// Isolated capture harness (docs/DEVELOPMENT.md, Testing): mounts one UI component on a blank page with the kit
// tokens (?ui=<name>) or renders one model in an empty scene under the studio lights (?model=<kind>:<id>), importing
// only what that target needs. Never the world build, campus data or terrain: tools/capture.mjs fails the capture if
// the page requests them. window.capture is { ok, error } once the target is on screen.
import * as THREE from 'three';
import { draw, frame, LightRig, LIGHTS } from '../src/render/dressroom.js';

const q = new URLSearchParams(location.search), stage = document.getElementById('stage');
const SIZE = Math.min(2048, +q.get('size') || 512);

/** UI targets: (arg) => mounts into stage. Seed localStorage before the first import that reads it. */
const UI = {
  async inventory() {
    localStorage.clear();
    const bag = [['catch', 'coho'], ['catch', 'herring'], ['catch', 'rockfish', 1], ['fungi', 'oyster'], ['box', 'tidewater'], ['catch', 'compass']]
      .map(([k, id, shiny], i) => ({ k, id, ...(shiny ? { shiny: 1 } : {}), u: i + 1, at: i, ...(id === 'compass' ? { bal: 315 } : {}) }));
    const [{ fresh }, { store }] = await Promise.all([import('../src/economy/actions.js'), import('../src/core/store.js')]);
    store.set('ledger.base', { ...fresh(), wallet: { cents: 4250, owned: [] }, backpack: { ...fresh().backpack, next: bag.length + 1, items: bag } });
    const [{ Inventory }, { bagItemModel }] = await Promise.all([import('../src/ui/inventory/inventory.js'), import('../src/ui/inventory/itemmodel.js')]);
    const inv = new Inventory({ model: (e) => bagItemModel(e, null), close() {} });
    document.body.append(inv.root);
    inv.root.hidden = false;
    inv.show(true);
    await frames(4);
  },
  async feedback(kind) {
    const [{ Feedback }, { TOUCH }] = await Promise.all([import('../src/ui/feedback.js'), import('../src/core/quality.js')]);
    if (TOUCH) {
      document.head.insertAdjacentHTML('beforeend', '<link rel="stylesheet" href="touch.css">');
      document.documentElement.classList.add('touch');
      document.body.classList.add('touch');
    }
    const fb = new Feedback({ can: () => true, context: () => ({}), opened() {}, closed() {}, toast() {} });
    fb.show();
    if (kind) fb.pick(kind);
    await new Promise((done) => setTimeout(done, 400));
    await frames(4);
  },
};

/** Model targets: (id) => { object, view? } for dressroom.frame. */
const MODEL = {
  async piece(id) {
    const [{ PIECE }, { pieceModel }, { pieceView }] = await Promise.all([import('../src/player/cosmeticdata.js'), import('../src/player/garments.js'), import('../src/ui/parcels/pieceshot.js')]);
    const [pid, c] = id.split('@'), p = PIECE[pid];
    if (!p) throw new Error('no piece ' + pid);
    return { object: pieceModel(p, { c: c == null ? null : +c, w: 0.05, s: 0 }), view: pieceView(p) };
  },
  async item(id) {
    const [{ bagItemModel, ITEM_VIEW }, { LootModels }, { BY_ID }] = await Promise.all([import('../src/ui/inventory/itemmodel.js'), import('../src/activities/fishing/fishmodels.js'), import('../src/activities/fishing/fishloot.js')]);
    const [k, rest = ''] = id.split(':'), shiny = rest.endsWith('*');
    const fish = new LootModels(new THREE.WebGLRenderer(), BY_ID);
    return { object: bagItemModel({ k, id: rest.replace('*', ''), shiny }, fish), view: ITEM_VIEW };
  },
  async prop(id) {
    const make = PROPS[id];
    if (!make) throw new Error('no prop ' + id);
    return make();
  },
};

/** World props: builders run against a stand-in for their world context, then re-centred on the origin. */
const PROPS = {
  async ubcsign() {
    const [{ addUbcSign, UBC_SIGN }, { Merge, T }] = await Promise.all([import('../src/landmarks/ubcsign.js'), import('../src/landmarks/shapes.js')]);
    const merges = new Map(), group = new THREE.Group();
    const M = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.85, ...o });
    addUbcSign({ M, T, merge: (mat) => merges.get(mat) || merges.set(mat, new Merge()).get(mat) });
    for (const [mat, m] of merges) group.add(new THREE.Mesh(m.geometry(), mat));
    const c = new THREE.Box3().setFromObject(group).getCenter(new THREE.Vector3());
    group.position.set(-c.x, 0, -c.z);
    return { object: group, view: { yaw: Math.atan2(UBC_SIGN.face[0], UBC_SIGN.face[1]) + 0.35, elev: 0.12, pad: 1.1 } };
  },
};

const frames = (n) => new Promise((done) => { const step = () => (n-- > 0 ? requestAnimationFrame(step) : done()); step(); });

async function model(spec) {
  const at = spec.indexOf(':'), kind = at < 0 ? spec : spec.slice(0, at), id = at < 0 ? '' : spec.slice(at + 1);
  if (!MODEL[kind]) throw new Error('model kinds: ' + Object.keys(MODEL).join(', '));
  const shot = await MODEL[kind](id);
  const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(24, 1, 0.01, 50), lights = new LightRig();
  lights.set(LIGHTS.studio);
  lights.aim(0.7);
  scene.add(lights.group, shot.object);
  shot.object.updateMatrixWorld(true);
  frame(cam, new THREE.Box3().setFromObject(shot.object), shot.view);
  const out = Object.assign(document.createElement('canvas'), { width: SIZE, height: SIZE, className: 'shot' });
  stage.classList.add('model');
  stage.append(out);
  await draw(out, scene, cam, LIGHTS.studio);
}

window.capture = null;
try {
  if (q.has('ui')) {
    if (!UI[q.get('ui')]) throw new Error('ui targets: ' + Object.keys(UI).join(', '));
    await UI[q.get('ui')](q.get('arg'));
  } else if (q.has('model')) await model(q.get('model'));
  else throw new Error('pass ?ui=<' + Object.keys(UI).join('|') + '> or ?model=<' + Object.keys(MODEL).join('|') + '>:<id>');
  window.capture = { ok: true };
} catch (e) {
  document.body.insertAdjacentHTML('beforeend', '<pre id="err"></pre>');
  document.getElementById('err').textContent = e.stack || String(e);
  window.capture = { ok: false, error: String(e.stack || e) };
}
