import * as THREE from 'three';
import { bindings as K } from './bindings.js';

const $ = (id) => document.getElementById(id);
const LABEL_KINDS = [
  ['labelBuildings', 'opt-label-buildings', 'no-lbl-buildings'],
  ['labelPlaces', 'opt-label-places', 'no-lbl-places'],
  ['labelPeople', 'opt-label-people', 'no-lbl-people'],
];
const NET_STATUS = { off: 'Multiplayer off', connecting: 'Connecting…', online: 'Peer-to-peer', local: 'This browser only', offline: 'Offline, retrying' };
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';');
const isTyping = (e) => e.target?.tagName === 'TEXTAREA' || e.target?.tagName === 'SELECT' || (e.target?.tagName === 'INPUT' && !['checkbox', 'range', 'button'].includes(e.target.type));
const fmtDist = (d) => (d < 1000 ? Math.round(d) + ' m' : (d / 1000).toFixed(1) + ' km');
const swatch = (c) => '<i class="ui-swatch"' + (/^#[0-9a-f]{6}$/i.test(c) ? ' style="--c:' + c + '"' : '') + '></i>';
const MAX_PINS = 2;
const v = new THREE.Vector3();

export class Hud {
  constructor({ mp, player, avatar, settings, save, state, camera, locate, goTo, lock }) {
    this.ctx = { camera, locate, goTo, lock };
    this.pinned = new Set();
    this.pinEls = new Map();
    this.pins = document.createElement('div');
    this.pins.id = 'pins';
    $('hud').appendChild(this.pins);
    this.mapList = $('map-players');
    this.mapAt = 0;
    this.mapHold = false;
    this.freed = false;
    this.relock = false;
    this.nearId = new URLSearchParams(location.search).get('near');
    this.mp = mp;
    this.player = player;
    this.avatar = avatar;
    this.settings = settings;
    this.save = save;
    this.state = state;
    this.uiOn = true;
    this.speed = 0;
    this.speedUntil = 0;
    this.drove = false;
    this.shownKmh = -1;
    this.listOpen = false;
    this.listAt = 0;
    this.speedo = $('speedo');
    this.list = $('players');
    for (const [key] of [['labels'], ...LABEL_KINDS]) settings[key] ??= true;
    $('opt-labels').addEventListener('change', (e) => this.setLabel('labels', e.target.checked));
    for (const [key, id] of LABEL_KINDS) $(id).addEventListener('change', (e) => this.setLabel(key, e.target.checked));
    this.syncLabels();
    const menu = $('menu');
    const tabs = [...menu.querySelectorAll('[data-tab]')];
    for (const tab of tabs) {
      tab.addEventListener('click', () => {
        for (const t of tabs) t.classList.toggle('on', t === tab);
        for (const pane of menu.querySelectorAll('[data-pane]')) pane.hidden = pane.dataset.pane !== tab.dataset.tab;
      });
    }
    menu.addEventListener('change', (e) => { if (e.target.tagName === 'SELECT' || !isTyping(e)) e.target.blur(); });
    menu.addEventListener('click', (e) => e.target.closest('button')?.blur());
    addEventListener('keydown', (e) => {
      if (K.is(e, 'hideUi')) {
        e.preventDefault();
        if (!e.repeat && !isTyping(e) && this.state() !== 'intro') this.setUi(!this.uiOn);
        return;
      }
      if (!K.is(e, 'players') || isTyping(e) || this.state() !== 'play') return;
      e.preventDefault();
      if (!e.repeat) this.showList(true);
    });
    addEventListener('keyup', (e) => { if (K.is(e, 'players')) this.showList(false); });
    addEventListener('blur', () => this.showList(false));
    const act = (e) => {
      const b = e.target.closest('button[data-act]');
      if (!b) return;
      e.preventDefault();
      this.act(b.dataset.act, b.dataset.id);
    };
    this.list.addEventListener('pointerdown', act);
    this.mapList.addEventListener('click', act);
    this.mapList.addEventListener('pointerdown', () => { this.mapHold = true; });
    for (const t of ['pointerup', 'pointercancel', 'pointerleave']) this.mapList.addEventListener(t, () => { this.mapHold = false; });
  }

  releasedPointer() {
    const was = this.freed;
    this.freed = false;
    return was;
  }

  act(kind, id) {
    const peer = this.mp.net.peers.get(id);
    if (!peer) return;
    if (kind === 'pin') {
      if (this.pinned.has(id)) this.pinned.delete(id);
      else {
        if (this.pinned.size >= MAX_PINS) this.pinned.delete(this.pinned.values().next().value);
        this.pinned.add(id);
      }
      this.listAt = this.mapAt = 0;
      return;
    }
    if (!peer.state) return;
    this.relock = false;
    this.showList(false);
    if (kind === 'locate') this.ctx.locate(peer);
    else if (kind === 'go') this.ctx.goTo(peer);
  }

  peerRows() {
    const me = this.player.pos;
    const rows = [...this.mp.net.peers.values()].map((p) => ({ id: p.id, name: p.name, color: p.look?.topColor, away: p.away, d: p.state ? Math.hypot(p.state.x - me.x, p.state.z - me.z) : null }));
    return rows.sort((a, b) => a.name.localeCompare(b.name));
  }

  actions(r) {
    const btn = (act, text, title, cls = '') => '<button type="button" class="ui-btn sm' + cls + '" data-act="' + act + '" data-id="' + esc(r.id) + '" title="' + title + '">' + text + '</button>';
    const pinned = this.pinned.has(r.id);
    return btn('pin', pinned ? '&#9733;' : '&#9734;', pinned ? 'Unpin' : 'Pin to the edge of the screen', ' ghost pin' + (pinned ? ' on' : '')) +
      (r.d == null ? '' : btn('locate', 'Locate', 'Show on the map') + btn('go', 'Go to', 'Teleport next to them'));
  }

  setUi(on) {
    this.uiOn = on;
    document.body.classList.toggle('ui-off', !on);
    this.syncTag();
  }

  syncTag() {
    const s = this.settings;
    this.avatar.tag.material.visible = this.uiOn && s.labels && s.labelPeople;
  }

  setLabel(key, on) {
    this.settings[key] = on;
    this.save();
    this.syncLabels();
  }

  syncLabels() {
    const s = this.settings, body = document.body.classList;
    $('opt-labels').checked = s.labels;
    body.toggle('no-labels', !s.labels);
    $('opt-label-kinds').classList.toggle('off', !s.labels);
    for (const [key, id, cls] of LABEL_KINDS) {
      $(id).checked = s[key];
      $(id).disabled = !s.labels;
      body.toggle(cls, !s[key]);
    }
    this.syncTag();
  }

  showList(on) {
    if (on === this.listOpen) return;
    this.listOpen = on;
    this.list.hidden = !on;
    if (on) {
      this.renderList();
      if (document.pointerLockElement && this.mp.net.peers.size) {
        this.freed = this.relock = true;
        document.exitPointerLock();
      }
    } else if (this.relock) {
      this.relock = false;
      this.ctx.lock();
    }
  }

  renderList() {
    this.listAt = performance.now();
    const net = this.mp.net, look = this.mp.look;
    const rows = this.peerRows();
    rows.unshift({ name: look.name, color: look.topColor, self: true });
    const room = this.mp.code ? 'Private room ' + this.mp.code : 'World';
    const html =
      '<div class="pl-head"><b>Players</b><span>' + rows.length + ' online</span></div>' +
      '<div class="pl-room">' + esc(room) + ' · ' + (NET_STATUS[net.status] || esc(net.status)) + '</div>' +
      '<ol class="ui-list">' + rows.map((r) => '<li' + (r.self ? ' class="self"' : '') + '>' + swatch(r.color) + '<b>' + esc(r.name) + '</b>' +
        '<span>' + (r.self ? 'you' : r.away ? 'away' : r.d != null ? fmtDist(r.d) : '') + '</span>' + (r.self ? '' : '<span class="pl-acts">' + this.actions(r) + '</span>') + '</li>').join('') + '</ol>' +
      (net.status === 'off' ? '<div class="pl-foot">Turn multiplayer on in the Esc menu to see other players</div>' : '');
    if (html !== this.listHtml) this.list.innerHTML = this.listHtml = html;
  }

  update(dt) {
    const P = this.player, playing = this.state() === 'play', now = performance.now();
    this.syncTag();
    if (this.drove && !P.driving) this.speed = this.speedUntil = 0;
    this.drove = !!P.driving;
    this.speed += (Math.hypot(P.vel.x, P.vel.y, P.vel.z) - this.speed) * (1 - Math.exp(-10 * dt));
    if (playing && (P.riding || P.driving || this.speed > 10.5 || (!P.grounded && !P.climbing && !P.swimming && P.vel.y < -9))) this.speedUntil = now + 1200;
    const on = playing && now < this.speedUntil;
    this.speedo.classList.toggle('on', on);
    const kmh = Math.round(this.speed * 3.6);
    if (on && kmh !== this.shownKmh) {
      this.shownKmh = kmh;
      this.speedo.firstElementChild.textContent = kmh;
    }
    if (this.listOpen && !playing) this.showList(false);
    else if (this.listOpen && now - this.listAt > 300) this.renderList();
    for (const id of this.pinned) if (!this.mp.net.peers.has(id)) this.pinned.delete(id);
    if (!$('map').hidden && !this.mapHold && now - this.mapAt > 500) this.renderMapList();
    this.updatePins(playing);
    const near = this.nearId && this.mp.net.peers.get(this.nearId);
    if (near?.state && playing && !document.body.matches('.menu-open, .map-open')) {
      this.nearId = null;
      this.ctx.goTo(near);
    }
  }

  renderMapList() {
    this.mapAt = performance.now();
    const rows = this.peerRows();
    this.mapList.hidden = !rows.length;
    const html = rows.map((r) => '<div class="mp-row">' + swatch(r.color) + '<b>' + esc(r.name) + '</b><span>' + (r.away ? 'away' : r.d != null ? fmtDist(r.d) : '') + '</span>' + this.actions(r) + '</div>').join('');
    if (html !== this.mapHtml) this.mapList.innerHTML = this.mapHtml = html;
  }

  updatePins(playing) {
    for (const [id, el] of this.pinEls) {
      if (this.pinned.has(id)) continue;
      el.remove();
      this.pinEls.delete(id);
    }
    const cam = this.ctx.camera, W = innerWidth, H = innerHeight, me = this.player.pos;
    for (const id of this.pinned) {
      const peer = this.mp.net.peers.get(id), s = peer.state;
      let el = this.pinEls.get(id);
      if (!el) {
        el = document.createElement('div');
        el.className = 'pin-arrow';
        el.innerHTML = '<i></i><b></b><span></span>';
        this.pins.appendChild(el);
        this.pinEls.set(id, el);
      }
      const d = s && Math.hypot(s.x - me.x, s.z - me.z);
      v.set(s?.x, s?.y + 2.4, s?.z).applyMatrix4(cam.matrixWorldInverse);
      const ahead = v.z < 0, ndcX = ahead ? (v.x * cam.projectionMatrix.elements[0]) / -v.z : 0, ndcY = ahead ? (v.y * cam.projectionMatrix.elements[5]) / -v.z : 0;
      const onScreen = ahead && Math.abs(ndcX) < 0.92 && Math.abs(ndcY) < 0.88;
      el.hidden = !playing || !s || (onScreen && d < 150);
      if (el.hidden) continue;
      let x, y, angle;
      if (onScreen) {
        x = (ndcX + 1) * W / 2;
        y = (1 - ndcY) * H / 2;
        angle = Math.PI / 2;
      } else {
        const len = Math.hypot(v.x, v.y) || 1, dx = v.x / len || 0, dy = -v.y / len || 1;
        const t = Math.min((W / 2 - 56) / Math.max(1e-3, Math.abs(dx)), (H / 2 - 56) / Math.max(1e-3, Math.abs(dy)));
        x = W / 2 + dx * t;
        y = H / 2 + dy * t;
        angle = Math.atan2(dy, dx);
      }
      el.style.setProperty('--c', /^#[0-9a-f]{6}$/i.test(peer.look?.topColor) ? peer.look.topColor : '');
      el.style.transform = 'translate(' + x.toFixed(1) + 'px,' + y.toFixed(1) + 'px) translate(-50%, -50%)';
      el.firstChild.style.transform = 'rotate(' + angle.toFixed(3) + 'rad)';
      if (el.children[1].textContent !== peer.name) el.children[1].textContent = peer.name;
      el.children[2].textContent = fmtDist(d);
    }
  }
}
