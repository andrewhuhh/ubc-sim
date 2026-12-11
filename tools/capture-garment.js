// New garments on an avatar before they are in the catalog (player/merchgarments.js): garment=<name>[.<c1>.<c2>],...
// name: varsity, halfzip, gown (with its mortarboard), pompom, hcscarf, bird (suit and hood). A row per garment: front, three-quarter, side and back
// in the Hero stance under the dressing room's day rig, on the broad and the slim build. The avatar wears a stand-in
// catalog piece with no geometry in the garment's slot, so the body draws nothing there, and the garment is a second
// skinned mesh on the same skeleton and material. stats: triangles and buffer KB per garment, and `existing`: the triangles of some of today's bases for comparison.
import * as THREE from 'three';
import { Avatar } from '../src/player/avatar.js';
import { DEFAULT_LOOK } from '../src/player/look.js';
import { PIECE, CATALOG } from '../src/player/cosmeticdata.js';
import { mergeParts, pieceModel } from '../src/player/garments.js';
import { MERCH_TOPS as T0, MERCH_HEADS, MERCH_EXTRAS as X0, HOMECOMING_ACCS, HOMECOMING_TOPS, HOMECOMING_EXTRAS } from '../src/player/merchgarments.js';
import { LIGHTS, LightRig, draw } from '../src/render/dressroom.js';

const MERCH_TOPS = { ...T0, ...HOMECOMING_TOPS }, MERCH_EXTRAS = { ...X0, ...HOMECOMING_EXTRAS };
const SETS = {
  hcscarf: { acc: 'hcscarf', c: ['#f2a900', '#0c2344'] },
  bird: { top: 'birdsuit', extra: 'birdhood', c: ['#1f5fa8', '#d6e6f7'], bald: true },
  birdhead: { top: 'birdsuit', extra: 'birdhood', c: ['#1f5fa8', '#d6e6f7'], bald: true, close: true },
  varsity: { top: 'varsity', c: ['#0c2344', '#f2a900'] },
  halfzip: { top: 'halfzip', c: ['#e9e4d6', '#0c2344'] },
  gown: { top: 'gown', extra: 'mortarboard', c: ['#16171c', '#f2a900'] },
  pompom: { head: 'pompom', c: ['#0c2344', '#f2a900'] },
};
const VIEWS = [0.0, 0.7, Math.PI / 2, Math.PI];
const SHADE = (hex, k) => '#' + new THREE.Color(hex).multiplyScalar(k).getHexString();

function dress(av, set, c) {
  const list = [], st = { c1: c[0], c2: c[1] };
  const add = (g, bone, o = {}) => list.push([g, av.bones.indexOf(bone), o.col === 'c2' ? c[1] : o.col === 'dark' || o.hem ? SHADE(c[0], 0.72) : o.col || c[0], { c2: c[1], pat: 0, sc: 1, w: 0, s: 0, hem: false, fx: 0 }]);
  const k = { D: av.dims, B: av, st, add, flesh: () => {}, hy: 1.68, front: av.dims.chest * 0.62 };
  if (set.top) MERCH_TOPS[set.top](k);
  if (set.head) MERCH_HEADS[set.head](k);
  if (set.acc) HOMECOMING_ACCS[set.acc](k);
  if (set.extra) MERCH_EXTRAS[set.extra](k);
  const geo = mergeParts(list), mesh = new THREE.SkinnedMesh(geo, av.mesh.material);
  mesh.frustumCulled = false;
  mesh.bind(av.skeleton, new THREE.Matrix4());
  av.root.add(mesh);
  return { tris: geo.attributes.position.count / 3, kb: +(Object.values(geo.attributes).reduce((s, a) => s + a.array.byteLength, 0) / 1024).toFixed(1) };
}

export async function garmentShot(spec, SIZE, stage) {
  const rows = String(spec).split(',').map((s) => { const [n, a, b] = s.split('.'); return [n, a && b ? ['#' + a, '#' + b] : SETS[n].c]; });
  PIECE['dev.top'] = { id: 'dev.top', slot: 'top', base: '-', pattern: 'solid', c: ['#000000', '#000000'] };
  const w = SIZE, h = Math.round(SIZE * 1.25), cols = VIEWS.length * 2, label = Math.round(SIZE * 0.14);
  const out = Object.assign(document.createElement('canvas'), { width: w * cols, height: (h + label) * rows.length, className: 'shot wide' });
  Object.assign(out.style, { width: 'min(100vw, 160vh)', height: 'auto', background: '#f4efe2' });
  stage.append(out);
  const g = out.getContext('2d'), scene = new THREE.Scene(), rig = new LightRig();
  g.fillStyle = '#f4efe2';
  g.fillRect(0, 0, out.width, out.height);
  rig.set(LIGHTS.day);
  scene.add(rig.group);
  const cam = new THREE.PerspectiveCamera(22, w / h, 0.05, 50), tile = Object.assign(document.createElement('canvas'), { width: w, height: h }), stats = {};
  for (const [r, [name, c]] of rows.entries()) {
    const set = SETS[name], headOnly = set.close || (!set.top && !set.acc);
    for (const [b, build] of ['broad', 'slim'].entries()) {
      const av = new Avatar({ ...DEFAULT_LOOK, name: 'Me', build, hair: set.bald ? 'none' : headOnly ? 'buzz' : b ? 'long' : 'short', bag: 'none', pantsColor: '#3b4252', ...(set.bald ? { top: 'tee' } : set.acc ? { topColor: '#8d939c' } : {}), fit: set.top ? { top: ['dev.top'] } : {} });
      av.tag.visible = false;
      for (let i = 0; i < 60; i++) av.animate(1 / 60, 'idle', 0, b ? {} : { stance: 'hero' });
      stats[name] = dress(av, set, c);
      scene.add(av.root);
      av.root.updateMatrixWorld(true);
      const y = set.close ? 1.78 : headOnly ? 1.72 : set.extra ? 1.05 : 1.25, d = set.close ? 2.6 : headOnly ? 2.2 : set.bald ? 5 : set.extra ? 6.2 : 3.6;
      for (const [v, yaw] of VIEWS.entries()) {
        cam.position.set(Math.sin(yaw) * d, y + 0.25, Math.cos(yaw) * d);
        cam.lookAt(0, y, 0);
        rig.aim(yaw + 0.5);
        await draw(tile, scene, cam, LIGHTS.day);
        g.drawImage(tile, (b * VIEWS.length + v) * w, r * (h + label));
      }
      scene.remove(av.root);
    }
    g.fillStyle = '#1c1c1e';
    g.font = '700 ' + Math.round(label * 0.5) + 'px sans-serif';
    g.fillText(name + '  ' + stats[name].tris + ' tris  ' + stats[name].kb + ' KB', w * 0.06, r * (h + label) + h + label * 0.62);
  }
  delete PIECE['dev.top'];
  stats.existing = {};
  for (const base of ['tee', 'hoodie', 'zip', 'windbreaker', 'vest', 'flannel', 'beanie', 'cap', 'sunhat']) {
    const m = pieceModel(CATALOG.find((p) => p.base === base && !p.trim));
    stats.existing[base] = m.children[0].geometry.attributes.position.count / 3;
    m.userData.dispose();
  }
  return stats;
}
