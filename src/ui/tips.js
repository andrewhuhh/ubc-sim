import { bindings as K, keyName } from '../core/bindings.js';
import { TOUCH } from '../core/quality.js';
import { store } from '../core/store.js';
import { autoclose } from './ui.js';
import { enter, exit } from './kit/motion.js';
import { markTerms } from './kit/terms.js';
import { PASSIVE, PREVIEWS } from './tipdata.js';
import { markShown } from './tipshown.js';
import { stats } from '../core/stats.js';
import { economy } from '../net/ledger.js';
import { OUT } from '../world/bounddata.js';
import { items } from '../economy/inventory.js';
import { category, sellable, gradeBonus, MARKET, HOTPOT } from '../economy/prices.js';
import { LISTINGS } from '../net/protocol.js';
import { FIGHT } from '../activities/ballfight/fightdata.js';

const READ_MS = 8000;
const TOAST_MS = 6000;
const CLOCK_SAVE_S = 10;
const PACE_S = 120;
const ART = '<svg class="tip-art" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">';

export const nudges = {
  mastery: () => 'One branch per rod. Reset to switch. Land catches for rod points and level up for account points.',
  cast: () => (TOUCH ? 'Hold the rod button, then let go at full power.' : 'Hold the left mouse button' + (K.bound('cast')[0] ? ' or ' + K.hint('cast') : '') + ' to charge. Release at full power for a perfect cast.') + ' The further out it lands, the rarer and bigger the fish.',
  perfect: () => 'Perfect cast! Rarer fish, less junk, and deep-water fish can bite.',
  nocommons: () => 'With a specialty rod, a perfect cast keeps Common fish off the line.',
  reel: () => (TOUCH ? 'Hold the rod button to keep the fish in the bar. Let go when it runs.' : 'Hold the left mouse button to lift the bar and keep the fish inside it. When it runs, let go.'),
  planting: () => (TOUCH ? 'Take a seed from a drawer, hold the packet, then tap Plant seeds on open ground.' : 'Aim at a drawer to take a seed. Hold a packet from your backpack, then press ' + K.hint('plant') + ' on open ground at UBC Farm.'),
  dive: () => (TOUCH ? 'Hold the down button to dive and jump to rise.' : 'Hold ' + K.hint('crouch') + ' to dive and ' + K.hint('jump') + ' to rise.') + ' Let go to float back up.',
  wallrun: () => 'Look where you want to run. ' + (TOUCH ? 'Jump' : K.hint('jump')) + ' kicks off with a boost.',
  parcels: () => 'Select a parcel to see what it can hold. Open it, then ' + (TOUCH ? 'tap or swipe' : 'click') + ' the parcel.',
  surf: () => 'Perfect casts fly furthest. The tide drags the sinker, so tap to keep the line tight or it snags. Best on sand.',
  jig: () => 'Tap to lift the jig. Fish take it while it falls through the green. Tap again before it sinks into the red.',
  redline: () => 'Hold through runs to keep tension in the red band. Snagged? Hold in the red to rip the braid free.',
  predator: () => 'Salt water only, and it casts half again as far. The live bait swims free on the line. Predators take hooked fish far more often.',
  heavy: () => 'The thick line takes twice the strain and draws Legendaries. Wary fish take longer to bite.',
  twin: () => 'Two hooks: half the fish you land come up in pairs. The fight is harder with two on.',
  deep: () => 'Take a boat out past 250 m and cast. Fish run heavier, and the fights run longer.',
  seasnap: () => 'Out here a big fish can part a light line. Land it fast, or bring a heavier rod.',
  birds: () => 'Birds working the water: fish feed below. Cast into the pile for rarer fish.',
  drop: () => 'Hold to let line run, and let go before the red tick or it tangles. Each hold runs deeper; reach the white mark for a perfect cast.',
  dredge: () => 'No fish bite this. Junk comes up fast, and treasure five times as often as any other rod.',
  grade: () => 'Catches are graded on a fast hook, keeping the fish in the bar and a quick landing. Better grades sell for up to ' + gradeBonus(3).slice(1) + ' more.',
  streak: () => 'Great or better catches in a row build your streak and draw rarer fish. A weaker or lost catch resets it.',
  glass: () => 'Tap in a steady beat while you wait. Fill the hot hand before a bite: the fight starts half won, adds one more to your streak and lands at least a Great. An off-beat tap empties it.',
  newchat: () => 'New here? For a few minutes chat is slower, shorter and link-free. Signing in lifts it.',
  emotes: () => 'Move the mouse to pick an emote, then let go of ' + K.hint('emote') + '. A tap waves.',
  pings: () => (TOUCH ? 'Drag to pick a ping. A tap pings where you look.' : 'Move the mouse to pick a ping, then let go of ' + K.hint('ping') + '. A tap pings where you look.'),
  rodswap: () => 'Hold ' + K.hint('rod') + ' to swap rods. Move the mouse to pick one, then let go to equip it.',
  snag: () => 'Snagged! ' + (TOUCH ? 'Drag the view side to side, or put the rod away to cut the line.' : 'Sweep the view side to side to pull free, or press ' + K.hint('rod') + ' to cut the line.'),
  fabled: () => 'A Fabled fights in five stages, the dots by the bar. Do what the line under each call says.',
  legend: () => 'Something bigger can take a Legendary.',
  research: () => 'Researchers pay the most for photos of Epic and Legendary fish. Each one stays for a while, then moves on.',
  locks: () => 'Locked items never sell. Some trophies lock on their own; the lock at the top sets what else locks as it arrives.',
  gear: () => 'Worn clothing adds its stats. Two pieces of one set from Uncommon add a bonus, four from Rare add a perk. An outfit works only when worn alone.',
  kick: () => (TOUCH ? 'Run into the ball to dribble. Tap the ball button to kick, hold to kick harder.' : 'Run into the ball to dribble. ' + (K.bound('kick').length ? 'Press ' + K.hint('kick') + ' or click' : 'Click') + ' to kick, and hold to kick harder.'),
  shoot: () => (TOUCH ? 'Look at the hoop, hold the ball button and let go on the white mark.' : 'On the court you dribble. Look at the hoop and hold ' + (K.bound('kick').length ? K.hint('kick') + ' or the mouse' : 'the mouse') + ', then let go on the white mark.'),
  carmeet: () => 'Take a club coupe or your own and press ' + (TOUCH ? 'Ready' : K.hint('ready')) + ' when set. The race starts once everyone is ready, or when the clock runs out. Marshals with orange flags mark the checkpoints.',
  parkourline: () => 'Fun mode stays on for the run. Reach each beam of light in order. Press ' + (TOUCH ? 'Ready' : K.hint('ready')) + ' when set.',
  clubrace: () => 'Bring your own bike to a ride, or come on foot to a run, and press ' + (TOUCH ? 'Ready' : K.hint('ready')) + ' when set. Club races are first person in Standard mode. Your view comes back after.',
  decoredit: () => (TOUCH ? 'Turn, nudge and resize it with the buttons under the tray.' : 'Turn with ' + K.hint('decorTurn') + ' ' + K.hint('decorTurnBack') + ', nudge with ' + ['decorUp', 'decorLeft', 'decorDown', 'decorRight'].map((id) => K.hint(id)).join(' ') + ', resize with ' + K.hint('decorSmaller') + ' ' + K.hint('decorBigger') + '.') + ' Pieces stand on shelves and the fridge.',
  prints: () => (TOUCH ? 'Tap' : 'Click') + ' a poster of yours to hang a print of it, or a ticked one to take it down.',
  visithost: () => 'Guests can sit and look around. Ask one to leave from People › Nearby.',
  decorbox: () => (TOUCH ? 'Tap a piece to hold it.' : 'Hold ' + K.hint('quickCursor') + ' and click a piece to hold it.') + ' A new one is paid for when you place it.',
  market: () => 'A listing stays up for ' + Math.round(LISTINGS.ttl / 864e5) + ' days, and you can have ' + LISTINGS.open + ' at once. A sale pays its price less a ' + Math.round(MARKET.fee * 100) + '% fee.',
  deskstudy: () => 'Open Study on your phone to focus at this table.',
  quest: () => 'Talk to the Thunderbird for each step. Steps finish as you play; it tells you what\u2019s next.',
  courierhand: () => 'Find the sender at the pin and ' + (TOUCH ? 'tap Collect order' : 'press ' + K.hint('interact') + ' beside them') + '. Hand the bag to the recipient before the clock runs out.',
  poster: () => 'Aim at a wall, a stump or the ground. ' + (TOUCH ? 'Hold Place' : 'Hold the left mouse button') + ' to pin it there for a week.',
  party: () => 'Pick the Party tab in chat to talk only to your party.',
  chatscopes: () => (TOUCH ? 'Tap a tab to pick who hears you.' : 'Pick who hears you: everyone, your party or players nearby. <kbd class="ui-key xs">Tab</kbd> switches.'),
  chatcmds: () => 'Type / for commands.',
  shift: () => (TOUCH ? 'Tap each item on the ticket before the customer gives up.' : 'Press each item\u2019s key on the ticket, such as ' + K.hint('weapon1') + ', before the customer gives up.'),
  hotpot: () => 'Fill a bowl, then call its price at the scale. Within ' + HOTPOT.guess[0][0] + '\u00a2 and it\u2019s free.',
  rhythm: () => (TOUCH ? 'Tap the matching lane as each arrow reaches the line.' : 'Hit each arrow\u2019s key as it reaches the line. On time builds a combo.'),
  liars: () => 'Bid how many dice of one face are under all cups. Ones are wild. Raise the bid or call Liar.',
  derby: () => 'The heaviest of each species at the end wins its trophy. Land any fish for a badge.',
  fightjoin: () => (TOUCH ? 'Tap Join to fight here.' : 'Press ' + K.hint('fight') + ' to fight here.'),
  recall: () => (TOUCH ? 'Your key takes you home. Tap the house and stand still.' : 'Your key takes you home. Press ' + K.hint('recall') + ' or the house button and stand still.') + ' Your door brings you back.',
  cars: () => (TOUCH ? 'Hold the bike button to pick a vehicle. Tap it to call the last one.' : 'Hold ' + K.hint('bike') + ' to pick a vehicle. Tap it to call the last one.'),
  homedoor: () => 'The glowing door is yours. ' + (TOUCH ? 'Tap Enter your room there.' : 'Press ' + K.hint('interact') + ' there to go in.'),
  helm: () => (TOUCH ? 'Push the stick forward for throttle and back to slow her. Side to side steers.' : 'Hold ' + K.hint('forward') + ' for throttle, ' + K.hint('back') + ' to slow her, ' + K.hint('left') + ' and ' + K.hint('right') + ' to steer.'),
  floatplane: () => (TOUCH ? 'Jump opens the throttle, crouch closes it. The stick pitches and banks.' : K.hint('sprint') + ' opens the throttle, ' + K.hint('crouch') + ' closes it. ' + K.hint('back') + ' lifts the nose, ' + K.hint('left') + ' ' + K.hint('right') + ' bank.'),
  helicopter: () => (TOUCH ? 'Jump climbs, crouch descends. The stick flies forward and turns.' : K.hint('jump') + ' climbs, ' + K.hint('crouch') + ' descends. ' + K.hint('forward') + ' ' + K.hint('back') + ' fly, ' + K.hint('left') + ' ' + K.hint('right') + ' turn.'),
  sonar: () => TOUCH ? 'Follow the Sonar arrow. Max means fish are close.' : 'Sonar shows fish below. Steer toward the arrow.',
  fightzone: () => 'The fight is in colour. Step out and you have ' + FIGHT.outside + ' s to get back.',
  bounds: () => 'Past the campus edge, you have ' + OUT.count + ' seconds to turn back.',
};

