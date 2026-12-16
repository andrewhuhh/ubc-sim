// The first-load shell, the page's entry module. It asks a new player for a name with nothing but the DOM (no WebGL
// context, no world, no shaders), then loads the game (main.js) behind the loader in index.html. The game's buttons,
// phone and HUD stay inert until the world is warm and frames run steady (settle). Imports stay light: whatever this
// module pulls in loads before the name step can take a key. Before the name step an in-app browser gets its way out
// (ui/loadgate.js), and a previous load killed mid-boot (core/bootcrumb.js) is reported, and on touch the retry boots
// on the memory floor (store key 'lean') under a low-memory note. Leaving early and failing to load are reported to
// the funnel (net/loadfail.js).
import './kit/press.js';
import { store } from '../core/store.js';
import { placeholderName } from '../net/protocol.js';
import { connect, rename, account, onSessionLost, requestLink } from '../net/account.js';
import { loadEvents } from '../net/events.js';
import { loadNewsletter } from '../net/newsletter.js';
import { TOUCH, PINNED, graphicsSave, setProbedTier, LEAN as ON_FLOOR } from '../core/quality.js';
import { probeGpu } from '../core/gpuprobe.js';
import { steady } from '../core/settle.js';
import { nameError } from './phone/namefield.js';
import { crumbStart, crumbStep, crumbDone, crumbAt, crumbWhere, crumbLost, lastCrash, crumbUndo } from '../core/bootcrumb.js';
import { appOf, devOf, handoffToken, handoffUrl } from '../net/arrival.js';
import { reportQuit, reportFail, errorLine } from '../net/loadfail.js';
import { inAppGate, lowMemory, signInGate, nameSignIn } from './loadgate.js';
import { allowLeave } from '../core/keyguard.js';
import { stageEnd } from '../core/bootclock.js';
import { startLoader, stopLoader, firstEstimate, deviceNow } from './loader.js';
import { trackBoot, bootNamed, bootSkip, progress } from '../net/bootbeacon.js';
import { replacedRelease, pageSha } from '../core/version.js';

const root = document.documentElement;
const form = document.getElementById('shell');
const input = form.querySelector('input'), go = form.querySelector('button'), hint = form.querySelector('.bd-hint');
const GATED = ['#phone', '#hud', '#intro-vol', '#touch'];
let inApp = null;
onSessionLost(async () => {
  await inApp;
  return signInGate(requestLink);
});
/**
 * A page of a replaced release (a restored tab, read from the browser's cache) loads the live page instead, before the
 * name step or any of the game: once a tab, and only when version.json answers in time (core/version.js).
 */
const fresh = replacedRelease().then((old) => {
  if (!old) return;
  crumbUndo();
  bootSkip();
  location.reload();
  return new Promise(() => {});
});
const session = connect();
loadEvents();
loadNewsletter();
/** Whether the boot has a memory floor (store key 'lean') to retry on; without one a crash waits for Keep trying. */
const LEAN = true;
const IOS = /\b(iPhone|iPad|iPod)\b/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
let picked = null, locked = true, noGL = false;
crumbStart(ON_FLOOR, pageSha());
stageEnd('shell');
startLoader();
trackBoot({ estimate: firstEstimate, deviceNow });

/** The name the shell settled on (typed, or the account's), or null when the saved look already had one. */
export const shellName = () => picked;

/** Keeps an element inert while the page is still loading; main.js calls it for controls it builds. */
export function gate(el) {
  if (el && locked) el.inert = true;
}

/** Lets the player use an element before the page has settled (the onboarding phone while the warm-up runs). */
export function ungate(el) {
  if (el) el.inert = false;
}

/** Resolves once `work` is done and frames run steady, then lets the player interact. Resolves to the detector's result. */
export async function settle(work) {
  await work;
  const r = await steady();
  locked = false;
  crumbDone();
  for (const el of document.querySelectorAll(GATED.join(','))) el.inert = false;
  document.body.classList.remove('booting');
  return r;
}

const say = (text) => {
  hint.textContent = text;
  form.classList.toggle('bad', !!text);
};

/** The page's state while the shell holds it, sent as the quit point if the player leaves there. */
const leaving = () => {
  const at = root.dataset.boot;
  if ((at === 'inapp' || at === 'name') && account.created) reportQuit(at);
};
addEventListener('pagehide', leaving);
document.addEventListener('visibilitychange', () => document.hidden && leaving());
/** What a failure row keeps beside its detail (load_fails): the release, whether it was loading or in play, the device class and in-app browser. */
const failFacts = (phase, sha = pageSha()) => ({ sha, phase, dev: devOf(matchMedia('(pointer: coarse)').matches && navigator.maxTouchPoints > 0, screen.width, screen.height), app: appOf(navigator.userAgent) });
/** The screen as a failure's detail carries it (CSS pixels and pixel ratio), which is all an iPhone says about its model. */
const screenTag = () => ' ' + screen.width + 'x' + screen.height + '@' + (Math.round(devicePixelRatio * 10) / 10 || 1);
/**
 * A context lost while loading leaves a page that can't finish: its bakes and uploads so far are gone. Reload it as a
 * killed load (crashStep: the memory floor on touch, Keep trying after that), at most GL_RETRIES times a tab.
 */
