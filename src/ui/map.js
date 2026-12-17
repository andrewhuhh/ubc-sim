import { heightAt, WATER_LEVEL } from '../world/terrain.js';
import { SHOP_COLORS } from '../buildings/storefronts.js';
import { PING, SNAP, TONE } from './marks/markdata.js';
import { MAP_WATER, MAP_AREA, MAP_WILD, MAP_SAFE, MAP_RECT, mapFeatures, prepFeatures, drawFeatures } from './mapfeatures.js';
import { icon } from './kit/icons.js';

const WATER = MAP_WATER;
/** The Map app's closest zoom, CSS px per metre. */
const MAX_K = 6;
/** CSS px around MAP_SAFE at the Map app's widest zoom. */
const FIT_PAD = 12;

function tracePath(g, flat, tx, tz) {
  g.moveTo(tx(flat[0]), tz(flat[1]));
  for (let i = 2; i < flat.length; i += 2) g.lineTo(tx(flat[i]), tz(flat[i + 1]));
  g.closePath();
}

export function polyPath(g, poly, tx, tz) {
  g.beginPath();
  tracePath(g, poly.p, tx, tz);
  for (const h of poly.h || []) tracePath(g, h, tx, tz);
}

/** A view centre on one axis, half-span h: inside [lo, hi], also showing all of [s0, s1] with pad to spare when 2h covers that, centred when nothing fits. */
function clampAxis(c, h, lo, hi, s0, s1, pad) {
  let a = lo + h, b = hi - h;
  if (2 * (h - pad) >= s1 - s0) a = Math.max(a, s1 + pad - h), b = Math.min(b, s0 - pad + h);
  return a > b ? (lo + hi) / 2 : Math.max(a, Math.min(b, c));
}

/** The terrain over MAP_RECT at step m/px, sea to sand to wild by height: the land past the campus data's land polygon. */
function drawTerrain(step) {
  const [x0, z0, x1, z1] = MAP_RECT;
  const w = Math.ceil((x1 - x0) / step), h = Math.ceil((z1 - z0) / step);
  const cv = document.createElement('canvas');
  cv.width = w;
  cv.height = h;
  const g = cv.getContext('2d'), im = g.createImageData(w, h), px = im.data;
  const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  const water = rgb(WATER), wild = rgb(MAP_WILD), sand = rgb(MAP_AREA.sand);
  for (let j = 0, o = 0; j < h; j++) {
    const z = z0 + (j + 0.5) * step;
    for (let i = 0; i < w; i++, o += 4) {
      const y = heightAt(x0 + (i + 0.5) * step, z);
      const s = Math.min(1, Math.max(0, (y - WATER_LEVEL - 0.8) / 2.2));
      for (let c = 0; c < 3; c++) px[o + c] = y <= WATER_LEVEL ? water[c] : sand[c] + (wild[c] - sand[c]) * s * s * (3 - 2 * s);
      px[o + 3] = 255;
    }
  }
  g.putImageData(im, 0, 0);
  return { canvas: cv, w: w * step, h: h * step };
}

/** The whole map over MAP_RECT at scale px/m: what the bake cuts into tiles, and the game's fallback without a bake. */
export function drawMap(data, scale) {
  const features = mapFeatures(data), shapes = prepFeatures(features);
  const [minx, minz, maxx, maxz] = MAP_RECT;
  const cv = document.createElement('canvas');
  cv.width = Math.ceil((maxx - minx) * scale);
  cv.height = Math.ceil((maxz - minz) * scale);
  const g = cv.getContext('2d'), far = drawTerrain(6);
  g.imageSmoothingQuality = 'high';
  g.scale(scale, scale);
  g.translate(-minx, -minz);
  g.drawImage(far.canvas, minx, minz, far.w, far.h);
  drawFeatures(g, shapes, scale);
  return { canvas: cv, scale, minx, minz, maxx, maxz, features, shapes };
}

