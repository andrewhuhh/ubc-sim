// The first-load shell, the page's entry module. It asks a new player for a name with nothing but the DOM (no WebGL
// context, no world, no shaders), then loads the game (main.js) behind the loader in index.html. The game's buttons,
// phone and HUD stay inert until the world is warm and frames run steady (settle). Imports stay light: whatever this
// module pulls in loads before the name step can take a key.
import { store } from '../core/store.js';
import { placeholderName } from '../net/protocol.js';
import { connect, rename, account } from '../net/account.js';
import { TOUCH } from '../core/quality.js';
import { steady } from '../core/settle.js';
import { nameError } from './phone/namefield.js';

const root = document.documentElement;
const form = document.getElementById('shell');
const input = form.querySelector('input'), go = form.querySelector('button'), hint = form.querySelector('.bd-hint');
const GATED = ['#phone', '#hud', '#intro-vol', '#touch'];
const session = connect();
let picked = null, locked = true;

/** The name the shell settled on (typed, or the account's), or null when the saved look already had one. */
export const shellName = () => picked;

/** Keeps an element inert while the page is still loading; main.js calls it for controls it builds. */
export function gate(el) {
  if (el && locked) el.inert = true;
}

/** Resolves once `work` is done and frames run steady, then lets the player interact. Resolves to the detector's result. */
export async function settle(work) {
  await work;
  const r = await steady();
  locked = false;
  for (const el of document.querySelectorAll(GATED.join(','))) el.inert = false;
  document.body.classList.remove('booting');
  return r;
}

/**
 * Starts the backdrop's video loop (tools/bake-backdrop.mjs) once its poster has painted, and fades it in over the
 * poster when it plays. Reduced motion and Save-Data keep the poster.
 */
function backdropLoop() {
  const el = document.getElementById('backdrop'), img = el?.querySelector('.bd-pan img');
  if (!img || !el.dataset.loop || matchMedia('(prefers-reduced-motion: reduce)').matches || navigator.connection?.saveData) return;
  const start = () => requestAnimationFrame(() => {
    const v = document.createElement('video');
    v.muted = v.loop = v.playsInline = v.autoplay = true;
    v.preload = 'metadata';
    v.setAttribute('aria-hidden', 'true');
    v.innerHTML = '<source src="' + el.dataset.loop + '.webm" type="video/webm; codecs=av01.0.08M.08"><source src="' + el.dataset.loop + '.mp4" type="video/mp4">';
    v.addEventListener('playing', () => v.classList.add('in'), { once: true });
    img.after(v);
    v.play().catch(() => v.remove());
  });
  if (img.complete) start();
  else img.addEventListener('load', start, { once: true });
}
backdropLoop();

const say = (text) => {
  hint.textContent = text;
  form.classList.toggle('bad', !!text);
};

function nameStep() {
  if (!placeholderName(store.get('look', null)?.name)) return Promise.resolve(null);
  root.dataset.boot = 'name';
  if (!TOUCH) input.focus({ preventScroll: true });
  return new Promise((done) => {
    let busy = false;
    session.then(() => {
      if (!busy && !input.value.trim() && !placeholderName(account.name)) done(account.name);
    });
    input.addEventListener('input', () => say(''));
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (busy) return;
      const v = input.value.trim();
      if (!v || placeholderName(v)) {
        say(v ? nameError({ error: 'name_blocked' }) : 'Type a name to continue');
        return input.focus();
      }
      busy = go.disabled = true;
      await session;
      const r = await rename(v, !account.name);
      busy = go.disabled = false;
      if (r.ok) return done(r.name);
      say(nameError(r));
      input.focus();
    });
  });
}

for (const el of document.querySelectorAll(GATED.join(','))) el.inert = true;
nameStep().then((name) => {
  picked = name;
  input.disabled = go.disabled = true;
  input.blur();
  root.dataset.boot = 'load';
  return new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));
}).then(() => import('../main.js')).catch((err) => {
  console.error(err);
  window.bootRetry?.();
});
