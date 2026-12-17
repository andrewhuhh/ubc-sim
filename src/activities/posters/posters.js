// Player posters in the world (server/posters.js): the lists of the tiles around the player, a plain sheet for every
// poster far away (one InstancedMesh) and the baked, weathered texture of the nearest few, placing a new one on a
// wall, stump or the ground, and the close-up an E on a poster opens.
import * as THREE from 'three';
import { POSTERS, posterTile } from '../../net/protocol.js';
import { listPosters, posterImage, placePoster, takeDown, reportPoster } from '../../net/posters.js';
import { absorb } from '../../net/ledger.js';
import { account, serverNow } from '../../net/account.js';
import { ownsEsc, pushEsc, popEsc, unlockPointer } from '../../core/escape.js';
import { pressShortcut } from '../../ui/kit/shortcut.js';
import { paintMaterial, readable } from '../../render/paint.js';
import { PosterBar } from '../../ui/posters/posterview.js';
import { listDrafts, saveDraft, deleteDraft, DRAFTS_MAX } from '../../ui/posters/drafts.js';
import { PressHold } from '../../core/interact.js';
import { TOUCH } from '../../core/quality.js';
import { POSTER_WORLD as PW } from './posterdata.js';
import { bakeWear, wearOf, sheetTint } from './posterwear.js';
import { liveCanvas } from '../../render/canvasart.js';

const [SW, SH] = POSTERS.size;
const CAP = 300;
const BLEND = 0.5;
/** A placed poster's material: its baked sheet as the map, cut out by alpha. One with a blank map is warmed up at load. */
function posterMaterial(map) {
  const m = paintMaterial(readable(new THREE.MeshStandardMaterial({ map, roughness: 0.85, alphaTest: 0.5 }), 0.35), { snow: false });
  m.userData.plain = true;
  return m;
}
const kept = (x, z) => POSTERS.keep.some(([kx, kz, r]) => Math.hypot(x - kx, z - kz) < r);

/** Why a spot can't take the poster, as the prompt says it. */
const AIM = {
  surface: 'Aim at a wall, stump or the ground',
  far: 'Move closer',
  keep_out: 'Too close to the fountain',
  crowded: 'Too close to another poster',
  flush: 'Needs a flat spot',
};

const WHY = {
  offline: 'Posters need a connection',
  email_required: 'Add an email in Settings to pin posters',
  no_posters: 'No posters left. The Bookstore sells more.',
  max_live: POSTERS.live + ' posters up already. Take one down first.',
  too_soon: 'Wait a moment before pinning another',
  daily: 'That is enough posters for today',
  keep_out: 'Not by the fountain',
  too_far: 'Move closer and try again',
};
/** Refusals that end placing; any other keeps the poster in hand to try again. */
const ENDS = new Set(['email_required', 'no_posters', 'max_live', 'daily']);

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(1, 1, 1), _c = new THREE.Color();
const _r = new THREE.Vector3(), _u = new THREE.Vector3(), _n = new THREE.Vector3(), _p = new THREE.Vector3();
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _d = new THREE.Vector3();

/** The right and up axes of a poster on normal n: walls hang upright, the ground's top points along spin. */
function axes(n, spin, right, up) {
  if (n.y > PW.floor) up.set(Math.sin(spin), 0, Math.cos(spin));
  else up.set(0, 1, 0);
  up.addScaledVector(n, -up.dot(n)).normalize();
  return right.crossVectors(up, n).normalize();
}

/** A poster's world matrix: centred on its spot, lifted off the surface, facing out along its normal. */
function posterMatrix(p, out) {
  _n.set(p.n[0], p.n[1], p.n[2]).normalize();
  axes(_n, p.spin, _r, _u);
  out.makeBasis(_r, _u, _n);
  _q.setFromRotationMatrix(out);
  _p.set(p.x, p.y, p.z).addScaledVector(_n, PW.lift);
  return out.compose(_p, _q, _s);
}

