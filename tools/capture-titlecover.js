// Where the title shot shows near cover (titlecover=<clock|chan|fountain>@<shot|first|far>): the shot at the start of its
// sweep (render/introcam.js) over flat ground painted by a real NearCover (world/nearcover.js, 0.75 px/m as the ground
// cover) round `shot` (its landmark, as main.js centred it before AGA-562), `first` (the first spawn by the Martha Piper
// Fountain) or `far` (a returning player saved at 1100, 1400), and outside its window by the whole-map cover's quarter
// resolution, as the ground shader picks them (world.js coverMaterial). The ground is a stand-in pattern (a 4 m
// checker, paths every 32 m, tile edges in red), so what reads is resolution, not the campus. Speckles mark the
// grass ring round the landmark (grass.js: 45 m) where the grass mask is in the window; outside it no grass grows.
// Stats: the window, and whether IntroCam.ready lets the live view replace the still (the landmark within REACH of it).
import * as THREE from 'three';
import '../src/render/instancecolor.js';

const SPAWNS = { first: [-603, -475], far: [1100, 1400] }, COVER = 0.75, FAR = COVER / 4, GRASS_R = 45, FAR_SPAN = 4096;

function pattern(g, tx, tz, scale, [x0, z0, x1, z1]) {
  const cell = 4;
  for (let x = Math.floor(x0 / cell) * cell; x < x1; x += cell) {
    for (let z = Math.floor(z0 / cell) * cell; z < z1; z += cell) {
      g.fillStyle = (x / cell + z / cell) & 1 ? '#6f9150' : '#56763c';
      g.fillRect(tx(x), tz(z), cell * scale + 0.5, cell * scale + 0.5);
    }
  }
  g.fillStyle = '#b9b2a0';
  for (let x = Math.floor(x0 / 32) * 32; x < x1; x += 32) g.fillRect(tx(x - 0.75), tz(z0), 1.5 * scale, (z1 - z0) * scale);
  for (let z = Math.floor(z0 / 32) * 32; z < z1; z += 32) g.fillRect(tx(x0), tz(z - 0.75), (x1 - x0) * scale, 1.5 * scale);
  g.fillStyle = '#c0392b';
  for (let x = Math.floor(x0 / 512) * 512; x < x1; x += 512) g.fillRect(tx(x - 1), tz(z0), 2 * scale, (z1 - z0) * scale);
  for (let z = Math.floor(z0 / 512) * 512; z < z1; z += 512) g.fillRect(tx(x0), tz(z - 1), (x1 - x0) * scale, 2 * scale);
}

export async function titleCoverShot(spec, size, stage) {
  const [shotId, at = 'shot'] = spec.split('@');
  document.documentElement.dataset.shot = shotId;
  const [{ IntroCam, SHOTS, REACH }, { NearCover }, { TILE }] = await Promise.all([import('../src/render/introcam.js'), import('../src/world/nearcover.js'), import('../src/world/tiledata.js')]);
  if (!SHOTS[shotId] || !(at === 'shot' || SPAWNS[at])) throw new Error('titlecover=<' + Object.keys(SHOTS).join('|') + '>@<shot|first|far>');
  const w = size, ht = Math.round((size * 9) / 16);
  const out = Object.assign(document.createElement('canvas'), { width: w, height: ht, className: 'shot wide' });
  stage.append(out);
  const renderer = new THREE.WebGLRenderer({ canvas: out, antialias: true, preserveDrawingBuffer: true });
  renderer.setSize(w, ht, false);
  const intro = new IntroCam({ reveal() {} });
  const [lx, , lz] = SHOTS[shotId].at, focus = new THREE.Vector3(...(at === 'shot' ? [lx, 0, lz] : [SPAWNS[at][0], 0, SPAWNS[at][1]]));

  const near = new NearCover(COVER, { anisotropy: 4 }, renderer);
  near.draw = (i, j) => [(g, tx, tz, s) => pattern(g, tx, tz, s, [i * TILE, j * TILE, (i + 1) * TILE, (j + 1) * TILE])];
  near.update(focus);
  const fx0 = lx - FAR_SPAN / 2, fz0 = lz - FAR_SPAN / 2, fpx = Math.round(FAR_SPAN * FAR);
  const farCv = Object.assign(document.createElement('canvas'), { width: fpx, height: fpx });
  pattern(farCv.getContext('2d'), (x) => (x - fx0) * FAR, (z) => (z - fz0) * FAR, FAR, [fx0, fz0, fx0 + FAR_SPAN, fz0 + FAR_SPAN]);
  const farMap = Object.assign(new THREE.CanvasTexture(farCv), { flipY: false });

  const mat = new THREE.ShaderMaterial({
    uniforms: { ...near.uniforms, uFar: { value: farMap }, uFarBox: { value: new THREE.Vector3(fx0, fz0, 1 / FAR_SPAN) }, uGrass: { value: new THREE.Vector3(lx, lz, GRASS_R) } },
    vertexShader: 'varying vec2 vXZ; void main() { vec4 p = modelMatrix * vec4(position, 1.0); vXZ = p.xz; gl_Position = projectionMatrix * viewMatrix * p; }',
    fragmentShader: [
      'uniform sampler2D uNearMap; uniform vec4 uNearWin; uniform float uNearScale; uniform sampler2D uFar; uniform vec3 uFarBox; uniform vec3 uGrass; varying vec2 vXZ;',
      'void main() {',
      '  vec2 inWin = step( uNearWin.xy, vXZ ) * step( vXZ, uNearWin.zw ); float win = inWin.x * inWin.y;',
      '  vec3 c = mix( texture2D( uFar, ( vXZ - uFarBox.xy ) * uFarBox.z ).rgb, texture2D( uNearMap, vXZ * uNearScale ).rgb, win );',
      '  vec2 cell = fract( vXZ * 1.7 ) - 0.5; float tuft = step( length( cell ), 0.18 ) * step( length( vXZ - uGrass.xy ), uGrass.z ) * win;',
      '  gl_FragColor = vec4( mix( c, vec3( 0.55, 0.85, 0.3 ), tuft ), 1.0 );',
      '}',
    ].join('\n'),
  });
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#9fb4d6');
  scene.add(new THREE.Mesh(new THREE.PlaneGeometry(FAR_SPAN, FAR_SPAN).rotateX(-Math.PI / 2).translate(lx, 0, lz), mat));
  scene.add(new THREE.Mesh(new THREE.CylinderGeometry(2, 2, 30, 12).translate(lx, 15, lz), new THREE.MeshBasicMaterial({ color: '#f4d03f' })));
  const cam = new THREE.PerspectiveCamera(SHOTS[shotId].fov, w / ht, 0.5, 5000);
  intro.update(0, 0, cam, true);
  renderer.render(scene, cam);
  const win = near.uniforms.uNearWin.value;
  return { shot: shotId, near: at, centre: [focus.x, focus.z], window: [win.x, win.y, win.z, win.w], landmark: [lx, lz], liveTitle: near.holds(lx, lz, REACH) };
}