function playArea(g, toScreen, W, H) {
  const [x0, z0, x1, z1] = MAP_SAFE;
  const outline = () => {
    for (const [i, [x, z]] of [[x0, z0], [x1, z0], [x1, z1], [x0, z1]].entries()) g[i ? 'lineTo' : 'moveTo'](...toScreen(x, z));
    g.closePath();
  };
  g.save();
  g.beginPath();
  g.rect(0, 0, W, H);
  outline();
  g.fillStyle = 'rgba(0, 22, 48, 0.22)';
  g.fill('evenodd');
  g.beginPath();
  outline();
  g.lineJoin = 'round';
  g.shadowColor = 'rgba(255, 210, 100, 0.95)';
  g.shadowBlur = 12;
  g.strokeStyle = 'rgba(255, 220, 135, 0.6)';
  g.lineWidth = 4;
  g.stroke();
  g.shadowBlur = 0;
  g.strokeStyle = 'rgba(255, 251, 238, 0.9)';
  g.lineWidth = 1.5;
  g.stroke();
  g.restore();
}

function arrow(g, x, y, angle, size, fill) {
  g.save();
  g.translate(x, y);
  g.rotate(angle);
  g.beginPath();
  g.moveTo(0, -size);
  g.lineTo(size * 0.72, size * 0.75);
  g.lineTo(0, size * 0.35);
  g.lineTo(-size * 0.72, size * 0.75);
  g.closePath();
  g.fillStyle = fill;
  g.strokeStyle = '#ffffff';
  g.lineWidth = 2;
  g.fill();
  g.stroke();
  g.restore();
}

const SHOP_GLYPHS = { cafe: 'C', food: 'F', grocery: 'G', bar: 'P', bank: '$', pharmacy: '+', books: 'B', service: 'S', shop: 'S' };

function shopIcon(g, x, y, cat) {
  dot(g, x, y, 6.5, SHOP_COLORS[cat] || SHOP_COLORS.shop);
  g.fillStyle = '#ffffff';
  g.fillText(SHOP_GLYPHS[cat] || 'S', x, y + 0.5);
}

function dot(g, x, y, r, fill, ring = '#ffffff') {
  g.beginPath();
  g.arc(x, y, r, 0, Math.PI * 2);
  g.fillStyle = fill;
  g.fill();
  g.lineWidth = 2;
  g.strokeStyle = ring;
  g.stroke();
}

function busIcon(g, x, y, found) {
  const fg = found ? '#ffffff' : '#8b8f9a', bg = found ? '#0b6bb5' : '#ffffff';
  g.globalAlpha = found ? 1 : 0.85;
  g.beginPath();
  g.roundRect(x - 8, y - 8, 16, 16, 4);
  g.fillStyle = bg;
  g.fill();
  g.lineWidth = 1.5;
  g.strokeStyle = found ? '#ffffff' : '#8b8f9a';
  g.stroke();
  g.fillStyle = fg;
  g.fillRect(x - 4.5, y - 5, 9, 8);
  g.fillRect(x - 4.5, y + 3, 2, 2);
  g.fillRect(x + 2.5, y + 3, 2, 2);
  g.fillStyle = bg;
  g.fillRect(x - 3.5, y - 4, 7, 3);
  g.globalAlpha = 1;
}

/** Your own residence's door (activities/residences/units.js markers): a gold house on a navy disc with a white ring. */
function homeIcon(g, x, y, s = 1) {
  g.save();
  g.translate(x, y);
  g.scale(s, s);
  g.beginPath();
  g.arc(0, 0, 8, 0, Math.PI * 2);
  g.fillStyle = '#002145';
  g.fill();
  g.lineWidth = 2;
  g.strokeStyle = '#ffffff';
  g.stroke();
  g.fillStyle = '#f2a900';
  g.beginPath();
  g.moveTo(-5, -0.5);
  g.lineTo(0, -5);
  g.lineTo(5, -0.5);
  g.closePath();
  g.fill();
  g.fillRect(-3.5, -1, 7, 5);
  g.fillStyle = '#002145';
  g.fillRect(-1, 1.5, 2, 2.5);
  g.restore();
}

function waypointDot(g, x, y, r) {
  g.beginPath();
  g.moveTo(x, y - r);
  g.lineTo(x + r, y);
  g.lineTo(x, y + r);
  g.lineTo(x - r, y);
  g.closePath();
  g.fillStyle = '#35c4ff';
  g.fill();
  g.lineWidth = 2;
  g.strokeStyle = '#002145';
  g.stroke();
}

/** A live ping (ui/marks): a dot in its kind's colour with a ring, fading out with it; yours has a white edge. */
function pingDot(g, x, y, r, p) {
  const c = TONE[PING[p.kind]?.tone] || (p.mine ? TONE.mine : TONE.party);
  g.globalAlpha = Math.min(1, p.fade * 3);
  g.lineWidth = 2;
  g.strokeStyle = c;
  g.beginPath();
  g.arc(x, y, r * (1.6 + (1 - p.fade) * 0.8), 0, Math.PI * 2);
  g.stroke();
  dot(g, x, y, r, c, p.mine ? '#ffffff' : '#002145');
  g.globalAlpha = 1;
}

