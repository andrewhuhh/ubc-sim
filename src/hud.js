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

export class Hud {
  constructor({ mp, player, avatar, settings, save, state }) {
    this.mp = mp;
    this.player = player;
    this.avatar = avatar;
    this.settings = settings;
    this.save = save;
    this.state = state;
    this.uiOn = true;
    this.speed = 0;
    this.speedUntil = 0;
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
      if (e.code === 'F1') {
        e.preventDefault();
        if (!e.repeat && !isTyping(e) && this.state() !== 'intro') this.setUi(!this.uiOn);
        return;
      }
      if (e.code !== 'Tab' || isTyping(e) || this.state() !== 'play') return;
      e.preventDefault();
      if (!this.listOpen) this.showList(true);
    });
    addEventListener('keyup', (e) => { if (e.code === 'Tab') this.showList(false); });
    addEventListener('blur', () => this.showList(false));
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
    this.listOpen = on;
    this.list.hidden = !on;
    if (on) this.renderList();
  }

  renderList() {
    this.listAt = performance.now();
    const net = this.mp.net, me = this.player.pos, look = this.mp.look;
    const rows = [...net.peers.values()].map((p) => ({ name: p.name, color: p.look?.topColor, away: p.away, d: p.state ? Math.hypot(p.state.x - me.x, p.state.z - me.z) : null }));
    rows.sort((a, b) => a.name.localeCompare(b.name));
    rows.unshift({ name: look.name, color: look.topColor, self: true });
    const room = this.mp.code ? 'Private room ' + this.mp.code : 'World';
    this.list.innerHTML =
      '<div class="pl-head"><b>Players</b><span>' + rows.length + ' online</span></div>' +
      '<div class="pl-room">' + esc(room) + ' · ' + (NET_STATUS[net.status] || esc(net.status)) + '</div>' +
      '<ol class="ui-list">' + rows.map((r) => '<li' + (r.self ? ' class="self"' : '') + '><i class="ui-swatch"' + (/^#[0-9a-f]{6}$/i.test(r.color) ? ' style="--c:' + r.color + '"' : '') + '></i><b>' + esc(r.name) + '</b>' +
        '<span>' + (r.self ? 'you' : r.away ? 'away' : r.d != null ? fmtDist(r.d) : '') + '</span></li>').join('') + '</ol>' +
      (net.status === 'off' ? '<div class="pl-foot">Turn multiplayer on in the Esc menu to see other players</div>' : '');
  }

  update(dt) {
    const P = this.player, playing = this.state() === 'play', now = performance.now();
    this.syncTag();
    this.speed += (Math.hypot(P.vel.x, P.vel.y, P.vel.z) - this.speed) * (1 - Math.exp(-10 * dt));
    if (playing && (P.riding || this.speed > 10.5 || (!P.grounded && !P.climbing && !P.swimming && P.vel.y < -9))) this.speedUntil = now + 1200;
    const on = playing && now < this.speedUntil;
    this.speedo.classList.toggle('on', on);
    const kmh = Math.round(this.speed * 3.6);
    if (on && kmh !== this.shownKmh) {
      this.shownKmh = kmh;
      this.speedo.firstElementChild.textContent = kmh;
    }
    if (this.listOpen && !playing) this.showList(false);
    else if (this.listOpen && now - this.listAt > 300) this.renderList();
  }
}
