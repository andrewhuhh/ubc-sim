// Realm bench (AGA-445 spike tooling): the AMS Student Nest's interior entered as a realm, alone on the page, with no
// world, campus data or terrain (tools/realm-bench.mjs fails the run if the page asks for them). The interior is the
// game's own layout (interiors/places/nest.js) built through Room with the game's interior materials (Interiors.mats),
// under the realm's lights: the sun, the hemisphere and the light pool's fixed point lights (QUALITY.lights).
// Boot (not timed as entry): the renderer, the interior materials, the prop texture and their warm-up, as the game has
// them before unlock. Entry (timed, behind the loading veil): fetch and decode of anything the realm adds, layout, mesh
// build, compile (programs linked), first draw (uploads), then the veil lifts. Play: three vantages, frame and render
// times, draws and triangles, and every program linked after the veil (must be none). Exit and a second entry
// (meshes kept, layout again for colliders) close the run. window.bench is the report.
// Query: quality=low|medium, up=detail,lights,tex (the modest upgrade), lights=<extra point lights>, copies=<n> (the
// interior's meshes drawn n times over, for the triangle budget), tex=<MB of extra textures>, shot=<vantage> (hold
// a vantage for a capture).
import * as THREE from 'three';
import '../src/render/instancecolor.js';

const q = new URLSearchParams(location.search);
const UP = new Set((q.get('up') || '').split(',').filter(Boolean));
const EXTRA_LIGHTS = +(q.get('lights') || (UP.has('lights') ? 8 : 0));
const COPIES = +(q.get('copies') || 1), TEX_MB = +(q.get('tex') || 0);
const links = { n: 0, at: [] };
for (const C of [WebGL2RenderingContext, WebGLRenderingContext]) {
  const f = C.prototype.linkProgram;
  C.prototype.linkProgram = function (p) {
    links.n++;
    return f.call(this, p);
  };
}
const raf = () => new Promise((r) => requestAnimationFrame(r));
const veil = document.getElementById('veil'), bar = veil.querySelector('.bar i');
const report = { ua: navigator.userAgent, w: innerWidth, h: innerHeight, dpr: devicePixelRatio, up: [...UP], lights: EXTRA_LIGHTS, copies: COPIES, texMB: TEX_MB };