/** The place a map click would snap a waypoint to (ui/marks/snap.js). */
function snapRing(g, x, y) {
  g.lineWidth = 2;
  g.strokeStyle = '#35c4ff';
  g.setLineDash([4, 3]);
  g.beginPath();
  g.arc(x, y, 11, 0, Math.PI * 2);
  g.stroke();
  g.setLineDash([]);
}

function activePlantDot(g, x, y, r) {
  dot(g, x, y, r, '#3f8e4d', '#f2a900');
}

function frenzyDot(g, x, y, r) {
  const k = (performance.now() / 1400) % 1;
  g.lineWidth = 2;
  g.strokeStyle = '#ffffff';
  g.globalAlpha = 1 - k;
  g.beginPath();
  g.arc(x, y, r * (1 + k * 1.6), 0, Math.PI * 2);
  g.stroke();
  g.globalAlpha = 1;
  dot(g, x, y, r, '#0a7d8c', '#ffffff');
  g.fillStyle = '#ffffff';
  g.beginPath();
  g.ellipse(x - r * 0.12, y, r * 0.42, r * 0.24, 0, 0, Math.PI * 2);
  g.moveTo(x + r * 0.22, y);
  g.lineTo(x + r * 0.55, y - r * 0.28);
  g.lineTo(x + r * 0.55, y + r * 0.28);
  g.closePath();
  g.fill();
}

