import * as THREE from 'three';
import { HUB_REALMS } from '../../core/flags.js';
import { bindings as K } from '../../core/bindings.js';
import { HUB, HUBS, hubOf, hubDoor } from '../../interiors/hubdata.js';
import { QUALITY, TOUCH } from '../../core/quality.js';
import { fetchRelease } from '../../core/loading.js';
import { CUBE, bandAt, viewSize, viewUrl } from './hubviewdata.js';
import { frontCuts, frontMaterials, frontSteps, frontTint, hubFronts, stepColliders, swapGlass } from './hubfront.js';
import { heightAt, GROUND } from '../../world/terrain.js';
import { HubSeats } from './hubseats.js';
import { facePoint } from './hubview.js';
import { hubSky, skyMaterial } from './hubsky.js';
import { hubExits } from './hubexit.js';
import { roomShade, shadeMaterial } from '../../interiors/shade.js';
import { FAUX } from '../../render/fauxroom.js';

// Hub realms: the big public interiors in interiors/hubdata.js (the Nest first) open as a realm of their own rather than
// in place. At one of the building's doors E asks the room's Region to let the player into the hub's zone (the same
// socket: party, calls, Global chat and the rest carry on); on its answer the screen fades, the campus is put away and
// the interior is built behind a loading scene (Interiors.hubBuild, a time budget a frame), its shaders compiled, then
// shown at HUB.realmY over its own footprint, its glass looking out on the view baked for the hour (hubview.js), fetched
// and decoded behind the same loading scene and projected back onto the ground round it (hubsky.js). E at a door
// inside, or the region sending the player out, fades back to that door. A refused ask toasts why. The kept group makes
// a second visit in the session quick. Inside, its seats can be sat on (hubseats.js, `seating`), its doors are marked
// (hubexit.js) and its furniture stands in contact shade (interiors/shade.js).

/** Build time (ms) a frame behind the loading scene. */
const LOAD_MS = 12;
/** How close (m, planar) to a door its prompt shows, outside or in. */
const DOOR_R = 2.4;
/** How far (m) past a door the player stands after crossing it, either way. */
const STEP_IN = 2.5, STEP_OUT = 1.8;
/** How long (ms) an unanswered ask waits before it is dropped. */
const ASK_MS = 5000;
/** The loading bar's guess at a first build's steps, until one has been counted. */
const STEPS = 600;
/** How long (ms) after landing outside before a door asks again (the region refuses 'mode' while the last crossing lands). */
const LAND_MS = 500;
/** How long (ms) the window view may take before the realm shows without it (the plain background). */
export const VIEW_MS = 5000;

const dev = typeof location !== 'undefined' && ['localhost', '127.0.0.1'].includes(location.hostname) && new URLSearchParams(location.search).has('hubs');
const upper = (s) => s[0].toUpperCase() + s.slice(1);
const WHY = {
  full: (h) => upper(h.name) + ' is full right now',
  far: () => 'Stand at the door',
  mode: () => 'Not right now',
  slow: () => 'Try again in a moment',
  off: () => null,
  stray: () => null,
};

/** The loading scene over the realm's black: the hub's name and a thin meter (el, title, bar), not yet in the page. */
export function loadingScene() {
  const el = document.createElement('div'), title = document.createElement('div'), meter = document.createElement('div'), bar = document.createElement('i');
  el.className = 'hub-load';
  title.className = 'hub-load-name';
  meter.className = 'ui-meter thin';
  meter.append(bar);
  el.append(title, meter);
  return { el, title, bar };
}

/** Hubs when residences (and so realms) are off: never on, never busy. */
export const NO_HUBS = { on: false, busy: false, zone: null, materials: [], seating: null, hubOn: () => null, target: () => null, prime() {}, drop() {}, update() {} };

export class Hubs {
  /** ctx: { interiors, realm, net, renderer, scene, camera, player, seats, glass, toast, teleport(x, z), busy(), hour() }; glass: the Nest's plain and faux glass (landmarks/nest.js) */
  constructor(ctx) {
    this.ctx = ctx;
    this.seating = new HubSeats(ctx);
    this.root = new THREE.Group();
    this.root.name = 'hub';
    this.kept = new Map();
    this.exits = new Map();
    this.steps = new Map();
    this.asking = null;
    this.zone = null;
    this.inside = null;
    this.note = null;
    this.exit = -1;
    this.left = null;
    this.fauxReady = false;
    this.mats = frontMaterials();
    this.stoops = frontSteps((x, z) => heightAt(x, z) + GROUND);
    this.fronts = hubFronts(this.mats, this.stoops);
    this.skyMat = skyMaterial();
    this.shadeMat = shadeMaterial();
    this.sky = hubSky(this.skyMat);
    for (const m of [...Object.values(this.mats), this.skyMat, this.shadeMat]) m.userData.plain = true;
    this.fronts.visible = false;
    ctx.scene.add(this.fronts);
    ({ el: this.load, title: this.title, bar: this.bar } = loadingScene());
    this.load.hidden = true;
    document.body.append(this.load);
    ctx.net.on('hub', (m) => this.answer(m));
    ctx.net.on('hubno', (m) => this.refused(m));
    ctx.net.on('up', () => this.lost());
    ctx.net.on('closed', () => this.lost());
  }