export class Tips {
  constructor(openGuide) {
    this.openGuide = openGuide;
    this.active = null;
  }

  /**
   * Shows tip id once, on the one tip surface (#tip-stack). frame is the open device or panel the tip is about (the
   * phone, the backpack, a dock), which place() keeps the tip clear of.
   */
  show(id, frame = null) {
    const host = this.surface();
    this.seen ??= store.get('tips', {});
    if (this.active || this.seen[id] || !Object.hasOwn(nudges, id) || document.hidden || document.body.classList.contains('ui-off') || !host?.isConnected || !host.getClientRects().length || (frame && !frame.getClientRects().length)) return;
    if (this.toast) this.drop(true);
    const el = document.createElement('aside');
    el.className = 'ui-nudge';
    el.innerHTML = '<p role="status">' + nudges[id]() + '</p>' + (TOUCH ? '' : '<button type="button" class="guide-link"><span>Tips guidebook</span>' + (K.bound('tips').length ? ' ' + K.hint('tips') : '') + '</button>');
    markTerms(el.firstElementChild);
    el.addEventListener('click', (event) => {
      event.stopPropagation();
      if (event.target.closest('.guide-link')) this.openGuide(id);
      this.hide(id);
    });
    autoclose(el, READ_MS, () => this.hide(id));
    host.append(el);
    this.el = el;
    this.frame = frame;
    this.active = id;
    this.place();
    if (frame) Promise.all(frame.getAnimations().map((a) => a.finished)).then(() => { if (this.frame === frame) this.place(); }, () => {});
    this.seen[id] = 1;
    store.set('tips', this.seen);
    markShown(id);
  }