function playerDot(g, x, y, p, label) {
  dot(g, x, y, p.friend ? 6 : 5, /^#[0-9a-f]{6}$/i.test(p.color) ? p.color : '#5b6478', p.pinned ? '#f2a900' : p.friend ? '#34c759' : '#ffffff');
  if (!label) return;
  g.font = '700 11px system-ui, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'bottom';
  g.lineJoin = 'round';
  g.lineWidth = 3;
  g.strokeStyle = 'rgba(0, 14, 36, 0.85)';
  g.strokeText(p.name, x, y - 8);
  g.fillStyle = '#fbf7ee';
  g.fillText(p.name, x, y - 8);
}

/** A touch held this long on the map (ms) pings the spot instead of dropping a waypoint. */
const PING_HOLD = 500;

let zoneLine;

/** Greys and dims the map outside a fight zone's circle; outline adds a thin line on its edge. */
function fightMask(g, [cx, cy], r, W, H, outline) {
  g.save();
  g.beginPath();
  g.rect(0, 0, W, H);
  g.moveTo(cx + r, cy);
  g.arc(cx, cy, r, 0, Math.PI * 2);
  g.globalCompositeOperation = 'saturation';
  g.fillStyle = '#808080';
  g.fill('evenodd');
  g.globalCompositeOperation = 'source-over';
  g.fillStyle = 'rgba(0, 0, 0, 0.35)';
  g.fill('evenodd');
  if (outline) {
    zoneLine ??= getComputedStyle(document.documentElement).getPropertyValue('--ui-text').trim() || '#f3f6fb';
    g.beginPath();
    g.arc(cx, cy, r, 0, Math.PI * 2);
    g.strokeStyle = zoneLine;
    g.lineWidth = 1.5;
    g.stroke();
  }
  g.restore();
}

/** A fight zone before you join: a soft disc in the season's tint with a fading rim; label names it in the middle. */
function fightZone(g, [cx, cy], r, tint, label) {
  if (r < 2) return;
  g.save();
  const fill = g.createRadialGradient(cx, cy, 0, cx, cy, r);
  fill.addColorStop(0, tint + '14');
  fill.addColorStop(0.8, tint + '33');
  fill.addColorStop(1, tint + '66');
  g.beginPath();
  g.arc(cx, cy, r, 0, Math.PI * 2);
  g.fillStyle = fill;
  g.fill();
  g.strokeStyle = tint + 'b3';
  g.lineWidth = 1.5;
  g.stroke();
  if (label && r >= 24) {
    g.font = '600 11px system-ui, sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.lineWidth = 3;
    g.strokeStyle = 'rgba(0, 14, 36, 0.85)';
    g.strokeText(label, cx, cy);
    g.fillStyle = '#fbf7ee';
    g.fillText(label, cx, cy);
  }
  g.restore();
}

/** A name over a minimap marker at (x, y), or under it, kept inside W and H and clear of the boxes in taken (the arrow, N, every map mark, pinned and edge-held players, and the names placed before it); false when it can't fit. */
function placeLabel(g, x, y, name, W, H, taken) {
  g.font = '700 11px system-ui, sans-serif';
  const w = g.measureText(name).width + 6, h = 14, lx = Math.max(w / 2, Math.min(W - w / 2, x));
  for (const top of [y - 8 - h, y + 8]) {
    if (top < 0 || top + h > H) continue;
    const box = [lx - w / 2, top, lx + w / 2, top + h];
    if (taken.some((b) => box[0] < b[2] && b[0] < box[2] && box[1] < b[3] && b[1] < box[3])) continue;
    taken.push(box);
    g.textAlign = 'center';
    g.textBaseline = 'bottom';
    g.lineJoin = 'round';
    g.lineWidth = 3;
    g.strokeStyle = 'rgba(0, 14, 36, 0.85)';
    g.strokeText(name, lx, top + h - 1);
    g.fillStyle = '#fbf7ee';
    g.fillText(name, lx, top + h - 1);
    return true;
  }
  return false;
}

/**
 * The HUD minimap around the player, heading-up unless northUp. Its shape follows the canvas: a circle when it is
 * styled round (touch), else the rectangle it is laid out as (desktop), with off-map markers held inside its edge.
 */
export class Minimap {
  constructor(canvas, img) {
    this.cv = canvas;
    this.g = canvas.getContext('2d');
    this.img = img;
    this.northUp = false;
    this.k = 0.6;
  }

  draw(m, yaw) {
    const dpr = Math.min(devicePixelRatio || 1, 2);
    const W = this.cv.clientWidth || 180, H = this.cv.clientHeight || W;
    if (this.cv.width !== Math.round(W * dpr) || this.cv.height !== Math.round(H * dpr)) {
      this.cv.width = Math.round(W * dpr);
      this.cv.height = Math.round(H * dpr);
      const r = getComputedStyle(this.cv).borderTopLeftRadius;
      this.round = (r.endsWith('%') ? (parseFloat(r) / 100) * W : parseFloat(r)) >= Math.min(W, H) / 2;
    }
    const g = this.g, img = this.img, cx = W / 2, cy = H / 2, c = Math.min(cx, cy), round = this.round;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, W, H);
    g.save();
    g.beginPath();
    if (round) g.arc(cx, cy, c, 0, Math.PI * 2);
    else g.rect(0, 0, W, H);
    g.clip();
    g.fillStyle = WATER;
    g.fillRect(0, 0, W, H);
    const rot = this.northUp ? 0 : yaw;
    const cs = Math.cos(rot), sn = Math.sin(rot);
    const toScreen = (x, z) => {
      const dx = (x - m.player.x) * this.k, dz = (z - m.player.z) * this.k;
      return [cx + dx * cs - dz * sn, cy + dx * sn + dz * cs];
    };
    g.translate(cx, cy);
    g.rotate(rot);
    g.scale(this.k, this.k);
    g.translate(-m.player.x, -m.player.z);
    const rx = (round ? c : Math.abs(cs) * cx + Math.abs(sn) * cy) / this.k, rz = (round ? c : Math.abs(sn) * cx + Math.abs(cs) * cy) / this.k;
    img.paint(g, m.player.x - rx, m.player.z - rz, m.player.x + rx, m.player.z + rz, this.k * dpr, Math.max(rx, rz) / 2);
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    playArea(g, toScreen, W, H);
    for (const z of m.fightZones || []) fightZone(g, toScreen(z.x, z.z), z.r * this.k, z.tint);
    if (m.fight) fightMask(g, toScreen(m.fight.x, m.fight.z), m.fight.r * this.k, W, H);
    g.restore();
    const clampEdge = ([x, y]) => {
      const dx = x - cx, dy = y - cy;
      if (round) {
        const d = Math.hypot(dx, dy), max = c - 8;
        return d > max ? [cx + (dx / d) * max, cy + (dy / d) * max] : [x, y];
      }
      const t = Math.min(1, (cx - 8) / Math.abs(dx || 1e-9), (cy - 8) / Math.abs(dy || 1e-9));
      return t < 1 ? [cx + dx * t, cy + dy * t] : [x, y];
    };
    const taken = [[cx - 10, cy - 10, cx + 10, cy + 10]], mark = ([x, y], r) => (taken.push([x - r, y - r, x + r, y + r]), [x, y]);
    for (const cp of m.checkpoints || []) {
      if (cp.done) continue;
      const [x, y] = mark(clampEdge(toScreen(cp.x, cp.z)), 6);
      dot(g, x, y, 5, '#f2a900');
    }
    for (const plant of m.plants || []) {
      const [x, y] = mark(clampEdge(toScreen(plant.x, plant.z)), 6);
      activePlantDot(g, x, y, 5);
    }
    for (const f of m.frenzies || []) {
      const [x, y] = mark(clampEdge(toScreen(f.x, f.z)), 7);
      frenzyDot(g, x, y, 6);
    }
    if (m.home) homeIcon(g, ...mark(clampEdge(toScreen(m.home.x, m.home.z)), 8), 0.85);
    for (const w of m.waypoints || []) {
      const [x, y] = mark(clampEdge(toScreen(w.x, w.z)), 7);
      waypointDot(g, x, y, 6);
    }
    for (const p of m.pings || []) {
      const [x, y] = mark(clampEdge(toScreen(p.x, p.z)), 10);
      pingDot(g, x, y, 4, p);
    }
    const named = [];
    for (const p of m.players) {
      const s = toScreen(p.x, p.z), [x, y] = clampEdge(s), on = x === s[0] && y === s[1];
      if (p.pinned || !on) mark([x, y], p.friend ? 7 : 6);
      playerDot(g, x, y, p, round && on);
      if (!round && on) named.push([p, x, y]);
    }
    const north = this.northUp ? null : mark(clampEdge(toScreen(m.player.x, m.player.z - 10000)), 6);
    if (named.length) {
      const rank = (p) => (p.pinned ? 0 : p.friend ? 1 : 2);
      for (const [p, x, y] of named.sort((a, b) => rank(a[0]) - rank(b[0]))) placeLabel(g, x, y, p.name, W, H, taken);
    }
    arrow(g, cx, cy, rot + Math.atan2(Math.sin(m.player.heading), -Math.cos(m.player.heading)), 9, '#002145');
    if (north) {
      const [nx, ny] = north;
      g.fillStyle = '#002145';
      g.font = '700 11px system-ui, sans-serif';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText('N', nx, ny);
    }
  }
}

