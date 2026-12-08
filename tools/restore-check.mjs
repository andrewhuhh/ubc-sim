// Context restore check: a phone back from the background often gets its WebGL context back restored, with every program
// and buffer gone, and three.js would build them all at the next draw, seconds in one frame of play. main.js hands the
// warm-up to rewarmOnRestore (core/perf.js), which runs it again in slices and has the frame loop skip frames until it
// settles. Runs in Node on a context that draws nothing (tools/stubgl.mjs), no page and no map: a sky, the player's
// avatar, a peer's fade pair and the peer beam warmed as main.js warms them, the context lost and restored, then it fails
// unless the warm-up builds every program again outside the frames and the first frame back links none.
// node tools/restore-check.mjs
await import('./browserish.mjs');
const { stubGL } = await import('./stubgl.mjs');
const THREE = await import('three');
const S = (p) => import('../src/' + p);
const { Avatar } = await S('player/avatar.js');
const { RemotePlayers } = await S('net/players.js');
const { Sky } = await S('render/sky.js');
const { warmUp, rewarmOnRestore } = await S('core/perf.js');

const { gl, canvas } = stubGL();
const on = {};
canvas.addEventListener = (type, fn) => (on[type] ||= []).push(fn);
const fire = (type) => { for (const fn of on[type] || []) fn({ preventDefault() {} }); };
let links = 0;
const link = gl.linkProgram;
gl.linkProgram = function (...a) {
  links++;
  return link.apply(gl, a);
};
const renderer = new THREE.WebGLRenderer({ canvas, context: gl, logarithmicDepthBuffer: true });
renderer.shadowMap.enabled = true;
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(60, 16 / 9, 0.1, 7000);
camera.position.set(0, 2, 5);
camera.lookAt(0, 1, 0);
new Sky(scene);
const avatar = new Avatar({}), players = new RemotePlayers(scene, { on() {}, peers: new Map() }, document.body);
scene.add(avatar.root);
const warm = () => warmUp(renderer, scene, camera, { shadows: true, materials: players.materials, pairs: () => players.fadePairs(avatar) });
const restoring = rewarmOnRestore(canvas, warm);
await warm();
renderer.render(scene, camera);
const built = renderer.info.programs.length;

const log = console.log;
console.log = () => {};
fire('webglcontextlost');
fire('webglcontextrestored');
console.log = log;
const fails = [];
if (!restoring()) fails.push('the frame loop is not held after the restore');
const t0 = Date.now(), l0 = links;
while (restoring() && Date.now() - t0 < 60000) await new Promise((r) => setTimeout(r, 5));
if (restoring()) fails.push('the warm-up after the restore did not settle in 60 s');
const rebuilt = links - l0;
if (rebuilt < built) fails.push('the warm-up after the restore linked ' + rebuilt + ' of the ' + built + ' programs');
const l1 = links;
renderer.render(scene, camera);
if (links > l1) fails.push('the first frame back linked ' + (links - l1) + ' programs');
if (fails.length) {
  console.log('restore check failed:\n  ' + fails.join('\n  '));
  process.exit(1);
}
console.log('restore ok: ' + built + ' programs built again outside the frames, none in the first frame back');
