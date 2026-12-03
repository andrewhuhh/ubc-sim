import { icon } from './kit/icons.js';

/** Mute and master volume on the loading screen and onboarding: the same settings as the Audio section of Settings. */
export class IntroVolume {
  constructor({ get, set }) {
    this.get = get;
    const el = (this.el = document.createElement('div'));
    el.id = 'intro-vol';
    el.className = 'ui-chip';
    el.innerHTML = '<button type="button" class="ui-btn icon sm ghost"></button><input type="range" class="ui-slider" min="0" max="100" step="1" aria-label="Volume">';
    this.btn = el.querySelector('button');
    this.slider = el.querySelector('input');
    this.btn.addEventListener('click', () => set('sound', !get().sound));
    this.slider.addEventListener('input', () => {
      set('volume', Number(this.slider.value));
      if (!get().sound) set('sound', true);
    });
    document.body.append(el);
    this.sync();
  }

  sync() {
    const s = this.get(), on = s.sound && s.volume > 0, label = on ? 'Mute' : 'Unmute';
    this.btn.innerHTML = icon(on ? 'volume-2' : 'volume-x');
    this.btn.title = label;
    this.btn.setAttribute('aria-label', label);
    this.slider.value = s.volume;
  }
}