// The Nest as the game prepares it (tools/capture.js PLACES.nest, copied from campus data and landmarks/nest.js).
const P = {
  name: 'AMS Student Nest', id: 426, H: 21.9, y: 86.934, roof: 105.908,
  frame: { x: -391.9263, z: -676.0459, a: 1.0799102, L: 90.026, W: 48.181 },
  p: [-432.1, -700.1, -406.8, -652.9, -385.1, -664.8, -374.2, -644.3, -379.3, -641.4, -375.1, -634, -349.7, -647.6, -391.9, -727.1, -431, -706.2, -432.1, -703.6, -432.4, -702],
  ip: [-372.9, -635.2, -394.5, -623.4, -412, -656.7, -409.6, -657.9, -435.6, -706.7, -391.5, -730.1, -389.9, -727, -387.9, -728.1, -380.2, -713.2, -381.9, -712.2, -354.4, -660.3, -351.6, -661.8, -329.9, -623.4, -345.8, -614.8, -346.8, -616.6, -352.3, -613.6],
  blocks: [
    { p: [-412, -656.7, -394.5, -623.4, -375.1, -634, -379.3, -641.4, -374.2, -644.3, -385.1, -664.8, -406.8, -652.9, -409.6, -657.9], lo: null, hi: 14.69 },
    { p: [-350.7, -660.2, -351.6, -661.8, -354.4, -660.3, -381.9, -712.2, -380.2, -713.2, -387.9, -728.1, -389.9, -727, -391.5, -730.1, -435.6, -706.7, -432.1, -700.1, -432.4, -702, -432.1, -703.6, -431, -706.2, -391.9, -727.1, -355.1, -657.8], lo: 5.74, hi: 19.07 },
    { p: [-349.7, -647.6, -372.9, -635.2, -352.3, -613.6, -346.8, -616.6, -345.8, -614.8, -329.9, -623.4, -350.7, -660.2, -355.1, -657.8], lo: 4.69, hi: 15.69 },
  ],
  doors: [[-370.4, -686.7], [-370.6, -636.4], [-423.6, -684.3]],
  shops: [
    { n: 'The Pit', t: 'bar', k: 'pub', x: -411.9, z: -671.9 }, { n: 'Honour Roll', t: 'food', k: 'restaurant', x: -408.8, z: -711.3, c: 'sushi' },
    { n: 'Freshslice Pizza', t: 'food', k: 'fast_food', x: -397.6, z: -700.3, c: 'pizza' }, { n: 'Grand Noodle Emporium', t: 'food', k: 'restaurant', x: -397.2, z: -712, c: 'asian' },
    { n: 'El Cartel', t: 'food', k: 'restaurant', x: -396.8, z: -698.8, c: 'mexican' }, { n: 'Teadot', t: 'cafe', k: 'cafe', x: -396.1, z: -672.3, c: 'tea' },
    { n: 'Blue Chip Cafe', t: 'cafe', k: 'cafe', x: -391.7, z: -644.9, c: 'bagel' }, { n: 'Kyros Kitchen', t: 'food', k: 'restaurant', x: -391.3, z: -683.4, c: 'middle eastern' },
    { n: 'WirelessWave', t: 'shop', k: 'mobile_phone', x: -390.6, z: -721.1 }, { n: 'Campus Vision', t: 'service', k: 'optician', x: -386.3, z: -684.4 },
    { n: 'International News Market', t: 'grocery', k: 'supermarket', x: -382.3, z: -677.1 }, { n: 'Merit Travel', t: 'shop', k: 'travel_agency', x: -372.9, z: -681.9 },
    { n: 'RBC', t: 'bank', k: 'bank', x: -372.3, z: -671.6 }, { n: 'Seoul Hotdog UBC', t: 'food', k: 'restaurant', x: -359.7, z: -657.9, c: 'korean' },
    { n: 'Grocery Checkout', t: 'grocery', k: 'supermarket', x: -353.1, z: -649, lv: 0 },
  ],
};
// Inside vantages in the interior's local frame (s, t, level, yaw degrees, pitch degrees): the Agora on Level 1 along
// the west glass, the Great Hall on Level 2, the Lower Level's food court.
const VANTAGES = [['agora', 0, 14, 1, 200, 4], ['hall', 52, -14, 2, 160, 2], ['lower', -10, -6, 0, 20, 2]];

