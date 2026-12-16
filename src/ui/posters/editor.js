import { ownsEsc, pushEsc, popEsc, unlockPointer } from '../../core/escape.js';
import { TOUCH } from '../../core/quality.js';
import { POSTERS, safeText } from '../../net/protocol.js';
import { hasSlur } from '../../net/chatfilter.js';
import { icon } from '../kit/icons.js';
import { enter, exit } from '../kit/motion.js';
import { pressShortcut, setShortcut, shortcutAttr } from '../kit/shortcut.js';
import { History, encodeWithin, parseHex, wrapLines } from './postercore.js';
import { colourWheel } from './wheel.js';

const styles = document.createElement('link');
styles.rel = 'stylesheet';
styles.href = new URL('src/ui/posters/editor.css', document.baseURI).href;
document.head.append(styles);

const W = POSTERS.w, H = POSTERS.h;
const PAPER = '--ui-paper';
const PALETTE = ['--ui-poster-black', '--ui-white', PAPER, '--ui-red-fill', '--ui-gold', '--ui-green', '--ui-blue-fill', '--ui-navy'];
const SIZE_MIN = 2, SIZE_MAX = 40, RECENT = 8;
const TEXT_MAX = 120;
const TEXT_W = 200, TEXT_FS = 28, TEXT_MIN_W = 60, LINE = 1.2;
const UNDO = 30;

let open = null;
const brush = { size: 10, alpha: 1, ink: null };
const recent = [];

addEventListener('keydown', (e) => {
  if (!open) return;
  const inField = e.target?.closest?.('textarea, input');
  if ((e.ctrlKey || e.metaKey) && e.code === 'KeyZ' && !inField) {
    e.preventDefault();
    open.undo();
  } else open.keydown(e);
  e.stopImmediatePropagation();
}, true);

const button = (cls, name, label, key) => '<button type="button" class="ui-btn icon ' + cls + '" aria-label="' + label + '"' + (key ? shortcutAttr(key) : '') + '>' + icon(name) + '</button>';

/** Whether this browser's canvas encodes a type (Safari falls back to PNG for WebP; the server takes JPEG then). */
const encodes = (type) => {
  const c = document.createElement('canvas');
  c.width = c.height = 1;
  return c.toDataURL(type).startsWith('data:' + type);
};

/**
 * Opens the full-screen poster editor, blank or on a saved draft ({ paint, texts }).
 * @returns {Promise<{ image: Blob, paint: Blob, texts: object[] } | null>} on Save: the finished poster as WebP (JPEG
 * where WebP can't be encoded) under POSTERS.bytes, and the paint layer and text boxes to edit it again; null when closed
 */
