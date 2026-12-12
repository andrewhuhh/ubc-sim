// Unlock check (docs/STREAMING.md, After unlock): once play unlocks the world streams without
// fetching, decoding or compiling anything, no world update takes more than LIMIT_MS of the main thread in a frame, and
// a frame's GPU uploads stay under UPLOAD_MAX. Runs in Node (tools/browserish.mjs), no page and no full-map load: the
// real boot chain and buildWorld, the interiors, three.js's WebGLRenderer on a context that draws nothing
// (tools/stubgl.mjs), the first window settled and warmed as main.js does (warmUp, warmLate), then a scripted walk
// at driving speed (two teleports, a stop at the Ladner Clock Tower and one at the Nest's south door and back, a peer alongside,
// a parcel's piece, a photo card, a courier's bag and sender shown in front of the camera and one of every breakable prop knocked over at the first stop, then the parked cars near it and an owned car ghosted for a clear course and back) with each frame's world update, interiors update
// and render. After unlock it fails on fetch, Cache Storage, Worker, WebAssembly compiles, DecompressionStream,
// createImageBitmap, gl.compileShader or gl.linkProgram; on a frame whose world.update or interiors.update does more
// than LIMIT_MS of work on the CPU, garbage collection aside; or on a frame that uploads more than UPLOAD_MAX bytes of
// buffers and textures. With hub realms on, a walk with the welcome's hubs cap keeps the Nest shut in place and compiles
// its faux glass (activities/hubs/) in the boot warm (Hubs.prime before warmLate); one without it compiles no faux
// program and opens the Nest in place, so it stands at the south door until the Nest is pending or open (NEST_WAIT
// frames at most). Who gets the cap is read from the server (server/hubzone.js hubsFor, for a role-less player with
// HUBS on), so the walks follow the access rule: while it is staff only, the player walk is hubs off and the staff walk
// hubs on; once players have it, both are hubs on and a nocap walk (the kill switch: HUBS off) is the hubs-off one.
// GC aside means every collection the GC observer reports and the incremental-marking steps V8 runs on the main thread
// between them, which it doesn't: while a marking cycle runs, V8 charges a share of it (up to 12 ms a step) to whatever
// allocates, so a build step that costs 0.2 ms otherwise can read as 6. Both are read from V8's own trace events (every
// outermost `V8.GC*` phase on the main thread, category disabled-by-default-v8.gc) written to a file in the run's temp
// folder, with the main thread's CPU time inside each (`tdur`): the CPU clock is less that, so a GC phase the runner was
// descheduled in doesn't take its wall time off a frame's work (AGA-515: a probe read -0.5 ms).
// Probes close each run, read the same way as the walk's frames, each in PROBE_TRIES tries of PROBES frames and passed
// when one try is: PROBES frames whose interiors.update first loops until the thread's CPU clock has moved PROBE_MS, so
// a runner that takes the CPU away stretches it without shrinking it, must count over HARD_MS in VOTES of them (the
// accounting hides no real work); PROBES that run the loop after interiors.update returns, inside its clock reads, must
// count over LIMIT_MS in fewer than VOTES (it charges the update nothing else).
// The player's walk ends with a fresh-tile sweep, since a walk reaches only some tiles: hops (teleport RUN_IN m short,
// drive in, stand until idle) until every streamed ground and paint tile (world/tilestream.js) has been made after unlock
// and near cover (world/nearcover.js) has painted and uploaded every ground tile after unlock; tiles left over fail.
// Then a real-step probe, tried the same way: PROBES frames whose world.update first drapes the biggest ground tile whole
// (the first-visit drape, world/groundtiles.js GROUND_TILES) must count over HARD_MS in VOTES of them.
// Work on the CPU is read from the main thread's own CPU clock (`cpuClock`, Linux), so time the thread spends off the
// CPU (another process or thread running, a wait) never fails a frame: such frames are listed as off the CPU, not
// failed. It is capped at the update's wall time less GC: the clock's reads also bracket its own naps, and CPU time
// charged there (a host core stalled, an interrupt) read as up to 6 ms of an update that took 0.9 (AGA-515). Without a
// CPU clock it is wall time less GC, or the profiler samples' under the profiler.
// Each slow frame is listed with what else happened inside it: garbage collection, the main thread losing the CPU to
// another thread or process (nonvoluntary context switches), the thread waiting (voluntary ones) and major page faults.
// When only frame times fail, the tier is repeated and attributed: a second pass under V8's sampling profiler names the
// function each slow frame ran in and, unless that already settles it, a third plain pass follows. A slow frame's site
// (that frame and NEAR either side on the deterministic route) fails when its work on the CPU is over LIMIT_MS in at
// least two of the passes (VOTES), or over HARD_MS in any one, so one run's unlucky reading doesn't fail it and work
// that is over in most runs does. Every pass is printed, and each site with its work in every pass. A site over
// LIMIT_MS in any pass that doesn't fail is a warning, written to the job summary in CI too: it goes on the watch list
// (docs/STREAMING.md, After unlock, and AGA-429) as work to do (docs/ARCHITECTURE.md, Review boundaries).
// node tools/unlock-check.mjs [--report] [--tier low] [--as player|staff|nocap]   every tier in TIERS, each walked every way;
// --report lists the worst frames (CI runs one job per tier and way, .github/workflows/ci.yml); --ways prints 1 when
// there is a walk to take (CI skips a nocap job while players have no hubs cap) and 0 when there isn't
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const TIERS = ['low', 'lean', 'medium', 'high'], LIMIT_MS = 4, UPLOAD_MAX = 1 << 20, TIMING = 2, SAMPLE_US = 250, GAP = 2, PASSES = 3, VOTES = 2, NEAR = 30, HARD_MS = 6, PROBES = 3, PROBE_TRIES = 3, PROBE_MS = 8;
const HOPS = 80, RUN_IN = 120, SETTLE = 900, NEST_WAIT = 600;
// Spawn starts: the title shot the load runs under, where each player spawns (null: the first spawn, world/places.js),
// the title's frames after unlock and the seconds of play after them that must paint and upload no near cover.
const TITLE_SHOT = 'clock', SPAWNS = { first: null, far: [1100, 1400] }, TITLE_FRAMES = 60, SPAWN_S = 10;
const args = process.argv.slice(2), REPORT = args.includes('--report');
const TIER = process.env.UNLOCK_TIER;
if (!TIER) {
  const only = args.includes('--tier') ? [args[args.indexOf('--tier') + 1]] : TIERS;
  // With hub realms on, each tier is walked as a player and as staff (the Nest shut in place, its doors' stand-ins
  // shown); while the hubs cap is staff only the player's walk has none and the Nest opens in place as before, and once
  // players have it a nocap walk (hubs off) is added for that.
  const { HUB_REALMS } = await import('../src/core/flags.js'), { hubsFor } = await import('../server/hubzone.js');
  const as = args.includes('--as') ? args[args.indexOf('--as') + 1] : null, open = hubsFor({ HUBS: '1' }, null);
  const ways = (HUB_REALMS ? ['', 'staff', ...(open ? ['nocap'] : [])] : ['']).filter((w) => !as || (w || 'player') === as);
  if (args.includes('--ways')) {
    console.log(ways.length ? 1 : 0);
    process.exit(0);
  }
  if (!ways.length) console.log('unlock: no ' + as + ' walk (' + (HUB_REALMS ? 'players have no hubs cap, so the player walk is the hubs-off one: server/hubzone.js hubsFor' : 'hub realms are off') + ')');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'unlock-'));
  let failed = 0;
  const run = (tier, pass) => {
    const [t, way = ''] = tier.split(' '), out = path.join(dir, t + (way && '-' + way) + '-' + pass + '.json');
    let code = 0;
    try {
      execFileSync(process.execPath, ['--trace-event-file-pattern=' + path.join(dir, t + (way && '-' + way) + '-' + pass + '-${pid}.trace'), fileURLToPath(import.meta.url), ...args], { stdio: 'inherit', env: { ...process.env, UNLOCK_TIER: t, UNLOCK_HUBS: way, UNLOCK_OUT: out, UNLOCK_PROFILE: pass === 2 ? '1' : '' } });
    } catch (e) {
      code = e.status || 1;
    }
    return { code, ...(fs.existsSync(out) ? JSON.parse(fs.readFileSync(out, 'utf8')) : { slow: [] }) };
  };
  // A slow frame's site: its frame and NEAR either side (half a second of the walk, as stepped work lands a few frames
  // earlier or later from run to run). Its work in a pass is the most any frame of it had there.
  const at = (p, what, i) => Math.max(0, ...(p.cpu?.[what] || []).slice(Math.max(0, i - NEAR), i + NEAR + 1));
  const sites = (passes) => {
    const all = [];
    for (const p of passes) for (const f of p.slow) if (f.work > LIMIT_MS && !all.some((o) => o.what === f.what && Math.abs(o.i - f.i) <= NEAR)) all.push(f);
    return all.sort((a, b) => a.i - b.i).map((f) => {
      const work = passes.map((p) => at(p, f.what, f.i)), top = passes.map((p) => p.slow.find((o) => o.what === f.what && Math.abs(o.i - f.i) <= NEAR && o.top)?.top).find(Boolean);
      const votes = work.filter((w) => w > LIMIT_MS).length;
      return { ...f, work, top, votes, fails: votes >= VOTES || work.some((w) => w > HARD_MS) };
    });
  };
  for (const tier of only.flatMap((t) => ways.map((w) => (w ? t + ' ' + w : t)))) {
    const passes = [run(tier, 1)];
    let code = passes[0].code;
    if (code === TIMING) {
      console.log('unlock ' + tier + ': pass 1 failed on frame work only; repeating it, the next pass under the sampling profiler');
      do passes.push(run(tier, passes.length + 1));
      while (passes.length < PASSES && !passes.some((p) => p.code === 1) && !sites(passes).some((x) => x.fails));
      const found = sites(passes), failing = found.filter((x) => x.fails);
      for (const x of found) {
        const line = tier + ' ' + x.what + ' frame ' + x.n + ' at ' + x.spot + ': work on the CPU ' + x.work.map((w) => w.toFixed(1)).join(' / ') + ' ms in passes ' + x.work.map((_, k) => k + 1).join(' / ') + (x.top ? ' (mostly in ' + x.top + ')' : '') + '; over ' + LIMIT_MS + ' ms in ' + x.votes + ' of ' + x.work.length;
        console.log(x.fails ? '  failed: ' + line + (x.votes < VOTES ? ', over ' + HARD_MS + ' ms in one' : '') : 'unlock warning: ' + line + ', not failed; on the watch list (docs/STREAMING.md, AGA-429) as work to do');
        if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, '- unlock-check ' + (x.fails ? '**failed**' : 'warning') + ': ' + line + '\n');
      }
      code = passes.some((p) => p.code === 1) || failing.length ? 1 : 0;
      console.log('unlock ' + tier + ': ' + (code ? 'failed' : 'passed') + ' after ' + passes.length + ' passes (' + (failing.length ? failing.length + ' site(s) over ' + LIMIT_MS + ' ms in ' + VOTES + ' passes or over ' + HARD_MS + ' ms in one' : 'no site over ' + LIMIT_MS + ' ms in ' + VOTES + ' passes or over ' + HARD_MS + ' ms in one') + ')');
    }
    if (code) failed++;
  }
  // The spawn starts, with the player's walk: a load as main.js runs it (the title shot's focus for the world, near cover
  // round the spawn, settled before unlock), then the title and SPAWN_S of play at the spawn, for a new player and a
  // returning one saved far from the title shot. Each must paint and upload no near cover; its planted repaint must.
  for (const t of ways.includes('') ? only : []) {
    for (const at of Object.keys(SPAWNS).flatMap((k) => [k, k + ' live'])) {
      try {
        execFileSync(process.execPath, [fileURLToPath(import.meta.url), ...args], { stdio: 'inherit', env: { ...process.env, UNLOCK_TIER: t, UNLOCK_SPAWN: at } });
      } catch {
        failed++;
      }
    }
  }
  fs.rmSync(dir, { recursive: true, force: true });
  process.exit(failed ? 1 : 0);
}

