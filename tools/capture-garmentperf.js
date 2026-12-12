// What cloth costs to draw (render/wear.js): garmentperf=<set>[@<pixel ratio>][x<frames>]. Twenty avatars fill the view,
// all dressed from one set, drawn by a renderer of the page's size times the pixel ratio; each frame ends with a
// one-pixel read so the GPU has finished it. Sets: bare (the free look, no wear attributes), plain (solid catalog
// cloth), legacy (plaid and camo), campus (fleece, knit and a chest graphic), fashion (leopard, tartan, cable, quilt
// on the new cuts; draws as plain cloth on a build without them). stats: median and 90th percentile frame ms, the
// triangles and draw calls of a frame, and the programs the renderer holds.
import * as THREE from 'three';
import { Avatar } from '../src/player/avatar.js';
import { DEFAULT_LOOK } from '../src/player/look.js';
import { PIECE } from '../src/player/cosmeticdata.js';
import { LIGHTS, LightRig } from '../src/render/dressroom.js';

const P = (slot, base, pattern, c1, c2, gfx = null) => ({ slot, base, pattern, c: [c1, c2], gfx });
const SETS = {
  bare: [],
  plain: [P('top', 'tee', 'solid', '#f4f2ec', '#22304a'), P('bottom', 'jeans', 'solid', '#4a6a92', '#22304a')],
  legacy: [P('top', 'hoodie', 'plaid', '#a6192e', '#1d1d1f'), P('bottom', 'jeans', 'camo', '#6b6b3a', '#2f5d3a')],
  campus: [P('top', 'crewneck', 'fleece', '#002145', '#f2a900', 'ubc-wordmark'), P('bottom', 'joggers', 'knit', '#9aa3ad', '#002145', 'leg-wordmark')],
  fashion: [[P('top', 'boxytee', 'leopard', '#e8a3b8', '#3d2a20'), P('bottom', 'pleatskirt', 'tartan', '#b3262e', '#1d1d1f')], [P('top', 'cardigan', 'cable', '#efe6d2', '#efe6d2'), P('bottom', 'wideleg', 'denim', '#4a6a92', '#8fb0cf')], [P('top', 'puffercrop', 'quilt', '#9cc4e4', '#f4f2ec'), P('bottom', 'skirt', 'houndstooth', '#1d1d1f', '#f4f2ec')]],
};

export async function garmentPerf(spec, stage) {
  const [, name, ratio = '1', frames = '40'] = String(spec).match(/^([a-z]+)(?:@([\d.]+))?(?:x(\d+))?$/), set = SETS[name];
  if (!set) throw new Error('garmentperf=<' + Object.keys(SETS).join('|') + '>');
  const fits = (Array.isArray(set[0]) ? set : [set]).map((pieces, j) => Object.fromEntries(pieces.map((p) => {
    const id = 'perf.' + j + '.' + p.slot;
    PIECE[id] = { id, name: id, ...p };
    return [p.slot, [id, null, 0, 0]];
  })));
  const w = Math.round(innerWidth * +ratio), h = Math.round(innerHeight * +ratio);
  const canvas = Object.assign(document.createElement('canvas'), { className: 'shot wide' });
  Object.assign(canvas.style, { width: '100vw', height: '100vh' });
  stage.append(canvas);
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, preserveDrawingBuffer: true });
  renderer.setPixelRatio(1);
  renderer.setSize(w, h, false);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.setClearColor('#f4efe2');
  const scene = new THREE.Scene(), rig = new LightRig(), cols = innerWidth > innerHeight ? 7 : 4, rows = Math.ceil(20 / cols);
  rig.set(LIGHTS.day);
  rig.aim(0.9);
  scene.add(rig.group);
  for (let i = 0; i < 20; i++) {
    const av = new Avatar({ ...DEFAULT_LOOK, name: 'P' + i, bag: 'none', build: i % 2 ? 'slim' : 'broad', ...(fits[0] && Object.keys(fits[0]).length ? { fit: fits[i % fits.length] } : {}) });
    av.tag.visible = false;
    av.animate(1 / 60, 'idle', 0);
    av.root.position.set((i % cols - (cols - 1) / 2) * 0.62, -Math.floor(i / cols) * 1.95, 0);
    scene.add(av.root);
  }
  scene.updateMatrixWorld(true);
  const span = rows * 1.95, cam = new THREE.PerspectiveCamera(24, w / h, 0.05, 80);
  const dist = Math.max(span / 2 / Math.tan((12 * Math.PI) / 180), (cols * 0.62) / 2 / Math.tan((12 * Math.PI) / 180) / (w / h)) * 1.04;
  cam.position.set(0, 1.0 - (span - 1.95) / 2, dist);
  cam.lookAt(0, 1.0 - (span - 1.95) / 2, 0);
  const gl = renderer.getContext(), px = new Uint8Array(4), times = [];
  for (let f = 0; f < +frames + 5; f++) {
    const t0 = performance.now();
    renderer.render(scene, cam);
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
    if (f >= 5) times.push(performance.now() - t0);
  }
  times.sort((a, b) => a - b);
  const dbg = gl.getExtension('WEBGL_debug_renderer_info');
  return { set: name, size: [w, h], frames: times.length, medianMs: +times[times.length >> 1].toFixed(2), p90Ms: +times[Math.floor(times.length * 0.9)].toFixed(2), tris: renderer.info.render.triangles, calls: renderer.info.render.calls, programs: renderer.info.programs.length, gpu: dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : 'unknown' };
}
