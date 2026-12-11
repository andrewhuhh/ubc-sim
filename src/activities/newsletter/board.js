// The newsletter's bulletin board in the world: a corkboard on two posts on the Nest's plaza with the latest
// issue (or the midweek tally) pinned to it, drawn on one small canvas from the snapshot the page fetched at boot
// (net/newsletter.js). Built once behind the loader; nothing loads or builds after play starts: a newer issue only
// redraws the same canvas. E reads it in the Newsletter app.
import * as THREE from 'three';
import { paintMaterial, readable } from '../../render/paint.js';
import { colliders, POST } from '../../world/colliders.js';
import { latest, onNewsletter } from '../../net/newsletter.js';
import { standSpot } from '../events/derbyprops.js';
import { BOARDS, gradLine, weekLabel, shown, valueOf, lossWho, raceTime, courseName } from './newsdata.js';
import { liveCanvas } from '../../render/canvasart.js';
import { drawIcon } from '../../ui/kit/icons.js';

const W = 512, FACE_H = 384, SWATCH_H = 16, H = FACE_H + SWATCH_H;
const V = (y) => 1 - y / H;
const FACE = [V(FACE_H), V(0)], WOOD = [0.25, V(FACE_H + SWATCH_H / 2)], CORK = [0.75, V(FACE_H + SWATCH_H / 2)];
const BOARD = { w: 1.32, h: 0.99, y: 1.38, post: 1.95, gap: 0.6, d: 0.06 };
/** E reaches the board from this far (m). */
const REACH = 2.6;
const INK = '#1d1b18', INK2 = '#5c574e', PAPER = '#f4efe2', CORKC = '#b5895a', WOODC = '#5a3d27';
const LINES = 6;
/** A value's tone and the NW mark in the kit's paper inks (tokens.css), read as the face is drawn. */
const TONE = { pos: '--ui-ink-green', neg: '--ui-ink-red', nw: '--ui-ink-gold' };
const ink = (key) => getComputedStyle(document.documentElement).getPropertyValue(TONE[key]).trim() || INK;
/** Where it stands near: the paver band of the plaza between the Nest and the Life Building (landmarks/nestplaza.js). */
export const SPOT = { x: -371, z: -738, size: 128 };

