import { bindings as K } from '../core/bindings.js';
import { store } from '../core/store.js';
import { TOUCH } from '../core/quality.js';
import { dismissable } from './ui.js';

const GAP = 12, CLEAR = 16, EDGE = 8, CAP = 10;

const TIPS = {
  phone: () => 'Map, friends, your look and settings live here. Esc puts the phone away.',
  notebook: () => 'Catches, finds and activities fill these pages. <kbd>←</kbd> <kbd>→</kbd> turn them, number keys jump to a section.',
  inventory: () => 'Pick an item for its value and actions. Sell when you\'re at a shopkeeper; ' + K.hint('hold') + ' holds your last item.',
  shop: () => 'Look at a parcel and press ' + K.hint('interact') + ' to buy it. Look at the tray to sell, or sell from your inventory (' + K.hint('book') + ').',
  near: () => 'Friends show up in green anywhere you are. Track one in Friends for an arrow to them.',
  swim: () => 'Hold ' + K.hint('sprint') + ' for a sprint stroke; it uses stamina. Swim into an edge to climb out.',
  tumble: () => 'Hold ' + K.hint('crouch') + ' in the air to tuck and spin faster. ' + K.hint('forward') + K.hint('left') + K.hint('back') + K.hint('right') + ' steer the spin.',
  quickCursor: () => 'Hold ' + K.hint('quickCursor') + ' for a cursor, or tap it to keep one. Click the world to look around again.',
  cast: () => 'Hold to charge, let go to cast. Let go at full power for a perfect cast: rarer fish bite sooner. Hold again to reel the line in.',
  boatFish: () => 'The motor stays off while you fish. ' + K.hint('forward') + ' puts the rod away and moves off.',
  reel: () => 'Hold to reel in. Let go when the fish runs, or the line snaps.',
  ambush: () => 'A legendary took your catch. Land it to keep it; lose it and both are gone.',
  grade: () => 'Clean catches earn a grade and a better price. Great or better in a row lights the dots and brings rarer fish.',
  busStops: () => 'Stops you walk past join this board. Pick one to ride there.',
  busWait: () => 'Your bus is on its way. Walk off or press Esc to stop waiting.',
  casino: () => 'Bet from the rail or by clicking the felt. ' + K.hint('interact') + ' or Esc leaves the table.',
  liars: () => 'Bid how many of one face are under all the cups, yours included. Ones count as any face. Raise the count or the face, or call ' + (TOUCH ? 'Liar' : K.hint('tableLiar')) + ' on the last bid: whoever was wrong loses a die.',
  race: () => 'Win pays if your horse is first, place if it is top two, show if top three. The odds you bet at are the odds you get.',
  paintball: ({ aim, last }) => 'Click fires, ' + aim + ' aims, ' + K.hint('weapon1') + '–' + K.hint(last) + ' or the wheel switch weapons, ' + K.hint('reload') + ' reloads. ' + K.hint('paintball') + ' leaves.',
  paintballTouch: () => 'Hold fire and drag to aim. Tap the scope to zoom; the arrows switch markers.',
  planting: () => 'Take seeds here, then press ' + K.hint('plant') + ' on open ground at the farm. ' + K.hint('interact') + ' tends a plant when it is ready.',
  archery: () => 'Hold click to draw, let go to loose. A full draw flies flat, a short one drops. ' + K.hint('aim') + ' aims.',
  gunclub: () => 'Step into the red box and press ' + K.hint('interact') + ' to make ready. Shoot on the beep; ' + K.hint('reload') + ' reloads.',
  cairn: ({ reach }) => 'Coat every face red before Security arrives. Get within ' + reach + ' m and hold fire.',
  hackathon: () => 'Run to the station each failing job names and press ' + K.hint('interact') + ' before it sets prod on fire.',
  bluechip: ({ menu }) => 'Serve each customer: ' + menu + '. Faster service, bigger tips.',
  stall: () => 'Too deep to drive. ' + K.hint('interact') + ' gets you out to swim.',
  boat: () => 'Boats drift, so ease off early. In the shallows you run aground; back off with ' + K.hint('back') + '.',
  scooter: ({ fee }) => 'Each unlock costs ' + fee + '. Get off next to any Lyme rack to dock it.',
  race: () => 'Others can join until the timer runs out. ' + K.hint('ready') + ' readies you; once everyone is ready it drops to 10 s. Leave the start to quit.',
  study: () => 'Everything else stays locked until the timer ends. See it through for a box.',
  sewing: () => 'Open it in your sewing kit' + (TOUCH ? '.' : ', ' + K.hint('sew') + '.'),
  copies: () => 'Copies stack in your kit. Any shopkeeper buys spares.',
  stage: () => 'Drag to turn. Try a pose or a light.',
  coinflip: () => 'Pick a wager and challenge. If they accept, the winner takes both stakes.',
  coinflipAsk: () => 'Accept and both stakes go in. The winner takes both.',
  drone: () => (TOUCH ? 'Left thumb flies the camera, the arrows lift and drop it.' : K.hint('forward') + K.hint('left') + K.hint('back') + K.hint('right') + ' fly the camera, ' + K.hint('jump') + ' ' + K.hint('crouch') + ' lift and drop it, ' + K.hint('sprint') + ' speeds up.') + ' It stays within 32 m of you.',
  flashlight: () => K.hint('flashlight') + ' for your flashlight.',
  dance: ({ keys }) => 'Hit ' + keys + ' as each step reaches the line. ' + K.hint('interact') + ' stops.',
};

