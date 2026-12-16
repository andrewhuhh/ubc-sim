// Poster shortcuts in isolation (tools/posterkeys-test.mjs): ui=posterkeys&arg=<app|editor|view|mine|place>. The real
// Posters app in a real phone and held-object owner over local drafts; the real editor; the real Posters activity's bar
// in an empty scene with a stand-in aim and every server call replaced by a log (window.__posters.log). No network.
export async function posterKeys(arg = 'app', frames) {
  localStorage.clear();
  const { TOUCH } = await import('../src/core/quality.js');
  if (TOUCH) {
    document.documentElement.classList.add('touch');
    document.body.classList.add('touch');
  }
  const log = [];
  const noop = () => {};
  const sheet = (bg, ink) => {
    const c = Object.assign(document.createElement('canvas'), { width: 384, height: 512 }), g = c.getContext('2d');
    g.fillStyle = bg; g.fillRect(0, 0, 384, 512); g.fillStyle = ink; g.fillRect(40, 60, 304, 90); g.beginPath(); g.arc(192, 330, 110, 0, 7); g.fill();
    return new Promise((done) => c.toBlob(done));
  };
  if (arg === 'app') {
    const [{ Phone }, { postersApp }, { saveDraft, listDrafts }, { Held }] = await Promise.all([import('../src/ui/phone/phone.js'), import('../src/ui/phone/posters.js'), import('../src/ui/posters/drafts.js'), import('../src/player/held.js')]);
    document.head.append(Object.assign(document.createElement('link'), { rel: 'stylesheet', href: 'src/ui/posters/posterview.css' }));
    for (const d of await listDrafts('guest')) await (await import('../src/ui/posters/drafts.js')).deleteDraft(d.id);
    for (const [i, [bg, ink]] of [['#f4ead2', '#b83b2b'], ['#1f3a5f', '#f2a900'], ['#2e7d4f', '#fbf7ee'], ['#fbf7ee', '#1f3a5f'], ['#b83b2b', '#f4ead2']].entries()) {
      await saveDraft('guest', { id: 'draft' + i, image: await sheet(bg, ink) });
      await new Promise((done) => setTimeout(done, 5));
    }
    const root = Object.assign(document.createElement('div'), { id: 'phone', className: 'held-in' });
    document.body.append(root);
    const phone = new Phone({ root, place: 'UBC', name: () => 'Sam', look: () => null, isOut: () => true, putAway: noop, buzz: noop, play: noop });
    const state = { why: null };
    const posters = {
      mine: { left: 3, live: 1, next: null, verified: true }, blocked: () => state.why, refresh: async () => {},
      make: async (d) => { log.push(['edit', d?.id ?? null]); return null; }, place: (d) => log.push(['place', d.id]),
    };
    const held = new Held({ player: {}, blocked: () => false, release: noop, lock: noop });
    held.register({ id: 'phone', key: 'phone', root, free: true, onKey: (e) => phone.onKey(e, held.esc), onEsc: () => phone.back() });
    held.open('phone');
    addEventListener('keydown', (e) => {
      if (!held.keydown(e)) return;
      e.preventDefault();
      e.stopImmediatePropagation();
    }, true);
    root.classList.add('held-in');
    phone.addApp(postersApp({ posters, phone, close: () => log.push(['close']), open: () => log.push(['open']) }));
    const opened = phone.openApp.bind(phone);
    phone.openApp = (id, ...rest) => (id === 'posters' ? opened(id, ...rest) : log.push(['app', id, ...rest]));
    window.__posters = { phone, held, posters, state, log };
    phone.openApp('posters');
    for (let i = 0; i < 50 && !root.querySelector('[data-draft]'); i++) await new Promise((done) => setTimeout(done, 20));
    phone.syncShortcuts(held.esc);
  } else if (arg === 'editor') {
    const { openPosterEditor } = await import('../src/ui/posters/editor.js');
    window.__posters = { log, done: openPosterEditor().then((v) => log.push(['closed', !!v])) };
    await new Promise((done) => setTimeout(done, 400));
  } else {
    const THREE = await import('three');
    const { Posters } = await import('../src/activities/posters/posters.js');
    const camera = new THREE.PerspectiveCamera(60, innerWidth / innerHeight, 0.1, 100);
    const state = { busy: false, chat: false, valid: true, locked: null };
    Object.defineProperty(document, 'pointerLockElement', { configurable: true, get: () => state.locked });
    const toast = (t) => log.push(['toast', t]);
    const posters = new Posters({ scene: new THREE.Scene(), camera, player: { pos: new THREE.Vector3() }, trace: () => null, room: () => 'r', editor: async () => null, toast, tips: { show: noop }, sound: null, busy: () => state.busy, shortcutBusy: () => state.chat });
    posters.refresh = async () => {};
    posters.blocked = () => null;
    posters.aim = function () { if (this.o.busy()) return this.cancel(); this.placing.valid = state.valid; };
    posters.pin = () => log.push(['pin']);
    posters.takeDown = (p) => log.push(['down', p.id]);
    posters.report = (p) => log.push(['report', p.id]);
    const tick = () => { posters.update(1 / 60); requestAnimationFrame(tick); };
    requestAnimationFrame(tick);
    window.__posters = { posters, state, log, view: (id, mine) => posters.view({ id, x: 0, y: 1.5, z: -2, n: [0, 0, 1], mine }) };
    if (arg === 'place') await posters.place({ id: 'd1', image: await sheet('#f4ead2', '#b83b2b') });
    else window.__posters.view('p1', arg === 'mine');
  }
  window.__posters.TOUCH = TOUCH;
  await frames(6);
}