export class Posters {
  /**
   * o: { scene, camera, player (P), trace(a, b) (combat/ballistics.js WorldTrace.trace), room(), editor({ draft }),
   * toast(text, ms), tips, sound, busy(), seen(p)?, shortcutBusy()? } where busy() is true while the player can't place or
   * look at one, seen(p) hears each close-up opened (the phone earns its Posters tile, ui/phone/unlocks.js) and
   * shortcutBusy() holds the bar's keys (chat open).
   */
  constructor(o) {
    this.o = o;
    this.list = new Map();
    this.reported = new Set();
    this.me = null;
    this.tiles = '';
    this.fetched = -Infinity;
    this.loading = false;
    this.near = new Map();
    this.dirty = true;
    this.placing = null;
    this.viewing = null;
    this.focus = null;
    this.bar = new PosterBar();
    const geo = new THREE.PlaneGeometry(SW, SH);
    this.sheets = new THREE.InstancedMesh(geo, paintMaterial(new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.9 }), { snow: false }), CAP);
    this.sheets.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(CAP * 3), 3);
    this.sheets.count = 0;
    this.sheets.frustumCulled = false;
    this.sheets.receiveShadow = true;
    o.scene.add(this.sheets);
    this.ghostMat = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.85, depthWrite: false, alphaTest: 0.05 });
    this.ghost = new THREE.Mesh(geo, this.ghostMat);
    this.ghost.visible = false;
    o.scene.add(this.ghost);
    this.snaps = new Map();
    this.materials = [posterMaterial(liveCanvas(new THREE.CanvasTexture(document.createElement('canvas'))))];
    this.caster = new THREE.Raycaster();
    this.escPlace = () => this.cancel();
    this.press = new PressHold();
    this.pressing = { key: 'poster', hold: { act: () => this.pin() } };
    const locked = () => !!document.pointerLockElement;
    addEventListener('mousedown', (e) => {
      if (!this.placing || e.button !== 0 || !locked()) return;
      e.stopImmediatePropagation();
      e.preventDefault();
      this.hold();
    }, true);
    addEventListener('mouseup', (e) => {
      if (!this.placing || e.button !== 0) return;
      this.press.cancel();
      if (locked()) e.stopImmediatePropagation();
    }, true);
    addEventListener('click', (e) => {
      if (this.placing && e.button === 0 && locked()) e.stopImmediatePropagation();
    }, true);
    addEventListener('blur', () => this.press.cancel());
    document.addEventListener('pointerlockchange', () => {
      if (!document.pointerLockElement) this.press.cancel();
    });
    this.escView = () => this.close();
    addEventListener('keydown', (e) => {
      if (TOUCH || this.viewing?.dir !== 1) return;
      const focus = document.activeElement, selected = this.bar.el.contains(focus) ? focus : null;
      if ((e.repeat || this.keysLive(this.escView)) && pressShortcut(e, this.bar.el, this.escView, selected)) e.stopImmediatePropagation();
    }, true);
  }

  /** Whether the bar's keys are the player's now: the bar's Esc entry on top, the window focused, no text field and no chat. */
  keysLive(owner) {
    const focus = document.activeElement;
    return !TOUCH && ownsEsc(owner) && document.hasFocus() && !this.o.shortcutBusy?.() && (focus === document.body || this.bar.el.contains(focus));
  }

  /** True while placing a poster or looking at one. */
  get busy() {
    return !!(this.placing || this.viewing);
  }

  /** Your stock and live count from the last list, or null before one arrives. */
  get mine() {
    return this.me;
  }

  /** Asks for the posters of the 3 x 3 tiles around the player again (now, or when `force` is off and they are stale). */
  async refresh(force = false) {
    const P = this.o.player.pos, [tx, tz] = posterTile(P.x, P.z), now = performance.now();
    const tiles = [];
    for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) tiles.push([tx + dx, tz + dz]);
    const key = tx + ':' + tz;
    if (this.loading || (!force && key === this.tiles && now - this.fetched < PW.refresh) || !account.online) return;
    this.loading = true;
    this.tiles = key;
    this.fetched = now;
    const r = await listPosters(tiles).catch(() => null);
    this.loading = false;
    if (!r) return;
    if (r.me) this.me = r.me;
    const seen = new Set();
    for (const p of r.posters) {
      seen.add(p.id);
      if (!this.list.has(p.id) && !this.reported.has(p.id)) this.list.set(p.id, p);
    }
    for (const id of this.list.keys()) if (!seen.has(id)) this.drop(id);
    this.dirty = true;
  }

  drop(id) {
    this.list.delete(id);
    this.unbake(id);
    this.dirty = true;
  }

  unbake(id) {
    const t = this.near.get(id);
    if (!t) return;
    this.near.delete(id);
    if (t.mesh) {
      this.o.scene.remove(t.mesh);
      t.mesh.material.map.dispose();
      t.mesh.material.dispose();
    }
    t.dead = true;
  }

  /** Loads and bakes one poster's texture, then swaps its sheet for it. */
  async bake(p) {
    const t = { mesh: null, dead: false };
    this.near.set(p.id, t);
    const img = await posterImage(p.id);
    if (t.dead || !img) {
      if (!img && this.near.get(p.id) === t) t.failed = true;
      return;
    }
    const canvas = bakeWear(document.createElement('canvas'), img, wearOf(p.at, p.exp, serverNow()), p.id);
    img.close?.();
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    t.mesh = new THREE.Mesh(this.sheets.geometry, posterMaterial(tex));
    t.mesh.matrixAutoUpdate = false;
    posterMatrix(p, t.mesh.matrix);
    t.mesh.receiveShadow = true;
    this.o.scene.add(t.mesh);
    this.dirty = true;
  }

  update(dt) {
    if (account.online) this.refresh();
    if (this.placing) {
      if (!this.placing.valid || this.placing.sending) this.press.cancel();
      this.bar.progress(this.press.step(this.pressing, performance.now()));
    }
    const P = this.o.player.pos, now = serverNow();
    for (const p of this.list.values()) if (p.exp <= now) this.drop(p.id);
    const close = [...this.list.values()].map((p) => [p, Math.hypot(p.x - P.x, p.y - P.y, p.z - P.z)]).filter(([, d]) => d < PW.near).sort((a, b) => a[1] - b[1]).slice(0, PW.textures);
    const want = new Set(close.map(([p]) => p.id));
    for (const id of [...this.near.keys()]) if (!want.has(id)) this.unbake(id);
    for (const [p] of close) if (!this.near.has(p.id)) this.bake(p);
    if (this.dirty) this.layout(now);
    if (this.placing) this.aim();
    if (this.viewing) this.look(dt);
    if (this.placing || this.viewing) this.bar.keys(this.keysLive(this.placing ? this.escPlace : this.escView));
  }

  /** Lays the plain sheets out for every poster without a baked texture showing. */
  layout(now) {
    this.dirty = false;
    let i = 0;
    for (const p of this.list.values()) {
      if (i >= CAP) break;
      if (this.near.get(p.id)?.mesh) continue;
      this.sheets.setMatrixAt(i, posterMatrix(p, _m));
      this.sheets.setColorAt(i, _c.setRGB(...sheetTint(wearOf(p.at, p.exp, now))));
      i++;
    }
    this.sheets.count = i;
    this.sheets.instanceMatrix.needsUpdate = true;
    this.sheets.instanceColor.needsUpdate = true;
  }

  /** E on a poster you face: { key, x, z, r, prompt, act } for the faced pick, or null. */
  target(hint) {
    if (this.busy) return null;
    const P = this.o.player.pos;
    let best = null, bd = PW.look;
    for (const p of this.list.values()) {
      const d = Math.hypot(p.x - P.x, p.z - P.z);
      if (d < bd && Math.abs(p.y - P.y) < 2.5) { best = p; bd = d; }
    }
    return best && { key: 'poster:' + best.id, x: best.x, z: best.z, r: 0.4, prompt: hint + ' Look at poster', act: () => this.view(best) };
  }

  /** Opens the editor on a new poster or a saved draft and saves the result as a draft. Needs no email or stock. */
  async make(draft = null) {
    const { toast } = this.o;
    if (this.busy) return null;
    const owner = account.id || 'guest';
    if (!draft && (await listDrafts(owner).catch(() => [])).length >= DRAFTS_MAX) return toast(DRAFTS_MAX + ' drafts saved. Delete one first.', 3200), null;
    const out = await this.o.editor({ draft });
    if (!out) return null;
    const saved = await saveDraft(owner, { ...out, id: draft?.id }).catch(() => null);
    if (!saved) return toast("Couldn't save the poster", 3200), null;
    toast('Saved', 1400);
    return saved;
  }

  /** Why this account can't place a poster now (a WHY key), or null. */
  blocked() {
    const me = this.me;
    if (!account.online || !me) return 'offline';
    if (!me.verified) return 'email_required';
    if (me.left <= 0) return 'no_posters';
    if (me.live >= POSTERS.live) return 'max_live';
    return null;
  }

  /** Starts place mode with a draft's image: a ghost follows the aim; hold the left mouse button (or Place on touch) to pin it. */
  async place(draft) {
    const { toast } = this.o;
    if (this.busy) return;
    await this.refresh(true);
    const why = this.blocked();
    if (why) return toast(WHY[why], 3200);
    const img = await createImageBitmap(draft.image).catch(() => null);
    if (!img) return toast("Couldn't read the poster");
    const canvas = bakeWear(document.createElement('canvas'), img, 0, 'ghost');
    img.close?.();
    this.ghostMat.map?.dispose();
    this.ghostMat.map = new THREE.CanvasTexture(canvas);
    this.ghostMat.map.colorSpace = THREE.SRGBColorSpace;
    this.ghostMat.needsUpdate = true;
    this.placing = { draft, blob: draft.image, spot: null, valid: false, why: 'surface', sending: false };
    this.press.cancel();
    this.bar.show('place', { cancel: () => this.cancel(), down: () => this.hold(true), up: () => this.press.cancel() });
    pushEsc(this.escPlace);
    this.o.tips?.show('poster');
  }

  /** Starts the hold that places the poster, when the spot is good. */
  hold(touch = false) {
    if (this.placing?.valid && !this.placing.sending) this.press.down(this.pressing, performance.now(), touch);
  }

  cancel() {
    if (!this.placing) return;
    this.placing = null;
    this.press.cancel();
    this.bar.progress(0);
    this.ghost.visible = false;
    this.bar.hide();
    popEsc(this.escPlace);
  }

  /** Finds where the poster would go along the view ray: a flat enough wall, stump top or ground it lies flush on. */
  aim() {
    const pl = this.placing, cam = this.o.camera, P = this.o.player.pos;
    if (this.o.busy()) return this.cancel();
    cam.getWorldDirection(_d);
    _a.copy(cam.position);
    _b.copy(_a).addScaledVector(_d, PW.aim + _a.distanceTo(P));
    const hit = this.o.trace(_a, _b);
    pl.spot = null;
    pl.valid = false;
    pl.why = 'surface';
    if (!hit || hit.kind === 'water') {
      this.ghost.visible = false;
      return;
    }
    const n = hit.normal.clone().normalize(), pt = hit.point;
    const wall = Math.abs(n.y) <= PW.wall, floor = n.y >= PW.floor;
    const base = pt.clone();
    if (wall || floor) pt.addScaledVector(n, this.snap(pt, n));
    const spin = floor ? Math.atan2(pt.x - P.x, pt.z - P.z) : 0;
    const spot = { x: pt.x, y: pt.y, z: pt.z, n: [n.x, n.y, n.z], spin };
    pl.spot = spot;
    let why = !(wall || floor) ? 'surface' : Math.hypot(pt.x - P.x, pt.z - P.z) > PW.reach ? 'far' : kept(pt.x, pt.z) ? 'keep_out' : null;
    for (const p of this.list.values()) if (!why && Math.hypot(p.x - pt.x, p.y - pt.y, p.z - pt.z) < PW.gap) why = 'crowded';
    let ok = !why;
    if (ok) {
      axes(n, spin, _r, _u);
      for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
        _p.copy(pt).addScaledVector(_r, (sx * SW * 0.45)).addScaledVector(_u, (sy * SH * 0.45));
        _a.copy(_p).addScaledVector(n, 0.25);
        _b.copy(_p).addScaledVector(n, -(PW.flush + 0.25));
        const h = this.o.trace(_a, _b);
        if (!h || h.kind === 'water' || Math.abs(_p.copy(h.point).sub(base).dot(n)) > PW.flush) { ok = false; why = 'flush'; break; }
      }
    }
    pl.valid = ok;
    pl.why = why;
    posterMatrix(spot, this.ghost.matrix);
    this.ghost.matrix.decompose(this.ghost.position, this.ghost.quaternion, this.ghost.scale);
    this.ghostMat.color.set(ok ? '#ffffff' : '#ff7a70');
    this.ghostMat.opacity = ok ? 0.9 : 0.45;
    this.ghost.visible = true;
  }

  /**
   * How far along n the drawn surface sits from a traced point: the colliders and the terrain the trace reads can sit a
   * few centimetres off the meshes drawn over them (paving, a stump's bark). Casts once per half-metre cell against the
   * plain meshes there and keeps the answer.
   */
  snap(pt, n) {
    const key = [pt.x, pt.y, pt.z].map((v) => Math.round(v * 2)).join(':') + ':' + n.toArray().map((v) => Math.round(v * 4)).join(':');
    if (this.snaps.has(key)) return this.snaps.get(key);
    if (this.snaps.size > 256) this.snaps.clear();
    const meshes = [];
    this.o.scene.traverseVisible((m) => { if (m.isMesh && !m.isInstancedMesh && !m.isSkinnedMesh && m !== this.ghost && !this.isPoster(m)) meshes.push(m); });
    const c = this.caster;
    c.set(_a.copy(pt).addScaledVector(n, 0.3), _d.copy(n).negate());
    c.near = 0;
    c.far = 0.6;
    c.camera = this.o.camera;
    let off = 0;
    for (const h of c.intersectObjects(meshes, false)) {
      if (!h.face) continue;
      _u.copy(h.face.normal).transformDirection(h.object.matrixWorld);
      if (_u.dot(n) < 0.7) continue;
      off = 0.3 - h.distance;
      break;
    }
    this.snaps.set(key, off);
    return off;
  }

  isPoster(m) {
    return m === this.sheets || [...this.near.values()].some((t) => t.mesh === m);
  }

  /**
   * The prompt while placing, ahead of every other target. It has no act (E does nothing): the left mouse button or the
   * Place button starts this.press, and the prompt's ring shows it filling.
   */
  placeTarget() {
    const pl = this.placing;
    if (pl.sending) return { prompt: 'Pinning' };
    if (!pl.valid) return { prompt: AIM[pl.why] };
    return { ...this.pressing, press: this.press, prompt: TOUCH ? 'Hold Place to pin' : '<kbd>LMB</kbd> Hold to pin' };
  }

  async pin() {
    const pl = this.placing;
    if (!pl?.valid || pl.sending) return;
    pl.sending = true;
    this.bar.busy(true);
    const r = await placePoster({ room: this.o.room(), ...pl.spot }, pl.blob);
    pl.sending = false;
    this.bar.busy(false);
    if (this.placing !== pl) return;
    if (!r.ok) {
      const err = r.data?.error;
      this.o.toast(WHY[err] || "Couldn't pin the poster", 3200);
      if (ENDS.has(err)) this.cancel();
      return;
    }
    absorb(r.data.sections, r.data.from, r.data.version);
    this.list.set(r.data.poster.id, r.data.poster);
    if (this.me) this.me = { ...this.me, left: r.data.left, live: this.me.live + 1, next: Math.min(this.me.next ?? Infinity, r.data.poster.exp ?? serverNow() + POSTERS.life) };
    this.dirty = true;
    this.cancel();
    deleteDraft(pl.draft.id).catch(() => {});
    this.o.sound?.chime?.([660, 880]);
    this.o.toast('Pinned', 1600);
  }

  /** Opens the close-up of a poster: the camera eases to face it, with Close and Take down or Report under it. */
  view(p) {
    if (this.busy) return;
    unlockPointer();
    const n = new THREE.Vector3(...p.n).normalize(), at = new THREE.Vector3(p.x, p.y, p.z).addScaledVector(n, PW.lift);
    this.viewing = { p, k: 0, dir: 1, from: this.o.player.pos.clone() };
    const cam = this.o.camera, v = Math.tan(THREE.MathUtils.degToRad(cam.fov) / 2), fit = Math.max(SH / 2 / v, SW / 2 / (v * cam.aspect)) * PW.frame;
    this.focus = { eye: at.clone().addScaledVector(n, Math.max(PW.eye, fit)), at, k: 0 };
    const acts = { close: () => this.close() };
    if (p.mine) acts.down = () => this.takeDown(p);
    else acts.report = () => this.report(p);
    this.bar.show(p.mine ? 'mine' : 'other', acts);
    pushEsc(this.escView);
    this.o.seen?.(p);
  }

  close() {
    if (!this.viewing || this.viewing.dir < 0) return;
    this.viewing.dir = -1;
    this.bar.hide();
    popEsc(this.escView);
  }

  look(dt) {
    const v = this.viewing, P = this.o.player.pos;
    if (v.dir > 0 && (this.o.busy() || Math.hypot(P.x - v.from.x, P.z - v.from.z) > 1)) this.close();
    v.k = Math.max(0, Math.min(1, v.k + (v.dir * dt) / BLEND));
    this.focus.k = v.k;
    if (v.dir < 0 && v.k <= 0) {
      this.viewing = null;
      this.focus = null;
    }
  }

  async takeDown(p) {
    this.bar.busy(true);
    const r = await takeDown(p.id);
    this.bar.busy(false);
    if (!r.ok) return this.o.toast("Couldn't take it down");
    this.drop(p.id);
    if (this.me) this.me = { ...this.me, live: Math.max(0, this.me.live - 1), ...(p.exp === this.me.next ? { next: null } : {}) };
    this.refresh(true);
    this.close();
    this.o.toast('Taken down', 1600);
  }

  async report(p) {
    this.bar.busy(true);
    const r = await reportPoster(p.id);
    this.bar.busy(false);
    if (!r.ok) return this.o.toast(r.status === 429 ? 'Too many reports. Try later.' : "Couldn't send the report");
    this.reported.add(p.id);
    this.drop(p.id);
    this.close();
    this.o.toast('Reported. Thanks.', 1800);
  }
}