const GL_RETRIES = 2;
document.getElementById('scene').addEventListener('webglcontextlost', () => {
  progress?.fail('gl-lost', document.hidden);
  if (!locked) return reportFail('gl-lost', 'play' + screenTag(), failFacts('play'));
  reportFail('gl-lost', crumbWhere() + screenTag(), failFacts('load'));
  let n = 0;
  try {
    n = Number(sessionStorage.getItem('ubcsim.glLost')) || 0;
    sessionStorage.setItem('ubcsim.glLost', String(n + 1));
  } catch {}
  if (n >= GL_RETRIES) return;
  crumbLost();
  setTimeout(() => location.reload(), 600);
});

/** In an in-app browser, the way out first; Play here holds for the rest of this tab. */
function appStep() {
  let here = false;
  try { here = !!sessionStorage.getItem('ubcsim.here'); } catch {}
  if (!appOf(navigator.userAgent) || here) return Promise.resolve();
  root.dataset.boot = 'inapp';
  return inAppGate(IOS, (href) => handoffUrl(href, handoffToken())).then(() => {
    try { sessionStorage.setItem('ubcsim.here', '1'); } catch {}
  });
}

/** A previous load killed mid-boot: report it, and on touch retry on the memory floor (or wait for Keep trying). Resolves to its name, if it had one. A page killed in play is only reported. */
async function crashStep() {
  const crash = await lastCrash();
  if (!crash) return null;
  progress?.retry(crash);
  if (crash.play != null) {
    session.then(() => reportFail('crash', (crash.lean ? 'lean ' : '') + 'play ' + crash.play + 's' + screenTag(), failFacts('play', crash.sha)));
    return null;
  }
  session.then(() => reportFail('crash', (crash.lean ? 'lean ' : '') + crash.where + screenTag(), failFacts('load', crash.sha)));
  if (TOUCH) {
    const hold = crash.lean || !LEAN;
    if (LEAN) {
      store.set('lean', true);
      crumbStep('shell', { lean: true });
    }
    if (hold) root.dataset.boot = 'hold';
    await lowMemory(hold);
  }
  return crash.name;
}

/**
 * Mails a sign-in link from the name step. Once one is sent, another tab that opens it moves this browser's session to
 * that account (store key 'known' names it), and this page reloads into it rather than write the guest's draft there.
 */
let following = false;
async function sendLink(email) {
  const result = await requestLink(email);
  if (result === 'sent' && !following) {
    following = true;
    addEventListener('storage', (e) => {
      if (e.key !== 'ubcsim.known') return;
      let id = null;
      try { id = JSON.parse(e.newValue)?.id; } catch {}
      if (!id || !account.id || id === account.id) return;
      allowLeave();
      location.reload();
    });
  }
  return result;
}

function nameStep(carried) {
  if (carried && !placeholderName(carried)) return Promise.resolve(carried);
  if (!placeholderName(store.get('look', null)?.name)) return Promise.resolve(null);
  root.dataset.boot = 'name';
  bootNamed();
  if (!TOUCH) input.focus({ preventScroll: true });
  const quit = new AbortController();
  nameSignIn(form, sendLink, { signal: quit.signal, focus: !TOUCH, keys: !TOUCH });
  return new Promise((named) => {
    const done = (name) => {
      quit.abort();
      named(name);
    };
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
    /* A Continue pressed before this was listening (index.html marks the form) is taken now. */
    if (form.dataset.early && input.value.trim()) form.requestSubmit();
  });
}

for (const el of document.querySelectorAll(GATED.join(','))) el.inert = true;
inApp = appStep();
session.then(() => { if (account.banned) import('./banletter.js').then((m) => m.showBanLetter(account.banned)); });
inApp.then(() => fresh).then(crashStep).then(nameStep).then((name) => {
  stageEnd('name');
  picked = name;
  if (name) crumbStep('name', { name });
  input.disabled = go.disabled = true;
  input.blur();
  root.dataset.boot = 'load';
  return new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));
}).then(() => session).then(() => {
  if (account.banned) return new Promise(() => {});
  const g = graphicsSave();
  const probe = probeGpu(document.getElementById('scene'), TOUCH);
  noGL = !probe;
  if (!PINNED && g.preset === 'auto' && !g.bench) setProbedTier(probe?.tier);
  crumbStep('import');
  return import('../main.js');
}).catch((err) => {
  console.error(err);
  const kind = noGL || /webgl/i.test(String(err?.message)) ? 'nogl' : 'error';
  progress?.fail(kind, document.hidden);
  reportFail(kind, kind === 'nogl' ? crumbAt() : errorLine(err), failFacts('load'));
  stopLoader();
  if (kind === 'nogl') {
    const stage = document.querySelector('#backdrop .bd-stage');
    if (stage) stage.textContent = 'WebGL 2 is off in this browser';
    return;
  }
  window.bootRetry?.();
});
