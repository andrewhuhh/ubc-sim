// AGA-418 spike (scratch branch only): scene statistics and generated-texture experiments for the capture harness.
import * as THREE from 'three';
import { stage as room, draw, frame, LightRig, LIGHTS } from '../src/render/dressroom.js';

/** Meshes, triangles, materials, geometry bytes of a scene, plus the last draw's calls and the renderer's programs. */
export function sceneStats(scene, r) {
  const geos = new Set(), mats = new Set(), texs = new Set();
  let meshes = 0, tris = 0;
  scene.traverse((o) => {
    if (!o.isMesh && !o.isPoints && !o.isLine) return;
    if (!o.visible) return;
    meshes++;
    const g = o.geometry, n = g.index ? g.index.count : g.attributes.position.count;
    tris += (n / 3) * (o.isInstancedMesh ? o.count : 1);
    geos.add(g);
    for (const m of [].concat(o.material)) {
      mats.add(m);
      for (const k in m) if (m[k] && m[k].isTexture) texs.add(m[k]);
    }
  });
  const top = [];
  scene.traverse((o) => {
    if (!o.isMesh || !o.visible) return;
    const g = o.geometry, n = (g.index ? g.index.count : g.attributes.position.count) / 3, inst = o.isInstancedMesh ? o.count : 1;
    let kb = 0;
    for (const k in g.attributes) kb += g.attributes[k].array.byteLength;
    top.push([Math.round(n * inst), inst, Math.round(n), Math.round(kb / 1024), o.name || o.parent?.name || '', [].concat(o.material)[0].name || [].concat(o.material)[0].type, Object.keys(g.attributes).join(',')]);
  });
  top.sort((a, b) => b[0] - a[0]);
  if (new URLSearchParams(location.search).has('top')) console.log('TOP ' + JSON.stringify(top.slice(0, +new URLSearchParams(location.search).get('top'))));
  let bytes = 0, verts = 0;
  for (const g of geos) {
    verts += g.attributes.position.count;
    for (const k in g.attributes) bytes += g.attributes[k].array.byteLength;
    if (g.index) bytes += g.index.array.byteLength;
  }
  let texBytes = 0;
  for (const t of texs) { const i = t.image; if (i && i.width) texBytes += i.width * i.height * 4 * (t.generateMipmaps ? 4 / 3 : 1); }
  const renderer = r || room().renderer, info = renderer.info;
  return { meshes, tris: Math.round(tris), verts, draws: info.render.calls, drawnTris: info.render.triangles, materials: mats.size, programs: info.programs.length, geoKB: +(bytes / 1024).toFixed(1), textures: texs.size, texKB: Math.round(texBytes / 1024) };
}

const geoStat = (g) => {
  let bytes = 0;
  for (const k in g.attributes) bytes += g.attributes[k].array.byteLength;
  if (g.index) bytes += g.index.array.byteLength;
  return [Math.round((g.index ? g.index.count : g.attributes.position.count) / 3), +(bytes / 1024).toFixed(1)];
};
const objStat = (o) => {
  let t = 0, kb = 0, n = 0;
  o.traverse((m) => { if (m.isMesh) { const [a, b] = geoStat(m.geometry); t += a; kb += b; n++; } });
  return [t, +kb.toFixed(1), n];
};

/** survey=garments|fish|avatar: [triangles, geometry KB(, meshes)] per catalog entry, built without drawing. */
async function survey(what) {
  const out = {};
  if (what === 'garments') {
    const [{ PIECE, BASES }, { pieceModel }] = await Promise.all([import('../src/player/cosmeticdata.js'), import('../src/player/garments.js')]);
    const all = Object.values(PIECE);
    for (const base of Object.keys(BASES)) {
      const p = all.find((x) => x.base === base && !x.trim);
      if (p) out[base] = objStat(pieceModel(p));
      for (const trim of ['piping', 'patch', 'hem', 'logo', 'reflect']) {
        const t = all.find((x) => x.base === base && x.trim === trim);
        if (t && p) out[base + '+' + trim] = objStat(pieceModel(t));
      }
    }
    for (const p of all.filter((x) => x.band === 5).slice(0, 6)) out['L:' + p.id] = objStat(pieceModel(p));
    out._pieces = all.length;
  } else if (what === 'fish') {
    const [{ LootModels }, { BY_ID }] = await Promise.all([import('../src/activities/fishing/fishmodels.js'), import('../src/activities/fishing/fishloot.js')]);
    const m = new LootModels(null, BY_ID);
    for (const it of Object.values(BY_ID)) {
      if (!it.model) continue;
      const d = m.get(it), g = d.isBufferGeometry ? d : d.geo || d.geometry || Object.values(d).find((v) => v && v.isBufferGeometry);
      out[it.id] = g ? geoStat(g) : Object.keys(d);
    }
  } else if (what === 'avatar') {
    const [{ Avatar }, { DEFAULT_LOOK }] = await Promise.all([import('../src/player/avatar.js'), import('../src/player/look.js')]);
    out.plain = objStat(new Avatar({ ...DEFAULT_LOOK, name: 'Me' }).root);
    out.dressed = objStat(new Avatar({ ...DEFAULT_LOOK, name: 'Me', fit: { top: ['curio.zip.solid.claret'], acc: ['understory.scarf.solid.moss'], head: ['harvest.sunhat.solid.wheat'], bag: ['understory.backpack.solid.moss'] } }).root);
  }
  return out;
}

