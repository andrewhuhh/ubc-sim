import { add, available, count, list, subscribe, PHOTO_CAP } from './photos.js';
import { icon } from '../kit/icons.js';
import { setShortcut } from '../kit/shortcut.js';
import { clockLabel } from '../../core/gametime.js';
import { gameNow } from '../../net/clock.js';
import { stat, best } from '../../core/stats.js';
import { bindings as K, refresh as refreshKeys } from '../../core/bindings.js';
import { pushEsc, popEsc } from '../../core/escape.js';
import { POSES } from '../../player/posedata.js';
import { FOV, REACH } from '../../player/drone.js';

const MAX_W = 1600;
const THUMB_W = 240;
const ORDER = Object.keys(POSES).filter((k) => k !== 'sit');
const isTyping = (e) => ['INPUT', 'SELECT', 'TEXTAREA'].includes(e.target?.tagName);

function scaled(src, w) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = Math.round((src.height * w) / src.width);
  c.getContext('2d').drawImage(src, 0, 0, c.width, c.height);
  return c;
}

/** Camera mode: the phone's viewfinder over the drone (player/drone.js), a pose for the avatar, and the shutter. */
export class PhoneCamera {
  constructor(ctx) {
    this.ctx = ctx;
    this.active = false;
    this.pose = 'idle';
    this.pending = false;
    this.esc = () => this.close();
    this.saveable = true;
    this.full = false;
    this.n = 0;
    this.readAt = 0;
    const root = (this.root = document.createElement('div'));
    root.id = 'viewfinder';
    root.hidden = true;
    root.innerHTML = '<i class="vf-edge"></i><i class="vf-flash"></i><div class="vf-frame"><i class="vf-c vf-tl"></i><i class="vf-c vf-tr"></i><i class="vf-c vf-bl"></i><i class="vf-c vf-br"></i><i class="vf-dot"></i></div>'
      + '<div class="vf-zoom"><i><b></b></i><span></span></div><p class="vf-range" hidden></p><p class="vf-msg" hidden></p>'
      + '<div class="vf-poses">' + ORDER.map((k) => '<button type="button" data-pose="' + k + '">' + POSES[k] + '</button>').join('') + '</div><button type="button" class="vf-portrait" data-act="portrait">Portrait</button>'
      + '<div class="vf-read ui-hudtext"><p><i class="vf-rec"></i><b class="vf-where"></b><span class="vf-time"></span><span class="vf-count"></span></p><p class="vf-keys"></p></div>'
      + '<button type="button" class="vf-roll" aria-label="Photos" hidden><img alt=""><kbd data-act="photos"></kbd></button>'
      + '<div class="vf-btns"><button type="button" class="ui-x vf-close" aria-label="Put camera away">' + icon('x') + '</button><button type="button" class="vf-shoot" aria-label="Take photo"></button></div>';
    document.body.append(root);
    const q = (s) => root.querySelector(s);
    this.el = { edge: q('.vf-edge'), flash: q('.vf-flash'), zoom: q('.vf-zoom'), zoomBar: q('.vf-zoom b'), zoomText: q('.vf-zoom span'), range: q('.vf-range'), msg: q('.vf-msg'), where: q('.vf-where'), time: q('.vf-time'), count: q('.vf-count'), keys: q('.vf-keys'), poses: q('.vf-poses') };
    q('.vf-shoot').addEventListener('click', () => this.shutter());
    q('.vf-roll').addEventListener('click', () => this.photos());
    q('.vf-close').addEventListener('click', () => this.close());
    this.fade = () => { const r = this.el.poses; r.classList.toggle('more-l', r.scrollLeft > 1); r.classList.toggle('more-r', r.scrollLeft + r.clientWidth < r.scrollWidth - 1); };
    this.el.poses.addEventListener('scroll', this.fade, { passive: true });
    this.el.poses.addEventListener('click', (e) => {
      const b = e.target.closest('[data-pose]');
      if (b) this.setPose(b.dataset.pose);
    });
    q('.vf-portrait').addEventListener('click', () => ctx.drone.portrait());
    const drag = (e) => {
      const r = this.el.zoom.getBoundingClientRect(), t = Math.max(0, Math.min(1, (r.bottom - e.clientY) / r.height));
      ctx.drone.fov = FOV.max * Math.pow(FOV.min / FOV.max, t);
    };
    this.el.zoom.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      this.el.zoom.setPointerCapture(e.pointerId);
      drag(e);
    });
    this.el.zoom.addEventListener('pointermove', (e) => { if (this.el.zoom.hasPointerCapture(e.pointerId)) drag(e); });
    available().then((ok) => { this.saveable = ok; this.sync(); });
    subscribe(() => this.sync());
    this.sync();
    addEventListener('keydown', (e) => this.keydown(e), true);
    addEventListener('mousedown', (e) => {
      if (!this.active || e.target !== ctx.canvas) return;
      e.stopImmediatePropagation();
      if (e.button === 0) this.shutter();
    }, true);
    addEventListener('wheel', (e) => {
      if (!this.active) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      ctx.drone.zoom(Math.exp((e.deltaMode === 1 ? e.deltaY * 40 : e.deltaY) * 0.0015));
    }, { capture: true, passive: false });
  }

  async sync() {
    this.n = await count();
    this.full = this.n >= PHOTO_CAP;
    this.el.count.textContent = this.saveable ? this.n + ' / ' + PHOTO_CAP : '';
    const msg = !this.saveable ? "This browser can't save photos (private mode?)." : this.full ? 'Photos is full. Delete some to take more.' : '';
    this.el.msg.textContent = msg;
    this.el.msg.hidden = !msg;
    const last = this.n ? (await list()).at(-1) : null, roll = this.root.querySelector('.vf-roll');
    roll.hidden = !last?.thumb;
    if (last?.thumb && roll.querySelector('img').src !== last.thumb) roll.querySelector('img').src = last.thumb;
  }

  /** Puts the camera away and opens Photos (the gallery thumbnail, or the photos key). */
  photos() {
    if (!this.active) return;
    this.close();
    this.ctx.photos?.();
  }

  keydown(e) {
    if (isTyping(e)) return;
    const take = () => { e.preventDefault(); e.stopImmediatePropagation(); };
    if (!this.active) {
      if (!K.is(e, 'camera')) return;
      take();
      if (!e.repeat) this.open();
      return;
    }
    if (K.is(e, 'camera')) {
      take();
      if (!e.repeat) this.close();
    } else if (K.is(e, 'shutter')) {
      take();
      if (!e.repeat) this.shutter();
    } else if (K.is(e, 'pose')) {
      take();
      if (!e.repeat) this.setPose(ORDER[(ORDER.indexOf(this.pose) + 1) % ORDER.length]);
    } else if (K.is(e, 'droneHome')) {
      take();
      if (!e.repeat) this.ctx.drone.reset();
    } else if (K.is(e, 'portrait')) {
      take();
      if (!e.repeat) this.ctx.drone.portrait();
    } else if (K.is(e, 'photos')) {
      take();
      if (!e.repeat) this.photos();
    }
  }

  open() {
    if (this.active) return true;
    if (this.ctx.busy()) return false;
    this.active = true;
    pushEsc(this.esc);
    this.ctx.held.close();
    this.ctx.drone.start(this.ctx.camera);
    this.setPose('idle');
    this.root.hidden = false;
    this.fade();
    document.body.classList.add('camera-mode');
    this.el.keys.innerHTML = '<kbd>Click</kbd>' + K.hint('shutter') + ' shutter <kbd>Wheel</kbd> zoom ' + K.hint('rollLeft') + K.hint('rollRight') + ' roll ' + K.hint('pose') + ' pose ' + K.hint('portrait') + ' portrait ' + K.hint('droneHome') + ' reset ' + K.hint('photos') + ' photos <kbd>Esc</kbd> put away';
    refreshKeys(this.root);
    this.caps();
    this.readAt = 0;
    this.ctx.lock();
    return true;
  }

  close() {
    if (!this.active) return;
    this.active = false;
    popEsc(this.esc);
    this.pending = false;
    this.ctx.drone.stop();
    this.root.hidden = true;
    document.body.classList.remove('camera-mode');
  }

  toggle() {
    if (this.active) this.close();
    else this.open();
  }

  setPose(k) {
    this.pose = k;
    for (const b of this.el.poses.children) b.classList.toggle('on', b.dataset.pose === k);
    if (this.active) this.caps();
  }

  /** The keycaps on the strip's next pose (the pose key's target) and the portrait button, set once the camera layer is live. */
  caps() {
    const next = ORDER[(ORDER.indexOf(this.pose) + 1) % ORDER.length];
    for (const b of this.el.poses.children) setShortcut(b, b.dataset.pose === next ? 'pose' : '');
    setShortcut(this.root.querySelector('.vf-portrait'), 'portrait');
    this.el.poses.querySelector('[data-keycap]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    this.fade();
  }

  update(dt) {
    if (!this.active) return;
    if (this.ctx.busy()) return this.close();
    const D = this.ctx.drone, t = Math.log(D.fov / FOV.max) / Math.log(FOV.min / FOV.max);
    this.el.zoomBar.style.bottom = t * 100 + '%';
    this.el.zoomText.textContent = Math.round(D.fov) + '°' + (Math.abs(D.roll) > 0.01 ? ' ' + Math.round((-D.roll * 180) / Math.PI) + '° roll' : '');
    this.el.edge.style.opacity = D.edge.toFixed(2);
    this.el.range.hidden = D.edge <= 0;
    this.el.range.classList.toggle('max', D.edge > 0.97);
    if (!this.el.range.hidden) this.el.range.textContent = Math.min(REACH, Math.round(D.dist)) + ' / ' + REACH + ' m';
    this.readAt -= dt;
    if (this.readAt > 0) return;
    this.readAt = 1;
    this.el.where.textContent = this.ctx.where().name;
    this.el.time.textContent = clockLabel(gameNow().hour).toLowerCase();
  }

  shutter() {
    if (!this.active || this.pending) return;
    if (!this.saveable || this.full) {
      this.root.classList.remove('nope');
      void this.root.offsetWidth;
      this.root.classList.add('nope');
      return;
    }
    this.pending = true;
    this.ctx.sound?.shutter?.();
    this.el.flash.classList.remove('go');
    void this.el.flash.offsetWidth;
    this.el.flash.classList.add('go');
  }

  capture() {
    if (!this.pending) return;
    this.pending = false;
    const src = this.ctx.canvas;
    const big = scaled(src, Math.min(MAX_W, src.width));
    const thumb = scaled(big, THUMB_W).toDataURL('image/jpeg', 0.8);
    const where = this.ctx.where(), site = this.ctx.site();
    big.toBlob((blob) => blob && this.save({ blob, thumb, w: big.width, h: big.height, at: Date.now(), where: where.name, x: Math.round(where.x), z: Math.round(where.z) }, site), 'image/jpeg', 0.88);
  }

  async save(rec, site) {
    if (site && !(await list()).some((p) => p.site === site)) rec.site = site;
    const saved = await add(rec);
    if (!saved) return;
    stat('photo.n');
    if (site) best('photo.site.' + site, 1);
    this.ctx.onShot?.(saved);
  }
}
