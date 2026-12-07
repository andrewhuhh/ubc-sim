import { bindings as K } from '../core/bindings.js';

const $ = (id) => document.getElementById(id);
const LABEL_KINDS = [
  ['labelBuildings', 'opt-label-buildings', 'no-lbl-buildings'],
  ['labelPlaces', 'opt-label-places', 'no-lbl-places'],
  ['labelPeople', 'opt-label-people', 'no-lbl-people'],
];
const isTyping = (e) => e.target?.tagName === 'TEXTAREA' || e.target?.tagName === 'SELECT' || (e.target?.tagName === 'INPUT' && !['checkbox', 'range', 'button'].includes(e.target.type));

export class Hud {
  /** onUi(on): called on every setUi (ui/cinematic.js). */
  constructor({ mp, player, avatar, settings, save, state, mark, onUi }) {
    this.ctx = { mark, onUi };
    this.focus = false;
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
    this.speedo = $('speedo');
    for (const [key] of [['labels'], ...LABEL_KINDS]) settings[key] ??= true;
    $('opt-labels').addEventListener('change', (e) => this.setLabel('labels', e.target.checked));
    for (const [key, id] of LABEL_KINDS) $(id).addEventListener('change', (e) => this.setLabel(key, e.target.checked));
    this.syncLabels();
    addEventListener('keydown', (e) => {
      if (K.is(e, 'hideUi')) {
        e.preventDefault();
        if (!e.repeat && !isTyping(e) && this.state() !== 'intro') this.setUi(!this.uiOn);
      }
    });
  }

  setUi(on) {
    this.uiOn = on;
    document.body.classList.toggle('ui-off', !on);
    this.syncTag();
    this.ctx.onUi?.(on);
  }

  syncTag() {
    this.avatar.tag.material.visible = false;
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
    const near = this.nearId && this.mp.net.peers.get(this.nearId);
    if (near?.state && playing && !document.body.matches('.held-open')) {
      this.nearId = null;
      this.ctx.mark(near);
    }
  }
}