/** Draws object alone under the studio lights as model= does; dist > 0 shrinks it as if seen from further away. */
async function show(stage, SIZE, object, view) {
  const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(24, 1, 0.01, 200), lights = new LightRig();
  lights.set(LIGHTS.studio);
  lights.aim(0.7);
  scene.add(lights.group, object);
  object.updateMatrixWorld(true);
  frame(cam, new THREE.Box3().setFromObject(object), view);
  const out = Object.assign(document.createElement('canvas'), { width: SIZE, height: SIZE, className: 'shot' });
  stage.classList.add('model');
  stage.append(out);
  await draw(out, scene, cam, LIGHTS.studio);
  return sceneStats(scene);
}

const loadTex = (url, { repeat = false, srgb = true } = {}) => new THREE.TextureLoader().loadAsync(url).then((t) => {
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 4;
  return t;
});

/** Side-projection UVs for a fish shape: the two longest box axes map to the atlas, both flanks share it. */
function fishUV(g) {
  g.computeBoundingBox();
  const b = g.boundingBox, size = b.getSize(new THREE.Vector3()), ax = ['x', 'y', 'z'].sort((p, q) => size[q] - size[p]);
  const [U, V] = ax, pos = g.attributes.position, uv = new Float32Array(pos.count * 2), pad = 0.03;
  const get = { x: (i) => pos.getX(i), y: (i) => pos.getY(i), z: (i) => pos.getZ(i) };
  // The atlas is 2:1; the fish fills it length-wise, its height centred.
  const s = (1 - 2 * pad) / size[U], vh = size[V] * s * 2;
  for (let i = 0; i < pos.count; i++) {
    uv[i * 2] = pad + (get[U](i) - b.min[U]) * s;
    uv[i * 2 + 1] = 0.5 + ((get[V](i) - b.min[V]) / size[V] - 0.5) * Math.min(1 - 2 * pad, vh);
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return { U, V, W: ax[2], size: size.toArray().map((x) => +x.toFixed(3)) };
}

async function fishGeo(id) {
  const [{ LootModels }, { BY_ID }] = await Promise.all([import('../src/activities/fishing/fishmodels.js'), import('../src/activities/fishing/fishloot.js')]);
  const models = new LootModels(null, BY_ID), d = models.get(BY_ID[id]);
  return { models, d, item: BY_ID[id] };
}

/** uvlayout:<fish>: the fish's flank triangles in atlas space, filled with their vertex colours, for the image model to paint over. */
async function uvLayout(stage, id) {
  const { d } = await fishGeo(id), g = d.geo, info = fishUV(g);
  const W = 1920, H = 1080, c = Object.assign(document.createElement('canvas'), { width: W, height: H, className: 'shot wide' }), x = c.getContext('2d');
  c.style.cssText = 'width:100vw;height:56.25vw';
  x.fillStyle = '#ffffff';
  x.fillRect(0, 0, W, H);
  const uv = g.attributes.uv, col = g.attributes.color, nor = g.attributes.normal, n = g.attributes.position.count;
  const comp = { x: 'getX', y: 'getY', z: 'getZ' }[info.W];
  let drawn = 0;
  for (const pass of [0, 1]) for (let i = 0; i < n; i += 3) {
    if (nor[comp](i) + nor[comp](i + 1) + nor[comp](i + 2) < 0) continue;
    x.beginPath();
    for (let k = 0; k < 3; k++) x[k ? 'lineTo' : 'moveTo'](uv.getX(i + k) * W, (1 - uv.getY(i + k)) * H);
    x.closePath();
    if (pass === 0) {
      const C = new THREE.Color((col.getX(i) + col.getX(i + 1) + col.getX(i + 2)) / 3, (col.getY(i) + col.getY(i + 1) + col.getY(i + 2)) / 3, (col.getZ(i) + col.getZ(i + 1) + col.getZ(i + 2)) / 3);
      x.fillStyle = x.strokeStyle = '#' + C.getHexString(THREE.SRGBColorSpace);
      x.lineWidth = 2;
      x.fill();
      x.stroke();
      drawn++;
    } else {
      x.strokeStyle = 'rgba(0,0,0,0.35)';
      x.lineWidth = 1;
      x.stroke();
    }
  }
  stage.append(c);
  return { ...info, tris: n / 3, drawn };
}

/** fish:<id>[:<atlas url>]: the fish as the game draws it, or wearing a painted atlas through fishUV. */
async function fishShot(stage, SIZE, id, tex, q) {
  const { models, d } = await fishGeo(id);
  let mat = models.mat;
  if (tex) {
    fishUV(d.geo);
    const white = new Float32Array(d.geo.attributes.position.count * 3).fill(1);
    d.geo.setAttribute('color', new THREE.BufferAttribute(white, 3));
    mat = new THREE.MeshStandardMaterial({ map: await loadTex(tex), roughness: 0.55, flatShading: !q.has('smooth'), side: THREE.DoubleSide });
  }
  const mesh = new THREE.Mesh(d.geo, mat);
  return show(stage, SIZE, new THREE.Group().add(mesh), { yaw: +(q.get('yaw') ?? 0), elev: +(q.get('elev') ?? 0.05), pad: +(q.get('pad') ?? 1.05) });
}

const mean = (a) => a.reduce((s, x) => s + x, 0) / (a.length || 1);
const r1 = (x) => +x.toFixed(1);

/**
 * texbench:<fmt>:<size>:<n>: loads n textures of size px (tools/texgen/bench, eight images cycled, each fetched and
 * decoded on its own) the way a boot step would, then uploads each with mipmaps and waits on the GPU. fmt: webp, avif,
 * png (createImageBitmap), img-webp (HTMLImageElement, decoded at upload), etc1s or uastc (KTX2, transcoded in workers).
 */
async function texBench(stage, fmt, size, n) {
  const IDS = ['brick', 'coho-atlas', 'kohaku-atlas', 'plaid', 'scales', 'spines-a', 'spines-flat', 'wood'];
  const { renderer } = room(), gl = renderer.getContext();
  const heap0 = performance.memory?.usedJSHeapSize || 0;
  let gap = 0, last = performance.now(), beat = true;
  (function tick() { const t = performance.now(); gap = Math.max(gap, t - last); last = t; if (beat) setTimeout(tick, 0); })();
  const ext = fmt.replace('img-', ''), url = (i) => 'tools/texgen/bench/' + IDS[i % IDS.length] + '-' + size + '.' + (/etc1s|uastc/.test(ext) ? ext + '.ktx2' : ext) + '?v=' + i;
  const t0 = performance.now();
  let bytes = 0, texs, decodeMs = [], fmtName = 'RGBA8';
  if (/etc1s|uastc/.test(fmt)) {
    const { KTX2Loader } = await import('./texgen/ktx/KTX2Loader.js');
    const loader = new KTX2Loader().setTranscoderPath('tools/texgen/ktx/libs/').detectSupport(renderer);
    texs = await Promise.all(Array.from({ length: n }, (_, i) => loader.loadAsync(url(i))));
    fmtName = 'gl format ' + texs[0].format + (texs[0].isCompressedTexture ? ' (compressed)' : ' (uncompressed fallback)');
    for (const t of texs) for (const m of t.mipmaps || []) bytes += m.data?.byteLength || 0;
  } else if (fmt.startsWith('img-')) {
    texs = await Promise.all(Array.from({ length: n }, (_, i) => new THREE.TextureLoader().loadAsync(url(i))));
  } else {
    texs = await Promise.all(Array.from({ length: n }, async (_, i) => {
      const blob = await (await fetch(url(i))).blob();
      bytes += blob.size;
      const t = performance.now(), bmp = await createImageBitmap(blob, { imageOrientation: 'flipY', premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
      decodeMs.push(performance.now() - t);
      const tex = new THREE.Texture(bmp);
      tex.flipY = false;
      return tex;
    }));
  }
  const loadMs = performance.now() - t0, loadGap = gap;
  gap = 0;
  const up = [];
  const px = new Uint8Array(4);
  for (const t of texs) {
    t.colorSpace = THREE.SRGBColorSpace;
    t.needsUpdate = true;
    const a = performance.now();
    renderer.initTexture(t);
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
    up.push(performance.now() - a);
    t.image?.close?.();
  }
  beat = false;
  const compressed = texs[0].isCompressedTexture;
  const vram = compressed ? bytes : n * size * size * 4 * (4 / 3);
  const out = { fmt, size, n, fileKB: bytes && !compressed ? r1(bytes / n / 1024) : undefined, loadMs: Math.round(loadMs), decodeMeanMs: decodeMs.length ? r1(mean(decodeMs)) : undefined, loadMaxMainGapMs: Math.round(loadGap), uploadTotalMs: Math.round(up.reduce((s, x) => s + x, 0)), uploadMeanMs: r1(mean(up)), uploadMaxMs: r1(Math.max(...up)), vramMB: r1(vram / 1048576), heapDeltaMB: r1(((performance.memory?.usedJSHeapSize || 0) - heap0) / 1048576), gpuFormat: fmtName, cores: navigator.hardwareConcurrency };
  stage.insertAdjacentHTML('beforeend', '<pre style="color:#ccc;font:11px monospace">' + JSON.stringify(out, null, 1) + '</pre>');
  return out;
}

/** exts: the compressed-texture extensions this context offers. */
function exts() {
  const gl = room().renderer.getContext();
  return { compressed: gl.getSupportedExtensions().filter((e) => /compressed|astc|etc|s3tc|bptc|pvrtc/i.test(e)), renderer: gl.getParameter(gl.getExtension('WEBGL_debug_renderer_info')?.UNMASKED_RENDERER_WEBGL || gl.RENDERER), maxAniso: gl.getParameter(gl.getExtension('EXT_texture_filter_anisotropic')?.MAX_TEXTURE_MAX_ANISOTROPY_EXT || 0) };
}

/** shelf[:modelled]: three bookstore wall shelves under the game's real indoor paint material (interiors.js), 2.5 m away; counts programs. */
async function shelfShot(stage, SIZE, q) {
  const [{ indoorMaterial, propTexture }, { propGeometry }] = await Promise.all([import('../src/interiors/interiors.js'), import('../src/interiors/interior-props.js')]);
  await import('../src/interiors/places/bookstore/plan.js');
  const geo = propGeometry('bsWallShelf'), group = new THREE.Group();
  const tex = geo.attributes.uv ? propTexture(q.get('quality') === 'low') : null;
  if (tex) await new Promise((done) => { const t = setInterval(() => tex.image?.complete && (clearInterval(t), done()), 20); });
  const plain = indoorMaterial(), mat = tex ? indoorMaterial(tex) : plain;
  const im = new THREE.InstancedMesh(geo, mat, 3), m = new THREE.Matrix4();
  for (let i = 0; i < 3; i++) im.setMatrixAt(i, m.makeTranslation((i - 1) * 1.2, 0, 0));
  const floor = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.05, 0.8).translate(0, -0.025, 0), plain);
  floor.geometry.setAttribute('color', new THREE.BufferAttribute(new Float32Array(floor.geometry.attributes.position.count * 3).fill(0.75), 3));
  group.add(im, floor);
  return show(stage, SIZE, group, { yaw: +(q.get('yaw') ?? 0.35), elev: 0.12, pad: 1.02 });
}

export async function run(q, stage, SIZE) {
  if (q.get('texspike').startsWith('shelf')) return shelfShot(stage, SIZE, q);
  if (q.get('texspike') === 'exts') return exts();
  if (q.get('texspike').startsWith('texbench')) { const [, f, s, n] = q.get('texspike').split(':'); return texBench(stage, f, +s, +n); }
  const [kind, arg, ...rest] = q.get('texspike').split(':');
  if (kind === 'uvlayout') return uvLayout(stage, arg);
  if (kind === 'fish') return fishShot(stage, SIZE, arg, rest.join(':'), q);
  if (kind === 'survey') {
    const s = await survey(arg);
    stage.insertAdjacentHTML('beforeend', '<pre style="color:#ccc;font:10px monospace">' + JSON.stringify(s) + '</pre>');
    return s;
  }
  throw new Error('texspike: survey:<garments|fish|avatar>');
}
