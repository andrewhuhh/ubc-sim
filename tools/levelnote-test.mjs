// The level notice (ui=levelnote, tools/capture-levelnote.js): nothing before play or on the phone, one HUD toast once
// the HUD is free in play, whose Open (pointer, tap, the interact key with main.js's own listener, remaps) reaches
// Progress and closes back to play, and the stored level per account (legacy, fresh, repeat sessions, A to B to A).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const root = fileURLToPath(new URL('../', import.meta.url));
const main = readFileSync(root + 'src/main.js', 'utf8');
const listener = main.match(/const press = new PressHold\(\);[\s\S]*?\}, true\);/)[0];

// main.js's own hudFree and atEase, run with inert stand-ins: which states may show a level and store it as shown.
const hudFree = main.match(/hudFree: (\(\) => [^\n]*?) \}\);\n/)[1], atEase = main.match(/const atEase = (\(\) => [^\n]*?);\n/)[1];
const free = (o) => new Function('o', `const { state, document, hud, notices, $, focused, held, raceHud, drone, mp, busyWith } = o; const atEase = ${atEase}; return (${hudFree})();`)({
  state: 'play', document: { hidden: false }, hud: { uiOn: true }, notices: { live: null }, toastHidden: true, hudShown: true, focused: () => false, held: { active: null },
  raceHud: { live: false, racing: false }, drone: { on: false }, mp: { chat: { isOpen: false } }, busy: [], ...o,
  get $() { return (id) => (id === 'toast' ? { hidden: this.toastHidden } : { checkVisibility: () => this.hudShown }); },
  get busyWith() { return (...ids) => () => ids.some((id) => this.busy.includes(id)); },
});
const predicate = [[{}, true], [{ state: 'intro' }, false], [{ held: { active: 'phone' } }, false], [{ held: { active: 'inventory' } }, false], [{ hud: { uiOn: false } }, false],
  [{ document: { hidden: true } }, false], [{ notices: { live: {} } }, false], [{ toastHidden: false }, false], [{ hudShown: false }, false], [{ focused: () => true }, false],
  [{ mp: { chat: { isOpen: true } } }, false], [{ raceHud: { live: true, racing: false } }, false], [{ drone: { on: true } }, false], [{ busy: ['study'] }, false], [{ busy: ['fight'] }, false], [{ busy: ['driving'] }, false]];
for (const [o, want] of predicate) assert.equal(free(o), want, 'main.js hudFree with ' + JSON.stringify(o));
const browser = await chromium.launch();
const errors = [];
const ME = 'ME7Q4KX';

