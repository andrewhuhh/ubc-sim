import { ICONS } from './icons.js';
import { icon } from '../kit/icons.js';
import { list, get, remove, update, subscribe, PHOTO_CAP } from './photos.js';
import { bindings as K } from '../../core/bindings.js';
import { TOUCH } from '../../core/quality.js';
import { ownsEsc } from '../../core/escape.js';
import { armedButton, armEsc } from '../kit/arm.js';
import { CONFIRM, guardRepeat } from '../kit/confirm.js';
import { newsPanel } from './newsphoto.js';
import { phoneShortcutAttr, setPhoneShortcut } from './shortcuts.js';

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';');
const when = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Vancouver', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
const pad = (n) => String(n).padStart(2, '0');
const fileName = (t) => { const d = new Date(t); return 'ubc-sim-' + d.getFullYear() + pad(d.getMonth() + 1) + pad(d.getDate()) + '-' + pad(d.getHours()) + pad(d.getMinutes()) + '.jpg'; };

export function photosApp() {
  let el = null, shots = [], open = null, url = null, armed = false, live = false, rec = null, sel = null, seq = 0, selAt = 0, reveal = false;
  const nl = newsPanel({ save: (id, patch) => update(id, patch), redraw: () => { if (live && open != null) view(open); } });
  const drop = () => { if (url) URL.revokeObjectURL(url); url = null; };

  const cap = (side) => (TOUCH ? '' : ' data-keycap="' + side + '" data-phone-key');
  const mark = () => {
    if (!shots.some((p) => p.id === sel)) sel = shots[Math.min(selAt, shots.length - 1)]?.id ?? null;
    selAt = Math.max(0, shots.findIndex((p) => p.id === sel));
    for (const t of el.querySelectorAll('.pr-thumb')) {
      const on = Number(t.dataset.id) === sel;
      t.classList.toggle('pr-sel', on);
      setPhoneShortcut(t, on ? 'weapon1' : '');
    }
  };
  const pick = (d) => {
    if (!shots.length) return;
    const i = shots.findIndex((p) => p.id === sel);
    sel = shots[i < 0 ? (d < 0 ? shots.length - 1 : 0) : (i + d + shots.length) % shots.length].id;
    mark();
    el.querySelector('.pr-sel')?.scrollIntoView({ block: 'nearest' });
  };
  const steps = () => (TOUCH || shots.length < 2 ? '' : '<div class="pr-steps"><span>' + ['Previous', 'Next'].map((dir, i) =>
    '<button type="button" data-step="' + (i ? 1 : -1) + '" aria-label="' + dir + ' photo"' + phoneShortcutAttr(i ? 'PageDown' : 'PageUp') + '></button>').join('') + 'Photo</span></div>');

  const grid = () => {
    drop();
    open = null;
    el.innerHTML = '<h3 class="ui-h">' + shots.length + ' / ' + PHOTO_CAP + '</h3>' + steps()
      + (shots.length ? '<div class="pr-grid">' + shots.map((p) => '<button type="button" class="pr-thumb' + (p.pinned ? '' : ' off') + '" data-id="' + p.id + '" aria-label="' + esc(p.where || 'Photo') + '"><img src="' + p.thumb + '" alt=""></button>').join('') + '</div>'
        : '<p class="ui-empty">No photos yet. Press ' + K.hint('camera') + ' or open Camera to take one.</p>');
    if (sel == null && shots.length) sel = shots[0].id;
    mark();
    if (reveal) el.querySelector('.pr-sel')?.scrollIntoView({ block: 'nearest' });
    reveal = false;
  };

  const view = async (id) => {
    const i = shots.findIndex((p) => p.id === id), token = ++seq;
    const got = i >= 0 && (await get(id));
    if (token !== seq) return;
    rec = got;
    if (!rec) return grid();
    drop();
    open = id;
    sel = id;
    armed = false;
    url = URL.createObjectURL(rec.blob);
    el.innerHTML = '<div class="pr-full"><img src="' + url + '" alt=""><div class="pr-cap"><b>' + esc(rec.where || 'Somewhere') + '</b><small>' + when.format(rec.at) + '</small></div>'
      + '<div class="pr-nav"><button type="button" class="ui-btn sm" data-act="prev" aria-label="Previous"' + cap('←') + (i > 0 ? '' : ' disabled') + '>' + icon('chevron-left') + '</button><button type="button" class="ui-btn sm" data-act="next" aria-label="Next"' + cap('→') + (i < shots.length - 1 ? '' : ' disabled') + '>' + icon('chevron-right') + '</button></div>'
      + '<div class="pr-acts"><button type="button" class="ui-btn sm" data-act="pin"' + phoneShortcutAttr('weapon1') + '>' + (rec.pinned ? 'Remove from notebook' : 'Add to notebook') + '</button><a class="ui-btn sm" data-act="save" href="' + url + '" download="' + fileName(rec.at) + '">Save</a><button type="button" class="ui-btn sm pr-del" data-act="del" data-photo="' + id + '"' + phoneShortcutAttr('9') + '>Delete</button></div>' + nl.html(rec) + '</div>';
    const input = el.querySelector('[data-nl="caption"]');
    if (input && document.activeElement !== input && !input.disabled) input.focus({ preventScroll: true });
  };

  const step = (d) => {
    const i = shots.findIndex((p) => p.id === open) + d;
    if (shots[i]) view(shots[i].id);
  };

  const act = async (b) => {
    const a = b.dataset.act;
    if (rec && nl.act(b, rec, el)) return;
    if (a === 'prev') return step(-1);
    if (a === 'next') return step(1);
    if (a === 'pin') {
      const p = shots.find((s) => s.id === open);
      if (p) await update(open, { pinned: !p.pinned });
      return;
    }
    if (a !== 'del') return;
    if (!armed) {
      armed = true;
      b.classList.add('armed');
      b.addEventListener('keydown', guardRepeat);
      b.setAttribute('aria-description', 'Delete photo');
      b.textContent = CONFIRM;
      return;
    }
    const i = shots.findIndex((p) => p.id === open);
    const next = shots[i + 1] || shots[i - 1];
    await remove(open);
    if (next) view(next.id);
  };

  const refresh = async () => {
    shots = await list();
    if (!live) return;
    if (open == null) grid();
    else if (shots.some((p) => p.id === open)) view(open);
    else grid();
  };

  return {
    id: 'photos',
    name: 'Photos',
    icon: ICONS.photos,
    render(root) {
      el = root;
      el.addEventListener('click', (e) => {
        const st = e.target.closest('[data-step]');
        if (st) return pick(Number(st.dataset.step));
        const t = e.target.closest('[data-id]');
        if (t) return view(Number(t.dataset.id));
        const b = e.target.closest('[data-act]');
        if (b) act(b);
      });
      el.addEventListener('input', (e) => { if (e.target.dataset?.nl === 'caption') nl.type(e.target.value); });
      subscribe(refresh);
    },
    onOpen() {
      live = true;
      open = null;
      reveal = true;
      nl.reset();
      refresh();
    },
    onLeave() {
      live = false;
      drop();
      open = null;
    },
    back() {
      if (open == null) return false;
      reveal = true;
      grid();
      return true;
    },
    up: () => (open == null ? null : 'Photos'),
    shortcutRoot: () => el,
    shortcutSelection: () => (open == null ? el?.querySelector('.pr-sel') : null),
    onShortcut(e, escOwner) {
      if (open == null) return false;
      const left = e.code === 'ArrowLeft' || K.is(e, 'left'), right = e.code === 'ArrowRight' || K.is(e, 'right');
      if (left === right) return false;
      if (!e.repeat && !e.isComposing && !e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey && document.hasFocus() && ownsEsc(escOwner, armedButton() && armEsc)) step(left ? -1 : 1);
      return true;
    },
  };
}

export function linkNotebook(nb) {
  nb.photosHint = 'Press ' + K.hint('camera') + ' to take a photo. Every shot is taped in here.';
  const sync = async () => {
    const all = await list();
    nb.setPhotos(
      all.filter((p) => p.pinned).map((p) => ({ id: p.id, thumbUrl: p.thumb, where: p.where, at: p.at })),
      Object.fromEntries(all.filter((p) => p.site).map((p) => [p.site, p.thumb])),
    );
  };
  subscribe(sync);
  sync();
}
