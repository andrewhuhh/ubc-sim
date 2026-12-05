import { pushEsc, popEsc, unlockPointer } from '../../core/escape.js';
import { POSTERS, safeText } from '../../net/protocol.js';
import { hasSlur } from '../../net/chatfilter.js';
import { icon } from '../kit/icons.js';
import { enter, exit } from '../kit/motion.js';
import { History, encodeWithin, wrapLines } from './postercore.js';

const styles = document.createElement('link');
styles.rel = 'stylesheet';
styles.href = new URL('src/ui/posters/editor.css', document.baseURI).href;
document.head.append(styles);

const W = POSTERS.w, H = POSTERS.h;
const PAPER = '--ui-paper';
const PALETTE = ['--ui-poster-black', '--ui-white', PAPER, '--ui-red-fill', '--ui-gold', '--ui-green', '--ui-blue-fill', '--ui-navy'];
const SIZES = [4, 10, 22];
const TEXT_MAX = 120;
const TEXT_W = 200, TEXT_FS = 28, TEXT_MIN_W = 60, LINE = 1.2;
const UNDO = 30;

let open = null;

addEventListener('keydown', (e) => {
  if (!open) return;
  const inField = e.target?.closest?.('textarea');
  if ((e.ctrlKey || e.metaKey) && e.code === 'KeyZ' && !inField) {
    e.preventDefault();
    open.undo();
  }
  e.stopImmediatePropagation();
}, true);

const button = (cls, name, label) => '<button type="button" class="ui-btn icon ' + cls + '" aria-label="' + label + '">' + icon(name) + '</button>';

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
    + '<button type="button" class="ui-x in pe-close" aria-label="Close">' + icon('x') + '</button></div>'
    + '<div class="pe-wrap"><div class="pe-stage"><canvas width="' + W + '" height="' + H + '"></canvas><div class="pe-texts"></div></div></div>'
    + '<div class="pe-tools">'
    + button('pe-tool on', 'brush', 'Brush') + button('pe-tool', 'eraser', 'Eraser') + button('pe-add', 'type', 'Add text')
    + '<span class="pe-sep"></span>'
    + SIZES.map((s, i) => '<button type="button" class="ui-btn icon pe-size' + (i === 1 ? ' on' : '') + '" aria-label="Size ' + (i + 1) + '"><span class="pe-dot s' + i + '"></span></button>').join('')
    + '<span class="pe-sep"></span>' + button('pe-undo', 'undo-2', 'Undo')
    + '</div>'
    + '<div class="pe-palette">' + PALETTE.map((t, i) => '<button type="button" class="pe-swatch' + (i ? '' : ' on') + '" aria-label="Colour ' + (i + 1) + '" style="background: var(' + t + ')"></button>').join('') + '</div>'
    + '<div class="pe-foot"><span class="pe-msg" role="status"></span><button type="button" class="ui-btn primary pe-done" disabled>' + icon('check', 'sm') + ' Save</button></div>'
    + '</div>';
  const $ = (s) => root.querySelector(s);
  const $$ = (s) => [...root.querySelectorAll(s)];
  const canvas = $('canvas'), stage = $('.pe-stage'), wrap = $('.pe-wrap'), layer = $('.pe-texts');
  const g = canvas.getContext('2d', { willReadFrequently: true });
  g.fillStyle = paper;
  g.fillRect(0, 0, W, H);

  let tool = 'brush', size = SIZES[1], ink = colour(PALETTE[0]), inkToken = PALETTE[0];
  let k = 1, inked = false, texts = [], active = null, busy = false;
  const history = new History(UNDO);
  const snapshot = (img = g.getImageData(0, 0, W, H)) => ({ img, inked, texts: texts.map(({ id, x, y, w, fs, token, text }) => ({ id, x, y, w, fs, token, text })) });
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
    stroke = { id: e.pointerId, prev: p, mid: p };
    g.fillStyle = g.strokeStyle = tool === 'eraser' ? paper : ink;
    g.lineWidth = size;
    g.lineCap = g.lineJoin = 'round';
    g.beginPath();
    g.arc(p.x, p.y, size / 2, 0, Math.PI * 2);
    g.fill();
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!stroke || e.pointerId !== stroke.id) return;
    for (const ev of e.getCoalescedEvents?.() ?? [e]) {
      const p = toPoster(ev);
      const mid = { x: (stroke.prev.x + p.x) / 2, y: (stroke.prev.y + p.y) / 2 };
      g.beginPath();
      g.moveTo(stroke.mid.x, stroke.mid.y);
      g.quadraticCurveTo(stroke.prev.x, stroke.prev.y, mid.x, mid.y);
      g.stroke();
      stroke.prev = p;
      stroke.mid = mid;
    }
  });
  const endStroke = (e) => {
    if (!stroke || e.pointerId !== stroke.id) return;
    g.beginPath();
    g.moveTo(stroke.mid.x, stroke.mid.y);
    g.lineTo(stroke.prev.x, stroke.prev.y);
    g.stroke();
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
    t.area.style.color = 'var(' + t.token + ')';
    t.area.style.height = '0';
    t.area.style.height = t.area.scrollHeight + 'px';
  };
  const height = (t) => t.area.offsetHeight / k;
  const select = (t) => {
    flushText();
    if (active && active !== t) active.el.classList.remove('on');
    active = t;
    if (t) t.el.classList.add('on');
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
    const t = { ...data };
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
    const t = makeText({ id: nextId++, x: (W - TEXT_W) / 2, y: H / 2 - TEXT_FS, w: TEXT_W, fs: TEXT_FS, token: inkToken === PAPER ? PALETTE[0] : inkToken, text: '' });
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
  $$('.pe-size').forEach((b, i) => b.addEventListener('click', () => {
    size = SIZES[i];
    pick('.pe-size', b);
  }));
  $$('.pe-swatch').forEach((b, i) => b.addEventListener('click', () => {
    inkToken = PALETTE[i];
    ink = colour(inkToken);
    pick('.pe-swatch', b);
    if (tool === 'eraser') setTool('brush');
    if (active && active.token !== inkToken) {
      active.token = inkToken;
      place(active);
      textCommit();
    }
  }));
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
      o.fillStyle = colour(t.token);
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
    save({ image, paint, texts: texts.filter((t) => t.text.trim()).map(({ x, y, w, fs, token, text }) => ({ x, y, w, fs, token, text })) });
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

  return new Promise((resolve) => {
    const close = async (value) => {
      if (open !== api) return;
      open = null;
      popEsc(onEsc);
      ro.disconnect();
      resolve(value);
      await exit(root, 'fade', () => root.remove());
    };
    const onEsc = () => close(null);
    const api = { undo };
    save = close;
    $('.pe-close').addEventListener('click', () => close(null));
    open = api;
    pushEsc(onEsc);
    document.body.append(root);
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