/**
 * The Map app, always north-up. While it follows (from open() until a pan, a pinch or a jump to a place) it centres on
 * locate() every draw, as far as fit() lets it; the re-centre button shows only while it doesn't.
 */
export class FullMap {
  constructor(root, img, { physics, places, onPick, onPing, snap, markers, locate }) {
    this.root = root;
    this.cv = root.querySelector('canvas');
    this.g = this.cv.getContext('2d');
    this.img = img;
    this.physics = physics;
    this.places = places;
    this.onPick = onPick;
    this.onPing = onPing;
    this.snap = snap;
    this.snapped = null;
    this.markers = markers;
    this.tip = root.querySelector('#map-tip');
    this.view = { x: 0, z: 0, k: 1 };
    this.locate = locate;
    this.follow = false;
    this.recenterBtn = root.querySelector('.map-recenter');
    if (this.recenterBtn) this.recenterBtn.innerHTML = icon('navigation');
    this.controls = root.querySelector('.map-ctl');
    this.zooms = this.controls.querySelectorAll('[data-zoom]');
    this.base = Object.assign(document.createElement('canvas'), { className: 'map-layer' });
    this.base.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;pointer-events:none';
    for (const el of [root, this.cv]) if (getComputedStyle(el).position === 'static') el.style.position = 'relative';
    this.cv.before(this.base);
    this.baseKey = '';
    this.queued = 0;
    this.pin = null;
    this.pinged = null;
    let drag = null, pinch = null;
    const touches = new Map();
    const local = (e) => {
      const r = this.cv.getBoundingClientRect();
      return [e.clientX - r.left, e.clientY - r.top];
    };
    const pair = () => {
      const [a, b] = [...touches.values()];
      return { d: Math.hypot(a[0] - b[0], a[1] - b[1]), x: (a[0] + b[0]) / 2, y: (a[1] + b[1]) / 2 };
    };
    this.cv.addEventListener('pointerdown', (e) => {
      touches.set(e.pointerId, local(e));
      this.cv.setPointerCapture(e.pointerId);
      if (touches.size === 2) {
        const p = pair();
        const [wx, wz] = this.toWorld(p.x, p.y);
        pinch = { d: p.d, k: this.view.k, wx, wz };
        this.unfollow();
        if (drag) drag.moved = true;
        return;
      }
      drag = { x: e.clientX, y: e.clientY, vx: this.view.x, vz: this.view.z, moved: false, slop: e.pointerType === 'touch' ? 10 : 4, at: performance.now() };
    });
    this.cv.addEventListener('pointermove', (e) => {
      if (touches.has(e.pointerId)) touches.set(e.pointerId, local(e));
      if (pinch && touches.size >= 2) {
        const p = pair();
        this.view.k = this.limit(pinch.k * p.d / Math.max(1, pinch.d));
        this.anchor(pinch.wx, pinch.wz, p.x, p.y);
        this.request();
        return;
      }
      if (drag) {
        const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
        if (!drag.moved && Math.hypot(dx, dy) > drag.slop) {
          drag.moved = true;
          this.unfollow();
          const [ox, oz] = this.offset(dx, dy);
          [drag.vx, drag.vz] = [this.view.x + ox, this.view.z + oz];
        }
        if (drag.moved) {
          const [ox, oz] = this.offset(dx, dy);
          this.view.x = drag.vx - ox;
          this.view.z = drag.vz - oz;
          this.request();
        }
        return;
      }
      if (e.pointerType === 'mouse') this.hover(...local(e));
    });
    const end = (e) => {
      if (!touches.delete(e.pointerId)) return;
      if (pinch) {
        if (touches.size < 2) pinch = null;
        if (touches.size === 1) {
          const [id] = touches.keys(), [sx, sy] = touches.get(id), r = this.cv.getBoundingClientRect();
          drag = { x: sx + r.left, y: sy + r.top, vx: this.view.x, vz: this.view.z, moved: true, slop: 10 };
        } else drag = null;
        return;
      }
      if (e.type === 'pointerup' && drag && !drag.moved) {
        const [x, z] = this.toWorld(...local(e)), touch = e.pointerType === 'touch';
        if (e.button === 2 || (touch && performance.now() - drag.at > PING_HOLD)) this.onPing?.(x, z);
        else this.onPick(x, z, 12 / this.view.k, (touch ? SNAP.touchPx : SNAP.px) / this.view.k);
        this.snapped = null;
      }
      drag = null;
    };
    this.cv.addEventListener('pointerup', end);
    this.cv.addEventListener('contextmenu', (e) => e.preventDefault());
    this.cv.addEventListener('pointerleave', () => { this.snapped = null; });
    this.cv.addEventListener('pointercancel', end);
    this.cv.addEventListener('wheel', (e) => {
      e.preventDefault();
      const [sx, sy] = local(e);
      const [wx, wz] = this.toWorld(sx, sy);
      this.view.k = this.limit(this.view.k * Math.exp(-e.deltaY * 0.0015));
      if (!this.follow) this.anchor(wx, wz, sx, sy);
      this.request();
    }, { passive: false });
    this.controls.addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      if (b.dataset.zoom) return this.zoom(Number(b.dataset.zoom));
      if (b === this.recenterBtn) this.recenter();
    });
  }

  open(center) {
    this.view = { x: center.x, z: center.z, k: 1.1 };
    this.follow = !!this.locate;
    this.draw();
  }

  /** Follows the player again, at the zoom the view has. */
  recenter() {
    this.follow = !!this.locate;
    this.draw();
  }

  /** Stops following, keeping the view where it is (a pan or pinch) or for a jump to a place. */
  unfollow() {
    this.follow = false;
  }

  zoom(f) {
    this.view.k = this.limit(this.view.k * f);
    this.draw();
  }

  center(x, z) {
    this.unfollow();
    this.view.x = x;
    this.view.z = z;
    this.view.k = Math.max(this.view.k, 1.4);
    this.draw();
  }

  /** Pulses a ring at a spot for a few seconds (a friend found from the Friends app). */
  ping(x, z, color) {
    this.pinged = { x, z, color: color || '#34c759', at: performance.now() };
    this.draw();
  }

  focus(place) {
    this.unfollow();
    this.pin = place;
    this.view.x = place.x;
    this.view.z = place.z;
    this.view.k = Math.max(this.view.k, 1.8);
    this.draw();
  }

  /** The view's zoom range: out until all of MAP_SAFE shows with FIT_PAD px to spare, in to MAX_K. */
  limit(k) {
    const [x0, z0, x1, z1] = MAP_SAFE, W = this.cv.clientWidth, H = this.cv.clientHeight;
    return Math.max(Math.min((W - 2 * FIT_PAD) / (x1 - x0), (H - 2 * FIT_PAD) / (z1 - z0)) || 0, Math.min(MAX_K, k));
  }

  /** Keeps the view inside MAP_RECT, and all of MAP_SAFE in view along an axis the view is wide enough for, following or not: the canvas, not the baked map, is what crops the map. */
  fit() {
    const v = this.view;
    v.k = this.limit(v.k);
    v.x = clampAxis(v.x, this.cv.clientWidth / 2 / v.k, MAP_RECT[0], MAP_RECT[2], MAP_SAFE[0], MAP_SAFE[2], FIT_PAD / v.k);
    v.z = clampAxis(v.z, this.cv.clientHeight / 2 / v.k, MAP_RECT[1], MAP_RECT[3], MAP_SAFE[1], MAP_SAFE[3], FIT_PAD / v.k);
  }

  /** Draws on the next animation frame, once however many pointer events arrive before it. */
  request() {
    this.queued ||= requestAnimationFrame(() => {
      this.queued = 0;
      this.draw();
    });
  }

  /** The world offset (m) of a screen offset (CSS px) at the view's zoom. */
  offset(dx, dy) {
    return [dx / this.view.k, dy / this.view.k];
  }

  /** Moves the view so world point wx, wz sits under screen point sx, sy. */
  anchor(wx, wz, sx, sy) {
    const [ox, oz] = this.offset(sx - this.cv.clientWidth / 2, sy - this.cv.clientHeight / 2);
    this.view.x = wx - ox;
    this.view.z = wz - oz;
  }

  toWorld(sx, sy) {
    const [ox, oz] = this.offset(sx - this.cv.clientWidth / 2, sy - this.cv.clientHeight / 2);
    return [this.view.x + ox, this.view.z + oz];
  }

  toScreen(x, z) {
    const { k } = this.view;
    return [(x - this.view.x) * k + this.cv.clientWidth / 2, (z - this.view.z) * k + this.cv.clientHeight / 2];
  }

  hover(sx, sy) {
    const [x, z] = this.toWorld(sx, sy);
    const s = this.snap?.(x, z, SNAP.px / this.view.k);
    this.snapped = s?.name ? s : null;
    const b = this.physics.buildingAt(x, z);
    let name = s?.name || b?.name;
    if (!name) {
      let best = 14 / this.view.k;
      for (const p of this.places) {
        if (p.kind === 'building') continue;
        const d = Math.hypot(p.x - x, p.z - z);
        if (d < best) { best = d; name = p.name; }
      }
    }
    this.tip.hidden = !name;
    if (name) {
      this.tip.textContent = name;
      this.tip.style.transform = 'translate(' + (sx + 14) + 'px,' + (sy + 12) + 'px)';
    }
  }

  draw() {
    const dpr = Math.min(devicePixelRatio || 1, 2);
    const W = this.cv.clientWidth, H = this.cv.clientHeight;
    for (const c of [this.cv, this.base]) {
      if (c.width !== Math.round(W * dpr) || c.height !== Math.round(H * dpr)) [c.width, c.height] = [Math.round(W * dpr), Math.round(H * dpr)];
    }
    if (!W || !H) return;
    const g = this.g, img = this.img, v = this.view, m = this.markers(), fz = m.fight;
    if (this.follow) {
      const p = this.locate();
      v.x = p.x;
      v.z = p.z;
    }
    this.fit();
    if (this.recenterBtn && this.recenterBtn.hidden !== (this.follow || !this.locate)) this.recenterBtn.hidden = this.follow || !this.locate;
    const zones = m.fightZones || [];
    const key = [v.x, v.z, v.k, W, H, dpr, img.icons?.length, img.version, fz && [fz.x, fz.z, fz.r], zones.map((z) => [z.x, z.z, z.r, z.tint, z.name])].join();
    if (key !== this.baseKey) {
      this.baseKey = key;
      for (const b of this.zooms) {
        const limit = this.limit(v.k * Number(b.dataset.zoom)) === v.k;
        if (b.disabled !== limit) b.disabled = limit;
      }
      const b = this.base.getContext('2d');
      b.setTransform(dpr, 0, 0, dpr, 0, 0);
      b.fillStyle = WATER;
      b.fillRect(0, 0, W, H);
      b.save();
      b.translate(W / 2, H / 2);
      b.scale(v.k, v.k);
      b.translate(-v.x, -v.z);
      b.imageSmoothingQuality = 'high';
      img.paint(b, ...this.toWorld(0, 0), ...this.toWorld(W, H), v.k * dpr, this.follow ? Math.min(W, H) / 2 / v.k : 0);
      b.restore();
      playArea(b, (x, z) => this.toScreen(x, z), W, H);
      for (const z of zones) fightZone(b, this.toScreen(z.x, z.z), z.r * v.k, z.tint, z.name);
      if (fz) fightMask(b, this.toScreen(fz.x, fz.z), fz.r * v.k, W, H, true);
    }
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, this.cv.width, this.cv.height);
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (v.k >= 1.4) {
      g.font = '600 11px system-ui, sans-serif';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      for (const p of this.places) {
        if (p.kind !== 'building' || p.size < 900 / v.k) continue;
        const [x, y] = this.toScreen(p.x, p.z);
        if (x < -100 || y < -20 || x > W + 100 || y > H + 20) continue;
        g.lineWidth = 3;
        g.strokeStyle = 'rgba(255,255,255,0.85)';
        g.strokeText(p.name, x, y);
        g.fillStyle = '#2d2a26';
        g.fillText(p.name, x, y);
      }
    }
    if (v.k >= 1.2) {
      g.font = '700 9px system-ui, sans-serif';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      for (const p of this.places) {
        if (p.kind !== 'shop') continue;
        const [x, y] = this.toScreen(p.x, p.z);
        if (x < -10 || y < -10 || x > W + 10 || y > H + 10) continue;
        shopIcon(g, x, y, p.cat);
      }
    }
    for (const s of m.stops || []) {
      const [x, y] = this.toScreen(s.x, s.z);
      if (x > -10 && y > -10 && x < W + 10 && y < H + 10) busIcon(g, x, y, s.found);
    }
    for (const cp of m.checkpoints || []) {
      const [x, y] = this.toScreen(cp.x, cp.z);
      dot(g, x, y, 6, cp.done ? '#7a8a99' : '#f2a900');
    }
    for (const plant of m.plants || []) {
      const [x, y] = this.toScreen(plant.x, plant.z);
      activePlantDot(g, x, y, 6);
    }
    for (const f of m.frenzies || []) {
      const [x, y] = this.toScreen(f.x, f.z);
      frenzyDot(g, x, y, 9);
    }
    for (const p of m.players) {
      const [x, y] = this.toScreen(p.x, p.z);
      if (x > -60 && y > -20 && x < W + 60 && y < H + 20) playerDot(g, x, y, p, true);
    }
    if (this.pin) {
      const [x, y] = this.toScreen(this.pin.x, this.pin.z);
      dot(g, x, y, 8, '#c8102e');
    }
    const ping = this.pinged, age = ping && (performance.now() - ping.at) / 1000;
    if (ping && age < 4) {
      const [x, y] = this.toScreen(ping.x, ping.z);
      for (const k of [age % 1, (age + 0.5) % 1]) {
        g.globalAlpha = 1 - k;
        g.lineWidth = 3;
        g.strokeStyle = ping.color;
        g.beginPath();
        g.arc(x, y, 8 + k * 34, 0, Math.PI * 2);
        g.stroke();
      }
      g.globalAlpha = 1;
    } else this.pinged = null;
    if (m.home) homeIcon(g, ...this.toScreen(m.home.x, m.home.z));
    for (const w of m.waypoints || []) {
      const [x, y] = this.toScreen(w.x, w.z);
      waypointDot(g, x, y, 8);
    }
    for (const p of m.pings || []) {
      const [x, y] = this.toScreen(p.x, p.z);
      pingDot(g, x, y, 6, p);
    }
    if (this.snapped) snapRing(g, ...this.toScreen(this.snapped.x, this.snapped.z));
    const [px, py] = this.toScreen(m.player.x, m.player.z);
    arrow(g, px, py, Math.atan2(Math.sin(m.player.heading), -Math.cos(m.player.heading)), 11, '#002145');
  }
}