export class Tips {
  constructor() {
    this.seen = store.get('tips', {});
    this.queue = [];
    this.cur = null;
    this.raf = 0;
    this.el = document.createElement('div');
    this.el.id = 'guide';
    this.el.className = 'ui-guide';
    this.el.hidden = true;
    this.el.setAttribute('role', 'status');
    this.text = document.createElement('p');
    this.el.append(this.text);
    document.body.append(dismissable(this.el, () => this.done(), true, true));
  }

  show(id, { anchor = null, vars = {} } = {}) {
    if (this.seen[id] || this.cur?.id === id || this.queue.some((t) => t.id === id)) return;
    this.queue.push({ id, anchor, html: TIPS[id](vars) });
    if (!this.cur) this.next();
  }

  next() {
    this.cur = this.queue.shift() || null;
    if (!this.cur) return;
    this.text.innerHTML = this.cur.html;
    this.el.hidden = false;
    if (!this.raf) this.place();
  }

  done() {
    if (!this.cur) return;
    this.seen[this.cur.id] = 1;
    store.set('tips', this.seen);
    this.el.hidden = true;
    this.next();
  }

  reset() {
    this.seen = {};
    store.set('tips', this.seen);
  }

  place() {
    this.raf = 0;
    if (!this.cur) return;
    const a = this.cur.anchor, r = a?.isConnected && a.getClientRects().length ? a.getBoundingClientRect() : null;
    if (a && !r && this.cur.placed) {
      this.el.hidden = true;
      return this.next();
    }
    if (r) this.cur.placed = true;
    const w = this.el.offsetWidth, h = this.el.offsetHeight, W = innerWidth, H = innerHeight;
    let x = (W - w) / 2, y = H - h - 120;
    if (r) {
      x = r.left + r.width / 2 - w / 2;
      y = r.top - h - GAP;
      if (y < EDGE && r.left - w - GAP > EDGE) {
        x = r.left - w - GAP;
        y = r.top + r.height / 2 - h / 2;
      } else if (y < EDGE) y = r.bottom + GAP;
    }
    const clamp = ([cx, cy]) => [Math.min(Math.max(EDGE, cx), W - w - EDGE), Math.min(Math.max(EDGE, cy), H - h - EDGE)];
    const avoid = [...document.querySelectorAll('[data-tip-clear]')].filter((e) => e !== a && e.checkVisibility({ visibilityProperty: true })).map((e) => e.getBoundingClientRect()).filter((b) => b.width && b.height);
    const hits = ([cx, cy]) => avoid.some((b) => cx < b.right + CLEAR && cx + w + CAP > b.left - CLEAR && cy - CAP < b.bottom + CLEAR && cy + h > b.top - CLEAR);
    let at = clamp([x, y]);
    if (hits(at)) {
      const ys = [...avoid.flatMap((b) => [b.top - h - CLEAR, b.bottom + CLEAR + CAP]), EDGE + CAP, H - h - EDGE], xs = [x, EDGE, W - w - EDGE - CAP];
      const dist = ([cx, cy]) => Math.hypot(cx - at[0], cy - at[1]);
      at = xs.flatMap((cx) => ys.map((cy) => clamp([cx, cy]))).filter((c) => !hits(c)).sort((p, q) => dist(p) - dist(q))[0] || at;
    }
    this.el.style.left = Math.round(at[0]) + 'px';
    this.el.style.top = Math.round(at[1]) + 'px';
    this.raf = requestAnimationFrame(() => this.place());
  }
}
