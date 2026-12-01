import { add, available, count, list, subscribe, PHOTO_CAP } from './photos.js';
import { stats, stat, best } from '../../core/stats.js';
import { bindings as K } from '../../core/bindings.js';

const MAX_W = 1600;
const THUMB_W = 240;
const MAX_ZOOM = 4;
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';');
const timeFmt = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Vancouver', hour: 'numeric', minute: '2-digit' });
const isTyping = (e) => ['INPUT', 'SELECT', 'TEXTAREA'].includes(e.target?.tagName);
const ZOOM_KEYS = { Equal: 1.25, NumpadAdd: 1.25, Minus: 0.8, NumpadSubtract: 0.8 };

function scaled(src, w) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = Math.round((src.height * w) / src.width);
  c.getContext('2d').drawImage(src, 0, 0, c.width, c.height);
  return c;
}

export class PhoneCamera {
  constructor(ctx) {
    this.ctx = ctx;
    this.active = false;
    this.zoom = 1;
    this.lens = 1;
    this.pending = false;
    this.closedAt = 0;
    this.saveable = true;
    this.full = false;
    this.n = 0;
    this.readAt = 0;
    const root = (this.root = document.createElement('div'));
    root.id = 'viewfinder';
    root.hidden = true;
    root.innerHTML = '<i class="vf-flash"></i><div class="vf-frame"><i class="vf-c vf-tl"></i><i class="vf-c vf-tr"></i><i class="vf-c vf-bl"></i><i class="vf-c vf-br"></i><i class="vf-dot"></i></div>'
      + '<div class="vf-zoom"><i><b></b></i><span>1.0×</span></div><p class="vf-msg" hidden></p>'
      + '<div class="vf-read ui-hudtext"><p><i class="vf-rec"></i><b class="vf-where"></b><span class="vf-time"></span><span class="vf-count"></span></p><p class="vf-keys"></p></div>'
      + '<div class="vf-btns"><button type="button" class="ui-btn vf-close" aria-label="Put camera away">&times;</button><button type="button" class="vf-shoot" aria-label="Take photo"></button></div>';
    document.body.append(root);
    const q = (s) => root.querySelector(s);
    this.el = { flash: q('.vf-flash'), zoomBar: q('.vf-zoom b'), zoomText: q('.vf-zoom span'), msg: q('.vf-msg'), where: q('.vf-where'), time: q('.vf-time'), count: q('.vf-count'), keys: q('.vf-keys') };
    q('.vf-shoot').addEventListener('click', () => this.shutter());
    q('.vf-close').addEventListener('click', () => this.close());
    available().then((ok) => { this.saveable = ok; this.sync(); });
    subscribe(() => this.sync());
    this.sync();
    addEventListener('keydown', (e) => this.keydown(e), true);
    addEventListener('mousedown', (e) => {
      if (!this.active || e.button !== 0 || e.target !== ctx.canvas) return;
      e.stopImmediatePropagation();
      this.shutter();
    }, true);
    addEventListener('wheel', (e) => {
      if (!this.active) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      this.setZoom(this.zoom * Math.exp(-(e.deltaMode === 1 ? e.deltaY * 40 : e.deltaY) * 0.0015));
    }, { capture: true, passive: false });
  }

  async sync() {
    this.n = await count();
    this.full = this.n >= PHOTO_CAP;
    this.el.count.textContent = this.saveable ? this.n + ' / ' + PHOTO_CAP : '';
    const msg = !this.saveable ? "This browser can't save photos (private mode?)." : this.full ? 'Photos is full. Delete some to take more.' : '';
    this.el.msg.textContent = msg;
    this.el.msg.hidden = !msg;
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
    if (e.code === 'Escape' || K.is(e, 'camera')) {
      take();
      if (!e.repeat) this.close();
    } else if (e.code === 'Space' || e.code === 'Enter' || e.code === 'NumpadEnter') {
      take();
      if (!e.repeat) this.shutter();
    } else if (ZOOM_KEYS[e.code]) {
      take();
      this.setZoom(this.zoom * ZOOM_KEYS[e.code]);
    }
  }

  open() {
    if (this.active) return true;
    if (this.ctx.busy()) return false;
    this.active = true;
    this.zoom = this.lens = 1;
    this.ctx.held.close();
    this.ctx.held.setPose('phoneLand');
    this.root.hidden = false;
    document.body.classList.add('camera-mode');
    this.el.keys.innerHTML = '<kbd>Click</kbd> shutter <kbd>Wheel</kbd> zoom ' + K.hint('camera') + '<kbd>Esc</kbd> put camera away';
    this.readAt = 0;
    this.setZoom(1);
    this.ctx.lock();
    return true;
  }

  close() {
    if (!this.active) return;
    this.active = false;
    this.pending = false;
    this.closedAt = performance.now();
    this.zoom = this.lens = 1;
    this.ctx.held.setPose(null);
    this.root.hidden = true;
    document.body.classList.remove('camera-mode');
  }

  toggle() {
    if (this.active) this.close();
    else this.open();
  }

  setZoom(z) {
    this.zoom = Math.max(1, Math.min(MAX_ZOOM, z));
    this.el.zoomBar.style.bottom = ((this.zoom - 1) / (MAX_ZOOM - 1)) * 100 + '%';
    this.el.zoomText.textContent = this.zoom.toFixed(1) + '×';
  }

  update(dt) {
    if (!this.active) return;
    if (this.ctx.busy()) return this.close();
    this.lens += (this.zoom - this.lens) * (1 - Math.exp(-12 * dt));
    this.readAt -= dt;
    if (this.readAt > 0) return;
    this.readAt = 1;
    this.el.where.textContent = this.ctx.where().name;
    this.el.time.textContent = timeFmt.format(new Date()).toLowerCase();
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
    big.toBlob((blob) => blob && this.save({ blob, thumb, w: big.width, h: big.height, at: Date.now(), where: where.name, x: Math.round(where.x), z: Math.round(where.z), district: where.district }, site), 'image/jpeg', 0.88);
  }

  async save(rec, site) {
    if (site && !(await list()).some((p) => p.site === site)) rec.site = site;
    const saved = await add(rec);
    if (!saved) return;
    const first = !stats()['photo.n'];
    stat('photo.n');
    if (site) best('photo.site.' + site, 1);
    if (first) this.ctx.toast('Saved to Photos. Pin your favourites to the notebook.', 4000);
    this.ctx.onShot?.(saved);
  }
}
