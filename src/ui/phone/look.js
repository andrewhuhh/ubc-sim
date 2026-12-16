import * as THREE from 'three';
import { ICONS } from './icons.js';
import { icon } from '../kit/icons.js';
import { strip } from '../kit/strip.js';
import { SWATCHES, DEFAULT_LOOK, starterLook } from '../../player/look.js';
import { OUTFITS, perkLines } from '../../player/outfitdata.js';
import { Avatar } from '../../player/avatar.js';
import { pieceModel } from '../../player/garments.js';
import { CATALOG, PIECE, SLOTS, BANDS, THEMES, pieceName, listed } from '../../player/cosmeticdata.js';
import { wearPiece, takeOff, grouped, fitKey, coversOf } from '../../economy/closet.js';
import { Thumbs } from '../../render/dressroom.js';
import { sheets, paintCell } from '../../render/thumbsheets.js';
import { CLOTHES, LOOK_FIRST, LOOK_PAGE, byRarity, clothesTile, lookFirstKeys } from '../inventory/tiledata.js';
import { LookControls } from './lookctl.js';
import { nameField } from './namefield.js';
import { HAIR, HAIR_LIST } from '../../player/hairdata.js';
import { shopLink } from './shoplink.js';
import { shopCursor } from './shopcursor.js';
import { setPhoneShortcut } from './shortcuts.js';

const LOCK = icon('lock', 'sm');
const SLOT_NAMES = { outfit: 'Outfit', top: 'Top', bottom: 'Bottom', shoes: 'Shoes', head: 'Head', eyes: 'Eyewear', bag: 'Bag', acc: 'Extras' };
const OPTIONS = {
  top: [['hoodie', 'Hoodie'], ['tee', 'T-shirt'], ['jacket', 'Jacket']],
  hair: HAIR_LIST.map((id) => [id, HAIR[id].name]),
  bag: [['none', 'None'], ['backpack', 'Backpack']],
};
const SORTS = { band: 'By rarity', name: 'By name', new: 'Newest' };
const PAGE = LOOK_PAGE;
let firstKeys = null;
/** A closet cell's sheet: the new-player first page's own sheet when it has the cell (drawn unworn), else its theme's. */
const cellOf = ([sheet, key]) => ((firstKeys ??= new Set(lookFirstKeys())).has(key) && sheet.endsWith('.0') ? [sheets(LOOK_FIRST.index), 'first', key] : [sheets(CLOTHES.index, 4), sheet, key]);
/** The part of the body each picker's thumbnail frames: y range in metres, whether it looks from behind and its half width (0.34). */
const REGION = { outfit: [0, 1.96, false], top: [0.82, 1.62, false], hair: [1.5, 1.92, false, 0.19], bag: [0.95, 1.62, true] };
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
const entryOf = (x) => [x.id, x.c ?? null, 0, x.s, x.u];
const isWorn = (fit, x) => fit?.[fitKey(PIECE[x.id])]?.[4] === x.u;

/** The worn piece covering a slot's free pickers: its own piece, or a full outfit that takes it. */
function cover(fit, slot) {
  const e = fit?.[slot] || (coversOf(PIECE[fit?.outfit?.[0]]).includes(slot) ? fit.outfit : null);
  return e && PIECE[e[0]] ? { slot: fit[slot] ? slot : 'outfit', name: pieceName(PIECE[e[0]], e[1]) } : null;
}

function pieceShot(id, c, w, s) {
  const m = pieceModel(id, { c, w, s });
  return m && { object: m, view: { yaw: 0.5, elev: 0.22, pad: 1.08, back: PIECE[id].slot === 'bag' } };
}

function avatarShot(L, region) {
  const av = new Avatar(L), [y0, y1, back, hw = 0.34] = REGION[region];
  av.tag.visible = false;
  av.animate(0.016, 'idle', 0);
  av.root.userData.dispose = () => {
    av.mesh.geometry.dispose();
    av.pack?.geometry.dispose();
    av.mesh.material.dispose();
    av.skeleton.dispose();
    av.tag.material.map.dispose();
    av.tag.material.dispose();
  };
  return { object: av.root, box: new THREE.Box3(new THREE.Vector3(-hw, y0, -Math.min(hw, 0.24)), new THREE.Vector3(hw, y1, Math.min(hw, 0.24))), view: { yaw: back ? 0.55 : 0.4, elev: 0.1, pad: 1.04, back } };
}