export function openPosterEditor({ draft = null } = {}) {
  if (open) return Promise.resolve(null);
  unlockPointer();
  const css = getComputedStyle(document.documentElement);
  const colour = (token) => css.getPropertyValue(token).trim();
  const paper = colour(PAPER);

  const root = document.createElement('div');
  root.className = 'pe';
  root.innerHTML = '<div class="pe-card" role="dialog" aria-label="Poster">'
    + '<div class="pe-head">'
    + (TOUCH ? '' : '<kbd class="ui-key sm pe-esc">Esc</kbd>') + '<button type="button" class="ui-x in pe-close" aria-label="Close">' + icon('x') + '</button></div>'
    + '<div class="pe-wrap"><div class="pe-stage"><canvas width="' + W + '" height="' + H + '"></canvas><canvas class="pe-ink" width="' + W + '" height="' + H + '"></canvas><div class="pe-texts"></div></div>'
    + '<div class="pe-picker" hidden><div class="pe-pick-side"><input class="ui-input pe-hex" maxlength="7" spellcheck="false" autocomplete="off" aria-label="Hex"><div class="pe-recent"></div></div></div></div>'
    + '<div class="pe-tools">'
    + button('pe-tool on', 'brush', 'Brush', 'KeyB') + button('pe-tool', 'eraser', 'Eraser', 'KeyE') + button('pe-add', 'type', 'Add text', 'KeyA')
    + '<span class="pe-sep"></span>'
    + '<span class="pe-sep"></span>' + button('pe-undo', 'undo-2', 'Undo', 'KeyZ')
    + '</div>'
    + '<div class="pe-palette">' + PALETTE.map((t, i) => '<button type="button" class="pe-swatch" aria-label="Colour ' + (i + 1) + '"' + shortcutAttr(String(i + 1)) + ' style="background: var(' + t + ')"></button>').join('')
    + '<button type="button" class="pe-swatch pe-wheel" aria-label="Colour wheel" aria-expanded="false"' + shortcutAttr('9') + '><i></i></button></div>'
    + '<div class="pe-brush">'
    + '<label class="pe-slide"><span>Size</span><input type="range" class="ui-slider pe-size" min="' + SIZE_MIN + '" max="' + SIZE_MAX + '" step="1"><b></b></label>'
    + '<label class="pe-slide"><span>Opacity</span><input type="range" class="ui-slider pe-alpha" min="5" max="100" step="5"><b></b></label></div>'
    + '<div class="pe-foot"><span class="pe-msg" role="status"></span><button type="button" class="ui-btn primary pe-done"' + shortcutAttr('KeyS') + ' disabled>' + icon('check', 'sm') + ' Save</button></div>'
    + '</div>';
  const $ = (s) => root.querySelector(s);
  const $$ = (s) => [...root.querySelectorAll(s)];
  const canvas = $('canvas'), stage = $('.pe-stage'), wrap = $('.pe-wrap'), layer = $('.pe-texts');
  const g = canvas.getContext('2d', { willReadFrequently: true });
  const inkLayer = $('.pe-ink'), sg = inkLayer.getContext('2d');
  const hexOf = (c) => {
    sg.fillStyle = '#000';
    sg.fillStyle = c;
    return parseHex(sg.fillStyle) || '#000000';
  };
  const swatches = PALETTE.map((t) => hexOf(colour(t)));
  g.fillStyle = paper;
  g.fillRect(0, 0, W, H);

  let tool = 'brush', size = brush.size, alpha = brush.alpha, ink = brush.ink || swatches[0];
  let k = 1, inked = false, texts = [], active = null, busy = false;
  const history = new History(UNDO);
  const snapshot = (img = g.getImageData(0, 0, W, H)) => ({ img, inked, texts: texts.map(({ id, x, y, w, fs, color, text }) => ({ id, x, y, w, fs, color, text })) });
  const commit = (img) => {
    history.push(snapshot(img));
    sync();
  };
  const textCommit = () => commit(history.now.img);
  const flushText = () => {
    const was = new Map(history.now.texts.map((d) => [d.id, d.text]));
    if (texts.some((t) => was.has(t.id) && was.get(t.id) !== t.text)) textCommit();
  };
  const undo = () => {
    flushText();
    const s = history.undo();
    if (s) restore(s);
  };

  const sync = () => {
    $('.pe-done').disabled = busy || !(inked || texts.some((t) => t.text.trim()));
    $('.pe-undo').disabled = !history.canUndo;
  };
  const say = (msg) => { $('.pe-msg').textContent = msg; };

  const fit = () => {
    const r = wrap.getBoundingClientRect();
    const dw = Math.max(1, Math.floor(Math.min(r.width, r.height * W / H)));
    k = dw / W;
    stage.style.width = dw + 'px';
    stage.style.height = Math.round(dw * H / W) + 'px';
    for (const t of texts) place(t);
  };
  const ro = new ResizeObserver(fit);

  const pick = (sel, el) => {
    for (const b of $$(sel)) b.classList.toggle('on', b === el);
  };
  const setTool = (name) => {
    tool = name;
    pick('.pe-tool', $(name === 'brush' ? '.pe-tool' : '.pe-tool + .pe-tool'));
  };

  // Strokes
  const toPoster = (e) => {
    const r = canvas.getBoundingClientRect();
    return { x: (e.clientX - r.left) * W / r.width, y: (e.clientY - r.top) * H / r.height };
  };
  let stroke = null;
  canvas.addEventListener('pointerdown', (e) => {
    if (stroke || !e.isPrimary || e.button > 0) return;
    e.preventDefault();
    select(null);
    canvas.setPointerCapture(e.pointerId);
    const p = toPoster(e);
    stroke = { id: e.pointerId, pts: [p], alpha: tool === 'eraser' ? 1 : alpha };
    showPicker(false);
    inkLayer.style.opacity = String(stroke.alpha);
    sg.fillStyle = sg.strokeStyle = tool === 'eraser' ? paper : ink;
    sg.lineWidth = size;
    sg.lineCap = sg.lineJoin = 'round';
    drawStroke();
  });
  const drawStroke = () => {
    const pts = stroke.pts, n = pts.length;
    sg.clearRect(0, 0, W, H);
    sg.beginPath();
    if (n === 1) {
      sg.arc(pts[0].x, pts[0].y, size / 2, 0, Math.PI * 2);
      sg.fill();
      return;
    }
    sg.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < n - 1; i++) sg.quadraticCurveTo(pts[i].x, pts[i].y, (pts[i].x + pts[i + 1].x) / 2, (pts[i].y + pts[i + 1].y) / 2);
    sg.lineTo(pts[n - 1].x, pts[n - 1].y);
    sg.stroke();
  };
  canvas.addEventListener('pointermove', (e) => {
    if (!stroke || e.pointerId !== stroke.id) return;
    const evs = e.getCoalescedEvents?.();
    for (const ev of evs?.length ? evs : [e]) {
      const p = toPoster(ev), last = stroke.pts[stroke.pts.length - 1];
      if (Math.hypot(p.x - last.x, p.y - last.y) >= 0.5) stroke.pts.push(p);
    }
    drawStroke();
  });
  const endStroke = (e) => {
    if (!stroke || e.pointerId !== stroke.id) return;
    drawStroke();
    g.globalAlpha = stroke.alpha;
    g.drawImage(inkLayer, 0, 0);
    g.globalAlpha = 1;
    sg.clearRect(0, 0, W, H);
    if (tool !== 'eraser') remember(ink);
    stroke = null;
    inked = true;
    say('');
    commit();
  };
  canvas.addEventListener('pointerup', endStroke);
  canvas.addEventListener('pointercancel', endStroke);

  // Text boxes
  const place = (t) => {
    const s = t.el.style;
    s.left = t.x * k + 'px';
    s.top = t.y * k + 'px';
    s.width = t.w * k + 'px';
    t.area.style.fontSize = t.fs * k + 'px';
    t.area.style.color = t.color;
    t.area.style.height = '0';
    t.area.style.height = t.area.scrollHeight + 'px';
  };
  const height = (t) => t.area.offsetHeight / k;
  const select = (t) => {
    flushText();
    if (active && active !== t) {
      active.el.classList.remove('on');
      setShortcut(active.el.querySelector('.pe-del'));
    }
    active = t;
    if (t) {
      t.el.classList.add('on');
      setShortcut(t.el.querySelector('.pe-del'), 'KeyX');
    }
  };
  const drag = (t, e, move) => {
    e.preventDefault();
    e.stopPropagation();
    select(t);
    const start = { x: e.clientX, y: e.clientY, tx: t.x, ty: t.y, w: t.w, fs: t.fs };
    const handle = e.currentTarget;
    handle.setPointerCapture(e.pointerId);
    let moved = false;
    const onMove = (ev) => {
      if (ev.pointerId !== e.pointerId) return;
      moved = true;
      const dx = (ev.clientX - start.x) / k, dy = (ev.clientY - start.y) / k;
      move(start, dx, dy);
      place(t);
    };
    const onUp = (ev) => {
      if (ev.pointerId !== e.pointerId) return;
      handle.removeEventListener('pointermove', onMove);
      handle.removeEventListener('pointerup', onUp);
      handle.removeEventListener('pointercancel', onUp);
      if (moved) textCommit();
    };
    handle.addEventListener('pointermove', onMove);
    handle.addEventListener('pointerup', onUp);
    handle.addEventListener('pointercancel', onUp);
  };
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const makeText = (data) => {
    const { token, ...rest } = data;
    const t = { ...rest, color: data.color || hexOf(colour(token)) };
    t.el = document.createElement('div');
    t.el.className = 'pe-text';
    t.el.innerHTML = '<textarea rows="1" maxlength="' + TEXT_MAX + '" spellcheck="false" aria-label="Poster text"></textarea>'
      + button('pe-h pe-move', 'move', 'Move') + button('pe-h pe-del', 'trash-2', 'Delete') + button('pe-h pe-grow', 'move-diagonal-2', 'Resize');
    t.area = t.el.querySelector('textarea');
    t.area.value = t.text;
    t.area.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      select(t);
    });
    t.area.addEventListener('focus', () => select(t));
    t.area.addEventListener('input', () => {
      t.text = t.area.value;
      place(t);
      say('');
      sync();
    });
    t.area.addEventListener('blur', () => {
      if (t.el.isConnected) flushText();
    });
    t.el.querySelector('.pe-move').addEventListener('pointerdown', (e) => drag(t, e, (s, dx, dy) => {
      t.x = clamp(s.tx + dx, -t.w / 2, W - t.w / 2);
      t.y = clamp(s.ty + dy, -height(t) / 2, H - height(t) / 2);
    }));
    t.el.querySelector('.pe-grow').addEventListener('pointerdown', (e) => drag(t, e, (s, dx) => {
      t.w = clamp(s.w + dx, TEXT_MIN_W, W);
      t.fs = s.fs * t.w / s.w;
    }));
    t.el.querySelector('.pe-del').addEventListener('click', (e) => {
      e.stopPropagation();
      removeText(t);
      textCommit();
    });
    layer.append(t.el);
    texts.push(t);
    place(t);
    return t;
  };
  const removeText = (t) => {
    t.el.remove();
    texts = texts.filter((x) => x !== t);
    if (active === t) active = null;
  };
  let nextId = 1;
  const addText = () => {
    const t = makeText({ id: nextId++, x: (W - TEXT_W) / 2, y: H / 2 - TEXT_FS, w: TEXT_W, fs: TEXT_FS, color: ink === swatches[PALETTE.indexOf(PAPER)] ? swatches[0] : ink, text: '' });
    select(t);
    textCommit();
    t.area.focus();
  };
  const restore = (s) => {
    g.putImageData(s.img, 0, 0);
    inked = s.inked;
    for (const t of [...texts]) removeText(t);
    for (const d of s.texts) makeText(d);
    sync();
  };

  // Controls
  $('.pe-tool').addEventListener('click', () => setTool('brush'));
  $('.pe-tool + .pe-tool').addEventListener('click', () => setTool('eraser'));
  $('.pe-add').addEventListener('click', addText);
  const slider = (sel, get, set) => {
    const el = $(sel), out = el.nextElementSibling;
    const show = () => { out.textContent = get(); };
    el.addEventListener('input', () => {
      set(+el.value);
      show();
    });
    return show;
  };
  const sizeEl = $('.pe-size'), alphaEl = $('.pe-alpha');
  sizeEl.value = String(size);
  alphaEl.value = String(Math.round(alpha * 100));
  const showSize = slider('.pe-size', () => size, (v) => { size = brush.size = v; });
  const showAlpha = slider('.pe-alpha', () => Math.round(alpha * 100) + '%', (v) => { alpha = brush.alpha = v / 100; });
  showSize();
  showAlpha();

  const hex = $('.pe-hex'), picker = $('.pe-picker'), wheelBtn = $('.pe-wheel');
  const wheel = colourWheel((c, done) => setInk(c, { done }));
  picker.prepend(wheel.el);
  const remember = (c) => {
    if (swatches.includes(c)) return;
    const i = recent.indexOf(c);
    if (i >= 0) recent.splice(i, 1);
    recent.unshift(c);
    recent.length = Math.min(recent.length, RECENT);
    if (!picker.hidden) drawRecent();
  };
  const drawRecent = () => {
    $('.pe-recent').innerHTML = recent.map((c) => '<button type="button" class="pe-swatch" aria-label="' + c + '" data-c="' + c + '" style="background: ' + c + '"></button>').join('');
    keyRecent();
  };
  /** [ and ] step from the ink to the recent colour beside it (the first one when the ink isn't among them). */
  const keyRecent = () => {
    const list = $$('.pe-recent [data-c]'), i = list.findIndex((b) => b.dataset.c === ink);
    list.forEach((b, j) => setShortcut(b, j === i - 1 ? 'BracketLeft' : j === (i < 0 ? 0 : i + 1) ? 'BracketRight' : null));
  };
  const onPickerEsc = () => showPicker(false);
  const showPicker = (on) => {
    if (on === !picker.hidden) return;
    picker.hidden = !on;
    wheelBtn.setAttribute('aria-expanded', String(on));
    if (on) {
      drawRecent();
      pushEsc(onPickerEsc);
    } else popEsc(onPickerEsc);
  };
  const setInk = (c, { done = true, from = null } = {}) => {
    ink = brush.ink = c;
    const i = swatches.indexOf(c);
    $$('.pe-palette .pe-swatch').forEach((b, j) => b.classList.toggle('on', j === i));
    wheelBtn.style.setProperty('--pe-ink', c);
    if (!picker.hidden) keyRecent();
    if (from !== wheel) wheel.set(c);
    if (from !== hex) hex.value = c;
    if (tool === 'eraser') setTool('brush');
    if (active && active.color !== c) {
      active.color = c;
      place(active);
    }
    if (done && active && history.now?.texts.some((d) => d.id === active.id && d.color !== c)) {
      remember(c);
      textCommit();
    }
  };
  $$('.pe-palette .pe-swatch:not(.pe-wheel)').forEach((b, i) => b.addEventListener('click', () => setInk(swatches[i])));
  wheelBtn.addEventListener('click', () => showPicker(picker.hidden));
  $('.pe-recent').addEventListener('click', (e) => {
    const c = e.target.closest('[data-c]')?.dataset.c;
    if (c) setInk(c);
  });
  hex.addEventListener('input', () => {
    const c = parseHex(hex.value);
    if (c && c !== ink) setInk(c, { from: hex });
  });
  hex.addEventListener('change', () => { hex.value = ink; });
  hex.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') hex.blur();
  });
  setInk(ink, { done: false });
  $('.pe-undo').addEventListener('click', undo);
  layer.addEventListener('pointerdown', (e) => {
    if (e.target === layer) select(null);
  });

  const bake = async () => {
    const out = document.createElement('canvas');
    out.width = W;
    out.height = H;
    const o = out.getContext('2d');
    o.drawImage(canvas, 0, 0);
    for (const t of texts) {
      if (!t.text.trim()) continue;
      const cs = getComputedStyle(t.area);
      const font = cs.fontWeight + ' ' + t.fs + 'px ' + cs.fontFamily;
      await document.fonts?.load(font).catch(() => {});
      o.font = font;
      o.fillStyle = t.color;
      o.textAlign = 'center';
      o.textBaseline = 'middle';
      const lines = wrapLines(t.text, t.w, (s) => o.measureText(s).width);
      lines.forEach((line, i) => o.fillText(line, t.x + t.w / 2, t.y + (i + 0.5) * t.fs * LINE));
    }
    return out;
  };
  const exportBlob = async () => {
    const out = await bake(), type = encodes('image/webp') ? 'image/webp' : 'image/jpeg';
    return encodeWithin((q) => new Promise((res) => out.toBlob(res, type, q)), POSTERS.bytes);
  };

  let save = null;
  $('.pe-done').addEventListener('click', async () => {
    document.activeElement?.blur?.();
    select(null);
    for (const t of texts) {
      const clean = safeText(t.text, true);
      if (clean !== t.text) {
        t.text = t.area.value = clean;
        place(t);
      }
    }
    if (texts.some((t) => hasSlur(t.text))) return say('Text not allowed');
    busy = true;
    sync();
    say('');
    const image = await exportBlob();
    const paint = image && await new Promise((res) => canvas.toBlob(res, 'image/png'));
    busy = false;
    sync();
    if (!image) return say('Too detailed');
    if (image.type !== 'image/webp' && image.type !== 'image/jpeg') return say('Not supported in this browser');
    save({ image, paint, texts: texts.filter((t) => t.text.trim()).map(({ x, y, w, fs, color, text }) => ({ x, y, w, fs, color, text })) });
  });
  const load = async () => {
    const img = draft.paint && await createImageBitmap(draft.paint).catch(() => null);
    if (img) {
      g.drawImage(img, 0, 0, W, H);
      img.close?.();
      inked = true;
    }
    for (const d of draft.texts || []) makeText({ ...d, id: nextId++ });
  };

  let onEsc = null, frame = 0;
  const escOwner = () => (picker.hidden ? onEsc : onPickerEsc);
  /** Shortcuts work, and show, while the editor is the foreground owner and no text field, range or hex input has focus. */
  const keysLive = () => {
    const focus = document.activeElement;
    return document.hasFocus() && ownsEsc(escOwner()) && (focus === document.body || (root.contains(focus) && focus.matches('button')));
  };
  const syncKeys = () => {
    frame = requestAnimationFrame(syncKeys);
    const live = keysLive();
    if (live !== root.classList.contains('pe-keys')) root.classList.toggle('pe-keys', live);
  };
  const keydown = (e) => {
    if (TOUCH) return;
    const focus = document.activeElement;
    pressShortcut(e, root, escOwner(), root.contains(focus) && focus.matches('button') ? focus : null);
  };

  return new Promise((resolve) => {
    const close = async (value) => {
      if (open !== api) return;
      open = null;
      cancelAnimationFrame(frame);
      popEsc(onEsc);
      popEsc(onPickerEsc);
      ro.disconnect();
      resolve(value);
      await exit(root, 'fade', () => root.remove());
    };
    onEsc = () => close(null);
    const api = { undo, keydown };
    save = close;
    $('.pe-close').addEventListener('click', () => close(null));
    open = api;
    pushEsc(onEsc);
    document.body.append(root);
    if (!TOUCH) syncKeys();
    ro.observe(wrap);
    fit();
    busy = !!draft;
    sync();
    enter(root, 'fade');
    (draft ? load() : Promise.resolve()).then(() => {
      busy = false;
      fit();
      history.reset(snapshot());
      sync();
    });
  });
}