async function mount(arg, { width = 1280, height = 800, touch = false } = {}) {
  const page = await browser.newPage({ viewport: { width, height }, hasTouch: touch, isMobile: touch, deviceScaleFactor: touch ? 2.625 : 1, reducedMotion: 'reduce' });
  page.on('pageerror', (e) => errors.push(e.message));
  await page.route('**/*', (route) => {
    const url = new URL(route.request().url());
    if (url.origin !== 'http://capture.test' || /^\/(api|data\/world)\/|\/(main|world)\.js$/.test(url.pathname)) {
      errors.push(url.pathname);
      return route.abort();
    }
    return route.fulfill({ path: root + url.pathname.slice(1) });
  });
  await page.goto('http://capture.test/tools/capture.html?ui=levelnote&arg=' + arg);
  await page.waitForFunction(() => window.capture);
  await page.evaluate(async (listener) => {
    if (!window.capture.ok) throw Error(window.capture.error);
    const { PressHold } = await import('/src/core/interact.js');
    const L = window.__level;
    const grant = new Function('K', 'notices', 'PressHold', 'live', 'focused', 'isTyping', `let target = null; const state = 'play';
      addEventListener('keydown', (e) => { if (live() !== 'play') return; (() => { ${listener.replace(/^const press = new PressHold\(\);\s*addEventListener\('keydown', \(e\) => \{/, '').replace(/\}, true\);$/, '')} })(); }, true);
      return (t) => { target = t; };`)(L.K, L.notices, PressHold, L.state, () => false, (e) => ['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target?.tagName));
    const tick = () => { grant(L.target()); requestAnimationFrame(tick); };
    tick();
  }, listener);
  await frames(page);
  return page;
}

const frames = (page, n = 4) => page.evaluate((n) => new Promise((done) => { const f = () => (n-- ? requestAnimationFrame(f) : done()); f(); }), n);
const state = (page) => page.evaluate(() => {
  const L = window.__level, t = document.getElementById('toast'), b = document.querySelector('#phone .ph-banner');
  return {
    state: L.state(), held: L.held.active, screen: L.phone.screen, app: L.phone.app,
    seen: L.store.get('transcript', null), tray: L.phone.notes.map((n) => n.label ?? n.from), banner: !!b && !b.hidden && b.textContent,
    toast: t.hidden ? null : [...t.querySelectorAll('.note-open, .note-act')].map((b) => b.textContent.trim()).join(' / ') || t.textContent.trim(),
    text: t.hidden ? null : t.textContent, shortcuts: [...t.querySelectorAll('[data-shortcut]')].map((b) => b.dataset.shortcut), caps: [...t.querySelectorAll('[data-keycap]')].map((b) => b.dataset.keycap),
    queued: L.notices.hudQueue.map((w) => w.note.label), later: L.notices.later.length, buzz: L.log.filter((l) => l.startsWith('buzz')),
    progress: L.phone.app === 'transcript' && !L.phone.root.hidden ? document.querySelector('#phone .ts-level')?.textContent : null,
  };
});
const dismiss = (page) => page.click('#toast .ui-x').then(() => frames(page));
const go = (page, fn, ...a) => page.evaluate(fn, ...a).then(() => frames(page));
const toProgress = async (page, how, label) => {
  const s = await state(page);
  assert.equal(s.held, 'phone', label + ': ' + how + ' puts the phone in hand');
  assert.equal(s.app, 'transcript', label + ': ' + how + ' opens Progress');
  assert.equal(s.progress, 'Level 9', label + ': Progress shows the level');
  assert.equal(s.toast, null, label + ': the toast closed');
};
const closePhone = async (page, label) => {
  for (let i = 0; i < 3 && (await state(page)).held; i++) {
    await page.keyboard.press('Escape');
    await frames(page);
  }
  const s = await state(page);
  assert.equal(s.held, null, label + ': Esc puts the phone away');
  await go(page, () => window.__level.openPhone());
  assert.equal((await state(page)).held, 'phone', label + ': the phone still opens after');
  await go(page, () => window.__level.held.close());
};

try {
  // Cold boot, the title's lock screen and onboarding: nothing on the phone, nothing stored, one note waiting.
  let page = await mount('8.9');
  let s = await state(page);
  assert.equal(s.state, 'intro');
  assert.equal(s.screen, 'lock');
  assert.deepEqual([s.banner, s.tray, s.buzz, s.toast], [false, [], [], null], 'no level notice on the title phone');
  assert.deepEqual(s.seen, { id: ME, level: 8, by: { [ME]: 8 } }, 'the legacy level is claimed; level 9 waits for the notice to show');
  assert.deepEqual(s.queued, ['Level 9']);
  await go(page, () => { const L = window.__level; L.phone.notify('Signed in'); L.notices.post({ icon: 'trophy', label: 'Derby is live', open: ['derby'], acts: [{ label: 'Open', open: ['derby'] }] }); L.phone.onboard(true); });
  s = await state(page);
  assert.deepEqual([s.screen, s.banner, s.tray, s.later], ['onboard', 'Signed in', ['Signed in'], 1], 'a direct app alert shows as before; a gameplay note waits through onboarding');
  await go(page, () => window.__level.transcript.load());
  assert.deepEqual((await state(page)).queued, ['Level 9'], 'a refresh before play keeps one note');

  // Play: the deferred note first, the level once the toast is free again.
  await go(page, () => window.__level.start());
  s = await state(page);
  assert.equal(s.toast, 'Derby is live / Open', 'the deferred note posts once the HUD is free');
  assert.deepEqual(s.tray, ['Derby is live', 'Signed in']);
  assert.deepEqual(s.queued, ['Level 9'], 'the level waits for the toast');
  await go(page, () => { document.getElementById('toast').hidden = true; });
  s = await state(page);
  assert.equal(s.toast, 'Level 9 / Open', 'the level shows on the HUD toast');
  assert.deepEqual([s.caps, s.shortcuts], [['9', 'E'], ['9']], 'with 9 on the note and the interact key on Open');
  assert.deepEqual(s.tray, ['Derby is live', 'Signed in'], 'the level never enters the phone tray');
  assert.deepEqual(s.seen, { id: ME, level: 8, by: { [ME]: 8 } }, 'on screen, not stored until the player had it');
  await page.keyboard.press('e');
  await frames(page);
  await toProgress(page, 'E', 'desktop');
  assert.deepEqual((await state(page)).seen, { id: ME, level: 9, by: { [ME]: 9 } }, 'opened, the level is stored for this account');
  await closePhone(page, 'desktop');
  await go(page, () => window.__level.transcript.load());
  s = await state(page);
  assert.deepEqual([s.toast, s.queued], [null, []], 'a later refresh never repeats it');
  await page.close();

  // Pointer Open, the note itself, 9 on the note, a remap, unbound and typing.
  for (const [how, act] of [['click Open', (p) => p.click('#toast .note-act')], ['click the note', (p) => p.click('#toast .note-open')], ['9', (p) => p.keyboard.press('Digit9')]]) {
    page = await mount('8.9.play');
    await act(page);
    await frames(page);
    await toProgress(page, how, 'desktop');
    await closePhone(page, 'desktop ' + how);
    await page.close();
  }
  page = await mount('8.9.play');
  await go(page, () => window.__level.K.set('interact', 0, 'Digit6'));
  assert.deepEqual((await state(page)).caps, ['9', '6'], 'a remapped interact key shows on Open');
  await page.keyboard.press('e');
  await frames(page);
  assert.equal((await state(page)).held, null, 'the old key does nothing');
  await page.keyboard.press('Digit6');
  await frames(page);
  await toProgress(page, '6 (remapped)', 'desktop');
  await page.close();
  page = await mount('8.9.play');
  await go(page, () => window.__level.K.set('interact', 0, null));
  s = await state(page);
  assert.deepEqual(s.caps, ['9'], 'unbound interact shows no key on Open');
  await page.keyboard.press('e');
  await frames(page);
  assert.equal((await state(page)).held, null);
  await go(page, () => { const i = document.body.appendChild(document.createElement('input')); window.__level.K.reset(); i.focus(); });
  await page.keyboard.press('e');
  await frames(page);
  s = await state(page);
  assert.equal(s.held, null, 'typing never opens it');
  assert.equal(await page.evaluate(() => document.querySelector('body > input').value), 'e', 'the letter reaches the input');
  await page.close();

  // In play with the phone out or the UI hidden: it waits; a newer level replaces it before it shows.
  page = await mount('8.9.play');
  await dismiss(page);
  await go(page, () => { const L = window.__level; L.store.set('transcript', { level: 8 }); L.openPhone(); L.body.level = 10; return L.transcript.load(); });
  await go(page, () => { const L = window.__level; L.body.level = 11; return L.transcript.load(); });
  s = await state(page);
  assert.deepEqual([s.banner, s.toast, s.queued, s.tray], [false, null, ['Level 11'], []], 'with the phone out it waits, once, at the newest level');
  assert.deepEqual(s.seen, { id: ME, level: 8, by: { [ME]: 8 } }, 'nothing new stored while it waits');
  await go(page, () => { window.__level.held.close(); window.__level.ui(false); });
  assert.equal((await state(page)).toast, null, 'it waits while the UI is hidden');
  await go(page, () => window.__level.ui(true));
  s = await state(page);
  assert.equal(s.toast, 'Level 11 / Open', 'one note at the newest level');
  await dismiss(page);
  assert.equal((await state(page)).seen.by[ME], 11, 'closed, the newest level is stored');
  // A real app alert while the phone is out still banners on the phone with its Open.
  await go(page, () => { const L = window.__level; L.openPhone(); L.notices.post({ icon: 'message-square', from: 'Jordan', text: 'you at the nest?', open: ['messages'], acts: [{ label: 'Reply', open: ['messages'] }] }); });
  s = await state(page);
  assert.deepEqual([s.banner.startsWith('Jordan'), s.tray[0]], [true, 'Jordan'], 'app alerts on the phone are unchanged');
  await page.close();

  // Shown, then a study session (or knock cam) takes the player before Open: Open can't open, so the note comes back once free.
  page = await mount('8.9.play');
  await go(page, () => window.__level.busy(true));
  await page.click('#toast .note-act');
  await frames(page);
  s = await state(page);
  assert.deepEqual([s.held, s.toast, s.queued, s.seen.by[ME]], [null, null, ['Level 9'], 8], 'an Open that cannot open queues the note again, unstored');
  await go(page, () => window.__level.busy(false));
  assert.equal((await state(page)).toast, 'Level 9 / Open', 'it shows again once the HUD is free');
  await page.click('#toast .note-act');
  await frames(page);
  await toProgress(page, 'Open after a blocked one', 'desktop');
  await go(page, () => window.__level.held.close());
  s = await state(page);
  assert.deepEqual([s.toast, s.queued], [null, []], 'and never again after it opened');
  await page.close();

  // Another toast takes the HUD in the same frame the level shows: not stored, no phantom Open, back once the toast clears;
  // then it runs its time out and is stored, once.
  page = await mount('8.9');
  await go(page, () => { const L = window.__level; L.start(); L.notices.update(); L.toast('Caught a coho'); });
  s = await state(page);
  assert.deepEqual([s.toast, s.queued, s.seen.by[ME]], ['Caught a coho', ['Level 9'], 8], 'pushed off before paint: queued again, unstored');
  await page.keyboard.press('e');
  await page.keyboard.press('Digit9');
  await page.click('#toast');
  await frames(page);
  s = await state(page);
  assert.deepEqual([s.held, s.app, page.isClosed() || (await page.evaluate(() => window.__level.log.filter((l) => l.startsWith('open:'))))], [null, null, []], 'no phantom Open from the other toast');
  assert.equal(s.toast, 'Level 9 / Open', 'it comes back once the other toast clears');
  await page.mouse.move(4, 790);
  await page.waitForTimeout(6300);
  await frames(page);
  s = await state(page);
  assert.deepEqual([s.toast, s.queued, s.seen.by[ME]], [null, [], 9], 'its time out: stored once');
  await go(page, () => window.__level.transcript.load());
  assert.deepEqual((await state(page)).queued, [], 'never again');
  await page.close();

  // The close chip settles it; a toast after SAY_MS on screen counts as seen (no endless replay).
  page = await mount('8.9.play');
  await dismiss(page);
  s = await state(page);
  assert.deepEqual([s.toast, s.queued, s.seen.by[ME]], [null, [], 9], 'closed: stored, not repeated');
  await page.close();
  page = await mount('8.9.play');
  await page.waitForTimeout(2400);
  await go(page, () => window.__level.toast('Saved'));
  s = await state(page);
  assert.deepEqual([s.toast, s.queued, s.seen.by[ME]], ['Saved', [], 9], 'replaced after it was read: stored, not repeated');
  await page.close();

  // A newer level while one shows: the shown one is stored as shown, then the newer one shows, once.
  page = await mount('8.9.play');
  await go(page, () => { const L = window.__level; L.body.level = 10; return L.transcript.load(); });
  s = await state(page);
  assert.deepEqual([s.toast, s.queued], ['Level 9 / Open', []], 'the toast keeps what it shows');
  await dismiss(page);
  s = await state(page);
  assert.deepEqual([s.toast, s.seen.by[ME]], ['Level 10 / Open', 9], 'level 9 stored, level 10 next');
  await dismiss(page);
  s = await state(page);
  assert.deepEqual([s.toast, s.queued, s.seen.by[ME]], [null, [], 10], 'level 10 stored, nothing more');
  await page.close();

  // Stored levels: legacy equal, below and above, fresh, a repeat session, and accounts A to B to A on one browser.
  const cases = [['9.9', null, { id: ME, level: 9, by: { [ME]: 9 } }], ['8.9', 'Level 9', { id: ME, level: 9, by: { [ME]: 9 } }], ['12.9', null, { id: ME, level: 9, by: { [ME]: 9 } }],
    ['none.9', 'Progress · Level 9', { id: ME, level: 9, by: { [ME]: 9 } }], [ME + ':9.9', null, { id: ME, level: 9, by: { [ME]: 9 } }], ['OTHER01:12.9', 'Progress · Level 9', { id: ME, level: 9, by: { OTHER01: 12, [ME]: 9 } }]];
  for (const [arg, label, seen] of cases) {
    page = await mount(arg + '.play');
    s = await state(page);
    assert.equal(s.toast && s.toast.replace(/ \/ Open$/, ''), label, arg + ': notice');
    if (label) await dismiss(page);
    s = await state(page);
    assert.deepEqual([s.seen, s.toast, s.queued], [seen, null, []], arg + ': stored');
    await page.close();
  }
  page = await mount('OTHER01:12.9.play');
  await dismiss(page);
  await go(page, () => { const L = window.__level; L.account.id = 'OTHER01'; L.body.level = 12; return L.transcript.load(); });
  assert.equal((await state(page)).toast, null, 'back on A at its stored level: nothing');
  await go(page, () => { const L = window.__level; L.body.level = 13; return L.transcript.load(); });
  s = await state(page);
  assert.equal(s.toast, 'Level 13 / Open', 'A gains a level: one notice');
  await dismiss(page);
  s = await state(page);
  assert.deepEqual(s.seen.by, { OTHER01: 13, [ME]: 9 }, 'each account keeps its own level');
  await page.close();

  // Touch phones: no keycaps, a tap on Open reaches Progress, the hardware key still works, short screens.
  for (const [w, h] of [[412, 915], [360, 740]]) {
    page = await mount('8.9', { width: w, height: h, touch: true });
    s = await state(page);
    assert.deepEqual([s.banner, s.tray, s.toast], [false, [], null], w + 'x' + h + ': nothing on the title phone');
    await go(page, () => window.__level.start());
    s = await state(page);
    assert.deepEqual([s.text, s.toast, s.caps, s.shortcuts], ['Level 9Open', 'Open', [], []], w + 'x' + h + ': the toast without keycaps');
    await page.tap('#toast .note-act');
    await frames(page);
    await toProgress(page, 'tap Open', 'touch');
    await page.close();
  }
  page = await mount('8.9.play', { width: 412, height: 915, touch: true });
  await page.keyboard.press('e');
  await frames(page);
  await toProgress(page, 'a hardware E', 'touch');
  await page.close();
  assert.deepEqual(errors, []);
  console.log('levelnote: title and onboarding wait, HUD only, Open by pointer, tap and keys reaches Progress, remaps, typing, no repeat, stored per account OK');
} finally {
  await browser.close();
}
