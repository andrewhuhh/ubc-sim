// Collection garments on an avatar (player/collectiondata.js, player/merchgarments.js): garment=<piece id>[~<colourway>],...
// A row per piece (a catalog id such as campus.varsity, a cast costume such as cast.bird, or a draft base not in the
// catalog yet as dev:<slot>.<base>[.<c1>.<c2>[.<gfx>[.<pattern>]]], colours as six hex digits): front, three-quarter,
// side and back under the dressing room's day rig, on the broad build in the Hero stance and the slim build at rest.
// A head piece is framed on the head, shoes on the feet, an outfit on the whole body; @head or @body after an id frames
// the head or the whole body instead, and !<piece id>[~<colourway>] after a row wears another piece with it.
// stats: triangles and buffer KB each piece adds over the same avatar without it.
import * as THREE from 'three';
import { Avatar } from '../src/player/avatar.js';
import { DEFAULT_LOOK } from '../src/player/look.js';
import { PIECE, CAST } from '../src/player/cosmeticdata.js';
import { LIGHTS, LightRig, draw } from '../src/render/dressroom.js';

const VIEWS = [0, 0.7, Math.PI / 2, Math.PI];
const bytes = (av) => [av.mesh.geometry, av.pack?.geometry].filter(Boolean).reduce((s, g) => s + Object.values(g.attributes).reduce((t, a) => t + a.array.byteLength, g.index ? g.index.array.byteLength : 0), 0);
const tris = (av) => [av.mesh.geometry, av.pack?.geometry].filter(Boolean).reduce((s, g) => s + (g.index ? g.index.count : g.attributes.position.count) / 3, 0);

export async function garmentShot(spec, SIZE, stage) {
  const rows = String(spec).split(',').map((all) => {
    const [s, ...more] = all.split('!');
    const [, id, way, at] = s.match(/^([^~@]+)(?:~(\d+))?(@head|@body)?$/), head = at === '@head';
    const also = more.map((m) => m.split('~')).filter(([i]) => PIECE[i]).map(([i, c]) => [PIECE[i].slot, [i, c == null ? null : +c, 0, 0]]);
    if (id.startsWith('dev:')) {
      const [slot, base, c1 = '8d939c', c2 = '22304a', gfx = null, pattern = 'solid'] = id.slice(4).split('.');
      PIECE[id] = { id, slot, base, pattern, gfx, name: base, c: ['#' + c1, '#' + c2] };
    }
    const p = PIECE[id] || CAST[id];
    if (!p) throw new Error('no piece ' + id);
    return { id: all, p, c: way == null ? null : +way, head: !!head || p.slot === 'head', body: at === '@body', also };
  });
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
  for (const [r, row] of rows.entries()) {
    const { p, c } = row, cast = !!CAST[p.id], whole = p.slot === 'outfit' || row.body;
    for (const [b, build] of ['broad', 'slim'].entries()) {
      const base = { ...DEFAULT_LOOK, name: 'Me', build, hair: cast ? 'none' : row.head ? 'buzz' : b ? 'long' : 'short', bag: 'none', top: 'tee', topColor: '#8d939c', pantsColor: '#3b4252' };
      const bare = new Avatar(base), av = new Avatar({ ...base, fit: { ...Object.fromEntries(row.also), [p.slot]: [p.id, c, 0, 0] } });
      stats[row.id] = { tris: tris(av) - tris(bare), kb: +((bytes(av) - bytes(bare)) / 1024).toFixed(1) };
      av.tag.visible = false;
      for (let i = 0; i < 60; i++) av.animate(1 / 60, 'idle', 0, b ? {} : { stance: 'hero' });
      scene.add(av.root);
      av.root.updateMatrixWorld(true);
      const feet = p.slot === 'shoes', y = row.head ? 1.76 : whole ? 1.05 : feet ? 0.16 : p.slot === 'bottom' ? 0.6 : 1.25, d = row.head ? 2.5 : whole ? 5.4 : feet ? 1.7 : 3.6;
      for (const [v, yaw] of VIEWS.entries()) {
        cam.position.set(Math.sin(yaw) * d, y + 0.25, Math.cos(yaw) * d);
        cam.lookAt(0, y, 0);
        rig.aim(yaw + 0.5);
        await draw(tile, scene, cam, LIGHTS.day);
        g.drawImage(tile, (b * VIEWS.length + v) * w, r * (h + label));
      }
      scene.remove(av.root);
    }
    const st = stats[row.id];
    g.fillStyle = '#1c1c1e';
    g.font = '700 ' + Math.round(label * 0.5) + 'px sans-serif';
    g.fillText(p.name + (p.ways?.[c] ? ' · ' + p.ways[c][0] : '') + row.also.map(([, e]) => ' + ' + PIECE[e[0]].name).join('') + '   ' + (st.tris >= 0 ? '+' : '') + st.tris + ' tris  ' + st.kb + ' KB', w * 0.06, r * (h + label) + h + label * 0.62);
  }
  return stats;
}