  hide(id = this.active) {
    if (!this.active || this.active !== id) return;
    this.el.remove();
    this.el = null;
    this.frame = null;
    this.active = null;
    this.place();
  }

  /**
   * The tip surface, measured into --tip-h (its height in the touch lane, which the HUD toast stacks under) and
   * --tip-under (the corner HUD it stands on, on desktop).
   */
  surface() {
    const s = document.getElementById('tip-stack');
    if (s && !this.sizer && typeof ResizeObserver === 'function') {
      this.sizer = new ResizeObserver(() => this.measure());
      for (const el of [s, document.getElementById('corner')]) if (el) this.sizer.observe(el);
    }
    return s;
  }

  measure() {
    const s = document.getElementById('tip-stack'), corner = document.getElementById('corner');
    if (!s) return;
    const set = (name, el, h) => document.body.style.setProperty(name, h ? Math.ceil(h + (parseFloat(getComputedStyle(el).rowGap) || 0)) + 'px' : '0px');
    set('--tip-h', s, s.dataset.at ? 0 : s.offsetHeight);
    if (corner) set('--tip-under', corner, corner.offsetHeight);
  }

  /**
   * The one placement rule. With no frame the surface sits over the HUD (bottom-right, or the touch lane). With a frame
   * open it goes above or below a frame that leaves a band, else beside one that leaves a side, else into its foot,
   * clear of its header and back.
   */
  place() {
    const s = document.getElementById('tip-stack'), f = this.frame;
    if (!s) return;
    delete s.dataset.at;
    if (f?.isConnected && s.children.length) {
      s.dataset.at = 'foot';
      const r = f.getBoundingClientRect(), W = innerWidth, H = innerHeight, gap = parseFloat(getComputedStyle(s).rowGap) || 16;
      const w = s.offsetWidth + gap * 2, h = s.offsetHeight + gap * 2, up = r.top >= H - r.bottom;
      const band = r.height < H * 2 / 3 && (up ? r.top : H - r.bottom) >= h && (up ? 'above' : 'below');
      const side = !band && Math.max(r.left, W - r.right) >= w && (r.left >= W - r.right ? 'left' : 'right');
      const at = band || side || 'foot';
      const x = at === 'left' ? r.left - gap : at === 'right' ? r.right + gap : Math.min(Math.max(r.left + r.width / 2, w / 2), W - w / 2);
      const y = at === 'below' ? r.bottom + gap : at === 'above' ? H - r.top + gap : H - r.bottom + (at === 'foot' ? gap * 3 : 0);
      s.dataset.at = at;
      s.style.setProperty('--tip-x', Math.round(x) + 'px');
      s.style.setProperty('--tip-y', Math.round(y) + 'px');
      this.placed = W + 'x' + H;
    }
    this.measure();
  }