await import('./browserish.mjs');
const { stubGL } = await import('./stubgl.mjs');
const { PerformanceObserver } = await import('node:perf_hooks');
// The lean walk also frees the static canvases behind its textures, as the iOS boot profile does (core/perf.js
// FREE_CANVASES), and fails if one is drawn to afterwards: its texture should be marked liveCanvas (render/canvasart.js).
location.search = TIER === 'lean' ? '?quality=low&lean=1&freecanvas=1' : '?quality=' + TIER;

const unlocked = { on: false, events: new Map() };
const where = () => (new Error().stack.split('\n').slice(3).find((l) => l.includes('/src/')) || '').trim().replace(/.*\/src\//, 'src/').replace(/\)$/, '');
const trap = (what) => {
  if (!unlocked.on) return;
  const k = what + ' at ' + where();
  unlocked.events.set(k, (unlocked.events.get(k) || 0) + 1);
};
const wrapFn = (obj, key, what = key) => {
  const f = obj[key];
  if (typeof f !== 'function') return;
  obj[key] = function (...a) {
    trap(what);
    return f.apply(this, a);
  };
};
const wrapClass = (key) => {
  const C = globalThis[key];
  globalThis[key] = C
    ? class extends C {
      constructor(...a) {
        trap(key);
        super(...a);
      }
    }
    : class {
      constructor() {
        trap(key);
        throw new Error(key + ' is not available');
      }
    };
};
wrapFn(globalThis, 'fetch');
for (const k of ['compile', 'instantiate', 'compileStreaming', 'instantiateStreaming']) wrapFn(WebAssembly, k, 'WebAssembly.' + k);
for (const k of ['Worker', 'SharedWorker', 'DecompressionStream']) wrapClass(k);
// Before unlock an image decodes (the boot chain's textures); after it, a decode is trapped and fails.
globalThis.createImageBitmap = async (blob) => {
  trap('createImageBitmap');
  if (unlocked.on) throw new Error('no createImageBitmap');
  const img = await (await import('@napi-rs/canvas')).loadImage(Buffer.from(await blob.arrayBuffer()));
  return { width: img.width, height: img.height, close() {} };
};
globalThis.caches = {
  open: async () => {
    trap('Cache Storage');
    return { match: async () => undefined, put: async () => {}, keys: async () => [], delete: async () => false };
  },
};

const THREE = await import('three');
const S = (p) => import('../src/' + p);
await S('render/instancecolor.js');
const { loadTerrain, heightAt } = await S('world/terrain.js');
const { plantRealTrees } = await S('world/vegetation.js');
const { prepareFarm } = await S('activities/farm/farm.js');
const { prepareArchery } = await S('activities/clubs/clubdata.js');
const { keepClear } = await S('world/clear.js');
const { stormKeep } = await S('activities/rec/stormrules.js');
const { nearLine, raceKeep } = await S('activities/races/racerules.js');
const { buildWorld } = await S('world/world.js');
const { district } = await S('core/district.js');
const { loadWorldData } = await S('world/tileload.js');
const { loadChunkIndex } = await S('world/chunks.js');
const { Physics } = await S('world/physics.js');
const { Interiors } = await S('interiors/interiors.js');
const { drawnColliders } = await S('world/drawn.js');
const { useStorefronts } = await S('interiors/types/shops.js');
const { warmUp, warmLate } = await S('core/perf.js');
const { Avatar } = await S('player/avatar.js');
const { RemotePlayers } = await S('net/players.js');
const { HELD_BALL } = await S('activities/ballfight/fightlook.js');
const { pieceModel, displayMaterial } = await S('player/garments.js');
const { fitPiece } = await S('ui/parcels/pieceshot.js');
const { PIECE } = await S('player/cosmeticdata.js');
const { heldModel, cardWarmMaterials } = await S('activities/carry/carrymodels.js');
const { Beam } = await S('player/flashlight.js');
const { paintSettled } = await S('world/painttiles.js');
const { QUALITY } = await S('core/quality.js');
const { Props, breakables } = await S('world/props.js');
const { CourierFolk } = await S('activities/courier/courierfolk.js');
const { bagMaterial, bagGeometry } = await S('activities/courier/courierbag.js');

const { gl, canvas, bytes } = stubGL();
for (const k of ['compileShader', 'linkProgram']) wrapFn(gl, k, 'gl.' + k);
const renderer = new THREE.WebGLRenderer({ canvas, context: gl });
renderer.shadowMap.enabled = !!QUALITY.shadows;
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(60, 16 / 9, 0.1, 7000);
const sun = new THREE.DirectionalLight();
sun.castShadow = !!QUALITY.shadows;
scene.add(sun, sun.target, new THREE.HemisphereLight());

const t0 = performance.now();
const [[data, lots]] = await Promise.all([loadWorldData(district), loadTerrain(district.terrain), loadChunkIndex(district)]);
data.lots = lots;
plantRealTrees(data, nearLine);
prepareArchery(data);
prepareFarm(data);
keepClear([...stormKeep(), ...raceKeep()]);
const world = await buildWorld(data, renderer);
scene.add(world.group);
const physics = new Physics(data);
for (const run = drawnColliders(world.drawn, physics); !run.next().done;);
useStorefronts(world.storefronts);
const interiors = new Interiors(data, world, physics, scene);
// With hub realms on (core/flags.js HUB_REALMS, main.js) and the welcome's hubs cap (server/hubzone.js hubsFor), a hub
// building stays shut in place and its doors show the stand-ins; a welcome without the cap opens it in place as before.
// The player walk (UNLOCK_HUBS '') has the cap when hubsFor gives it to a role-less player, the staff walk always, the
// nocap walk never. Only the player walk sweeps the fresh tiles.
const { HUB_REALMS } = await S('core/flags.js'), { hubsFor } = await import('../server/hubzone.js'), WAY = process.env.UNLOCK_HUBS || '';
const CAP = HUB_REALMS && (WAY === 'staff' || (WAY === '' && hubsFor({ HUBS: '1' }, null))), SWEEP = WAY === '';
const { HUBS } = await S('interiors/hubdata.js'), NEST = HUBS.nest.id, SOUTH = HUBS.nest.doors[0];
const hubFronts = CAP ? await (async () => {
  const [{ hubOn }, { frontMaterials, hubFronts: fronts }] = await Promise.all([S('interiors/hubdata.js'), S('activities/hubs/hubfront.js')]);
  interiors.shut = (id) => !!hubOn(id);
  const mats = frontMaterials();
  scene.add(fronts(mats));
  return Object.values(mats);
})() : [];
await interiors.loadTextures(renderer);
// After unlock a peer joins beside the player at night with its light on and a fight ball in hand, and fades out and back in at
// the stop (net/players.js): the warm-up must cover its avatar, beam, fade and ball, as main.js warms them.
const avatar = new Avatar({}), peers = new Map(), players = new RemotePlayers(scene, { on() {}, peers }, document.body);
scene.add(avatar.root);
// At the first stop every breakable kind and every model key several props share is knocked over in view (world/props.js): a fallen prop must
// draw on programs and buffers the warm-up made (Props.prime), never compile on the first hit.
const props = new Props({ scene, camera, sound: null });

// Time inside the streaming entry points that can be reached from here, listed with a slow frame.
const lap = {};
const timed = (obj, key, name) => {
  const f = obj[key];
  lap[name] = 0;
  obj[key] = function (...a) {
    const t = performance.now();
    try {
      return f.apply(this, a);
    } finally {
      lap[name] += performance.now() - t;
    }
  };
};
// --report: which code set needsUpdate on the attributes and textures a frame uploads (the first caller in src/).
const touched = new Set();
if (REPORT) {
  for (const C of [THREE.BufferAttribute.prototype, THREE.InterleavedBuffer.prototype, THREE.Texture.prototype]) {
    const d = Object.getOwnPropertyDescriptor(C, 'needsUpdate');
    Object.defineProperty(C, 'needsUpdate', {
      set(v) {
        if (unlocked.on) {
          this.who ??= where();
          touched.add(this.who);
        }
        d.set.call(this, v);
      },
      configurable: true,
    });
  }
  const setAttribute = THREE.BufferGeometry.prototype.setAttribute;
  THREE.BufferGeometry.prototype.setAttribute = function (name, a) {
    a.made ??= where();
    return setAttribute.call(this, name, a);
  };
  THREE.BufferAttribute.prototype.onUploadCallback = function () {
    if (unlocked.on) touched.add('new ' + (this.made || '?'));
  };
}
timed((await S('world/tiles.js')).TileLayer.prototype, 'update', 'ground tiles');
timed((await S('world/nearcover.js')).NearCover.prototype, 'update', 'near cover');
timed(world.buildings, 'update', 'near buildings');
// The fresh-tile sweep's record: every streamed ground and paint tile (each stream shows all of its tiles every
// update), the ones made after unlock, and the ground tiles near cover painted and uploaded after unlock.
const { TileStream } = await S('world/tilestream.js'), { GROUND_TILES } = await S('world/groundtiles.js'), { TILE } = await S('world/tiledata.js');
const streamed = new Map(), queuedAfter = new Set(), madeAfter = new Set(), coveredAfter = new Set();
let cover = null;
// The spawn starts' record (UNLOCK_SPAWN): each NearCover (0.75 px/m the ground cover, 0.5 the grass mask) and the paint
// calls, tiles painted, strips uploaded and their bytes after unlock.
const covers = new Map(), coverWork = () => [...covers.values()].map((w) => ({ ...w, tiles: [...w.tiles] }));
const zeroWork = () => {
  for (const w of covers.values()) Object.assign(w, { paints: 0, tiles: new Set(), strips: 0, bytes: 0 });
};
{
  const { show, want } = TileStream.prototype;
  TileStream.prototype.show = function (e, on) {
    if (!streamed.has(e)) streamed.set(e, this.name);
    return show.call(this, e, on);
  };
  TileStream.prototype.want = function (e) {
    if (unlocked.on && !e.state) queuedAfter.add(e);
    return want.call(this, e);
  };
}
{
  const { NearCover } = await S('world/nearcover.js'), up = NearCover.prototype.upload, nu = NearCover.prototype.update, pa = NearCover.prototype.paint;
  NearCover.prototype.upload = function () {
    const [, , , key, last] = this.strips[0], h = this.strips[0][2];
    if (unlocked.on && last) coveredAfter.add(key);
    if (unlocked.on) Object.assign(covers.get(this), { strips: covers.get(this).strips + 1, bytes: covers.get(this).bytes + h * this.px * 4 });
    return up.call(this);
  };
  NearCover.prototype.paint = function (end) {
    if (unlocked.on && (this.tile || this.todo.length)) {
      const w = covers.get(this);
      w.paints++;
      for (const [i, j] of [...(this.tile ? [[this.tile.i, this.tile.j]] : []), ...this.todo]) w.tiles.add(i + '_' + j);
    }
    return pa.call(this, end);
  };
  NearCover.prototype.update = function (...a) {
    cover = this;
    if (!covers.has(this)) covers.set(this, { cover: this.scale + ' px/m', paints: 0, tiles: new Set(), strips: 0, bytes: 0 });
    return nu.apply(this, a);
  };
}
for (const k of ['refresh', 'pump', 'openEntry']) timed(interiors, k, 'interiors.' + k);

// Points to drive through; null teleports to the next point; 'stop' stands still for STOP_S.
const ROUTE = [[0, 0], [700, -300], [300, -1200], null, [-900, -1500], [-668.8, -778.4], 'stop', [-366.5, -688.8], 'stop', [-668.8, -778.4], [-200, 400], null, [1100, 1400], [600, 900]];
const SPEED = 24, STOP_S = 4;
const focus = new THREE.Vector3();
// Where near cover centres when it isn't on focus: the spawn while a spawn start's title runs (main.js, IntroCam.near).
let near = null;
let yaw = 0, n = 0;
const place = (x, z) => {
  focus.set(x, heightAt(x, z), z);
  yaw += 0.05;
  camera.position.set(x, focus.y + 1.7, z);
  camera.lookAt(x + Math.sin(yaw), focus.y + 1.6, z + Math.cos(yaw));
  sun.position.set(x + 100, focus.y + 200, z + 50);
  sun.target.position.copy(focus);
};
const sent = () => {
  let s = 0;
  for (const v of bytes.values()) s += v;
  return s;
};
// What the main thread went through apart from running: [voluntary context switches (it waited), nonvoluntary ones
// (another thread or process took the CPU), major page faults]. Linux only; elsewhere a slow frame lists GC alone.
const status = (() => {
  try {
    return fs.openSync('/proc/thread-self/status', 'r');
  } catch {
    return null;
  }
})();
const statusBuf = Buffer.alloc(4096);
const sched = () => {
  if (status === null) return [0, 0, 0];
  const text = statusBuf.toString('latin1', 0, fs.readSync(status, statusBuf, 0, statusBuf.length, 0));
  return [+/^voluntary_ctxt_switches:\s+(\d+)/m.exec(text)[1], +/^nonvoluntary_ctxt_switches:\s+(\d+)/m.exec(text)[1], process.resourceUsage().majorPageFault];
};
const since = (a, b) => b.map((v, k) => v - a[k]);
// The main thread's CPU clock, in ms (Linux; elsewhere NaN). /proc/thread-self/schedstat's run
// time is brought up to date when the thread is switched out, not while it runs, so each read first sleeps the thread
// for NAP_MS (Atomics.wait) until its count of times run (the file's third field) shows it was switched out and back;
// read so, it matches CLOCK_THREAD_CPUTIME_ID to within about 0.1 ms. `napAt` is when it went to sleep, so the GC
// between two reads can be taken off. Reads happen outside the timed updates and before their context switches are
// counted.
const PROFILE = !!process.env.UNLOCK_PROFILE, NAP_MS = 0.05;
const clockFd = (() => {
  try {
    return fs.openSync('/proc/thread-self/schedstat', 'r');
  } catch {
    return null;
  }
})();
const nap = new Int32Array(new SharedArrayBuffer(4));
const stat = [0, 0, 0];
const schedstat = () => {
  const len = fs.readSync(clockFd, statusBuf, 0, statusBuf.length, 0);
  for (let i = 0, k = 0, v = 0; i <= len && k < 3; i++) {
    const c = i < len ? statusBuf[i] : 32;
    if (c >= 48 && c <= 57) v = v * 10 + c - 48;
    else {
      stat[k++] = v;
      v = 0;
    }
  }
  return stat;
};
let napAt = NaN;
const cpuClock = () => {
  if (clockFd === null) return NaN;
  const runs = schedstat()[2];
  for (;;) {
    napAt = performance.now();
    Atomics.wait(nap, 0, 0, NAP_MS);
    if (schedstat()[2] !== runs) return stat[0] / 1e6;
  }
};
const compiledBy = new Map();
const frame = (outside) => {
  for (const k in lap) lap[k] = 0;
  touched.clear();
  const c0 = cpuClock(), a0 = napAt, s0 = sched(), w0 = performance.now();
  world.update(1 / 60, w0 / 1000, 12, focus, 'clear', 'clear', near || focus);
  const w1 = performance.now(), s1 = sched(), c1 = cpuClock(), a1 = napAt, s2 = sched(), i0 = performance.now();
  interiors.update(1 / 60, focus, 0);
  const w2 = performance.now();
  outside?.();
  const s3 = sched(), c2 = cpuClock(), a2 = napAt;
  if (peers.size) Object.assign(peers.get('peer').state, { x: focus.x + 2, y: focus.y, z: focus.z + 2 });
  players.update(1 / 60, camera, focus, false, null);
  players.avatarOf('peer')?.holdBall(HELD_BALL);
  const b0 = sent(), p0 = renderer.info.programs.length;
  renderer.render(scene, camera);
  if (unlocked.on && renderer.info.programs.length > p0) {
    const fresh = new Set(renderer.info.programs.slice(p0));
    scene.traverse((o) => {
      for (const m of [o.material, o.customDepthMaterial, o.customDistanceMaterial].flat().filter(Boolean)) {
        const pr = renderer.properties.get(m).programs;
        for (const p of pr?.values() || []) if (fresh.has(p)) compiledBy.set(p, (o.name || o.parent?.name || o.type) + ' (' + (m.name || m.type) + ') at frame ' + (n + 1));
      }
    });
  }
  return { n: ++n, at: [focus.x, focus.z], world: w1 - w0, worldAt: [w0, w1], worldSched: since(s0, s1), worldCpu: c1 - c0, worldCpuAt: [a0, a1], interiors: w2 - i0, interiorsAt: [i0, w2], interiorsSched: since(s2, s3), interiorsCpu: c2 - c1, interiorsCpuAt: [a1, a2], up: sent() - b0, laps: { ...lap }, who: REPORT ? [...touched] : null };
};

// A clear course (activities/races/clearcourse.js): after the knocks at the first stop, the parked cars nearest it and
// an owned car beside them are ghosted in view and back. The ghost batch shares the body batch's vertices and the owned car swaps to the ghost
// material, both warmed before unlock, so this must compile nothing and upload under UPLOAD_MAX.
const firstStop = ROUTE[ROUTE.indexOf('stop') - 1], fromEnd = (it) => Math.hypot(it.x - firstStop[0], it.z - firstStop[1]);
const ghostAt = world.vehicles.items.filter((it) => !it.T.spec.boat && !it.loan && it.T.kind !== 'scooter').sort((a, b) => fromEnd(a) - fromEnd(b))[0];
const ghosted = [], ghostSteps = [], ownCar = world.vehicles.spawn('coupe', 1, ghostAt.x + Math.cos(ghostAt.a) * 4, ghostAt.z - Math.sin(ghostAt.a) * 4, ghostAt.a, -1);
// A spawn start loads under the title shot with near cover on the spawn, as main.js does; UNLOCK_WIRING=old loads it as
// main.js did before AGA-562 (near cover on the title shot too, nothing settled), the fault the start must catch.
// A live title (\`first live\`) keeps near cover on the shot through the load and the title, and main.js hands it to the spawn
// at the cut to play (start(): world.near.settle); the hand-over's time is printed, and play after it must paint nothing.
const [SPAWN, LIVE] = (process.env.UNLOCK_SPAWN || '').split(' '), OLD_WIRING = process.env.UNLOCK_WIRING === 'old';
let spawnAt = null;
if (SPAWN) {
  const { SHOTS } = await S('render/introcam.js'), { placeIndex, addMapPlaces, FIRST_SPAWN } = await S('world/places.js');
  const places = placeIndex();
  addMapPlaces(places, data, world);
  const [x, z] = SPAWNS[SPAWN] || (([p]) => [p.x, p.z])(places.resolve(FIRST_SPAWN));
  spawnAt = new THREE.Vector3(x, heightAt(x, z), z);
  place(SHOTS[TITLE_SHOT].at[0], SHOTS[TITLE_SHOT].at[2]);
  if (!OLD_WIRING && !LIVE) near = spawnAt;
} else place(...ROUTE[0]);
let settled = false;
paintSettled().then(() => { settled = true; });
for (let i = 0; i < 3000 && !settled; i++) {
  frame();
  await new Promise((r) => setTimeout(r, 0));
}
for (let i = 0; i < 60; i++) frame();
// Courier's sender and recipient and the carried bag, built at boot as main.js builds them and warmed with them.
const courierBag = bagMaterial(), courierEye = { pos: new THREE.Vector3(), riding: false, driving: null, swimming: false };
const courierFolk = new CourierFolk({ scene, camera, player: courierEye, material: courierBag });
await warmUp(renderer, scene, camera, { shadows: !!QUALITY.shadows, materials: [...world.vehicles.materials, ...courierFolk.materials, courierBag, ...interiors.materials, ...hubFronts, ...players.materials, HELD_BALL, displayMaterial(), ...cardWarmMaterials()], pairs: () => players.fadePairs(avatar) });
// Staff with the welcome's cap in by the boot warm: Hubs.prime puts the Nest's faux glass in before warmLate, which
// compiles it behind the loading screen. A walk without the cap never has it in the scene and compiles no faux program.
if (CAP) {
  const [{ swapGlass, frontCuts }, { FAUX }] = await Promise.all([S('activities/hubs/hubfront.js'), S('render/fauxroom.js')]);
  FAUX.uFaux.value = 1;
  for (const { key, c } of frontCuts()) interiors.cut(key, c);
  swapGlass(world.nestGlass, true, interiors);
}
await warmLate(renderer, scene, camera, { shadows: !!QUALITY.shadows });
const bootMs = performance.now() - t0;
const warmed = new Set(renderer.info.programs);
const fauxBoot = renderer.info.programs.filter((p) => p.cacheKey.includes('-faux')).length;

if (SPAWN) {
  // main.js before loaded(): world.near.settle(the spawn), then the last draw behind the loading screen.
  if (!OLD_WIRING) world.near.settle(near || focus);
  renderer.render(scene, camera);
  unlocked.on = true;
  zeroWork();
  for (let i = 0; i < TITLE_FRAMES; i++) frame();
  near = null;
  place(spawnAt.x, spawnAt.z);
  let cut = '';
  if (LIVE && !OLD_WIRING) {
    const t0 = performance.now();
    world.near.settle(spawnAt);
    const ms = performance.now() - t0, w = coverWork();
    cut = '; hand-over at the cut ' + ms.toFixed(1) + ' ms (' + w.map((c) => c.cover + ' ' + c.tiles.length + ' tiles').join(', ') + ')';
    zeroWork();
  }
  for (let i = 0; i < SPAWN_S * 60; i++) frame();
  const start = coverWork();
  // The planted repaint: the spawn's tile dropped from each cover, as if it were never painted there.
  zeroWork();
  const si = Math.floor(spawnAt.x / TILE), sj = Math.floor(spawnAt.z / TILE), slot = (v) => ((v % 3) + 3) % 3;
  for (const c of covers.keys()) {
    c.slots[slot(si) * 3 + slot(sj)] = null;
    c.center = null;
  }
  for (let i = 0; i < 120; i++) frame();
  const planted = coverWork();
  const text = (list) => list.map((w) => w.cover + ' ' + w.paints + ' paint calls (' + (w.tiles.join(', ') || 'no tiles') + '), ' + w.strips + ' strips, ' + (w.bytes / 1024).toFixed(0) + ' KB').join('; ');
  const label = TIER + ' ' + SPAWN + ' spawn (' + spawnAt.x.toFixed(0) + ', ' + spawnAt.z.toFixed(0) + ', tile ' + si + '_' + sj + ') after a ' + (bootMs / 1000).toFixed(1) + ' s load under the ' + TITLE_SHOT + ' title shot' + (LIVE ? ', live' : '') + (OLD_WIRING ? ', old wiring' : '') + cut;
  const dirty = start.some((w) => w.paints || w.strips), caught = planted.length === 2 && planted.every((w) => w.paints && w.strips);
  console.log('unlock spawn ' + (dirty || !caught ? 'failed' : 'ok') + ': ' + label + '; the title (' + TITLE_FRAMES + ' frames) and ' + SPAWN_S + ' s of play: ' + text(start) + '; planted repaint: ' + text(planted));
  if (dirty) console.log('  near cover painted or uploaded in the first ' + SPAWN_S + ' s of play at the spawn: it must be filled there before unlock (main.js world.near.settle)');
  if (!caught) console.log('  negative test failed: a repaint planted at the spawn tile after unlock was not seen on both covers');
  process.exit(dirty || !caught ? 1 : 0);
}

// The probes' loop: plain work until the thread's CPU clock has moved PROBE_MS (its wall time without one), so a runner
// that takes the CPU away mid-loop stretches it without shrinking it.
let sink = 0;
const spin = () => {
  const c0 = cpuClock(), t0 = performance.now(), clock = Number.isFinite(c0);
  for (let x = 1; clock ? cpuClock() - c0 < PROBE_MS : performance.now() - t0 < PROBE_MS;) {
    for (let i = 0; i < 1e4; i++) x = (x * 1103515245 + 12345) % 2147483648;
    sink ^= x;
  }
};
const session = PROFILE ? new (await import('node:inspector/promises')).Session() : null;
if (session) {
  session.connect();
  await session.post('Profiler.enable');
  await session.post('Profiler.setSamplingInterval', { interval: SAMPLE_US });
  await session.post('Profiler.start');
}
const gc = [], traceFile = process.execArgv.find((a) => a.startsWith('--trace-event-file-pattern='))?.split('=')[1].replace('${pid}', process.pid);
const marking = traceFile ? (await import('node:trace_events')).createTracing({ categories: ['disabled-by-default-v8.gc'] }) : null;
marking?.enable();
new PerformanceObserver((list) => gc.push(...list.getEntries().map((e) => [e.startTime, e.startTime + e.duration]))).observe({ entryTypes: ['gc'] });
unlocked.on = true;
Beam.dark(1);
peers.set('peer', { id: 'peer', name: 'Peer', look: {}, state: { x: focus.x, y: focus.y, z: focus.z, heading: 0, mode: 'walk', speed: 3, act: 0, light: true } });
const frames = [];
// What Parcels and the item previews show in the world after unlock (AGA-525): a piece as the reveal shows it and a photo card.
const previews = [fitPiece(pieceModel(PIECE[Object.keys(PIECE)[0]])), heldModel({ k: 'photo', id: 'coho' }).object, new THREE.Mesh(bagGeometry(), courierBag)];
let nestOpen = false, nestHeld = 0;
const seenNest = (f) => ((nestOpen ||= interiors.pending?.e.id === NEST || [...interiors.open.values()].some((st) => st.e.id === NEST)), f);
for (let r = 1, from = ROUTE[0]; r < ROUTE.length; r++) {
  const to = ROUTE[r];
  if (to === 'stop') {
    const knocked = r === ROUTE.indexOf('stop') ? breakables() : [], hold = Math.max(STOP_S * 60, knocked.length * 2 + 30);
    if (knocked.length) console.log('unlock ' + TIER + ': knocks ' + knocked.length + ' breakables: ' + [...new Set(knocked.map((rec) => rec.kind + ':' + rec.model.replace(/:\d+$/, '')))].join(', '));
    const shown = previews.splice(0), courier = shown.length > 0;
    if (courier) {
      // A courier job's sender, waiting with the order 3 m ahead, as courierfolk.js stands them (AGA-557).
      courierFolk.set({ id: '1.near.0', from: 'bluechip', to: 'totem', state: 'taken' });
      const ahead = camera.getWorldDirection(new THREE.Vector3()).setY(0).normalize().multiplyScalar(3).add(camera.position);
      courierFolk.cast.place(courierFolk.sender, ahead.x, ahead.z);
      courierEye.pos.copy(camera.position);
    }
    for (const [k, o] of shown.entries()) {
      camera.getWorldDirection(o.position).multiplyScalar(1.6).add(camera.position);
      o.position.x += (k - 0.5) * 0.6;
      scene.add(o);
    }
    for (let i = 0; i < hold; i++) {
      players.veil = i < STOP_S * 30;
      // One knock a frame, as play has them, then one respawn a frame.
      const rec = knocked[i] ?? knocked[i - knocked.length - 30];
      if (i < knocked.length) {
        props.knock(rec, 1, 0, 12);
        rec.fall?.obj.traverse((o) => { o.frustumCulled = false; });
      } else if (rec) {
        rec.fall?.obj.traverse((o) => { o.frustumCulled = true; });
        props.restore(rec);
      }
      if (courier) courierFolk.update(1 / 60, false);
      frames.push(seenNest(frame()));
    }
    // Without the cap, the Nest opens in place: stand at its south door until it is pending or open, as whatever the pump
    // was still building when the walk came by can hold it off (wall-time budgets, so a slower machine takes longer).
    for (; !CAP && !nestOpen && nestHeld < NEST_WAIT && Math.hypot(from[0] - SOUTH.x, from[1] - SOUTH.z) < 10; nestHeld++) frames.push(seenNest(frame()));
    for (const o of shown) scene.remove(o);
    if (courier) {
      courierFolk.set(null);
      courierEye.pos.set(1e5, 0, 1e5);
      courierFolk.update(1 / 60, false);
    }
    if (knocked.length) {
      place(ghostAt.x + Math.sin(ghostAt.a) * 12, ghostAt.z + Math.cos(ghostAt.a) * 12);
      camera.lookAt(ghostAt.x, focus.y + 1, ghostAt.z);
      frames.push({ ...seenNest(frame()), jump: true });
      ghosted.push(ownCar, ...world.vehicles.items.filter((it) => it.on && Math.hypot(it.x - ghostAt.x, it.z - ghostAt.z) < 40).slice(0, 6));
      for (const on of [true, false]) {
        for (const it of ghosted) world.vehicles.ghost(it, on);
        for (let i = 0; i < 30; i++) {
          camera.lookAt(ghostAt.x, focus.y + 1, ghostAt.z);
          const f = seenNest(frame());
          frames.push(f);
          ghostSteps.push(f.up);
        }
      }
      place(...from);
      frames.push({ ...seenNest(frame()), jump: true });
    }
  } else if (to === null) {
    from = ROUTE[++r];
    place(...from);
    frames.push({ ...seenNest(frame()), jump: true });
  } else {
    const steps = Math.ceil(Math.hypot(to[0] - from[0], to[1] - from[1]) / (SPEED / 60));
    for (let i = 1; i <= steps; i++) {
      place(from[0] + ((to[0] - from[0]) * i) / steps, from[1] + ((to[1] - from[1]) * i) / steps);
      frames.push(seenNest(frame()));
    }
    from = to;
  }
}
for (let i = 0; i < 120; i++) frames.push(frame());
const batches = world.group.getObjectsByProperty('isBatchedMesh', true), ghostBatch = batches.find((b) => b.name === 'vehicle-ghosts'), bodyBatch = batches.find((b) => b.name === 'vehicles');
const vertexBytes = (g) => Object.values(g.attributes).reduce((t, a) => t + a.array.byteLength, 0) + (g.index?.array.byteLength ?? 0);
const ghostText = 'clear course: ghosted ' + ghosted.length + ' vehicles (1 owned) in view and back, worst upload ' + (Math.max(...ghostSteps) / 1024).toFixed(0) + ' KB; ghost batch ' + (ghostBatch.geometry === bodyBatch.geometry ? 'shares' : 'copies') + ' the body batch\'s ' + (vertexBytes(bodyBatch.geometry) / 1048576).toFixed(2) + ' MB of vertices (' + (ghostBatch.geometry === bodyBatch.geometry ? '+0' : '+' + (vertexBytes(ghostBatch.geometry) / 1048576).toFixed(2)) + ' MB)';
// The fresh-tile sweep (players' walks don't reach every tile): until every streamed ground and paint tile has been
// made after unlock and near cover has painted every ground tile after unlock, teleport RUN_IN m short of the nearest
// tile still owed (a streamed tile made before unlock waits until it has been dropped), drive in at SPEED and stand
// until the streams and near cover are idle (at most SETTLE frames). The player's walk only, not staff's or nocap's.
const owed = () => {
  for (const e of queuedAfter) if (e.state === 'shown' || e.state === 'empty') madeAfter.add(e);
  const out = [];
  for (const [e, name] of streamed) if (!madeAfter.has(e)) out.push({ what: name + ' tile ' + (e.i !== undefined ? e.i + '_' + e.j : e.at[0].slice(0, 2).map((v) => v.toFixed(0)).join(', ')), x: e.i !== undefined ? (e.i + 0.5) * TILE : e.at[0][0], z: e.j !== undefined ? (e.j + 0.5) * TILE : e.at[0][1], ready: !e.state });
  for (const key of GROUND_TILES.keys()) if (!coveredAfter.has(key)) {
    const [i, j] = key.split('_').map(Number);
    out.push({ what: 'near cover of tile ' + key, x: (i + 0.5) * TILE, z: (j + 0.5) * TILE, ready: true });
  }
  return out;
};
const idle = () => ![...streamed.keys()].some((e) => e.state === 'queued') && !(cover && (cover.todo.length || cover.tile || cover.strips.length));
let hops = 0;
const sweepFrom = frames.length;
for (let left = owed(); SWEEP && left.length && hops < HOPS; left = owed(), hops++) {
  const [x0, z0] = [focus.x, focus.z], pick = (left.some((o) => o.ready) ? left.filter((o) => o.ready) : left).sort((a, b) => Math.hypot(a.x - x0, a.z - z0) - Math.hypot(b.x - x0, b.z - z0))[0];
  const far = !left.some((o) => o.ready), d = Math.hypot(pick.x - x0, pick.z - z0) || 1;
  // Only tiles made before unlock and still kept are owed: go the other way, far enough that they drop.
  const to = far ? [x0 - ((pick.x - x0) / d) * 1500, z0 - ((pick.z - z0) / d) * 1500] : [pick.x, pick.z], run = Math.hypot(to[0] - x0, to[1] - z0) || 1;
  const from = [to[0] - ((to[0] - x0) / run) * RUN_IN, to[1] - ((to[1] - z0) / run) * RUN_IN];
  place(...from);
  frames.push({ ...frame(), jump: true });
  const steps = Math.ceil(RUN_IN / (SPEED / 60));
  for (let i = 1; i <= steps; i++) {
    place(from[0] + ((to[0] - from[0]) * i) / steps, from[1] + ((to[1] - from[1]) * i) / steps);
    frames.push(frame());
  }
  for (let i = 0; i < SETTLE && (i < 30 || !idle()); i++) frames.push(frame());
}
const unswept = SWEEP ? owed() : [];
// The drape negative test: a first-visit ground tile draped whole in one frame (the device drape the bake and the
// resident tiers run, world/groundtiles.js GROUND_TILES), the one with the most vertices, must read over HARD_MS in VOTES of PROBES.
const drapeKey = [...GROUND_TILES].map(([key, make]) => {
  const geo = make();
  geo?.dispose();
  return [key, geo ? geo.attributes.position.count : 0];
}).sort((a, b) => b[1] - a[1])[0][0];
const probe = (on, before, outside) => {
  const update = on.update, run = [];
  for (let k = 0; k < PROBES; k++) {
    if (before) on.update = function (...a) {
      before();
      return update.apply(this, a);
    };
    run.push(frame(outside));
    on.update = update;
  }
  return run;
};
const probes = { spin: [], drape: [], outside: [] };
for (let t = 0; t < PROBE_TRIES; t++) {
  probes.spin.push(probe(interiors, spin));
  probes.drape.push(probe(world, () => GROUND_TILES.get(drapeKey)()?.dispose()));
  probes.outside.push(probe(interiors, null, spin));
}
unlocked.on = false;
marking?.disable();
const profile = session && (await session.post('Profiler.stop')).profile;
await new Promise((r) => setTimeout(r, 50));
// GC from V8's trace events (timestamps are the monotonic clock in µs, as process.hrtime): every outermost main-thread GC
// phase, the incremental-marking steps the observer doesn't report among them. Its main-thread CPU time (tdur) is what
// a frame's CPU clock is less; its wall time, merged with the observer's collections so time in both counts once, is
// what a frame's wall time is less. Without the trace file both are the observer's wall time.
const markSteps = [], gcCpu = [];
if (traceFile) {
  let text = '';
  for (let k = 0, size = -1; k < 40 && (!fs.existsSync(traceFile) || fs.statSync(traceFile).size !== size); k++) {
    size = fs.existsSync(traceFile) ? fs.statSync(traceFile).size : -1;
    await new Promise((r) => setTimeout(r, 50));
  }
  if (fs.existsSync(traceFile)) text = fs.readFileSync(traceFile, 'utf8').replace(/,?\s*(\]\s*\})?\s*$/, '') + ']}';
  const zero = Number(process.hrtime.bigint()) / 1e3 - performance.now() * 1e3;
  const events = text.length > 2 ? JSON.parse(text).traceEvents : [];
  const phases = events.filter((e) => e.ph === 'X' && e.tid === process.pid && e.name.startsWith('V8.GC') && e.cat.includes('v8.gc')).sort((a, b) => a.ts - b.ts || b.dur - a.dur);
  for (let k = 0, end = -Infinity; k < phases.length; k++) {
    const e = phases[k];
    if (e.name === 'V8.GC_MC_INCREMENTAL') markSteps.push(e.dur / 1000);
    if (e.ts + e.dur <= end) continue;
    end = e.ts + e.dur;
    gc.push([(e.ts - zero) / 1000, (end - zero) / 1000]);
    gcCpu.push([(e.ts - zero) / 1000, (end - zero) / 1000, (e.tdur ?? e.dur) / 1000]);
  }
  gc.sort((a, b) => a[0] - b[0]);
  for (let i = 1; i < gc.length; i++) {
    if (gc[i][0] > gc[i - 1][1]) continue;
    gc[i - 1][1] = Math.max(gc[i - 1][1], gc[i][1]);
    gc.splice(i--, 1);
  }
}

