// Collection garments on an avatar (player/collectiondata.js, player/merchgarments.js): garment=<piece id>[~<colourway>],...
// A row per piece (a catalog id such as campus.varsity, a cast costume such as cast.bird, or a draft base not in the
// catalog yet as dev:<slot>.<base>[.<c1>.<c2>[.<gfx>[.<pattern>]]], colours as six hex digits): front, three-quarter,
// side and back under the dressing room's day rig, on the broad build in the Hero stance and the slim build at rest.
// A head piece is framed on the head, shoes on the feet, an outfit on the whole body; @head or @body after an id frames
// the head or the whole body instead, night: before the rows draws them under the night rig on a dark ground (glow),
// *sit after a row seats the avatar against a plain seat back (what a tail or wings pass through), and !<piece id>[~<colourway>] after a row wears another piece with it.
// stats: triangles and buffer KB each piece adds over the same avatar without it.
import * as THREE from 'three';
import { Avatar } from '../src/player/avatar.js';
import { DEFAULT_LOOK } from '../src/player/look.js';
import { PIECE, CAST } from '../src/player/cosmeticdata.js';
import { LIGHTS, LightRig, draw } from '../src/render/dressroom.js';
import { fitKey } from '../src/economy/closet.js';

const VIEWS = [0, 0.7, Math.PI / 2, Math.PI];
const bytes = (av) => [av.mesh.geometry, av.pack?.geometry].filter(Boolean).reduce((s, g) => s + Object.values(g.attributes).reduce((t, a) => t + a.array.byteLength, g.index ? g.index.array.byteLength : 0), 0);
const tris = (av) => [av.mesh.geometry, av.pack?.geometry].filter(Boolean).reduce((s, g) => s + (g.index ? g.index.count : g.attributes.position.count) / 3, 0);

const dev = (id) => {
  if (!id.startsWith('dev:')) return;
  const [slot, base, c1 = '8d939c', c2 = '22304a', gfx = null, pattern = 'solid'] = id.slice(4).split('.');
  PIECE[id] = { id, slot, base, pattern, gfx, name: base, c: ['#' + c1, '#' + c2] };
};

/** garment=tiles:<piece id>,...: each piece alone as its Closet tile draws it (the bake's view), at 128 px and doubled. */
async function tiles(ids, stage) {
  const [{ Thumbs }, { pieceModel }, { pieceView }] = await Promise.all([import('../src/render/dressroom.js'), import('../src/player/garments.js'), import('../src/ui/parcels/pieceshot.js')]);
  const S = 128, out = Object.assign(document.createElement('canvas'), { width: ids.length * S * 3, height: S * 2 + 24, className: 'shot wide' });
  Object.assign(out.style, { width: 'min(100vw, ' + ids.length * S * 3 + 'px)', height: 'auto', background: '#f4efe2' });
  stage.append(out);
  const g = out.getContext('2d'), thumbs = new Thumbs({ size: S, cap: 1 });
  g.fillStyle = '#2a2a2e';
  g.fillRect(0, 0, out.width, out.height);
  g.imageSmoothingEnabled = false;
  g.font = '700 12px sans-serif';
  ids.forEach((id, i) => {
    dev(id);
    const p = PIECE[id], t = thumbs.shoot({ key: id, make: () => ({ object: pieceModel(p, { w: 0, s: 0 }), view: pieceView(p) }) });
    g.drawImage(t, i * S * 3, S / 2);
    g.drawImage(t, i * S * 3 + S, 0, S * 2, S * 2);
    g.fillStyle = '#f4efe2';
    g.fillText(p.name, i * S * 3 + 6, S * 2 + 16);
  });
  return { tiles: ids.length };
}

