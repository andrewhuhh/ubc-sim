// The Closet app (ui/phone/look.js) in the real phone with its category strip (kit .ui-strip, ui/kit/strip.js):
// ui=closet&arg=<start|end|last|reopen|copies|hair[.<style id>]>. copies: three copies of one outfit owned and its copy picker open. hair: the Basics tab with that style picked in the hair picker and scrolled to. start: as it opens on All; end: wheeled (vertical wheel events) to the strip's
// end; last: the last category picked from the start; reopen: the Closet left at the strip's start, the last category
// picked while it is closed, and the Closet opened again. stats: the strip's scroll, its fades and where the selected tab sits.
import { DEFAULT_LOOK } from '../src/player/look.js';

export async function closetShot(arg = 'start', frames) {
  localStorage.clear();
  const doc = new DOMParser().parseFromString(await (await fetch('index.html')).text(), 'text/html');
  const [{ Phone }, { lookApp }, { TOUCH }] = await Promise.all([import('../src/ui/phone/phone.js'), import('../src/ui/phone/look.js'), import('../src/core/quality.js')]);
  if (TOUCH) {
    document.documentElement.classList.add('touch');
    document.body.classList.add('touch');
  }
  const root = Object.assign(document.createElement('div'), { id: 'phone', className: 'held-in' });
  root.append(doc.querySelector('#phone > [data-app="look"]'));
  document.body.append(root);
  const noop = () => {};
  const phone = new Phone({ root, place: 'UBC', name: () => 'Sam', look: () => null, rename: async () => true, setFun: noop, pov: () => false, setPov: noop, spawn: () => '', dressRandom: noop, play: noop, openBag: noop, isOut: () => true, putAway: noop, buzz: noop });
  let look = { ...DEFAULT_LOOK, name: 'Sam' };
  const app = lookApp({ look: () => look, update: (p) => { look = { ...look, ...p }; }, rename: async () => true, selfie: noop, wardrobe: { owns: () => true }, closet: () => ({ pieces: arg === 'copies' ? [0, 1, 2].map((i) => ({ u: 'cap0000' + i, id: 'tidewater.l.deckhand', s: i * 37, at: i })) : [] }), wearLocal: noop, light: noop, drop: noop });
  phone.addApp(app);
  phone.openApp('look');
  if (arg.startsWith('hair')) {
    root.querySelector('.lk-tabs [data-tab="basics"]').click();
    const grid = root.querySelector('.lk-opts[data-key="hair"]');
    grid.querySelector('[data-v="' + (arg.split('.')[1] || 'wolf') + '"]').click();
    app.sync();
    grid.querySelector('.on').scrollIntoView({ block: 'center' });
    for (let i = 0; i < 12; i++) {
      await new Promise((done) => setTimeout(done, 250));
      await frames(2);
    }
    const tiles = [...grid.children], t = tiles[0].getBoundingClientRect(), g = grid.getBoundingClientRect();
    return { tiles: tiles.length, tile: [Math.round(t.width), Math.round(t.height)], grid: [Math.round(g.width), Math.round(g.height)], on: grid.querySelector('.on')?.title, label: root.querySelector('.lk-hair-name').textContent, drawn: tiles.filter((b) => b.querySelector('canvas').dataset.thumb).length };
  }
  root.querySelector('.lk-tabs [data-tab="closet"]').click();
  const row = root.querySelector('.lk-slots'), settle = () => new Promise((done) => setTimeout(done, 600));
  await settle();
  if (arg === 'end') {
    for (let i = 0; i < 20; i++) row.dispatchEvent(new WheelEvent('wheel', { deltaY: 100, bubbles: true, cancelable: true }));
  } else if (arg === 'last') {
    row.lastElementChild.click();
  } else if (arg === 'copies') {
    root.querySelector('[data-copies]').click();
  } else if (arg === 'reopen') {
    phone.home();
    await settle();
    row.lastElementChild.click();
    await settle();
    phone.openApp('look');
  }
  await settle();
  await frames(4);
  const a = row.getBoundingClientRect(), on = row.querySelector('.on'), b = on.getBoundingClientRect(), fade = parseFloat(getComputedStyle(row).getPropertyValue('--ui-strip-fade'));
  return {
    scroll: Math.round(row.scrollLeft), max: row.scrollWidth - row.clientWidth, more: [row.classList.contains('more-l'), row.classList.contains('more-r')],
    on: on.textContent, onInView: [Math.round(b.left - a.left), Math.round(a.right - b.right)], fade,
    clear: (b.left - a.left >= (row.classList.contains('more-l') ? fade : 0) - 1) && (a.right - b.right >= (row.classList.contains('more-r') ? fade : 0) - 1),
  };
}