/**
 * The Closet app. Changes go straight onto your avatar, which the camera frames beside the phone (selfie); a piece you
 * don't own is worn on it for you alone (wearLocal) until you pick something else. In the onboarding, before the
 * camera is yours, a portrait of the look stands in.
 */
export function lookApp({ look: saved, update: save, rename, selfie, wardrobe, closet, wearLocal, light, drop }) {
  let el = null, grid = null, bar = null, preview = null, picking = null, list = [], shown = 0, sig = null, syncName = null;
  const f = { slot: 'all', band: 'all', box: 'all', sort: 'band', owned: null };
  let shop, visit, prior, cursor;
  let ctl = null, thumbs = null, big = null, portrait = null, open = false, onboard = false, base = null, peeked = null;
  const look = () => base || saved();
  const update = (patch) => {
    const b = base;
    base = null;
    peeked = null;
    save(b ? { ...b, ...patch } : patch);
  };
  let warming = false;
  const put = (cv, key, make, T = thumbs) => {
    if (cv.dataset.thumb === key) return;
    if (warming) T.prime(key, make);
    T.want(cv, key, make);
  };
  const owned = () => closet()?.pieces?.filter((x) => PIECE[x.id]) || [];
  /** Owned pieces by item and variant: each shows as its worn copy, else its oldest, with every copy in `copies`. */
  const groups = () => {
    const fit = look().fit || {};
    return [...grouped(owned())].map(([key, copies]) => ({ ...(copies.find((x) => isWorn(fit, x)) || copies[0]), key, copies, at: Math.max(...copies.map((x) => x.at)) }));
  };

  const items = () => {
    const mine = groups(), have = new Set(mine.map((x) => x.id));
    const all = f.owned ? mine : [...mine, ...CATALOG.filter((p) => listed(p) && !have.has(p.id)).map((p) => ({ id: p.id, c: p.chroma ? 0 : null, s: 0, ghost: true }))];
    const out = all.filter((x) => {
      const p = PIECE[x.id];
      return (f.slot === 'all' || p.slot === f.slot) && (f.band === 'all' || p.band === Number(f.band)) && (f.box === 'all' || p.box === f.box);
    });
    const by = {
      band: byRarity,
      name: (a, b) => PIECE[a.id].name.localeCompare(PIECE[b.id].name),
      new: (a, b) => !!a.ghost - !!b.ghost || (b.at ?? 0) - (a.at ?? 0),
    }[f.sort] || byRarity;
    out.sort((a, b) => !!a.ghost - !!b.ghost || by(a, b));
    if (visit?.id) {
      const match = out.findIndex((x) => x.id === visit.id && (x.ghost || x.c === visit.c));
      const item = match < 0 ? { id: visit.id, s: 0, ghost: true } : out.splice(match, 1)[0];
      out.unshift({ ...item, c: visit.c, linked: true });
    }
    return out;
  };

  const tile = (x, fit) => {
    const p = PIECE[x.id], name = esc(pieceName(p, x.c));
    const cls = 'lk-tile' + (x.ghost ? ' ghost' : '') + (!x.ghost && isWorn(fit, x) ? ' on' : '') + (preview?.[0] === x.id ? ' peek' : '');
    const stack = x.copies?.length > 1;
    const button = '<button type="button" class="' + cls + '" ' + (x.linked ? 'aria-current="true" ' : '') + (x.ghost ? 'data-id="' + x.id + '"' : 'data-g="' + esc(x.key) + '"') + ' style="--band:' + BANDS[p.band].color + '" title="' + name + '">'
      + '<canvas width="144" height="144"></canvas>' + (x.ghost ? '' : '<i class="lk-on">' + icon('check') + '</i>') + (stack && !cursor ? '<i class="lk-n" data-copies>x' + x.copies.length + '</i>' : '') + '<span>' + name + (x.linked && x.ghost ? '<br>Not owned' : '') + '</span></button>';
    return stack && cursor ? '<div class="lk-stack">' + button + '<button type="button" class="lk-n" data-g="' + esc(x.key) + '" data-copies aria-label="Choose copy">x' + x.copies.length + '</button></div>' : button;
  };

  const shortcuts = (key) => {
    if (!cursor || !open || onboard || !ctl.on) return;
    const all = (selector) => el.querySelectorAll(selector);
    const rows = [
      [ctl.root.querySelectorAll('button')],
      [all('.lk-slots button'), 9],
      [all('.lk-copies [data-cu]')],
      [all('.lk-tile'), PAGE, list.length, more],
    ];
    for (const group of all('[data-pane="basics"] .ui-row')) rows.push([group.querySelectorAll('button:not(#char-save)')]);
    const preferred = el.querySelector('.lk-pane:not([hidden]) :is(.lk-copies:not([hidden]) [data-cu], .lk-tile, .outfits button:enabled)');
    cursor.update(rows, preferred, key);
    const close = bar.querySelector('.lk-x');
    if (close) setPhoneShortcut(close, '6');
  };

  /** Save's hint: Enter while the name field would commit on it, otherwise its own key. */
  const saveKey = () => {
    const save = el.querySelector('#char-save'), live = open && !onboard;
    const enter = live && document.activeElement === el.querySelector('#char-name') && !save.disabled;
    setPhoneShortcut(save, live && !enter ? '8' : undefined);
    if (enter) save.dataset.keycap = 'Enter';
  };

  /** The copy picker for one group: each copy in the order you got it, the worn one marked; picking one wears it. */
  const copies = () => {
    const g = picking && groups().find((x) => x.key === picking);
    bar.hidden = !g;
    if (!g) return;
    const fit = look().fit || {}, p = PIECE[g.id];
    bar.style.setProperty('--band', BANDS[p.band].color);
    bar.innerHTML = '<b>' + esc(pieceName(p, g.c)) + '</b><button type="button" class="' + (cursor ? 'ui-btn lk-close' : 'ui-x') + ' lk-x" aria-label="Close">' + icon('x') + '</button><div>' + g.copies.map((x, i) => '<button type="button" data-cu="' + x.u + '"' + (isWorn(fit, x) ? ' class="on"' : '') + '>' + (i + 1) + '</button>').join('') + '</div>';
  };

  const more = (count = PAGE) => {
    const fit = look().fit || {}, next = list.slice(shown, shown + count);
    copies();
    grid.querySelector('.lk-more')?.remove();
    grid.insertAdjacentHTML('beforeend', next.map((x) => tile(x, fit)).join(''));
    const tiles = grid.querySelectorAll('.lk-tile');
    next.forEach((x, i) => {
      const cv = tiles[shown + i].querySelector('canvas');
      if (visit?.id === x.id) return visit.paint(cv, x.c);
      const tile = clothesTile(x.id, x.c);
      if (tile) paintCell(cv, ...cellOf(tile));
      else put(cv, x.id + '|' + (x.c ?? '') + '|' + x.s, () => pieceShot(x.id, x.c, 0, x.s));
    });
    shown += next.length;
    if (shown < list.length) {
      grid.insertAdjacentHTML('beforeend', '<i class="lk-more"></i>');
      pager.observe(grid.querySelector('.lk-more'));
    }
    shortcuts();
  };
  const pager = new IntersectionObserver((es) => es.some((e) => e.isIntersecting) && more(), { rootMargin: '200px' });

  const fill = (filtered = false, keepPage = false) => {
    if (filtered && visit) visit.id = null;
    if (f.owned === null) f.owned = owned().length > 0;
    el.querySelector('.lk-owned').classList.toggle('on', f.owned);
    for (const b of el.querySelectorAll('.lk-slots button')) {
      b.classList.toggle('on', b.dataset.slot === f.slot);
      b.setAttribute('aria-selected', String(b.dataset.slot === f.slot));
    }
    const count = keepPage && cursor ? Math.max(shown, PAGE) : PAGE;
    list = items();
    shown = 0;
    pager.disconnect();
    grid.innerHTML = '';
    el.querySelector('.lk-empty').hidden = list.length > 0;
    more(count);
  };

  /** Shows the look, with the previewed piece on: on the avatar in play, in the portrait in the onboarding. */
  const stageLook = () => {
    const L = look(), shownLook = preview ? { ...L, fit: wearPiece(L.fit || {}, preview) } : L;
    if (onboard) return put(portrait, 'look:' + JSON.stringify({ ...shownLook, name: '' }), () => avatarShot(shownLook, 'outfit'), big);
    ctl.tag.hidden = !preview;
    ctl.tag.innerHTML = preview ? esc(pieceName(PIECE[preview[0]], preview[1])) + icon('x', 'sm') : '';
    if (preview) {
      base ??= L;
      const k = JSON.stringify(shownLook.fit);
      if (k !== peeked) wearLocal(shownLook);
      peeked = k;
    } else if (base) {
      peeked = null;
      base = null;
      wearLocal(L);
    }
  };

  const sync = () => {
    if (!thumbs || !open) return;
    const L = look(), fit = L.fit || {};
    stageLook();
    const s = owned().map((x) => x.u + (isWorn(fit, x) ? '*' : '')).join(',');
    if (s !== sig) {
      const keepPage = sig !== null;
      sig = s;
      fill(false, keepPage);
    }
    for (const b of grid.querySelectorAll('.lk-tile.ghost')) b.classList.toggle('peek', preview?.[0] === b.dataset.id);
    const base = { ...L, fit: null, outfit: 'none' };
    const tone = [L.build, L.skin, L.hairColor, L.hair, L.topColor, L.pantsColor, L.top, L.bag].join(), headTone = [L.build, L.skin, L.hairColor, L.topColor, L.top].join();
    el.querySelector('.lk-hair-name').textContent = HAIR[L.hair]?.name || '';
    el.querySelector('.outfits').innerHTML = OUTFITS.map((o) => {
      if (wardrobe.owns(o.id)) return '<button type="button" data-v="' + o.id + '"' + (fit.outfit ? ' class="covered"' : '') + '><canvas width="144" height="144"></canvas><span>' + o.name + '</span>' + perkLines(o.id).map((l) => '<small>' + l + '</small>').join('') + '</button>';
      return '<button type="button" class="locked" disabled data-v="' + o.id + '" style="--p:' + wardrobe.progress(o).toFixed(3) + '"><canvas width="144" height="144"></canvas><span>' + LOCK + ' ' + o.name + '</span><small>' + o.unlock.label + '</small></button>';
    }).join('');
    for (const b of el.querySelectorAll('.outfits button')) put(b.querySelector('canvas'), 'outfit:' + b.dataset.v + '|' + tone, () => avatarShot({ ...base, outfit: b.dataset.v }, 'outfit'));
    for (const [key, opts] of Object.entries(OPTIONS)) {
      for (const [v] of opts) if (!warming || key !== 'hair' || v === L.hair) put(el.querySelector('.lk-opts[data-key="' + key + '"] [data-v="' + v + '"] canvas'), key + ':' + v + '|' + (key === 'hair' ? headTone : tone), () => avatarShot({ ...base, [key]: v }, key));
    }
    for (const row of el.querySelectorAll('[data-covers]')) {
      const c = cover(fit, row.dataset.covers), chip = row.querySelector('.cover');
      row.classList.toggle('covered', !!c);
      chip.hidden = !c;
      chip.innerHTML = c ? esc(c.name) + icon('x', 'sm') : '';
      chip.dataset.off = c?.slot || '';
    }
    syncName?.();
    for (const group of el.querySelectorAll('[data-key]')) {
      for (const b of group.querySelectorAll('button[data-v]')) b.classList.toggle('on', b.dataset.v === L[group.dataset.key] && !(group.dataset.key === 'outfit' && fit.outfit));
    }
    shortcuts();
  };

  const tab = (t) => {
    for (const b of el.querySelectorAll('.lk-tabs button')) b.classList.toggle('on', b.dataset.tab === t);
    for (const p of el.querySelectorAll('.lk-pane')) p.hidden = p.dataset.pane !== t;
    shortcuts(null);
  };

  const mount = () => {
    thumbs = new Thumbs({ size: 144 });
    big = new Thumbs({ size: 288, cap: 8 });
    grid = el.querySelector('.lk-grid');
    bar = el.querySelector('.lk-copies');
    ctl = new LookControls({ device: el.closest('.ph-device'), light, drop });
    ctl.root.addEventListener('click', () => shortcuts());
    ctl.tag.addEventListener('click', () => {
      preview = null;
      sync();
    });
    el.querySelector('.lk-stage').innerHTML = '<canvas class="lk-portrait" width="288" height="288"></canvas>';
    portrait = el.querySelector('.lk-portrait');
    for (const [key, colors] of Object.entries(SWATCHES)) {
      el.querySelector('.swatches[data-key="' + key + '"]').innerHTML = colors.map((c) => '<button type="button" data-v="' + c + '" style="--c:' + c + '" aria-label="' + c + '"></button>').join('');
    }
    for (const [key, opts] of Object.entries(OPTIONS)) {
      el.querySelector('.lk-opts[data-key="' + key + '"]').innerHTML = opts.map(([v, n]) => '<button type="button" data-v="' + v + '"' + (key === 'hair' ? ' title="' + n + '" aria-label="' + n + '"' : '') + '><canvas width="144" height="144"></canvas>' + (key === 'hair' ? '' : '<span>' + n + '</span>') + '</button>').join('');
    }
    strip(el.querySelector('.lk-slots')).innerHTML = ['all', 'outfit', ...SLOTS].map((s) => '<button type="button" role="tab" data-slot="' + s + '">' + (SLOT_NAMES[s] || 'All') + '</button>').join('');
    const opts = (pairs, all) => (all ? '<option value="all">' + all + '</option>' : '') + pairs.map(([v, n]) => '<option value="' + v + '">' + n + '</option>').join('');
    el.querySelector('[data-f="band"]').innerHTML = opts(BANDS.map((b, i) => [i, b.name]), 'Rarity');
    el.querySelector('[data-f="box"]').innerHTML = opts(THEMES.map((t) => [t.id, t.name]), 'Box');
    el.querySelector('[data-f="sort"]').innerHTML = opts(Object.entries(SORTS));
    for (const row of el.querySelectorAll('[data-covers]')) row.firstElementChild.insertAdjacentHTML('beforeend', '<button type="button" class="cover" hidden></button>');
    el.addEventListener('change', (e) => {
      const k = e.target.dataset?.f;
      if (!k) return;
      f[k] = e.target.value;
      fill(true);
    });
    el.addEventListener('click', (e) => {
      const fit = look().fit || {};
      const t = e.target.closest('.lk-tabs button');
      if (t) return tab(t.dataset.tab);
      const slot = e.target.closest('.lk-slots button');
      if (slot) {
        f.slot = slot.dataset.slot;
        return fill(true);
      }
      if (e.target.closest('.lk-owned')) {
        f.owned = !f.owned;
        return fill(true);
      }
      const off = e.target.closest('.cover');
      if (off) return update({ fit: takeOff(fit, off.dataset.off) });
      const ghost = e.target.closest('.lk-tile[data-id]');
      if (ghost) {
        const p = PIECE[ghost.dataset.id];
        const c = visit?.id === p.id ? visit.c : p.chroma ? 0 : null;
        preview = preview?.[0] === p.id ? null : [p.id, c ?? null, 0, 0];
        return sync();
      }
      if (e.target.closest('.lk-x')) {
        picking = null;
        copies();
        return shortcuts();
      }
      const copy = e.target.closest('[data-cu]');
      if (copy) {
        const x = owned().find((y) => y.u === copy.dataset.cu);
        if (x) update({ fit: isWorn(fit, x) ? takeOff(fit, fitKey(PIECE[x.id])) : wearPiece(fit, entryOf(x)) });
        return;
      }
      const piece = e.target.closest('[data-g]');
      if (piece) {
        const g = groups().find((x) => x.key === piece.dataset.g);
        preview = null;
        if (!g) return;
        if (e.target.closest('[data-copies]')) {
          picking = picking === g.key ? null : g.key;
          copies();
          shortcuts(picking ? null : g.key);
          return;
        }
        const on = g.copies.find((x) => isWorn(fit, x));
        update({ fit: on ? takeOff(fit, fitKey(PIECE[g.id])) : wearPiece(fit, entryOf(g.copies[0])) });
        return;
      }
      const b = e.target.closest('[data-key] button[data-v]');
      if (!b) return;
      const key = b.closest('[data-key]').dataset.key;
      update(key === 'outfit' && fit.outfit ? { outfit: b.dataset.v, fit: takeOff(fit, 'outfit') } : { [key]: b.dataset.v });
    });
    const name = el.querySelector('#char-name'), save = el.querySelector('#char-save');
    syncName = nameField(name, save, el.querySelector('#char-name-note'), { name: () => look().name, rename });
    if (cursor) for (const type of ['focus', 'blur', 'input']) name.addEventListener(type, saveKey);
    el.querySelector('#char-reset').addEventListener('click', () => update({ ...DEFAULT_LOOK, name: look().name }));
    el.querySelector('#char-random').addEventListener('click', () => update(starterLook(look().name)));
    tab(owned().length ? 'closet' : 'basics');
  };

  return {
    id: 'look',
    name: 'Closet',
    icon: ICONS.look,
    sync,
    render(root, host) {
      el = root;
      cursor = shopCursor(el);
      shop = shopLink(host, 'shop', () => ({
        slot: el.querySelector('[data-pane="closet"]').hidden ? 'all' : f.slot,
        id: preview?.[0], c: preview?.[1],
      }));
    },
    shortcutRoot: () => (open && !onboard && !el.hidden ? [el, shop.link, ctl.root] : null),
    shortcutSelection: () => cursor?.selected,
    up: () => (visit ? 'Shop' : null),
    back: () => visit?.back() ?? false,
    /** The pose the avatar holds while the app is up and it stands still. */
    get pose() {
      return open && !onboard ? ctl.pose : 'idle';
    },
    /** Builds the app, draws its avatar thumbnails and decodes a new player's first closet page now, behind the loader, so the first visit builds, draws and decodes none of them. */
    async warm() {
      await sheets(LOOK_FIRST.index).load('first');
      if (!thumbs) mount();
      const L = look();
      big.prime('look:' + JSON.stringify({ ...L, name: '' }), () => avatarShot(L, 'outfit'));
      warming = open = true;
      try {
        sync();
      } finally {
        warming = open = false;
      }
    },
    onOpen(topic) {
      if (!thumbs) mount();
      open = true;
      onboard = !!el.closest('.ph-look-slot');
      const key = prior ? prior.key : cursor?.key;
      if (topic?.back) {
        visit = topic;
        prior ??= { filters: { ...f }, pane: el.querySelector('.lk-tabs .on').dataset.tab, picking, shown, key };
        picking = null;
        tab('closet');
        const have = owned().some((x) => topic.id ? x.id === topic.id && x.c === topic.c : topic.slot === 'all' || PIECE[x.id].slot === topic.slot);
        Object.assign(f, { slot: topic.slot, band: 'all', box: 'all', owned: have });
        sig = null;
      } else if (prior) {
        Object.assign(f, prior.filters);
        picking = prior.picking;
        tab(prior.pane);
        sig = null;
      }
      for (const field of el.querySelectorAll('[data-f]')) field.value = f[field.dataset.f];
      sync();
      if (topic?.resume && prior) while (shown < Math.min(prior.shown, list.length)) more();
      if (!visit) prior = null;
      if (onboard) return;
      shop.show(!visit);
      ctl.show(true);
      selfie(ctl.frame);
      if (cursor) {
        for (const [action, selector] of [
          ['weapon1', '[data-tab="closet"]'], ['weapon2', '[data-tab="basics"]'], ['weapon3', '.lk-owned'],
          ['6', '#char-random'], ['7', '#char-reset'],
        ]) setPhoneShortcut(el.querySelector(selector), action);
        saveKey();
        shortcuts(visit ? null : key);
      }
      if (visit?.id) grid.firstElementChild.scrollIntoView({ block: 'nearest' });
    },
    onLeave() {
      cursor?.hide();
      delete el.querySelector('#char-save').dataset.keycap;
      shop.show(false);
      visit = null;
      preview = null;
      if (!onboard) stageLook();
      open = false;
      ctl?.show(false);
      selfie(false);
    },
  };
}
