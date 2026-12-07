import { bindings as K } from '../../core/bindings.js';
import { clock } from '../../core/realtime.js';
import { ZONES, ROUND, CALL } from './fightdata.js';

// The round you fight in, as the region tells it (['e', 'bfr', ...], server/fightround.js board()): a strip at the
// top centre with your place and KOs, the clock and the leader's KOs (the runner-up's while you lead); alone, a line
// that waits for a 2nd fighter; the countdown before a round; and the board, held open on the players key (a tap on
// the strip on touch) with every fighter's KOs and downs, those who left greyed. The region keeps the clock: `left`
// is counted down here. Before a round (waiting for a 2nd fighter, under the strip, or counting down, under the count)
// and with fewer than CALL.full fighters, Announce in Global (onCall) calls others to the zone; once the zone is called
// it reads Announced until the zone's cooldown is over.

const ORD = ['th', 'st', 'nd', 'rd'];
const ord = (n) => n + (n % 100 >= 11 && n % 100 <= 13 ? 'th' : ORD[n % 10] || 'th');
const isTyping = (e) => ['INPUT', 'SELECT', 'TEXTAREA'].includes(e.target?.tagName);
const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

export class FightRound {
  /** hud: the #hud element; on(): whether the board key should open the board now; onCall(): Announce in Global pressed. */
  constructor(hud, on, onCall) {
    this.on = on;
    this.onCall = onCall;
    this.calledAt = 0;
    this.zone = -1;
    this.ph = '';
    this.rows = [];
    this.ends = 0;
    this.time = 0;
    this.self = '';
    const strip = document.createElement('div');
    strip.id = 'bf-round';
    strip.hidden = true;
    strip.innerHTML = '<div class="me"><small></small><b></b></div><div class="clock"></div><div class="lead"><small></small><b></b></div><div class="wait"></div>';
    const count = document.createElement('div');
    count.id = 'bf-count';
    count.className = 'ui-hudtext';
    count.hidden = true;
    count.innerHTML = '<span>Round starts</span><b></b><small>First to ' + ROUND.first + '</small>';
    const board = document.createElement('div');
    board.id = 'bf-board';
    board.className = 'ui-panel';
    board.hidden = true;
    const call = document.createElement('button');
    call.type = 'button';
    call.id = 'bf-call';
    call.className = 'ui-chip sm';
    call.hidden = true;
    call.addEventListener('pointerdown', (e) => e.stopPropagation());
    call.addEventListener('click', (e) => {
      e.stopPropagation();
      if (!this.called) this.onCall?.();
    });
    hud.append(strip, count, board, call);
    this.el = { strip, count, board, call, num: count.querySelector('b'), clock: strip.querySelector('.clock'), wait: strip.querySelector('.wait'), me: strip.querySelector('.me'), lead: strip.querySelector('.lead') };
    strip.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      this.open(this.el.board.hidden);
    });
    addEventListener('keydown', (e) => {
      if (!K.is(e, 'players') || isTyping(e) || !this.on() || this.zone < 0) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      if (!e.repeat) this.open(true);
    }, true);
    addEventListener('keyup', (e) => {
      if (K.is(e, 'players')) this.open(false);
    }, true);
    addEventListener('blur', () => this.open(false));
  }

  /** The region's word on zone d.zone's round (d as board() sends it); `zone` is the zone you fight in. */
  set(d, zone, self, time) {
    this.self = self;
    this.time = time;
    if (d.zone !== zone) return;
    this.zone = zone;
    this.ph = d.ph;
    this.paused = !!d.paused;
    this.frozen = (Number(d.left) || 0) / 1000;
    this.calledAt = d.called > 0 ? time + d.called / 1000 : 0;
    this.full = !!d.full;
    this.ends = time + this.frozen;
    this.rows = (Array.isArray(d.board) ? d.board : []).filter((r) => Array.isArray(r) && typeof r[0] === 'string').map(([id, name, kos, downs, place]) => ({ id, name: String(name).slice(0, 24), kos: kos | 0, downs: downs | 0, place: place | 0 }));
    this.drawStrip();
    if (!this.el.board.hidden) this.drawBoard();
  }

  /** The placed fighters in order: [{ id, name, kos }]. */
  get top() {
    return this.rows.filter((r) => r.place > 0).sort((a, b) => a.place - b.place);
  }

  clear() {
    this.zone = -1;
    this.ph = '';
    this.rows = [];
    this.calledAt = 0;
    this.el.strip.hidden = this.el.count.hidden = this.el.call.hidden = true;
    this.open(false);
  }

  /** Whether the zone was called to Global and its cooldown is still on. */
  get called() {
    return this.time < this.calledAt;
  }

  /** You just called the zone: Announced until the zone's cooldown is over. */
  announced() {
    this.calledAt = this.time + CALL.zoneMs / 1000;
    this.drawCall();
  }

  drawCall() {
    const { call } = this.el;
    const show = this.zone >= 0 && (this.ph === 'open' || this.ph === 'count') && !this.full;
    call.classList.toggle('count', this.ph === 'count');
    call.hidden = !show;
    if (!show) return;
    const text = this.called ? 'Announced' : 'Announce in Global';
    if (call.textContent !== text) call.textContent = text;
    call.disabled = this.called;
  }

  get left() {
    return this.paused ? this.frozen : Math.max(0, this.ends - this.time);
  }

  name(r) {
    return r.id === this.self ? 'You' : r.name;
  }

  drawStrip() {
    const { strip, count, me, lead, wait } = this.el;
    const live = this.ph === 'live' || this.ph === 'done';
    count.hidden = this.ph !== 'count';
    strip.hidden = this.zone < 0 || this.ph === 'count' || !this.ph;
    strip.classList.toggle('solo', this.ph === 'open');
    strip.classList.toggle('paused', !!this.paused);
    wait.textContent = this.ph === 'open' ? 'Waiting for a 2nd fighter' : '';
    this.drawCall();
    if (!live) return;
    const mine = this.rows.find((r) => r.id === this.self);
    const placed = this.top;
    const other = placed[0] && placed[0].id !== this.self ? placed[0] : placed[1];
    me.querySelector('small').textContent = mine?.place ? ord(mine.place) : '';
    me.querySelector('b').textContent = mine ? mine.kos : '';
    lead.hidden = !other;
    if (other) {
      lead.querySelector('small').textContent = other.name;
      lead.querySelector('b').textContent = other.kos;
    }
  }

  /** Opens or closes the board. */
  open(on) {
    on = !!on && this.zone >= 0 && !!this.ph;
    if (on === !this.el.board.hidden) return;
    this.el.board.hidden = !on;
    if (on) this.drawBoard();
  }

  drawBoard() {
    const z = ZONES[this.zone];
    const head = '<header><b>' + esc(z?.name || '') + '</b><span class="t">' + this.clockText() + '</span><small>First to ' + ROUND.first + '</small></header>';
    const rows = this.rows.map((r, i) => '<li class="' + (r.id === this.self ? 'you' : '') + (r.place ? '' : ' gone') + '"><i>' + (r.place || '') + '</i><span>' + esc(this.name(r)) + '</span><b>' + r.kos + '</b><em>' + r.downs + '</em></li>');
    this.el.board.innerHTML = head + '<ol><li class="h"><i>#</i><span>Fighter</span><b>KOs</b><em>Downs</em></li>' + rows.join('') + '</ol>';
    this.boardT = this.el.board.querySelector('.t');
  }

  clockText() {
    return this.ph === 'live' ? clock(this.left * 1000) : this.ph === 'done' ? 'Final' : this.ph === 'count' ? clock(this.left * 1000) : '';
  }

  update(time) {
    this.time = time;
    if (this.zone < 0) return;
    if (this.ph === 'count') {
      const n = String(Math.max(1, Math.ceil(this.left)));
      if (this.el.num.textContent !== n) {
        this.el.num.textContent = n;
        this.el.num.classList.remove('tick');
        void this.el.num.offsetWidth;
        this.el.num.classList.add('tick');
      }
    }
    if (this.calledAt && !this.called) {
      this.calledAt = 0;
      this.drawCall();
    }
    const text = this.ph === 'live' ? clock(this.left * 1000) : this.ph === 'done' ? 'Final' : '';
    if (this.el.clock.textContent !== text) this.el.clock.textContent = text;
    if (this.boardT && !this.el.board.hidden && this.boardT.textContent !== this.clockText()) this.boardT.textContent = this.clockText();
  }
}