async function main() {
  const t0 = performance.now();
  const [{ QUALITY }, { Interiors }, { Room }, { layoutFor }, { sortShops, frontLook }, { useStorefronts }] = await Promise.all([
    import('../src/core/quality.js'), import('../src/interiors/interiors.js'), import('../src/interiors/room.js'), import('../src/interiors/templates.js'),
    import('../src/buildings/storefronts.js'), import('../src/interiors/types/shops.js'),
  ]);
  const canvas = document.getElementById('view');
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: !!QUALITY.antialias, powerPreference: 'high-performance' });
  const ratio = Math.min(QUALITY.maxPixelRatio, devicePixelRatio, Math.sqrt(QUALITY.pixelBudget / (innerWidth * innerHeight)));
  renderer.setPixelRatio(ratio);
  renderer.setSize(innerWidth, innerHeight);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.shadowMap.enabled = !!QUALITY.shadows;
  report.tier = QUALITY.tier;
  report.buffer = [renderer.domElement.width, renderer.domElement.height];
  const gl = renderer.getContext(), timer = gl.getExtension('EXT_disjoint_timer_query_webgl2');
  const par = !!gl.getExtension('KHR_parallel_shader_compile');
  report.gl = { renderer: gl.getParameter(gl.getExtension('WEBGL_debug_renderer_info')?.UNMASKED_RENDERER_WEBGL ?? gl.RENDERER), timer: !!timer, parallel: par };

  // Boot: what the game already holds when the player reaches the door.
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#9fb6c8');
  const sun = new THREE.DirectionalLight('#fff0dc', 2.2), hemi = new THREE.HemisphereLight('#c3d3e2', '#59654a', 0.9);
  sun.castShadow = !!QUALITY.shadows;
  scene.add(sun, sun.target, hemi);
  const pool = Array.from({ length: QUALITY.lights }, () => new THREE.PointLight('#ffd9a0', 0, 12, 2));
  scene.add(...pool);
  const interiors = new Interiors({ entrances: {} }, { group: new THREE.Group() }, { list: [], extra: [] }, scene);
  await interiors.loadTextures(renderer);
  const camera = new THREE.PerspectiveCamera(70, innerWidth / innerHeight, 0.1, 600);
  const warm = new THREE.Scene();
  warm.background = scene.background;
  warm.add(sun, sun.target, hemi, ...pool);
  for (const m of interiors.materials) warm.add(new THREE.Mesh(new THREE.BoxGeometry(), m), Object.assign(new THREE.InstancedMesh(new THREE.BoxGeometry(), m, 2), { instanceColor: new THREE.InstancedBufferAttribute(new Float32Array(6), 3) }));
  for (const k of [3, 4]) for (const m of interiors.materials) {
    const g = new THREE.BoxGeometry();
    g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * k), k));
    warm.add(new THREE.Mesh(g, m), Object.assign(new THREE.InstancedMesh(g, m, 2), { instanceColor: new THREE.InstancedBufferAttribute(new Float32Array(6), 3) }));
  }
  let l0 = links.n;
  await renderer.compileAsync(warm, camera);
  renderer.render(warm, camera);
  report.boot = { ms: Math.round(performance.now() - t0), programs: links.n - l0, materials: interiors.materials.length };
  const entry = { id: P.id, name: P.name, type: 'library', b: { id: P.id, n: P.name, p: P.p, H: P.H }, p: P.ip, blocks: [{ p: P.p, lo: -Infinity, hi: Infinity }, ...P.blocks.map((k) => ({ ...k, lo: k.lo ?? -Infinity }))], rec: { H: P.roof }, frame: P.frame, y: P.y, H: P.roof - P.y, levels: [0, 4, 8, 12, 16], seed: P.id, doors: P.doors.map(([x, z]) => ({ x, z, w: 2.2, h: 2.6 })), walled: () => false };
  const indoor = sortShops({ buildings: [entry.b, ...P.blocks.map((k, i) => ({ id: -1 - i, p: k.p, skip: true, wingOf: entry.b }))], shops: P.shops }).indoor.map((it) => ({ ...it, look: frontLook(it) }));
  useStorefronts({ fronts: [], indoor });
  const build = layoutFor(entry, () => false);
  if (!build) throw new Error('no layout for the Nest');
  // What the modest upgrade adds at boot in the game (the skins are baked at boot already; here they are not).
  let skins = null;
  if (UP.has('detail')) {
    const [{ bakeSkins, SKIN, SKIN_GLSL }, { SKIN: IDS }] = await Promise.all([import('../src/render/skins.js'), import('../src/buildings/materialdata.js')]);
    const tb = performance.now();
    bakeSkins(renderer);
    skins = { SKIN, SKIN_GLSL, IDS, bakeMs: Math.round(performance.now() - tb) };
  }

  // Entry: the door is pressed; everything below is behind the veil.
  const realm = new THREE.Scene();
  realm.background = scene.background;
  realm.add(sun, sun.target, hemi, ...pool);
  const phases = {};
  let mark = performance.now(), cpu = 0;
  const lap = (name) => {
    const now = performance.now();
    phases[name] = Math.round((now - mark) * 10) / 10;
    mark = now;
  };
  const tDoor = performance.now();
  veil.hidden = false;
  await raf();
  lap('veil');
  // Fetch and decode: the upgrade's own textures (the game's prop texture is already resident).
  const bitmaps = [];
  if (UP.has('tex')) {
    // A sharper prop texture and the view out of the windows: a baked panorama of the campus (stood in for by the
    // title backdrop, a game render of the same size and weight such a bake would have) on a cylinder round the realm.
    const files = ['assets/gen/spines-1024.webp', 'assets/backdrop/' + (innerWidth < 600 ? 'clock-phone' : 'clock-desktop') + '.webp'];
    const blobs = await Promise.all(files.map((f) => fetch(f).then((r) => r.blob())));
    report.texBytes = blobs.reduce((a, b) => a + b.size, 0);
    lap('fetch');
    for (const b of blobs) bitmaps.push(await createImageBitmap(b, { imageOrientation: 'flipY' }));
    report.texPx = bitmaps.map((b) => b.width + 'x' + b.height);
    lap('decode');
  } else {
    phases.fetch = 0;
    phases.decode = 0;
  }
  // Layout and build, in slices of up to SLICE ms with a frame between so the veil keeps animating.
  const SLICE = 12;
  const run = async (it, name) => {
    let r, busy = 0, steps = 0, worst = 0;
    for (;;) {
      const s = performance.now();
      do r = it.next();
      while (!r.done && performance.now() - s < SLICE);
      const d = performance.now() - s;
      busy += d;
      worst = Math.max(worst, d);
      steps++;
      if (r.done) break;
      bar.style.width = Math.min(90, steps) + '%';
      await raf();
    }
    phases[name + 'Cpu'] = Math.round(busy * 10) / 10;
    return r.value;
  };
  const room = new Room(entry, { materials: interiors.mats, group: 'realm' });
  await run(room.laying(build, entry), 'layoutRun');
  lap('layout');
  const group = await run(room.building(), 'buildRun');
  lap('build');
  group.position.set(0, 0, 0);
  group.rotation.set(0, 0, 0);
  // The upgrade: skin detail on interior paint, a sharper prop texture, more real lights.
  const extra = [];
  if (skins) {
    for (const m of [interiors.mats.paint, interiors.mats.propTex].filter(Boolean)) {
      const prev = m.onBeforeCompile, key = m.customProgramCacheKey();
      m.onBeforeCompile = (shader, r) => {
        prev(shader, r);
        Object.assign(shader.uniforms, skins.SKIN);
        shader.fragmentShader = shader.fragmentShader
          .replace('#include <common>', '#include <common>\n' + skins.SKIN_GLSL)
          .replace('#include <color_fragment>', '#include <color_fragment>\n{ vec3 fn = normalize( cross( dFdx( vPaintPos ), dFdy( vPaintPos ) ) ); bool flo = abs( fn.y ) > 0.7; vec2 sp = flo ? vPaintPos.xz : ( abs( fn.x ) > abs( fn.z ) ? vPaintPos.zy : vPaintPos.xy ); vec3 det = skinSample( flo ? ' + skins.IDS['concrete-precast'].toFixed(1) + ' : ' + skins.IDS.stucco.toFixed(1) + ', sp ).rgb; diffuseColor.rgb *= mix( vec3( 1.0 ), det, flo ? 0.8 : 0.55 ); }');
      };
      m.customProgramCacheKey = () => key + '-skin';
      m.needsUpdate = true;
    }
  }
  if (bitmaps.length) {
    const t = new THREE.Texture(bitmaps[0]);
    Object.assign(t, { colorSpace: THREE.SRGBColorSpace, wrapS: THREE.RepeatWrapping, anisotropy: 4, flipY: false, needsUpdate: true });
    interiors.mats.propTex.map = t;
    const pano = new THREE.Texture(bitmaps[1]);
    Object.assign(pano, { colorSpace: THREE.SRGBColorSpace, flipY: false, needsUpdate: true });
    const ring = new THREE.Mesh(new THREE.CylinderGeometry(90, 90, 70, 48, 1, true, 0, Math.PI * 2), new THREE.MeshBasicMaterial({ map: pano, side: THREE.BackSide, fog: false }));
    ring.position.y = 18;
    realm.add(ring);
  }
  for (let i = 0; i < EXTRA_LIGHTS; i++) {
    const L = new THREE.PointLight('#ffe3b8', 6, 18, 2);
    const s = -40 + (80 * i) / Math.max(1, EXTRA_LIGHTS - 1), lv = i % 3;
    L.position.set(s, room.ly(lv) + 3.4, (i % 2 ? 8 : -8));
    extra.push(L);
    realm.add(L);
  }
  for (let k = 1; k < COPIES; k++) {
    const c = group.clone();
    c.position.y = -60 * k;
    c.traverse((o) => { if (o.isMesh) o.frustumCulled = false; });
    realm.add(c);
  }
  if (TEX_MB) {
    const side = 1024, n = Math.max(1, Math.round((TEX_MB * 1048576) / (side * side * 4 * 1.33)));
    const mats = [];
    for (let i = 0; i < n; i++) {
      const d = new Uint8Array(side * side * 4);
      for (let j = 0; j < d.length; j += 4) d[j] = d[j + 1] = d[j + 2] = 160 + ((j >> 6) & 63), d[j + 3] = 255;
      const t = new THREE.DataTexture(d, side, side);
      Object.assign(t, { colorSpace: THREE.SRGBColorSpace, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, needsUpdate: true });
      mats.push(t);
    }
    // Each texture on a panel along the Agora, so all of them are sampled every frame.
    mats.forEach((t, i) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.MeshStandardMaterial({ map: t }));
      m.position.set(-40 + i * 2.2, room.ly(1) + 2, 22);
      m.frustumCulled = false;
      realm.add(m);
    });
    report.texCount = n;
  }
  realm.add(group);
  const place = ([, s, t, lv, yaw, pitch]) => {
    const y = room.ly(lv) + 1.6, a = (yaw * Math.PI) / 180, b = (pitch * Math.PI) / 180;
    camera.position.set(s, y, t);
    camera.lookAt(s + Math.cos(a) * Math.cos(b), y - Math.sin(b), t + Math.sin(a) * Math.cos(b));
    camera.updateMatrixWorld();
    pool.forEach((L, i) => {
      L.position.set(s + (i - 1.5) * 6, room.ly(lv) + 3.2, t + (i % 2 ? 4 : -4));
      L.intensity = 4;
    });
    sun.position.set(s - 40, 80, t + 30);
    sun.target.position.set(s, room.ly(lv), t);
  };
  place(VANTAGES[0]);
  l0 = links.n;
  const known = new Set(renderer.info.programs);
  await renderer.compileAsync(realm, camera);
  report.entryPrograms = links.n - l0;
  report.entryProgramNames = renderer.info.programs.filter((p) => !known.has(p)).map((p) => p.cacheKey);
  
  const fresh = new Set(renderer.info.programs.filter((p) => !known.has(p)));
  report.entryProgramOwners = [];
  realm.traverse((o) => {
    if (!o.isMesh) return;
    for (const m of [].concat(o.material)) for (const pr of renderer.properties.get(m).programs?.values() || []) if (fresh.has(pr)) report.entryProgramOwners.push([o.type, o.name, o.parent?.name, m.customProgramCacheKey?.(), o.isInstancedMesh, !!o.geometry.attributes.color, o.geometry.attributes.color?.itemSize, !!o.geometry.attributes.uv, !!o.geometry.attributes.normal, m.side, o.matrixWorld.determinant() < 0].join('|'));
  });
  report.entryMaterials = [];
  realm.traverse((o) => { if (o.isMesh) for (const m of [].concat(o.material)) if (!interiors.materials.includes(m) && !report.entryMaterials.includes(m.type + ':' + (o.name || o.parent?.name || '?'))) report.entryMaterials.push(m.type + ':' + (o.name || o.parent?.name || '?')); });
  lap('compile');
  renderer.render(realm, camera);
  gl.finish();
  lap('upload');
  veil.hidden = true;
  await raf();
  lap('show');
  report.entry = { ms: Math.round(performance.now() - tDoor), phases, slicesOf: SLICE };
  report.programsAfterEntry = links.n - l0 - report.entryPrograms;

  // Play: each vantage held for its frames; rAF gaps, render CPU and draws.
  const lAfter = links.n, info = renderer.info;
  report.play = [];
  for (const v of q.has('noplay') ? [] : VANTAGES) {
    place(v);
    const gaps = [], rend = [], gpu = [];
    let prev = 0, query = null;
    const pending = [];
    for (let f = 0; f < 50; f++) {
      const now = await raf();
      if (prev && f > 10) gaps.push(now - prev);
      prev = now;
      if (timer && !query) {
        query = gl.createQuery();
        gl.beginQuery(timer.TIME_ELAPSED_EXT, query);
      }
      const s = performance.now();
      renderer.render(realm, camera);
      if (f > 10) rend.push(performance.now() - s);
      if (query) {
        gl.endQuery(timer.TIME_ELAPSED_EXT);
        pending.push(query);
        query = null;
      }
      while (pending.length && gl.getQueryParameter(pending[0], gl.QUERY_RESULT_AVAILABLE)) {
        const qq = pending.shift();
        if (!gl.getParameter(timer.GPU_DISJOINT_EXT)) gpu.push(gl.getQueryParameter(qq, gl.QUERY_RESULT) / 1e6);
      }
    }
    const pct = (a, k) => (a.length ? Math.round([...a].sort((x, y) => x - y)[Math.floor(k * (a.length - 1))] * 10) / 10 : null);
    report.play.push({ at: v[0], frame: [pct(gaps, 0.5), pct(gaps, 0.95)], render: [pct(rend, 0.5), pct(rend, 0.95)], gpu: gpu.length ? [pct(gpu, 0.5), pct(gpu, 0.95)] : null, calls: info.render.calls, tris: info.render.triangles });
  }
  report.programsInPlay = links.n - lAfter;
  report.gpuMem = { geometries: info.memory.geometries, textures: info.memory.textures, programs: info.programs.length };
  let bytes = 0, tris = 0, meshes = 0;
  group.traverse((o) => {
    if (!o.isMesh) return;
    meshes++;
    const g = o.geometry;
    for (const a of Object.values(g.attributes)) bytes += a.array.byteLength;
    if (g.index) bytes += g.index.array.byteLength;
    tris += (g.index ? g.index.count : g.attributes.position.count) / 3;
  });
  report.interior = { meshes, tris: Math.round(tris), geoMB: +(bytes / 1048576).toFixed(2), colliders: room.spots?.length ?? null };

  // Exit (the group leaves the scene, meshes kept) and a second entry: layout again for colliders (Room draws: false), no build.
  if (!q.has('shot')) {
    realm.remove(group);
    renderer.render(realm, camera);
    await raf();
    const t2 = performance.now(), l2 = links.n;
    veil.hidden = false;
    await raf();
    const again = new Room(entry, { materials: interiors.mats, group: 'realm2', draws: false });
    const s = performance.now();
    for (const it = again.laying(build, entry); !it.next().done; );
    const layoutMs = performance.now() - s;
    realm.add(group);
    renderer.render(realm, camera);
    gl.finish();
    veil.hidden = true;
    await raf();
    report.reentry = { ms: Math.round(performance.now() - t2), layoutMs: Math.round(layoutMs * 10) / 10, programs: links.n - l2 };
  } else {
    place(VANTAGES.find((v) => v[0] === q.get('shot')) || VANTAGES[0]);
    pool.forEach((L) => (L.intensity = 0));
    renderer.render(realm, camera);
  }
  report.upBakeMs = skins?.bakeMs ?? null;
  window.bench = report;
}

main().catch((e) => {
  window.bench = { error: String(e.stack || e) };
});