export async function garmentShot(spec, SIZE, stage) {
  if (String(spec).startsWith('tiles:')) return tiles(String(spec).slice(6).split(','), stage);
  const night = String(spec).startsWith('night:'), L = night ? LIGHTS.night : LIGHTS.day, BG = night ? '#0c1430' : '#f4efe2';
  if (night) spec = String(spec).slice(6);
  const rows = String(spec).split(',').map((all) => {
    const [s, ...more] = all.split('!');
    const [, id, way, at, hair, mode] = s.match(/^([^~@^*]+)(?:~(\d+))?(@head|@body)?(?:\^([a-z]+))?(?:\*([a-zA-Z]+))?$/), head = at === '@head';
    const also = more.map((m) => m.split('~')).filter(([i]) => PIECE[i]).map(([i, c]) => [fitKey(PIECE[i]), [i, c == null ? null : +c, 0, 0]]);
    dev(id);
    const p = PIECE[id] || CAST[id];
    if (!p) throw new Error('no piece ' + id);
    return { id: all, p, c: way == null ? null : +way, head: !!head || p.slot === 'head', body: at === '@body', also, hair, mode };
  });
  const w = SIZE, h = Math.round(SIZE * 1.25), cols = VIEWS.length * 2, label = Math.round(SIZE * 0.14);
  const out = Object.assign(document.createElement('canvas'), { width: w * cols, height: (h + label) * rows.length, className: 'shot wide' });
  Object.assign(out.style, { width: 'min(100vw, 160vh)', height: 'auto', background: BG });
  stage.append(out);
  const g = out.getContext('2d'), scene = new THREE.Scene(), rig = new LightRig();
  g.fillStyle = BG;
  g.fillRect(0, 0, out.width, out.height);
  rig.set(L);
  scene.add(rig.group);
  const cam = new THREE.PerspectiveCamera(22, w / h, 0.05, 50), tile = Object.assign(document.createElement('canvas'), { width: w, height: h }), stats = {};
  for (const [r, row] of rows.entries()) {
    const { p, c } = row, cast = !!CAST[p.id], whole = p.slot === 'outfit' || row.body;
    for (const [b, build] of ['broad', 'slim'].entries()) {
      const base = { ...DEFAULT_LOOK, name: 'Me', build, hair: cast ? 'none' : row.hair || (row.head ? 'buzz' : b ? 'long' : 'short'), bag: 'none', top: 'tee', topColor: '#8d939c', pantsColor: '#3b4252' };
      const bare = new Avatar(base), av = new Avatar({ ...base, fit: { ...Object.fromEntries(row.also), [cast ? 'outfit' : fitKey(p)]: [p.id, c, 0, 0] } });
      stats[row.id] = { tris: tris(av) - tris(bare), kb: +((bytes(av) - bytes(bare)) / 1024).toFixed(1) };
      av.tag.visible = false;
      for (let i = 0; i < 60; i++) av.animate(1 / 60, row.mode || 'idle', 0, row.mode || b ? {} : { stance: 'hero' });
      scene.add(av.root);
      const seat = row.mode === 'sit' ? new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.55, 0.05).translate(0, 0.72, -0.19), new THREE.MeshLambertMaterial({ color: '#8a8f96' })) : null;
      if (seat) scene.add(seat);
      av.root.updateMatrixWorld(true);
      const feet = p.slot === 'shoes', y = row.head ? 1.76 : whole ? 1.05 : feet ? 0.16 : p.slot === 'bottom' ? 0.6 : 1.25, d = row.head ? 2.5 : whole ? 5.4 : feet ? 1.7 : 3.6;
      for (const [v, yaw] of VIEWS.entries()) {
        cam.position.set(Math.sin(yaw) * d, y + 0.25, Math.cos(yaw) * d);
        cam.lookAt(0, y, 0);
        rig.aim(yaw + 0.5);
        await draw(tile, scene, cam, L);
        g.drawImage(tile, (b * VIEWS.length + v) * w, r * (h + label));
      }
      scene.remove(av.root);
      if (seat) scene.remove(seat);
    }
    const st = stats[row.id];
    g.fillStyle = (night ? '#f4efe2' : '#1c1c1e');
    g.font = '700 ' + Math.round(label * 0.5) + 'px sans-serif';
    g.fillText(p.name + (p.ways?.[c] ? ' · ' + p.ways[c][0] : '') + row.also.map(([, e]) => ' + ' + PIECE[e[0]].name).join('') + '   ' + (st.tris >= 0 ? '+' : '') + st.tris + ' tris  ' + st.kb + ' KB', w * 0.06, r * (h + label) + h + label * 0.62);
  }
  return stats;
}