/** A stable speckle for the cork. */
const hash = (i) => {
  const x = Math.sin(i * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
};

/** The lines a snapshot puts on the board: [title, text, value?] per board with something on it (value: newsdata valueOf). */
export function boardLines(snap) {
  return shown(snap).filter((s) => s.id !== 'photos').slice(0, LINES).map((s) => {
    if (s.id === 'loss') return [BOARDS.loss, lossWho(s), valueOf('loss', s)];
    if (s.id === 'race') return [BOARDS.race, courseName(s.routes[0].route) + ' ' + raceTime(s.routes[0].ms)];
    if (s.id === 'grads') return [BOARDS.grads, gradLine(s)];
    const first = s.rows.filter((r) => r.rank === 1);
    const who = first.length > 2 ? first.length + ' tied' : first.map((r) => r.name).join(', ');
    return [BOARDS[s.id], who, valueOf(s.id, first[0])];
  });
}

/** One board's line at (x, y), squeezed to fit max: its text, then its value in its tone and the value's NW mark or icon. */
function drawLine(g, text, value, x, y, max) {
  const body = '600 20px system-ui, sans-serif', strong = '700 20px system-ui, sans-serif', small = '700 14px system-ui, sans-serif';
  const lead = value ? text + ' · ' : text;
  g.font = body;
  const wLead = g.measureText(lead).width;
  const valFont = value?.tone ? strong : body;
  g.font = valFont;
  const wVal = value ? g.measureText(value.text).width : 0;
  g.font = small;
  const wMark = value?.mark === 'nw' ? 5 + g.measureText('NW').width : value?.mark ? 30 : 0;
  g.save();
  g.translate(x, y);
  g.scale(Math.min(1, max / (wLead + wVal + wMark)), 1);
  g.fillStyle = INK;
  g.font = body;
  g.fillText(lead, 0, 0);
  if (value) {
    g.fillStyle = value.tone ? ink(value.tone) : INK;
    g.font = valFont;
    g.fillText(value.text, wLead, 0);
    if (value.mark === 'nw') {
      g.fillStyle = ink('nw');
      g.font = small;
      g.fillText('NW', wLead + wVal + 5, 0);
    } else if (value.mark) {
      g.strokeStyle = INK;
      drawIcon(g, value.mark, wLead + wVal + 5, -19, 24);
    }
  }
  g.restore();
}

function drawFace(g, snap) {
  g.fillStyle = CORKC;
  g.fillRect(0, 0, W, FACE_H);
  for (let i = 0; i < 900; i++) {
    g.fillStyle = hash(i * 3) > 0.5 ? 'rgba(80, 50, 20, 0.25)' : 'rgba(255, 230, 190, 0.2)';
    g.fillRect(hash(i) * W, hash(i * 7 + 1) * FACE_H, 2, 2);
  }
  g.save();
  g.translate(W / 2, FACE_H / 2 + 4);
  g.rotate(-0.012);
  const pw = 400, ph = 352;
  g.fillStyle = 'rgba(0, 0, 0, 0.25)';
  g.fillRect(-pw / 2 + 4, -ph / 2 + 5, pw, ph);
  g.fillStyle = PAPER;
  g.fillRect(-pw / 2, -ph / 2, pw, ph);
  g.textAlign = 'center';
  g.textBaseline = 'alphabetic';
  g.fillStyle = INK;
  g.font = '700 38px Georgia, serif';
  g.fillText('The Weekly Tops', 0, -ph / 2 + 50, pw - 30);
  g.fillRect(-pw / 2 + 16, -ph / 2 + 62, pw - 32, 3);
  g.fillRect(-pw / 2 + 16, -ph / 2 + 68, pw - 32, 1);
  g.fillStyle = INK2;
  g.font = '600 17px system-ui, sans-serif';
  const label = !snap ? 'First issue Sunday' : (snap.kind === 'tally' ? 'MIDWEEK' : 'NO. ' + snap.n) + ' · ' + weekLabel(snap.week);
  g.fillText(label, 0, -ph / 2 + 90, pw - 30);
  g.textAlign = 'left';
  let y = -ph / 2 + 124;
  for (const [title, text, value] of boardLines(snap)) {
    g.fillStyle = INK2;
    g.font = '700 14px system-ui, sans-serif';
    g.fillText(title.toUpperCase(), -pw / 2 + 22, y, pw - 44);
    drawLine(g, text, value, -pw / 2 + 22, y + 21, pw - 44);
    y += 39;
  }
  g.restore();
  for (const [x, y] of [[W / 2 - 160, 26], [W / 2 + 160, 26]]) {
    g.fillStyle = '#c0392b';
    g.beginPath();
    g.arc(x, y, 7, 0, Math.PI * 2);
    g.fill();
  }
}

function drawSwatches(g) {
  g.fillStyle = WOODC;
  g.fillRect(0, FACE_H, W / 2, SWATCH_H);
  g.fillStyle = CORKC;
  g.fillRect(W / 2, FACE_H, W / 2, SWATCH_H);
}

/** Maps a plane's UVs into the face band, or every vertex of a box to one swatch. */
function uvs(geo, at) {
  const uv = geo.attributes.uv;
  for (let i = 0; i < uv.count; i++) {
    if (at === FACE) uv.setY(i, FACE[0] + uv.getY(i) * (FACE[1] - FACE[0]));
    else uv.setXY(i, at[0], at[1]);
  }
  return geo;
}

/** The board's parts in its own frame, facing +z: two posts, a wooden frame, the cork back and the face. */
function parts() {
  const { w, h, y, post, gap, d } = BOARD;
  return [
    uvs(new THREE.BoxGeometry(0.08, post, 0.08).translate(-gap, post / 2, -d / 2 - 0.05), WOOD),
    uvs(new THREE.BoxGeometry(0.08, post, 0.08).translate(gap, post / 2, -d / 2 - 0.05), WOOD),
    uvs(new THREE.BoxGeometry(w + 0.08, h + 0.08, d).translate(0, y, 0), WOOD),
    uvs(new THREE.BoxGeometry(w, h, 0.01).translate(0, y, -d / 2 - 0.004), CORK),
    uvs(new THREE.PlaneGeometry(w, h).translate(0, y, d / 2 + 0.002), FACE),
  ];
}

function merge(list) {
  const geo = new THREE.BufferGeometry(), pos = [], nor = [], uv = [], idx = [];
  let v = 0;
  for (const p of list) {
    pos.push(...p.attributes.position.array);
    nor.push(...p.attributes.normal.array);
    uv.push(...p.attributes.uv.array);
    for (let i = 0; i < p.index.count; i++) idx.push(p.index.getX(i) + v);
    v += p.attributes.position.count;
    p.dispose();
  }
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeBoundingSphere();
  return geo;
}

export class NewsBoard {
  /**
   * ctx: { scene, ground(x, z), open(x, z, r) (open ground), player, read() (opens the Newsletter app), place? (where it
   * stands near, SPOT by default) }. Without open ground near the place it builds nothing.
   */
  constructor(ctx) {
    this.ctx = ctx;
    this.at = standSpot(ctx.place || SPOT, ctx.open);
    if (!this.at) return;
    const cv = document.createElement('canvas');
    cv.width = W;
    cv.height = H;
    this.g = cv.getContext('2d');
    drawSwatches(this.g);
    this.snap = latest();
    drawFace(this.g, this.snap);
    this.tex = liveCanvas(new THREE.CanvasTexture(cv));
    this.tex.colorSpace = THREE.SRGBColorSpace;
    this.tex.anisotropy = 4;
    this.material = readable(paintMaterial(new THREE.MeshStandardMaterial({ map: this.tex, roughness: 0.85 })));
    const { x, z, face } = this.at, y = ctx.ground(x, z);
    this.mesh = new THREE.Mesh(merge(parts()), this.material);
    this.mesh.position.set(x, y, z);
    this.mesh.rotation.y = face;
    this.mesh.castShadow = true;
    this.mesh.name = 'news-board';
    ctx.scene.add(this.mesh);
    colliders.obb(x, z, Math.cos(face), -Math.sin(face), BOARD.w / 2 + 0.04, 0.06, y, y + BOARD.post, POST, 'news');
    onNewsletter((snap) => this.redraw(snap));
  }

  /** Redraws the face for a newer snapshot, on the same canvas and texture. */
  redraw(snap) {
    if (!this.g || snap === this.snap) return;
    this.snap = snap;
    drawFace(this.g, snap);
    this.tex.needsUpdate = true;
  }

  /** The board as an E candidate (main.js resolveTarget) within REACH, or null. */
  target(hint) {
    if (!this.at) return null;
    const P = this.ctx.player.pos, { x, z } = this.at;
    if (Math.hypot(x - P.x, z - P.z) > REACH || Math.abs(this.mesh.position.y - P.y) > 2) return null;
    return { key: this, x, z, r: BOARD.w / 2, prompt: hint + ' Read newsletter', act: () => this.ctx.read() };
  }
}