const gcIn = ([s, e]) => gc.reduce((t, [a, b]) => t + Math.max(0, Math.min(e, b) - Math.max(s, a)), 0);
const gcCpuIn = ([s, e]) => (gcCpu.length ? gcCpu.reduce((t, [a, b, c]) => t + (b > a ? (c * Math.max(0, Math.min(e, b) - Math.max(s, a))) / (b - a) : a >= s && a <= e ? c : 0), 0) : gcIn([s, e]));
const spot = (f) => '(' + f.at.map((v) => v.toFixed(0)).join(', ') + ')';
const compiled = renderer.info.programs.filter((p) => !warmed.has(p)).map((p) => 'a program for ' + (compiledBy.get(p) || p.name || 'an object no longer in the scene'));
const { lateCanvasDraws, released, releaseCanvases } = await import('../src/render/canvasart.js');
if (TIER === 'lean') {
  // Negative test: a canvas released after its texture's upload and then drawn through the context kept from before must be caught.
  const cv = Object.assign(document.createElement('canvas'), { width: 8, height: 8 }), g = cv.getContext('2d'), tex = new THREE.CanvasTexture(cv);
  const was = lateCanvasDraws.length, n = released.canvases, bytes = released.bytes, warn = console.warn;
  console.warn = () => {};
  releaseCanvases({ properties: { get: () => ({}) } }, [tex]);
  tex.onUpdate(tex);
  g.fillRect(0, 0, 1, 1);
  console.warn = warn;
  var canvasTrap = lateCanvasDraws.length === was + 1 && released.canvases === n + 1;
  lateCanvasDraws.length = was;
  Object.assign(released, { canvases: n, bytes });
}
const fails = [...compiled.map((p) => 'after unlock: compiled ' + p), ...[...unlocked.events].map(([e, k]) => 'after unlock: ' + e + (k > 1 ? ' (' + k + ' times)' : ''))];
if (!CAP && renderer.info.programs.some((p) => p.cacheKey.includes('-faux'))) fails.push('the ' + (WAY || 'player') + ' walk compiled the Nest\'s faux glass program (hubs are off for it)');
if (CAP && world.nestGlass && !fauxBoot) fails.push((WAY || 'player') + ': the Nest\'s faux glass did not compile in the boot warm');
if (TIER === 'lean' && !canvasTrap) fails.push('negative test failed: a draw to a released canvas was not caught (render/canvasart.js)');
for (const d of lateCanvasDraws) fails.push('a canvas released after upload was drawn again (' + d.what + '): mark its texture liveCanvas (render/canvasart.js). ' + d.at);
if (TIER === 'lean') console.log('unlock ' + TIER + ': ' + released.canvases + ' static canvases released (' + (released.bytes / 1048576).toFixed(1) + ' MB), ' + lateCanvasDraws.length + ' drawn again');
const hard = fails.length, slow = [], offCpu = [];
// Why a slow world or interiors update was slow: what else happened inside it, and where the timed entry points spent it.
const cause = (f, what, gcMs) => {
  const [waited, lost, faults] = f[what + 'Sched'];
  const parts = [lost && 'lost the CPU ' + lost + 'x to another thread or process', waited && 'waited ' + waited + 'x', faults && faults + ' major page faults', gcMs >= 0.1 && 'GC ' + gcMs.toFixed(1) + ' ms (not counted)'].filter(Boolean);
  const laps = Object.entries(f.laps).filter(([k, v]) => v >= 0.5 && k.startsWith('interiors') === (what === 'interiors')).map(([k, v]) => k + ' ' + v.toFixed(1) + ' ms');
  return (parts.length ? parts.join(', ') : 'no GC, CPU loss, wait or page fault inside it') + (laps.length ? '; in ' + laps.join(', ') : '');
};
// Under the profiler: the function in src/ a frame's samples were mostly in, and its time on the CPU where the thread
// has no CPU clock. V8 asks for a sample every SAMPLE_US but takes one about every 1.3x that, so the nominal interval
// is not used: each sample stands for the time since the one before it (the profile's timeDeltas), and the frame's
// time on the CPU is the part of those intervals inside [start, end] (performance.now ms), GC samples counted apart and
// idle ones not at all. An interval longer than GAP times the run's median counts as GAP medians when the thread was
// switched out in the frame (the rest it was off the CPU), in full otherwise (V8 missed samples). It can't tell a
// wait from work: a thread waiting on a lock still answers samples.
const sampled = (() => {
  if (!profile) return null;
  const nodes = new Map(profile.nodes.map((n) => [n.id, n])), up = new Map();
  for (const n of profile.nodes) for (const c of n.children || []) up.set(c, n.id);
  const off = Number(process.hrtime.bigint()) / 1e6 - performance.now(), at = [];
  let t = profile.startTime;
  profile.samples.forEach((id, k) => at.push([(t += profile.timeDeltas[k]) / 1000 - off, profile.timeDeltas[k] / 1000, nodes.get(id)]));
  const busy = at.filter((s) => s[2].callFrame.functionName !== '(idle)').map((s) => s[1]).sort((a, b) => a - b);
  const every = busy.length ? busy[busy.length >> 1] : SAMPLE_US / 1000;
  const inSrc = (n) => {
    for (let q = n.id; q !== undefined; q = up.get(q)) {
      const c = nodes.get(q).callFrame;
      if (c.url.includes('/src/')) return (c.functionName || 'a function') + ' (' + c.url.replace(/.*\/src\//, 'src/') + ':' + (c.lineNumber + 1) + ')';
    }
    return n.callFrame.functionName || 'V8';
  };
  const first = (ms) => {
    let a = 0, b = at.length;
    while (a < b) {
      const m = (a + b) >> 1;
      if (at[m][0] < ms) a = m + 1;
      else b = m;
    }
    return a;
  };
  return {
    every,
    at([start, end], [waited, lost, faults]) {
      const cap = waited || lost || faults ? GAP * every : Infinity;
      let cpu = 0, gc = 0;
      const where = new Map();
      for (let k = first(start); k < at.length && at[k][0] - at[k][1] < end; k++) {
        const [ts, dt, n] = at[k], name = n.callFrame.functionName;
        if (name === '(idle)') continue;
        const ms = Math.min(Math.max(0, Math.min(end, ts) - Math.max(start, ts - dt)), cap);
        cpu += ms;
        if (name === '(garbage collector)') gc += ms;
        else if (ts <= end) where.set(inSrc(n), (where.get(inSrc(n)) || 0) + ms);
      }
      return { cpu, gc, top: [...where].sort((a, b) => b[1] - a[1])[0]?.[0] };
    },
  };
})();
// Each frame's work on the CPU: the thread's CPU clock less the GC between its two reads, but never more than the update's
// own wall time less GC (a thread can't run longer than it took); without a clock the profiler samples', or wall time
// less GC.
const clocked = clockFd !== null, cpu = { world: [], interiors: [] };
const onCpu = (f, what, lessGc) => {
  const s = sampled ? sampled.at(f[what + 'At'], f[what + 'Sched']) : {};
  if (!clocked && !sampled) return { work: lessGc, text: '' };
  const [a, b] = clocked ? f[what + 'CpuAt'] : f[what + 'At'];
  const ms = clocked ? f[what + 'Cpu'] : s.cpu, read = clocked ? ms - gcCpuIn([a, b]) : s.cpu - s.gc, work = clocked ? Math.min(read, lessGc) : read;
  const by = clocked ? 'by its clock' : 'from samples every ' + (sampled.every * 1000).toFixed(0) + ' µs';
  const past = read - work >= 0.1 ? ' (' + (read - work).toFixed(1) + ' ms of it outside the update, not counted)' : '';
  return { work, top: s.top, text: '; on the CPU ' + ms.toFixed(1) + ' ms ' + by + past + ', off it ' + Math.max(0, b - a - ms).toFixed(1) + ' ms, work ' + Math.max(0, work).toFixed(1) + ' ms' + (s.top ? '; mostly in ' + s.top : '') };
};
frames.forEach((f, i) => {
  for (const what of ['world', 'interiors']) {
    const gcMs = gcIn(f[what + 'At']), wall = f[what];
    f[what] = Math.max(0, wall - gcMs);
    const s = onCpu(f, what, f[what]);
    cpu[what].push(+Math.max(0, s.work).toFixed(2));
    if (f[what] <= LIMIT_MS && s.work <= LIMIT_MS) continue;
    const why = cause(f, what, gcMs) + s.text;
    slow.push({ i, n: f.n, spot: spot(f), what, ms: f[what], work: +s.work.toFixed(2), top: s.top, cause: why });
    const line = 'frame ' + f.n + ' at ' + spot(f) + (f.jump ? ', landing from a teleport' : '') + ': ' + what + '.update took ' + wall.toFixed(1) + ' ms, ' + f[what].toFixed(1) + ' ms less GC (' + why + ')';
    if (s.work <= LIMIT_MS) offCpu.push(line);
    else fails.push(line);
  }
});
const probed = Object.fromEntries(Object.entries(probes).map(([k, tries]) => {
  const what = k === 'drape' ? 'world' : 'interiors';
  return [k, tries.map((run) => run.map((f) => onCpu(f, what, Math.max(0, f[what] - gcIn(f[what + 'At']))).work))];
}));
const held = (k) => (r) => (k === 'outside' ? r.filter((w) => w > LIMIT_MS).length < VOTES : r.filter((w) => w > HARD_MS).length >= VOTES);
const tried = (k) => {
  const upTo = probed[k].findIndex(held(k));
  return probed[k].slice(0, upTo < 0 ? undefined : upTo + 1).map((r) => r.map((w) => w.toFixed(1)).join(' / ')).join(', then ') + ' ms';
};
const probeText = 'a ' + PROBE_MS + ' ms loop read as ' + tried('spin') + ' of work, run after the update inside its clock reads as ' + tried('outside');
const drapeText = 'ground tile ' + drapeKey + ' draped whole in a frame read as ' + tried('drape') + ' of work';
const missed = (k) => !probed[k].some(held(k));
if (missed('spin')) fails.unshift('negative test failed: ' + probeText + '; the loop was not over ' + HARD_MS + ' ms in ' + VOTES + ' of ' + PROBES + ' frames in any of ' + PROBE_TRIES + ' tries, so the frame accounting would hide real work');
if (missed('outside')) fails.unshift('positive test failed: ' + probeText + '; the loop after the update was over ' + LIMIT_MS + ' ms in ' + VOTES + ' of ' + PROBES + ' frames in every one of ' + PROBE_TRIES + ' tries, so the frame accounting charges the update with work outside it');
if (missed('drape')) fails.unshift('drape negative test failed: ' + drapeText + ', not over ' + HARD_MS + ' ms in ' + VOTES + ' of ' + PROBES + ' frames in any of ' + PROBE_TRIES + ' tries; the walk would hide a first-visit drape');
if (!ghostSteps.length) fails.unshift('the clear course step never ran');
if (ghostBatch.geometry !== bodyBatch.geometry) fails.unshift('the clear course\'s ghost batch copies the vehicles\' vertices instead of sharing them');
if (unswept.length) fails.unshift('the fresh-tile sweep left ' + unswept.length + ' tile(s) not made after unlock in ' + hops + ' hops, e.g. ' + unswept.slice(0, 3).map((o) => o.what).join(', '));
if (process.env.UNLOCK_OUT) fs.writeFileSync(process.env.UNLOCK_OUT, JSON.stringify({ slow, cpu, world: frames.map((f) => +f.world.toFixed(2)), interiors: frames.map((f) => +f.interiors.toFixed(2)) }));
fails.splice(hard, 0, ...frames.filter((f) => f.up > UPLOAD_MAX).map((f) => 'frame ' + f.n + ' at ' + spot(f) + ': uploaded ' + (f.up / 1024).toFixed(0) + ' KB'));
if (nestOpen === CAP) fails.unshift(CAP ? 'the Nest opened in place on the ' + (WAY || 'player') + ' walk (hub realms shut it)' : 'the Nest never opened in place on the ' + (WAY || 'player') + ' walk, ' + NEST_WAIT + ' frames at its south door');
const timingOnly = fails.length && fails.every((f) => / took /.test(f));
const worst = (k) => Math.max(...frames.map((f) => f[k]));
const worstCpu = (k) => Math.max(0, ...cpu[k]).toFixed(1);
const summary = TIER + (WAY ? ' ' + WAY : '') + (HUB_REALMS ? ' (hubs ' + (CAP ? 'on' : 'off') + ')' : '') + ': ' + frames.length + ' frames after a ' + (bootMs / 1000).toFixed(1) + ' s boot (' + warmed.size + ' programs, ' + fauxBoot + ' faux); worst world.update ' + worst('world').toFixed(1) + ' ms, interiors.update ' + worst('interiors').toFixed(1) + ' ms (less GC), upload ' + (worst('up') / 1024).toFixed(0) + ' KB; worst work on the CPU world ' + worstCpu('world') + ' ms, interiors ' + worstCpu('interiors') + ' ms (' + (clocked ? 'thread CPU clock' : sampled ? 'samples' : 'wall time') + ', less GC)' + (sampled ? '; a sample every ' + (sampled.every * 1000).toFixed(0) + ' µs (median)' : '') + (traceFile ? '; ' + markSteps.length + ' incremental-marking steps on the main thread counted as GC (largest ' + Math.max(0, ...markSteps).toFixed(1) + ' ms)' : '; incremental marking not read (run through the parent for its trace file)') + '; negative test: ' + probeText + (CAP ? '' : '; the Nest ' + (nestOpen ? 'opened' : 'never opened') + ' in place' + (nestHeld ? ' (' + nestHeld + ' frames held at its south door)' : '')) + (SWEEP ? '; fresh-tile sweep: ' + hops + ' hops, ' + (frames.length - sweepFrom) + ' frames, ' + madeAfter.size + ' of ' + streamed.size + ' streamed tiles made and ' + [...GROUND_TILES.keys()].filter((k) => coveredAfter.has(k)).length + ' of ' + GROUND_TILES.size + ' ground tiles near-covered after unlock, worst work on the CPU world ' + Math.max(0, ...cpu.world.slice(sweepFrom)).toFixed(1) + ' ms' : '') + '; drape negative test: ' + drapeText + '; ' + ghostText;
if (REPORT) {
  const seen = new Map();
  for (const f of frames) for (const w of f.who) seen.set(w, (seen.get(w) || 0) + 1);
  for (const f of frames) f.who = f.who.filter((w) => seen.get(w) < frames.length / 5);
  if (process.env.UNLOCK_DUMP) fs.writeFileSync(process.env.UNLOCK_DUMP, JSON.stringify(frames));
  for (const k of ['world', 'interiors', 'up']) {
    console.log('worst ' + k + ':');
    for (const f of [...frames].sort((a, b) => b[k] - a[k]).slice(0, 8)) console.log('  frame ' + f.n + ' ' + spot(f) + ': world ' + f.world.toFixed(2) + ' ms, interiors ' + f.interiors.toFixed(2) + ' ms, ' + (f.up / 1024).toFixed(0) + ' KB  ' + Object.entries(f.laps).filter(([, v]) => v > 0.2).map(([k, v]) => k + ' ' + v.toFixed(1)).join(', ') + (k === 'up' ? '  updated by ' + f.who.join(', ') : ''));
  }
  const pct = (k) => {
    const a = frames.map((f) => f[k]).sort((x, y) => x - y);
    return [0.5, 0.9, 0.99].map((q) => a[Math.floor(q * (a.length - 1))].toFixed(2)).join(' / ');
  };
  console.log('p50 / p90 / p99: world ' + pct('world') + ' ms, interiors ' + pct('interiors') + ' ms, upload ' + pct('up') + ' B');
}
if (fails.length) {
  console.log('unlock ' + summary);
  for (const f of fails.slice(0, 30)) console.log('  ' + f);
  if (fails.length > 30) console.log('  ... and ' + (fails.length - 30) + ' more');
  for (const f of offCpu) console.log('  off the CPU, not failed: ' + f);
  process.exit(timingOnly ? TIMING : 1);
}
console.log('unlock ok: ' + summary);
for (const f of offCpu) console.log('  off the CPU, not failed: ' + f);
process.exit(0);
