// A fishing derby in the world while GET /api/events shows one: a poster stand at a few fixed campus places
// (eventdata.js POSTERS) and a countdown placard on every fishing spot's sign post. Built once behind the loader, only
// when the boot fetch listed a derby; nothing is built after play starts. One merged mesh per 512 m tile, all with one
// material over one small canvas: the poster's art, the placard (redrawn at most once a minute) and a wood swatch the
// stands' frames sample.
import * as THREE from 'three';
import { paintMaterial, readable } from '../../render/paint.js';
import { colliders, POST } from '../../world/colliders.js';
import { serverNow } from '../../net/account.js';
import { events, onEvents } from '../../net/events.js';
import { countdown } from './eventdata.js';
import { liveCanvas } from '../../render/canvasart.js';

const W = 256, POSTER_H = 288, PLACARD_H = 96, WOOD_H = 16, H = POSTER_H + PLACARD_H + WOOD_H;
const V = (y) => 1 - y / H;
const POSTER = [V(POSTER_H), V(0)], PLACARD = [V(POSTER_H + PLACARD_H), V(POSTER_H)], WOOD = [W * 0.25 / W, V(POSTER_H + PLACARD_H + WOOD_H / 2)];
const NAVY = '#0c2340', GOLD = '#f2b632', CREAM = '#f6efdf';
const MINUTE = 60e3;
const STAND = { w: 1.02, h: 1.12, y: 1.12, post: 1.75, gap: 0.48 };
const TILE = 512;

/** The derby the props show: the first shown one of kind 'derby', or null. */
export const shownDerby = (list) => list.find((e) => e.kind === 'derby') || null;

function fish(g, x, y, s) {
  g.beginPath();
  g.ellipse(x, y, 34 * s, 13 * s, 0, 0, Math.PI * 2);
  g.moveTo(x + 28 * s, y);
  g.lineTo(x + 52 * s, y - 15 * s);
  g.lineTo(x + 52 * s, y + 15 * s);
  g.closePath();
  g.fill();
  g.fillStyle = NAVY;
  g.beginPath();
  g.arc(x - 20 * s, y - 3 * s, 3 * s, 0, Math.PI * 2);
  g.fill();
}

function drawPoster(g, ev) {
  g.fillStyle = NAVY;
  g.fillRect(0, 0, W, POSTER_H);
  g.strokeStyle = GOLD;
  g.lineWidth = 6;
  g.strokeRect(9, 9, W - 18, POSTER_H - 18);
  g.textAlign = 'center';
  g.textBaseline = 'alphabetic';
  g.fillStyle = GOLD;
  g.font = '700 22px system-ui, sans-serif';
  g.fillText('EXAM BREAK', W / 2, 52);
  g.fillStyle = CREAM;
  g.font = '900 64px system-ui, sans-serif';
  g.fillText('DERBY', W / 2, 112);
  g.fillStyle = GOLD;
  fish(g, W / 2 - 8, 150, 1.25);
  const start = new Date(ev.start);
  g.fillStyle = CREAM;
  g.font = '700 22px system-ui, sans-serif';
  g.fillText(start.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' }).toUpperCase(), W / 2, 204);
  g.fillText(start.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }), W / 2, 232);
  g.fillStyle = GOLD;
  g.font = '600 16px system-ui, sans-serif';
  g.fillText(Math.round((ev.end - ev.start) / MINUTE) + ' MIN · ANY FISHING SPOT', W / 2, 262);
}

/** The placard's two lines at `now`: [label, value]. */
export function placardText(ev, now) {
  if (!ev) return ['DERBY', ''];
  if (ev.state === 'soon') return ['DERBY IN', countdown(ev.start - now)];
  if (ev.state === 'live') return ['DERBY LIVE', countdown(ev.end - now) + ' left'];
  return ['DERBY', 'Final'];
}

function drawPlacard(g, ev, now) {
  const y = POSTER_H, [label, value] = placardText(ev, now);
  g.fillStyle = ev?.state === 'live' ? '#b3261e' : NAVY;
  g.fillRect(0, y, W, PLACARD_H);
  g.strokeStyle = GOLD;
  g.lineWidth = 4;
  g.strokeRect(5, y + 5, W - 10, PLACARD_H - 10);
  g.textAlign = 'center';
  g.fillStyle = GOLD;
  g.font = '700 22px system-ui, sans-serif';
  g.fillText(label, W / 2, y + 34, W - 24);
  g.fillStyle = CREAM;
  g.font = '800 40px system-ui, sans-serif';
  g.fillText(value, W / 2, y + 78, W - 24);
}

function drawWood(g) {
  g.fillStyle = '#5a3d27';
  g.fillRect(0, POSTER_H + PLACARD_H, W / 2, WOOD_H);
  g.fillStyle = '#2f3136';
  g.fillRect(W / 2, POSTER_H + PLACARD_H, W / 2, WOOD_H);
}

/** Maps a plane's UVs into a band of the canvas, or every vertex of a box to the wood swatch. */
function uvs(geo, band) {
  const uv = geo.attributes.uv;
  for (let i = 0; i < uv.count; i++) {
    if (band) uv.setY(i, band[0] + uv.getY(i) * (band[1] - band[0]));
    else uv.setXY(i, WOOD[0], WOOD[1]);
  }
  return geo;
}