  /** Whether hubs open as realms now: the switch (or ?hubs on localhost) and the region's welcome both say so. */
  get on() {
    return (HUB_REALMS || dev) && this.ctx.net.caps?.hubs === 1;
  }

  /** The door stand-ins' and the window view's materials, compiled with the rest before play (main.js warmUp). */
  get materials() {
    return [...Object.values(this.mats), this.skyMat, this.shadeMat];
  }

  /** Whether the realm shown is a hub's (or one is on its way). */
  get busy() {
    return !!this.inside || !!this.asking;
  }

  /** The hub on this building id while hubs are on, else null (Interiors leaves it shut in place). */
  hubOn(id) {
    if (!this.on) return null;
    return Object.values(HUBS).find((h) => h.id === id) ?? null;
  }

  /** The E target at the player's position: a hub door outside ("Enter …") or, inside, a door out or else a free seat in reach. */
  target() {
    const P = this.ctx.player.pos;
    if (this.inside) {
      const { hub } = this.inside, i = this.doorInside(hub, P), d = hub.doors[i];
      return i < 0 ? this.seating.target() : { key: 'hub-out:' + i, x: d.x - d.nx, z: d.z - d.nz, r: d.w / 2, prompt: K.hint('interact') + ' Leave ' + hub.name, act: () => this.leave(i) };
    }
    if (!this.on || this.asking || this.ctx.realm.inside || this.ctx.realm.fading || this.ctx.busy?.()) return null;
    if (this.left && performance.now() - this.left.t < LAND_MS) return null;
    for (const [key, hub] of Object.entries(HUBS)) {
      if (Math.abs(P.y - hub.y) > 2) continue;
      const i = hubDoor(hub, P.x, P.z, DOOR_R), d = hub.doors[i];
      if (i >= 0) return { key: 'hub-in:' + key + i, x: d.x, z: d.z, r: d.w / 2, prompt: K.hint('interact') + ' Enter ' + hub.name, act: () => this.ask(key, i) };
    }
    return null;
  }

  /** The door inside a hub's realm the player stands at, or -1. */
  doorInside(hub, P) {
    if (Math.abs(P.y - HUB.realmY) > 1.5) return -1;
    let best = -1, bd = DOOR_R;
    hub.doors.forEach((d, i) => {
      const dd = Math.hypot(P.x - (d.x - d.nx), P.z - (d.z - d.nz));
      if (dd < bd) [best, bd] = [i, dd];
    });
    return best;
  }

  ask(key, door) {
    this.asking = { key, door, t: performance.now() };
    this.ctx.net.send('hub', [1, key, door]);
  }

  /**
   * The region's answer: [1, key, door] lets the player in, [0, door, why?] puts them out (or confirms a leave). A leave
   * the player asked for is answered after the fade has put them outside their door; if the region holds them by another
   * door they move there, so the landing state is by the door the region expects.
   */
  answer(m) {
    if (!Array.isArray(m)) return;
    if (m[0] === 1) {
      const a = this.asking, hub = hubOf(m[1]);
      this.asking = null;
      if (!a || a.key !== m[1] || !hub || !hub.doors[m[2]]) return this.ctx.net.send('hub', [0]);
      this.go(a.key, hub, m[2] | 0);
      return;
    }
    if (m[0] !== 0) return;
    if (this.zone) {
      const hub = this.inside?.hub;
      this.zone = null;
      if (hub?.doors[m[1]]) this.exit = m[1] | 0;
      this.note = (m[2] && hub && WHY[m[2]]?.(hub)) || null;
      return;
    }
    const l = this.left, hub = l && hubOf(l.key);
    if (!hub || this.inside || !Number.isInteger(m[1]) || m[1] === l.door || !hub.doors[m[1]]) return;
    const at = this.outside(hub, m[1]);
    l.door = m[1];
    l.t = performance.now();
    this.ctx.teleport(at.x, at.z);
    this.ctx.player.heading = at.heading;
  }

  refused(m) {
    const a = this.asking, hub = a && hubOf(a.key);
    this.asking = null;
    const why = Array.isArray(m) ? m[0] : null, text = hub && WHY[why]?.(hub);
    if (text) this.ctx.toast?.(text, 2200);
  }

  /** The socket went away or came back: the region no longer has the player in a zone, so out by the door used. */
  lost() {
    this.asking = null;
    this.left = null;
    if (this.zone) this.zone = null;
  }

