// The Closet app's controls beside your own avatar, off the phone: poses (sent with the movement state, as the phone
// camera's are), the client-only ring light (render/ringlight.js) and the client-only backdrop behind the avatar
// (render/backdrop.js, in the Photobooth's colours). It also measures the part of the screen the
// phone leaves free, which the camera's portrait view (player/camera.js, 'char') centres the avatar in.
import { POSES } from '../../player/posedata.js';
import { RING } from '../../render/ringlight.js';
import { BACKDROPS } from '../../player/boothdata.js';
import { icon } from '../kit/icons.js';
import { strip } from '../kit/strip.js';

const LIGHT_ICON = { off: 'lightbulb-off', ring: 'circle', warm: 'lightbulb', cool: 'lightbulb' };
const LIGHT_NAME = { off: 'Light off', ring: 'Ring light', warm: 'Warm light', cool: 'Cool light' };
/** The share of the screen height the HUD row takes above the avatar when the phone is docked at the bottom. */
const TOP = 0.1;

export class LookControls {
  constructor({ device, light, drop }) {
    this.device = device;
    this.light = light;
    this.drop = drop;
    this.lit = 'off';
    this.dropId = '';
    this.pose = 'idle';
    this.on = false;
    /** The free area's centre in normalised device coordinates and its share of the screen height. */
    this.frame = { x: 0, y: 0, h: 1 };
    const root = (this.root = document.createElement('div'));
    root.id = 'look-ctl';
    root.hidden = true;
    root.innerHTML = '<button type="button" class="lc-tag" hidden></button><div class="lc-bar"><div class="ui-strip lc-poses">' + Object.entries(POSES).map(([k, n]) => '<button type="button" data-pose="' + k + '">' + n + '</button>').join('') + '</div>'
      + '<div class="lc-lights">' + Object.keys(RING).map((k) => '<button type="button" data-light="' + k + '" title="' + LIGHT_NAME[k] + '" aria-label="' + LIGHT_NAME[k] + '">' + icon(LIGHT_ICON[k]) + '</button>').join('') + '</div>'
      + '<div class="lc-drops" role="group" aria-label="Backdrop" hidden>' + BACKDROPS.map((d) => '<button type="button" data-drop="' + d.id + '" aria-pressed="false" aria-label="' + d.name + '" title="' + d.name + '" style="--c:var(' + d.bg + ')"></button>').join('') + '</div>'
      + '<button type="button" class="lc-swap" aria-label="Backdrops" title="Backdrops"></button></div>';
    document.body.append(root);
    this.tag = root.querySelector('.lc-tag');
    strip(root.querySelector('.lc-poses'));
    root.addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (b?.dataset.pose) this.setPose(b.dataset.pose);
      if (b?.dataset.light) this.setLight(b.dataset.light);
      if (b?.dataset.drop != null) this.setDrop(b.dataset.drop === this.dropId ? '' : b.dataset.drop);
      if (b?.classList.contains('lc-swap')) this.swap(this.root.querySelector('.lc-drops').hidden);
    });
    this.setPose('idle');
    this.setLight('off');
    this.setDrop('');
    this.place = this.place.bind(this);
    addEventListener('resize', this.place);
    device.addEventListener('transitionend', this.place);
  }

  setPose(k) {
    this.pose = k;
    for (const b of this.root.querySelectorAll('[data-pose]')) b.classList.toggle('on', b.dataset.pose === k);
  }

  /**
   * Stands a backdrop (a player/boothdata.js BACKDROPS id) behind the avatar, or none (pressing the one that is up
   * takes it away); the first one turns the ring light on.
   */
  setDrop(id) {
    const d = BACKDROPS.find((b) => b.id === id);
    this.dropId = d ? d.id : '';
    this.drop?.(d ? getComputedStyle(document.documentElement).getPropertyValue(d.bg).trim() : null);
    if (d && this.lit === 'off') this.setLight('ring');
    for (const b of this.root.querySelectorAll('[data-drop]')) {
      b.classList.toggle('on', b.dataset.drop === this.dropId);
      b.setAttribute('aria-pressed', String(b.dataset.drop === this.dropId));
    }
    this.swap(!this.root.querySelector('.lc-drops').hidden);
  }

  /** The lights and the backdrops share one row: the round button beside it swaps which is shown, and shows the other's state. */
  swap(drops) {
    const b = this.root.querySelector('.lc-swap'), d = BACKDROPS.find((x) => x.id === this.dropId);
    this.root.querySelector('.lc-drops').hidden = !drops;
    this.root.querySelector('.lc-lights').hidden = drops;
    b.innerHTML = drops ? icon(LIGHT_ICON[this.lit]) : d ? '<i style="--c:var(' + d.bg + ')"></i>' : icon('image');
    b.title = drops ? 'Lights' : 'Backdrops';
    b.setAttribute('aria-label', b.title);
    this.place?.();
  }

  setLight(k) {
    this.lit = k;
    this.light(k);
    for (const b of this.root.querySelectorAll('[data-light]')) b.classList.toggle('on', b.dataset.light === k);
  }

  show(on) {
    this.on = on;
    this.root.hidden = !on;
    document.body.classList.toggle('look-up', on);
    if (on) this.place();
    else {
      this.setPose('idle');
      this.setLight('off');
      this.setDrop('');
      this.swap(false);
    }
  }

  /**
   * The screen left of a phone on the right, with the controls in a column beside the phone, or above one docked at the
   * bottom, below the HUD row, with the controls in a row along its top edge; the avatar is framed in what's left.
   */
  place() {
    if (!this.on) return;
    const r = this.device.getBoundingClientRect(), W = innerWidth, H = innerHeight, side = r.left > W * 0.3;
    this.root.classList.toggle('side', side);
    this.root.style.width = (side ? r.left : W) + 'px';
    this.root.style.height = (side ? H : Math.max(H * 0.3, r.top)) + 'px';
    const bar = this.root.lastElementChild, cs = getComputedStyle(this.root);
    const R = side ? r.left - bar.offsetWidth - parseFloat(cs.paddingRight) : W;
    const T = side ? 0 : H * TOP, B = side ? H : Math.max(H * 0.3, r.top) - bar.offsetHeight - parseFloat(cs.paddingBottom);
    this.frame.x = R / W - 1;
    this.frame.y = 1 - (T + B) / H;
    this.frame.h = (B - T) / H;
  }
}