function merge(parts) {
  let n = 0, k = 0;
  for (const p of parts) {
    n += p.attributes.position.count;
    k += p.index.count;
  }
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), uv = new Float32Array(n * 2), idx = new Uint32Array(k);
  let v = 0, j = 0;
  for (const p of parts) {
    pos.set(p.attributes.position.array, v * 3);
    nor.set(p.attributes.normal.array, v * 3);
    uv.set(p.attributes.uv.array, v * 2);
    for (let i = 0; i < p.index.count; i++) idx[j++] = p.index.getX(i) + v;
    v += p.attributes.position.count;
    p.dispose();
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geo.setIndex(new THREE.BufferAttribute(idx, 1));
  geo.computeBoundingSphere();
  return geo;
}

/** A poster stand's parts in its own frame: two posts, a backing board and the poster on both faces. */
function standParts() {
  const { w, h, y, post, gap } = STAND, pw = w - 0.12, ph = pw * (POSTER_H / W);
  return [
    uvs(new THREE.BoxGeometry(0.06, post, 0.06).translate(-gap, post / 2, 0)),
    uvs(new THREE.BoxGeometry(0.06, post, 0.06).translate(gap, post / 2, 0)),
    uvs(new THREE.BoxGeometry(w, h, 0.04).translate(0, y, 0)),
    uvs(new THREE.PlaneGeometry(pw, ph).translate(0, y, 0.021), POSTER),
    uvs(new THREE.PlaneGeometry(pw, ph).rotateY(Math.PI).translate(0, y, -0.021), POSTER),
  ];
}

/** The placard on a fishing sign post (fishing.js placeSpots: a 0.09 m post, its lectern facing +z). */
function placardParts() {
  return [
    uvs(new THREE.BoxGeometry(0.42, 0.17, 0.02).translate(0, 0.66, 0.055)),
    uvs(new THREE.PlaneGeometry(0.4, 0.15).translate(0, 0.66, 0.068), PLACARD),
  ];
}

/** Where a poster stand goes near a place: the first open spot on rings around it, facing the place. */
export function standSpot(place, open) {
  const reach = place.size ? Math.sqrt(place.size) * 0.5 : 4;
  for (const r of [reach + 3, reach + 6, reach + 10, reach + 15]) {
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2, x = place.x + Math.sin(a) * r, z = place.z + Math.cos(a) * r;
      if (open(x, z, 1.2)) return { x, z, face: Math.atan2(place.x - x, place.z - z) };
    }
  }
  return null;
}

export class DerbyProps {
  /**
   * ctx: { scene, ground(x, z) (ground height), signs: [{ x, z, face }] (the fishing spots' sign posts), spots: [{ x, z, size? }]
   * (the poster places, resolved by name), open(x, z, r) (open ground) }. Builds nothing unless a derby is shown.
   */
  constructor(ctx) {
    this.ctx = ctx;
    this.ev = shownDerby(events());
    this.meshes = [];
    this.stands = [];
    if (!this.ev) return;
    const cv = document.createElement('canvas');
    cv.width = W;
    cv.height = H;
    this.g = cv.getContext('2d');
    drawPoster(this.g, this.ev);
    drawWood(this.g);
    drawPlacard(this.g, this.ev, serverNow());
    this.tex = liveCanvas(new THREE.CanvasTexture(cv));
    this.tex.colorSpace = THREE.SRGBColorSpace;
    this.tex.anisotropy = 4;
    this.material = readable(paintMaterial(new THREE.MeshStandardMaterial({ map: this.tex, roughness: 0.8 })));
    const tiles = new Map(), m = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), s = new THREE.Vector3(1, 1, 1), up = new THREE.Vector3(0, 1, 0);
    const place = (list, x, z, face) => {
      m.compose(p.set(x, ctx.ground(x, z), z), q.setFromAxisAngle(up, face), s);
      const key = Math.floor(x / TILE) + ':' + Math.floor(z / TILE);
      if (!tiles.has(key)) tiles.set(key, []);
      for (const g of list) tiles.get(key).push(g.applyMatrix4(m));
    };
    for (const spot of ctx.spots || []) {
      const at = standSpot(spot, ctx.open);
      if (!at) continue;
      this.stands.push(at);
      place(standParts(), at.x, at.z, at.face);
      const y = ctx.ground(at.x, at.z);
      colliders.obb(at.x, at.z, Math.cos(at.face), -Math.sin(at.face), STAND.w / 2, 0.05, y, y + STAND.post, POST, 'events');
    }
    for (const sign of ctx.signs || []) place(placardParts(), sign.x, sign.z, sign.face);
    if (!tiles.size) return;
    for (const [key, parts] of tiles) {
      const mesh = new THREE.Mesh(merge(parts), this.material);
      mesh.castShadow = true;
      mesh.name = 'derby-props:' + key;
      ctx.scene.add(mesh);
      this.meshes.push(mesh);
    }
    this.shown = placardText(this.ev, serverNow()).join('|');
    this.timer = setInterval(() => this.tick(), MINUTE);
    onEvents((list) => {
      const ev = list.find((e) => e.id === this.ev.id);
      if (ev) this.ev = ev;
      this.tick();
    });
  }

  /** Redraws the placard when its text changed (once a minute at most, or at a start or end). */
  tick() {
    const text = placardText(this.ev, serverNow()).join('|');
    if (text === this.shown) return;
    this.shown = text;
    drawPlacard(this.g, this.ev, serverNow());
    this.tex.needsUpdate = true;
  }
}
