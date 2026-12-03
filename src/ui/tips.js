import { bindings as K } from '../core/bindings.js';
import { TOUCH } from '../core/quality.js';
import { store } from '../core/store.js';
import { autoclose } from './ui.js';
import { icon } from './kit/icons.js';

const READ_MS = 8000;

const nudges = {
  cast: () => 'Hold ' + (TOUCH ? 'the rod button' : 'the left mouse button') + ' to charge. Release at full power for a perfect cast.',
  planting: () => 'Aim at a drawer to take a seed. Hold a packet from your backpack, then ' + (TOUCH ? 'tap Plant seeds' : 'press ' + K.hint('plant')) + ' on open ground at UBC Farm.',
  wallrun: () => 'Look where you want to run. ' + (TOUCH ? 'Jump' : K.hint('jump')) + ' kicks off with a boost.',
  parcels: () => 'Select a parcel to see what it can hold. Open it, then ' + (TOUCH ? 'tap or swipe' : 'click') + ' the parcel.',
  surf: () => 'Perfect casts fly furthest. The tide drags the sinker, so tap to keep the line tight or it snags. Best on sand.',
  jig: () => 'Tap to hop the jig. Fish bite as it drops. Left too long it sinks and snags. Striking a nibble breaks your streak.',
  redline: () => 'Hold through runs to keep tension in the red band. Snagged? Hold in the red to rip the braid free.',
  predator: () => 'Salt water only, and it casts half again as far. The live bait swims the float around. Legendaries take hooked fish far more often.',
  glass: () => 'Tap in a steady beat to fill the hot hand. A full hand adds one more to your streak. A jerky beat can snag.',
  snag: () => 'Snagged! ' + (TOUCH ? 'Drag the view side to side to pull free, or put the rod away to cut the line.' : 'Sweep the view side to side to pull free, or press ' + K.hint('rod') + ' to cut the line.'),
  fabled: () => 'A Fabled has five stages. Keep it in the bar and sweep the rod against its pull with ' + (TOUCH ? 'the stick' : K.hint('left') + ' ' + K.hint('right')) + '. Pointing with it stalls the reel and strains the line.',
  research: () => 'Researchers pay the most for photos of Epic and Legendary fish. Each one stays for a while, then moves on.',
  gear: () => 'Worn clothing adds its stats. Two pieces of one set from Uncommon add a bonus, four from Rare add a perk. An outfit works only when worn alone.',
  carmeet: () => 'Take a club coupe and press ' + (TOUCH ? 'Ready' : K.hint('ready')) + ' when set. The race starts once everyone is ready, or when the clock runs out. Marshals with orange flags mark the checkpoints.',
  liars: () => 'Bid how many dice of one face are under all cups. Ones are wild. Raise the bid or call Liar.',
};

export class Tips {
  constructor(openGuide) {
    this.openGuide = openGuide;
    this.active = null;
  }

  show(id, host = document.getElementById('hud')) {
    this.seen ??= store.get('tips', {});
    if (this.active || this.seen[id] || !Object.hasOwn(nudges, id) || document.hidden || document.body.classList.contains('ui-off') || !host?.isConnected || host.closest('[hidden]')) return;
    const el = document.createElement('aside');
    el.className = 'ui-guide';
    el.innerHTML = '<p role="status">' + nudges[id]() + '</p><button type="button" class="guide-link"><span>Tips guidebook</span>'
      + (!TOUCH && K.bound('tips').length ? ' ' + K.hint('tips') : '') + '</button><button type="button" class="ui-x" aria-label="Dismiss tip">' + icon('x') + '</button>';
    el.addEventListener('click', (event) => {
      event.stopPropagation();
      if (event.target.closest('.guide-link')) this.openGuide(id);
      this.hide(id);
    });
    autoclose(el, READ_MS);
    host.append(el);
    this.el = el;
    this.active = id;
    this.timer = setTimeout(() => this.hide(id), READ_MS);
    this.seen[id] = 1;
    store.set('tips', this.seen);
  }

  hide(id = this.active) {
    if (!this.active || this.active !== id) return;
    clearTimeout(this.timer);
    this.el.remove();
    this.el = null;
    this.active = null;
  }

  reset() {
    this.hide();
    this.seen = {};
    store.set('tips', this.seen);
  }
}