  /** The dismiss key: puts away the tips showing, if any. */
  dismiss() {
    const any = !!(this.active || this.toast);
    this.hide();
    this.drop();
    return any;
  }

  reset() {
    this.hide();
    this.seen = {};
    store.set('tips', this.seen);
  }

  /**
   * Starts the passive tips (ui/tipdata.js). ctx: playing() while in play, quiet() while a menu or
   * focused view is open (which also puts away the tip showing), hold() while new tips wait (a race), onFoot(), pos() with x and z, settings, now (live facts by name, each a function)
   * and host(), the toast stack element.
   */
  watch(ctx) {
    this.ctx = ctx;
    this.surface();
    this.clock = { played: 0, walked: 0, ...store.get('tipclock', {}), since: 0 };
    this.lastAt = 0;
    this.used = new Set();
    this.queue = [];
    this.toast = null;
    this.unsaved = 0;
    const watched = [...new Set(PASSIVE.flatMap((t) => [t.when.used, t.skip?.used]).filter(Boolean))];
    addEventListener('keydown', (e) => {
      if (!ctx.playing() || e.target?.closest?.('input, textarea, select, [contenteditable="true"]')) return;
      for (const id of watched) if (K.is(e, id)) this.used.add(id);
    }, true);
    addEventListener('pagehide', () => this.saveClock());
  }

