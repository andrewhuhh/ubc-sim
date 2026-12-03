import { bindings as K } from '../core/bindings.js';
import { TOUCH } from '../core/quality.js';
import { store } from '../core/store.js';
import { autoclose } from './ui.js';

const READ_MS = 8000;

const nudges = {
  cast: () => 'Hold ' + (TOUCH ? 'the rod button' : 'the left mouse button') + ' to charge. Release at full power for a perfect cast.',
  planting: () => 'Aim at a drawer to take a seed. Hold a packet from your backpack, then ' + (TOUCH ? 'tap Plant seeds' : 'press ' + K.hint('plant')) + ' on open ground at UBC Farm.',
  wallrun: () => 'Look where you want to run. ' + (TOUCH ? 'Jump' : K.hint('jump')) + ' kicks off with a boost.',
  parcels: () => 'Select a parcel to see what it can hold. Open it, then ' + (TOUCH ? 'tap or swipe' : 'click') + ' the parcel.',
  surf: () => 'The power bar runs faster and a perfect cast needs a fuller bar. Perfect casts fly past the breakers, skip junk and land heavier fish.',
  jig: () => 'Bites come sooner, but the hook window is half as long. A fast hook starts the fight ahead. Striking a nibble breaks your streak.',
  redline: () => 'Hold through runs to push tension into the red band. There the bar fills faster and the fish tires. At 100% the line snaps.',
  predator: () => 'Salt water only, and it casts half again as far. Legendaries take hooked fish far more often wherever one can bite. Win the second fight to keep it.',
  fabled: () => 'A Fabled has five stages. Keep it in the bar and sweep the rod against its pull with ' + (TOUCH ? 'the stick' : K.hint('left') + ' ' + K.hint('right')) + '. Pointing with it stalls the reel and strains the line.',
  glass: () => 'Great or better catches in a row build a long streak that raises rare and shiny odds. A missed hook or a lesser catch resets it.',
  research: () => 'Researchers pay the most for photos of Epic and Legendary fish. Each one stays for a while, then moves on.',
  gear: () => 'Worn clothing adds its stats. Two pieces of one set from Uncommon add a bonus, four from Rare add a perk. An outfit works only when worn alone.',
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
      + (!TOUCH && K.bound('tips').length ? ' ' + K.hint('tips') : '') + '</button><button type="button" class="ui-x" aria-label="Dismiss tip">×</button>';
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