  /** Where the player stands outside door i. */
  outside(hub, i) {
    const d = hub.doors[i];
    return { x: d.x + d.nx * STEP_OUT, z: d.z + d.nz * STEP_OUT, heading: Math.atan2(d.nx, d.nz) };
  }

  go(key, hub, door) {
    const { interiors, realm, renderer, camera, scene } = this.ctx, d = hub.doors[door];
    const e = interiors.find({ id: hub.id });
    if (!e) return this.ctx.net.send('hub', [0]);
    this.zone = key;
    this.exit = door;
    this.note = null;
    const run = { it: null, st: null, kept: null, n: 0, compiled: false, compiling: false, view: undefined, quit: null, background: null };
    this.inside = { key, hub, run };
    const ok = realm.enter({
      room: null,
      group: this.root,
      cg: 'hub:' + hub.id,
      layers: [interiors],
      at: { x: d.x - d.nx * STEP_IN, y: HUB.realmY + 0.02, z: d.z - d.nz * STEP_IN, heading: Math.atan2(-d.nx, -d.nz) },
      back: this.outside(hub, door),
      out: () => this.outside(hub, this.exit),
      load: () => {
        if (this.zone !== key) return this.abandon(key, hub, run);
        if (!run.it) {
          this.view(key, run);
          run.kept = this.kept.get(key) ?? null;
          run.it = interiors.hubBuild(e, HUB.realmY, run.kept);
          this.kept.delete(key);
          this.loading(hub, 0);
        }
        if (!run.st) {
          run.n++;
          run.st = interiors.hubPump(run.it, hub.id, LOAD_MS);
          this.loading(hub, Math.min(0.9, (run.n / (this.steps.get(key) ?? STEPS)) * 0.9));
          if (run.st) this.steps.set(key, run.n);
          if (run.st && !run.st.group.getObjectByName('contact shade')) {
            const shade = roomShade(run.st.room, this.shadeMat);
            if (shade) run.st.group.add(shade);
            if (QUALITY.shadows) for (const m of run.st.group.children) if (m.isMesh && !m.isInstancedMesh && m.receiveShadow) m.castShadow = true;
          }
          return false;
        }
        if (!run.compiling) {
          run.compiling = true;
          const done = () => { run.compiled = true; };
          if (renderer.compileAsync) Promise.all([renderer.compileAsync(run.st.group, camera, scene), this.fauxCompile()]).then(done, done);
          else done();
        }
        if (!run.compiled || run.view === undefined) return false;
        this.loading(hub, 1);
        return true;
      },
      build: () => {
        this.root.add(run.st.group);
        if (!this.exits.has(key)) this.exits.set(key, hubExits(hub, interiors.mats.glow));
        this.root.add(this.exits.get(key));
        interiors.showHub(run.st);
        this.seating.show(run.st.seats);
        run.background = scene.background;
        if (run.view) this.showView(hub, run.view);
        this.load.hidden = true;
      },
      live: () => this.zone === key,
      get lapsed() { return null; },
      leaving: () => {
        if (this.zone === key) this.ctx.net.send('hub', [0]);
        this.zone = null;
      },
      close: () => {
        scene.background = run.background;
        this.skyMat.uniforms.map.value = null;
        run.view?.dispose();
        this.seating.show(null);
        const group = interiors.hideHub();
        if (group) this.kept.set(key, group);
        this.root.clear();
        this.inside = null;
        this.left = { key, door: this.exit, t: performance.now() };
        if (this.note) this.ctx.toast?.(this.note, 2400);
        this.note = null;
      },
    });
    if (!ok) {
      this.inside = null;
      this.zone = null;
      this.ctx.net.send('hub', [0]);
    }
  }

  /**
   * The zone was lost behind the loading scene (the region put the player out, or the socket went): the build stops,
   * keeping its group for the next visit once it has one, the view is dropped, and the Realm puts the campus back and
   * the player outside the door with the region's reason.
   */
  abandon(key, hub, run) {
    run.quit?.();
    run.view?.dispose();
    if (run.it) {
      this.ctx.interiors.hubDrop(run.it, hub.id);
      const group = run.st?.group ?? run.kept;
      if (group) this.kept.set(key, group);
    }
    this.load.hidden = true;
    this.inside = null;
    this.left = { key, door: this.exit, t: performance.now() };
    if (this.note) this.ctx.toast?.(this.note, 2400);
    this.note = null;
    return 'abort';
  }

  /** Shows the window view round the realm from the point it was baked at, Level 1's floor at HUB.realmY. */
  showView(hub, view) {
    const at = facePoint(hub);
    this.sky.position.set(at.x, at.y - hub.y + HUB.realmY, at.z);
    this.sky.updateMatrix();
    this.skyMat.uniforms.map.value = view;
    this.root.add(this.sky);
  }