  tick(dt) {
    if (this.frame && !this.frame.getClientRects().length) this.hide();
    else if (this.frame && this.placed !== innerWidth + 'x' + innerHeight) this.place();
    const c = this.ctx;
    if (!c) return;
    this.seen ??= store.get('tips', {});
    const quiet = this.active || c.quiet() || document.hidden || document.body.classList.contains('ui-off');
    const live = this.toast?.tip.when.now;
    if (this.toast && (quiet || (live && !c.now?.[live]?.()))) this.drop(true);
    if (!c.playing()) {
      this.last = null;
      return;
    }
    const k = this.clock, p = c.pos();
    k.since += dt;
    k.played += dt;
    if (this.last && c.onFoot()) {
      const d = Math.hypot(p.x - this.last.x, p.z - this.last.z);
      if (d < 30 * dt) k.walked += d;
    }
    this.last = { x: p.x, z: p.z };
    if ((this.unsaved += dt) >= CLOCK_SAVE_S) this.saveClock();
    this.queue = this.queue.filter((t) => !this.seen[t.id] && this.met(t.when));
    for (const t of PASSIVE) {
      if (this.seen[t.id] || this.queue.includes(t)) continue;
      if (this.skipped(t)) this.mark(t.id);
      else if (this.met(t.when)) this.queue.push(t);
    }
    if (!quiet && !c.hold?.() && !this.toast && !this.crowded() && this.queue.length) this.pop(this.queue.shift());
  }

  /** On touch a passive tip waits while the centre lane already holds a nudge, a toast or a banner, so one message shows at a time. */
  crowded() {
    if (!TOUCH) return false;
    return !!this.active || ['toast', 'update', 'gfx-nudge'].some((id) => document.getElementById(id)?.hidden === false);
  }

  met(w) {
    const k = this.clock;
    return k.since >= (w.since ?? 0) && k.played >= (w.played ?? 0) && k.walked >= (w.walked ?? 0) && (!w.used || this.used.has(w.used))
      && (!w.paced || k.since - this.lastAt >= PACE_S) && (!w.now || !!this.ctx.now?.[w.now]?.())
      && (!w.holding || items().some((it) => sellable(it) && category(it) === w.holding));
  }

  skipped(t) {
    const s = t.skip;
    return !!s && ((!!s.used && this.used.has(s.used)) || (!!s.setting && !!this.ctx.settings[s.setting]) || (!!s.stat && stats()[s.stat] > 0)
      || (!!s.econ && s.econ.split('.').reduce((o, k) => o?.[k], economy()) > 0) || (!!s.now && !!this.ctx.now?.[s.now]?.()));
  }

  mark(id) {
    this.seen[id] = 1;
    store.set('tips', this.seen);
  }

  saveClock() {
    if (!this.clock) return;
    this.unsaved = 0;
    store.set('tipclock', { played: Math.round(this.clock.played), walked: Math.round(this.clock.walked) });
  }

  pop(t) {
    const host = this.ctx.host();
    const codes = TOUCH || !t.key ? [] : K.bound(t.key);
    const caps = codes.map((code, i) => '<kbd' + (i ? '' : ' data-act="' + t.key + '"') + '>' + keyName(code) + '</kbd>').join(' or ');
    const text = !this.skipped(t) && host?.isConnected && t.text(caps || null, TOUCH);
    if (!text) return this.mark(t.id);
    const art = PREVIEWS[t.preview];
    const el = document.createElement('aside');
    el.className = 'ui-nudge tip-toast';
    el.setAttribute('role', 'status');
    el.innerHTML = (art ? ART + art.frames[0] + '</svg>' : '') + '<p>' + text + '</p>';
    markTerms(el.querySelector('p'));
    el.addEventListener('click', (event) => {
      event.stopPropagation();
      this.drop();
      if (t.topic) this.openGuide(t.topic);
    });
    autoclose(el, TOAST_MS, () => { if (this.toast?.el === el) this.drop(); });
    host.append(el);
    enter(el, 'slide');
    let frame = 0;
    this.toast = {
      el, tip: t, at: performance.now(), lastAt: this.lastAt,
      anim: art?.frames.length > 1 ? setInterval(() => { el.querySelector('.tip-art').innerHTML = art.frames[++frame % art.frames.length]; }, art.ms) : 0,
    };
    this.lastAt = this.clock.since;
    this.mark(t.id);
  }

  drop(interrupted = false) {
    const s = this.toast;
    if (!s) return;
    clearInterval(s.anim);
    this.toast = null;
    if (interrupted && performance.now() - s.at < TOAST_MS / 2) {
      delete this.seen[s.tip.id];
      store.set('tips', this.seen);
      this.lastAt = s.lastAt;
      this.queue.unshift(s.tip);
    }
    if (interrupted) s.el.remove();
    else exit(s.el, 'slide', () => s.el.remove());
  }
}