  /**
   * Fetches and decodes the hub's window view for the hour's band, then uploads it: run.view is the cube texture, or
   * null when it can't be had within VIEW_MS or the load is given up (run.quit: the fetches are cancelled, and a face
   * that still arrives is neither decoded nor uploaded; the glass then shows the plain background). All of it behind
   * the loading scene.
   */
  async view(key, run) {
    const band = bandAt(this.ctx.hour?.() ?? 12), size = viewSize(QUALITY.level, TOUCH, typeof navigator !== 'undefined' ? navigator.connection : null);
    const ctl = typeof AbortController === 'function' ? new AbortController() : null, images = [];
    const late = () => run.view !== undefined;
    run.quit = () => {
      if (!late()) run.view = null;
      ctl?.abort();
    };
    const timer = setTimeout(run.quit, VIEW_MS);
    try {
      await Promise.all(CUBE.map(async (face, i) => {
        const res = await fetchRelease(viewUrl(key, band, face, size), true, ctl ? { signal: ctl.signal } : undefined);
        if (!res.ok) throw new Error('hub view ' + res.status);
        const blob = await res.blob();
        if (late()) throw new Error('hub view late');
        const bitmap = await createImageBitmap(blob);
        if (late()) bitmap.close?.();
        else images[i] = bitmap;
      }));
      if (late()) throw new Error('hub view late');
      const tex = new THREE.CubeTexture(images);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.generateMipmaps = false;
      tex.minFilter = THREE.LinearFilter;
      tex.needsUpdate = true;
      this.ctx.renderer.initTexture?.(tex);
      run.view = tex;
    } catch (e) {
      for (const b of images) b?.close?.();
      if (!late()) run.view = null;
      if (e?.gone) throw e;
    } finally {
      clearTimeout(timer);
      run.quit = null;
    }
  }

  /**
   * Out of the hub at once, before a teleport elsewhere (main.js teleport): no fade and no door. The region is told the
   * player left, and its answer moves no one.
   */
  drop() {
    if (!this.inside || !this.ctx.realm.drop()) return;
    this.left = null;
  }

  /** Out of the hub by door i (the region picks the same door from where it holds the player). */
  leave(i) {
    if (!this.inside || this.ctx.realm.fading) return;
    this.exit = i;
    this.ctx.realm.leave();
  }

  /**
   * Shows the door stand-ins and holes the shell for them, and puts the shell's faux glass in place of the plain once
   * its program has compiled (fauxReady: prime before warmLate, or the first hub load), or puts them all away.
   */
  shut(on) {
    this.fronts.visible = on;
    stepColliders(this.stoops, on);
    FAUX.uFaux.value = on ? 1 : 0;
    for (const { key, c } of frontCuts()) this.ctx.interiors.cut(key, on ? c : null);
    if (this.fauxReady) swapGlass(this.ctx.glass, on, this.ctx.interiors);
  }

  /**
   * Before main.js's warmLate: with hubs already on (the welcome's cap arrived during the boot), puts the faux glass in
   * the scene so warmLate draws, and so compiles, it behind the boot loading screen. Without hubs nothing changes, and
   * nobody compiles the faux glass.
   */
  prime() {
    if (!this.on || !this.ctx.glass || this.fauxReady) return;
    this.fauxReady = true;
    this.shut(true);
  }

  /** Compiles the faux glass behind a hub's loading scene when it wasn't primed at boot (the cap came later). */
  fauxCompile() {
    const { glass, renderer, camera, scene, interiors } = this.ctx;
    if (this.fauxReady || !glass?.meshes.length || !renderer.compileAsync) return Promise.resolve();
    interiors.holed(glass.faux);
    glass.holed = true;
    return renderer.compileAsync(new THREE.Mesh(glass.meshes[0].geometry, glass.faux), camera, scene).then(() => {
      this.fauxReady = true;
      if (this.fronts.visible) swapGlass(glass, true, interiors);
    });
  }

  loading(hub, f) {
    if (this.load.hidden) {
      this.title.textContent = upper(hub.name);
      this.load.hidden = false;
    }
    this.bar.style.width = Math.round(f * 100) + '%';
  }

  /** A frame: shuts the hubs' buildings while hubs are on (shut), drops an unanswered ask, and runs the hub's interior (door panels, lifts, where the player is) while inside. */
  update(dt, glow) {
    const on = this.on;
    if (this.fronts.visible !== on) this.shut(on);
    if (on) frontTint(this.mats, glow);
    if (this.asking && performance.now() - this.asking.t > ASK_MS) this.asking = null;
    if (this.inside && this.ctx.interiors.hub) this.ctx.interiors.hubUpdate(dt, this.ctx.player.pos, glow);
    this.seating.update();
  }
}
