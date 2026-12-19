// Isolated capture harness (docs/DEVELOPMENT.md, Testing): mounts one UI component on a blank page with the kit
// tokens (?ui=<name>), renders one model in an empty scene under the studio lights (?model=<kind>:<id>) or your own
// avatar through the first-person camera (?fp=<shot>), importing only what that target needs. Never the world build, campus data or terrain: tools/capture.mjs fails the capture if
// the page requests them. window.capture is { ok, error } once the target is on screen.
import * as THREE from 'three';
import { draw, frame, LightRig, LIGHTS } from '../src/render/dressroom.js';

const q = new URLSearchParams(location.search), stage = document.getElementById('stage');
const SIZE = Math.min(2048, +q.get('size') || 512);

/** Opens the parcel gate (economy/parcelgate.js) as an account at the visible Level 1, or leaves it locked with `&level=0`, for the parcel surfaces. */
async function parcelLevel() {
  const { parcelGate } = await import('../src/economy/parcelgate.js');
  parcelGate.reset();
  parcelGate.set('capture', q.get('level') === '0' ? 0 : 1);
}

/** UI targets: (arg) => mounts into stage. Seed localStorage before the first import that reads it. */
const UI = {
  /**
   * The result cards' close chip (ui/ui.js dismissable, closeChip) over the real HUD markup from index.html: arg is one of
   * `catch` (fishing's FindCard with catchFind), `lost`, `fungi` (fungiFind), `harvest` (farming.js buildHud and showCard), `club`
   * (activities/kit/clubkit.js ClubUI.showCard), `race` (ui/racehud.js with raceview.js resultCard), `lobby` (the race
   * lobby card, whose H is Ready, not close) or `toast`; `&key=<code>` rebinds dismiss and `&key=none` unbinds it, before
   * (`&when=before`) or after the card is up; `&ctx=<flag>` sets a bindings context flag (`study`, `poster`) and `&free=0` is play
   * refusing the key (a held phone), both through syncClose as main.js's frame does; `&safe=1` emulates a punch-hole and gesture bar.
   * window.results holds the shown element, the close calls and syncClose; stats: the chip, its key and whether it is shown.
   */
  async results(arg = 'catch') {
    localStorage.clear();
    const [{ bindings: K }, { TOUCH }, html] = await Promise.all([import('../src/core/bindings.js'), import('../src/core/quality.js'), fetch('index.html').then((r) => r.text())]);
    const key = q.get('key'), rebind = () => K.set('dismiss', 0, key === 'none' ? null : key);
    if (key && q.get('when') === 'before') rebind();
    if (TOUCH) {
      document.documentElement.classList.add('touch');
      document.body.classList.add('touch');
    }
    if (q.get('safe')) document.documentElement.style.cssText += ';--ui-safe-min-t:40px;--ui-safe-min-b:24px;--ui-safe-min-l:8px;--ui-safe-min-r:8px';
    if (q.get('ctx')) K.context(() => ({ [q.get('ctx')]: true }));
    if (q.get('ctx') === 'study') document.body.classList.add('studying');
    const hud = new DOMParser().parseFromString(html, 'text/html').getElementById('hud');
    hud.hidden = false;
    document.body.append(hud);
    document.body.style.background = 'linear-gradient(#8fb6d9, #c9d8e4 52%, #6d7f5a 52%, #56663f)';
    const { dismissable, syncClose } = await import('../src/ui/ui.js');
    syncClose(q.get('free') !== '0');
    const closed = [];
    let el;
    if (['catch', 'lost', 'fungi'].includes(arg)) {
      const [{ FindCard }, { catchFind }, { catchOf }, { fungiFind }, { FUNGI }] = await Promise.all([import('../src/ui/kit/findcard.js'), import('../src/activities/fishing/catchfind.js'),
        import('../src/activities/fishing/fishloot.js'), import('../src/activities/foraging/fungifind.js'), import('../src/activities/foraging/fungiloot.js')]);
      const card = new FindCard(hud, arg === 'fungi' ? 'fungi-card' : 'fish-card');
      card.show(arg === 'fungi' ? fungiFind(FUNGI.find((f) => f.id === 'oyster'), 1.2, 'First find') : catchFind(catchOf('coho', 4.2), arg === 'catch', arg === 'lost'));
      el = card.el;
    } else if (arg === 'harvest') {
      const [{ Farming }, { BY_ID }, { bagItemModel }] = await Promise.all([import('../src/activities/farm/farming.js'), import('../src/activities/farm/farmloot.js'), import('../src/ui/inventory/itemmodel.js')]);
      const farm = Object.assign(Object.create(Farming.prototype), { ctx: { renderer: new THREE.WebGLRenderer({ antialias: true, alpha: true }), model: (e) => bagItemModel(e, null) } });
      farm.buildHud();
      const crop = Object.values(BY_ID)[0];
      farm.showCard(crop, crop.range[0], 'First harvest');
      el = farm.card;
    } else if (arg === 'club') {
      const { ClubUI } = await import('../src/activities/kit/clubkit.js');
      const ui = new ClubUI();
      ui.showCard('<div class="cc-head"><span class="ui-chip sm">Wreck Beach</span><b>Trail 6 climb</b></div><div class="cc-total"><b>4:12.3</b><span>471 steps · 61 m up</span></div><div class="cc-best new">First climb logged!</div>', 20000);
      el = ui.card;
    } else if (arg === 'race' || arg === 'lobby') {
      const [{ RaceHud }, { resultCard }] = await Promise.all([import('../src/ui/racehud.js'), import('../src/activities/races/raceview.js')]);
      const H = new RaceHud({ tracker: { el: document.createElement('div'), show() {}, clear() {} }, camera: null });
      dismissable(document.getElementById('race-card'), () => H.close());
      const route = { name: 'Wesbrook loop' };
      const card = arg === 'race'
        ? resultCard({ route, time: 92300, standings: [{ name: 'You', ms: 92300, me: true }, { name: 'Rio', ms: 95100 }], record: true, prev: null }, null, 'Club board')
        : { name: route.name, lobby: 'wait', time: '0:20', rows: [{ text: 'You', cls: 'me' }, { text: 'Rio', value: 'Ready', cls: 'ready' }], foot: '<span>' + K.hint('ready') + ' Ready</span>' };
      H.show('meets', { card, dismiss: () => closed.push('race') });
      el = H.card;
    } else {
      const { fillToast } = await import('../src/ui/toast.js');
      el = document.getElementById('toast');
      dismissable(el, () => { el.hidden = true; closed.push('toast'); }, false);
      fillToast(el, 'Parcel delivered · +$4.00');
      el.hidden = false;
    }
    if (key && q.get('when') !== 'before') rebind();
    window.results = { el, closed, K, syncClose };
    await frames(4);
    const x = el.querySelector(':scope > .ui-x'), kbd = x?.querySelector('kbd');
    return { chip: x ? (x.classList.contains('ui-hot') ? 'hot' : 'x') : 'none', key: kbd && getComputedStyle(kbd).display !== 'none' ? kbd.textContent : '', shown: !!x?.getClientRects().length, title: x?.title || '' };
  },
  async rodpractice(arg) {
    const { bindings: K } = await import('../src/core/bindings.js');
    K.context(() => ({ rod: true }));
    const [{ fishHud, paintReel, RAIL_FISH }, { catchOf, newFight, stepFight, seeded, TIER_COLORS }, { masteryRig, spendBurst }, { ROD }] = await Promise.all([
      import('../src/activities/fishing/fishhud.js'), import('../src/activities/fishing/fishloot.js'),
      import('../src/activities/fishing/mastery.js'), import('../src/activities/fishing/roddata.js'),
    ]);
    const hud = Object.assign(document.createElement('div'), { id: 'hud' });
    document.body.append(hud);
    document.body.style.background = '#3f6f86';
    const el = fishHud(hud), rand = seeded(41), rod = masteryRig(ROD.predator, { path: q.get('path') || 'momentum', rank: 3 });
    const m = newFight(catchOf('tyee', 30), rand, { rod });
    el.reel.style.setProperty('--tier', TIER_COLORS[m.tier]);
    el.fishEl.innerHTML = RAIL_FISH[m.tier];
    el.reel.className = 'tier4 legend';
    el.reel.hidden = false;
    el.reel.style.transform = `translate(${innerWidth / 2}px,${innerHeight * 0.55}px)`;
    let hold = false, last = 0;
    const paint = () => {
      paintReel(el, m, '', undefined, matchMedia('(pointer: coarse)').matches ? '' : ' ' + K.hint('jump'));
      el.alert.textContent = m.result || (m.run ? 'Ease off!' : '');
    };
    const step = (t) => {
      if (last) stepFight(m, Math.min(0.04, (t - last) / 1000), hold, rand);
      last = t;
      paint();
      if (!m.result) requestAnimationFrame(step);
    };
    const start = () => { if (!last) step(performance.now()); };
    const burst = () => { if (spendBurst(m)) start(); };
    el.burst.onclick = burst;
    addEventListener('keydown', (e) => {
      if (!e.repeat && K.is(e, 'jump')) { e.preventDefault(); burst(); }
      if (K.is(e, 'cast')) { hold = true; start(); }
    });
    addEventListener('keyup', (e) => { if (K.is(e, 'cast')) hold = false; });
    addEventListener('pointerdown', (e) => { if (e.target !== el.burst) { hold = true; start(); } });
    addEventListener('pointerup', () => { hold = false; });
    if (arg === 'early' || arg === 'saved') {
      Object.assign(m, { ready: true, inside: true, fish: 0.52, zone: 0.4, prog: arg === 'early' ? 0.45 : 0.75 });
      if (arg === 'early') spendBurst(m);
    }
    paint();
  },
  /** A hub realm's loading scene (activities/hubs/hubs.js loadingScene) over the realm's black fade, arg the meter's fill (0 to 1, default 0.6). */
  async hubload(arg) {
    const [{ loadingScene }, { HUBS }] = await Promise.all([import('../src/activities/hubs/hubs.js'), import('../src/interiors/hubdata.js')]);
    const veil = Object.assign(document.createElement('div'), { className: 'realm-fade' });
    veil.style.opacity = '1';
    const { el, title, bar } = loadingScene(), name = HUBS[q.get('hub') || 'nest'].name;
    title.textContent = name[0].toUpperCase() + name.slice(1);
    bar.style.width = Math.round((arg == null ? 0.6 : Number(arg)) * 100) + '%';
    el.style.animation = 'none';
    document.body.append(veil, el);
  },
  /** The resource view (ui/devpanel.js) in its full mode over an empty scene; Esc closes it through the Esc stack. */
  async devpanel() {
    const fps = document.createElement('div');
    fps.id = 'fps';
    fps.className = 'ui-hudtext';
    document.body.append(fps);
    if (q.get('touch') === '1') document.body.classList.add('touch');
    const [{ DevPanel }, { prof }] = await Promise.all([import('../src/ui/devpanel.js'), import('../src/core/diag.js')]);
    const info = { render: { calls: 0, triangles: 0, lines: 0, points: 0 }, memory: { geometries: 0, textures: 0 }, programs: [] };
    const world = { crowd: 0, visitors: 0, dogs: 0, wildlife: 0, vehiclesShown: 0, vehicles: 0, driven: 0, remote: 0, version: 'capture' };
    const panel = new DevPanel({ renderer: { info, domElement: document.createElement('canvas') }, scene: { traverse() {} }, net: { stats: {}, status: 'offline', peers: new Map() }, quality: { scale: 1, mode: 'auto', hz: 60, info: () => ({}) }, world: () => world, system: () => ({}), toast() {}, close: () => panel.setMode(0) });
    window.__devpanel = panel;
    for (let i = 0; i < 60; i++) { prof.frame(performance.now()); prof.end(); }
    panel.setMode(2);
    panel.update(performance.now() + 2000);
    await frames(4);
  },
  /**
   * arg 'key' or 'expired': a Brock Commons lease saved without its key, which the save cleaner backfills, picked in the detail page.
   * '&bag=<k:id,...>&pick=<id>': a backpack of just those items (k defaults to catch, a trailing * is shiny), with one picked.
   * '&pieces=<piece id>[*n],...': closet pieces (n copies each); '&pick=piece' picks the first one's stack. A piece id
   * 'quest' is a stand-in bound quest scarf (src 'quest', granted with a q key) added to the catalog for the capture.
   * '&wear=<piece id>,...' wears those closet pieces in that order (economy/closet.js wearPiece); '&pick=<piece id>' picks that piece's stack.
   */
  async inventory(arg) {
    localStorage.clear();
    await parcelLevel();
    const only = q.get('bag')?.split(',').map((s) => { const [k, id] = s.includes(':') ? s.split(':') : ['catch', s]; return [k, id.replace('*', ''), id.endsWith('*') ? 1 : 0]; });
    const bag = (only || [['catch', 'coho', 0, 2], ['catch', 'herring'], ['catch', 'rockfish', 1, 3], ['fungi', 'oyster'], ['box', 'tidewater'], ['catch', 'compass']])
      .map(([k, id, shiny, q], i) => ({ k, id, ...(shiny ? { shiny: 1 } : {}), ...(q ? { q } : {}), u: i + 1, at: i, ...(id === 'compass' ? { bal: 315 } : {}) }));
    const award = arg === 'award' || arg === 'badge';
    if (award) bag.push(...AWARD_ITEMS.map((e, i) => ({ ...e, u: bag.length + i + 1, at: 10 + i })));
    const [{ fresh }, { store }, { HOME }] = await Promise.all([import('../src/economy/actions.js'), import('../src/core/store.js'), import('../src/economy/prices.js')]);
    const day = 24 * 3600e3, until = Date.UTC(2026, 11, 6) + (arg === 'expired' ? -2 * day : 3 * HOME.week);
    const home = arg && !award && arg !== 'parcelnudge' ? { ...fresh().home, unit: 'brock', since: until - (arg === 'expired' ? 2 : 4) * HOME.week, until } : fresh().home;
    if ((q.get('pieces') || '').split(',').some((s) => s.split('*')[0] === 'quest')) {
      const { PIECE } = await import('../src/player/cosmeticdata.js');
      PIECE.quest = { id: 'quest', box: 'homecoming', band: 2, slot: 'acc', name: 'Homecoming Scarf', base: 'scarf', pattern: 'stripe', c: ['#f2a900', '#002145'], trim: null, src: 'quest' };
    }
    const pieces = (q.get('pieces') || '').split(',').filter(Boolean).flatMap((s) => { const [id, n = 1] = s.split('*'); return Array.from({ length: +n }, () => id); })
      .map((id, i) => ({ u: 'cap' + String(i).padStart(5, '0'), id, s: i * 37, at: i, ...(id === 'quest' ? { q: 'homecoming-2026:scarf' } : {}) }));
    store.set('ledger.base', { ...fresh(), wallet: { cents: 4250, owned: [] }, backpack: { ...fresh().backpack, next: bag.length + 1, items: bag }, home, ...(pieces.length ? { closet: { v: 2, pieces } } : {}) });
    const [{ Inventory }, { bagItemModel }, { PIECE }, { pieceModel }, { pieceView }] = await Promise.all([import('../src/ui/inventory/inventory.js'), import('../src/ui/inventory/itemmodel.js'),
      import('../src/player/cosmeticdata.js'), import('../src/player/garments.js'), import('../src/ui/parcels/pieceshot.js')]);
    const pieceShot = (id, c, w, s) => ({ object: pieceModel(PIECE[id], { c, w, s }), view: pieceView(PIECE[id]) });
    const { wearPiece } = await import('../src/economy/closet.js');
    let fit = (q.get('wear') || '').split(',').filter(Boolean).map((id) => pieces.find((x) => x.id === id)).filter(Boolean).reduce((f, x) => wearPiece(f, [x.id, null, 0, x.s, x.u]), {});
    const nudged = arg === 'parcelnudge', inv = new Inventory({ model: (e) => bagItemModel(e, null), pieceShot, close() {}, fit: () => fit, wear: (f) => { fit = f; }, ...(nudged ? { parcelNew: () => true, tools: () => [{ id: 'rod', name: 'Fishing rod', verb: 'Equip' }, { id: 'parcels', name: 'Parcels', verb: 'Open' }, { id: 'notebook', name: 'Notebook', verb: 'Open' }] } : {}) });
    document.body.append(inv.root);
    if (q.has('shortcuts')) window.inventory = inv;
    inv.root.hidden = false;
    inv.show(true);
    if (award) inv.pick(inv.groups.find((g) => g.kind === 'award' && g.list[0].id === (arg === 'badge' ? 'badge' : 'trophy')));
    else if (arg === 'graded') inv.pick(inv.groups.find((g) => g.list[0].id === 'coho'));
    else if (nudged) {
      inv.setTab('tools');
      inv.root.querySelector('[data-tab="tools"]').scrollIntoView({ inline: 'center' });
    }
    else if (arg) inv.pick(inv.groups.find((g) => g.kind === 'key'));
    else if (q.get('pick') === 'piece') inv.pick(inv.groups.find((g) => g.kind === 'piece'));
    else if (q.get('pick') && PIECE[q.get('pick')]) inv.pick(inv.groups.find((g) => g.kind === 'piece' && g.p?.id === q.get('pick')));
    else if (q.get('pick')) inv.pick(inv.groups.find((g) => g.list[0].id === q.get('pick').replace('*', '') && g.shiny === q.get('pick').endsWith('*')));
    await frames(4);
  },
  /**
   * A residence's leasing office (activities/residences/lease.js): arg '<residence>[@board|@mail]' (default vanier@board);
   * '&home=<unit>@<building>' seeds a live lease there, '&pick=<unit>@<building>' picks on the board.
   */
  async lease(arg = 'vanier') {
    localStorage.clear();
    const [id, kind = 'board'] = arg.split('@'), [hu, hb] = (q.get('home') || '').split('@'), [pu, pb] = (q.get('pick') || '').split('@');
    const [{ fresh }, { store }, { HOME }] = await Promise.all([import('../src/economy/actions.js'), import('../src/core/store.js'), import('../src/economy/prices.js')]);
    const until = Date.now() + 3 * HOME.week - 5 * 3600e3;
    store.set('ledger.base', { ...fresh(), wallet: { cents: 31200, owned: [] }, home: hu ? { ...fresh().home, unit: hu, b: hb, since: until - 4 * HOME.week, until } : fresh().home });
    const [{ LeaseSheet }, { RESIDENCE }, { account }] = await Promise.all([import('../src/activities/residences/lease.js'), import('../src/activities/residences/homedata.js'), import('../src/net/account.js')]);
    Object.assign(account, { id: 'capture-account', name: 'Sam Resident' });
    const sheet = new LeaseSheet({ player: { pos: { x: 0, z: 0 } }, toast() {}, resume() {} });
    sheet.show({ res: RESIDENCE[id], kind, x: 0, z: 0 });
    if (pu) {
      sheet.pick = { unit: pu, b: pb || null };
      sheet.render();
    }
    if (q.has('homekeys')) window.homeFixture = { sheet };
    await frames(2);
  },
  /**
   * The rod card (activities/fishing/rodcard.js): arg 'peek' (a stall's focused rod, default), 'swap' (the rod quickswap),
   * 'tools' (the backpack's Tools), each on the Predator rig, or 'sheet' (every rod's card side by side, as a stall shows
   * it); '&rod=<id>' picks another rod, '&touch=1' the touch layout; '&aboard=<m/s>' opens Tools seated in a boat at that
   * speed (offshore.js rodWhy).
   */
  async rods(arg) {
    localStorage.clear();
    const q = new URLSearchParams(location.search), id = q.get('rod') || 'predator';
    const [{ ROD, RODS }, { rodCard, RodPeek }, { TOUCH }] = await Promise.all([import('../src/activities/fishing/roddata.js'), import('../src/activities/fishing/rodcard.js'), import('../src/core/quality.js')]);
    if (TOUCH) {
      document.head.insertAdjacentHTML('beforeend', '<link rel="stylesheet" href="touch.css">');
      document.documentElement.classList.add('touch');
      document.body.classList.add('touch');
    }
    document.body.style.background = '#47617a';
    const hud = Object.assign(document.createElement('div'), { id: 'hud' });
    document.body.append(hud);
    if (arg === 'sheet') {
      hud.style.cssText = 'position:absolute;inset:0;display:grid;grid-template-columns:repeat(auto-fill,min(260px,45vw));justify-content:center;align-content:start;align-items:start;gap:12px;padding:12px;overflow:hidden';
      for (const r of [null, ...RODS]) {
        const peek = new RodPeek(hud);
        peek.show(r ?? { name: 'Starter Rod' });
        if (!r) peek.el.innerHTML = '<b>Starter Rod</b>' + rodCard(null);
        Object.assign(peek.el.style, { position: 'static', transform: 'none', animation: 'none' });
      }
      await frames(4);
      return { compiled: 0, cards: RODS.length + 1 };
    }
    if (arg === 'swap') {
      const { QuickSwap } = await import('../src/ui/kit/quickswap.js');
      const swap = new QuickSwap({ hud, id: 'rod-swap', verb: 'Equip' });
      const more = Array.from({ length: Math.max(0, +q.get('n') - RODS.length - 1) || 0 }, (_, i) => ({ id: 'x' + i, name: 'Rod ' + (RODS.length + i + 2) }));
      const list = [{ id: null, name: 'Starter Rod' }, ...RODS.map((r) => ({ id: r.id, name: r.short })), ...more].map((r) => ({ ...r, icon: 'fish', card: rodCard(ROD[r.id] ?? null) }));
      swap.show(list, list.findIndex((r) => r.id === id), () => {});
    } else if (arg === 'tools') {
      const [{ fresh }, { store }] = await Promise.all([import('../src/economy/actions.js'), import('../src/core/store.js')]);
      store.set('ledger.base', { ...fresh(), wallet: { cents: 4250, owned: RODS.map((r) => r.id) } });
      const [{ Inventory }, { rodWhy }] = await Promise.all([import('../src/ui/inventory/inventory.js'), import('../src/activities/fishing/offshore.js')]);
      const aboard = q.get('aboard'), why = aboard == null ? undefined : () => rodWhy({ boat: true, driving: true, speed: +aboard }) || null;
      const gear = [{ id: 'rod', name: 'Fishing rod', verb: 'Equip', card: rodCard(null), why, use() {} }, ...RODS.map((r) => ({ id: 'rod-' + r.id, name: r.name, verb: 'Equip', card: rodCard(r), why, use() {} }))];
      const state = q.get('mastery');
      let mastery;
      if (state) {
        for (const tool of gear) {
          const shot = await MODEL.rod(tool.id.split('-')[1] || 'starter');
          shot.object.rotation.z = Math.PI / 4;
          tool.shot = () => shot;
        }
        const { masteryAction } = await import('../src/activities/fishing/mastery.js');
        const rods = { predator: { xp: 1460, path: q.get('path') || 'momentum', rank: state === 'reset' ? 3 : 2 } };
        if (state === 'new') rods.predator = { xp: 1460, rank: 0 };
        if (state === 'progress') rods.predator = { xp: 600, rank: 0 };
        if (state === 'reset') rods.predator.xp = 10820;
        mastery = async (op, view) => masteryAction(rods, state === 'low' ? 1 : 2, Date.now(), { op, ...view });
      }
      const inv = new Inventory({ model: () => null, close() {}, tools: () => gear, mastery });
      document.body.append(inv.root);
      inv.root.hidden = false;
      inv.show(true);
      if (state) inv.setTab('tools');
      inv.pick(inv.groups.find((g) => g.key === 'tool:rod-' + id));
      if (state) {
        const { pushEsc } = await import('../src/core/escape.js');
        pushEsc(() => inv.onEsc());
        addEventListener('keydown', (e) => {
          if (e.target.closest?.('input, textarea, select, [contenteditable]')) return;
          if (inv.onKey(e)) e.preventDefault();
          e.stopImmediatePropagation();
        }, true);
        inv.detail.querySelector('[data-act=mastery]').click();
        await frames(2);
        if (state === 'reset') inv.detail.querySelector('[data-review]').click();
        if (q.has('n')) inv.detail.querySelector(`[data-n="${Number(q.get('n'))}"]`)?.click();
        if (q.has('armed')) {
          await document.fonts.ready;
          await frames(20);
          inv.detail.querySelector('[data-op]')?.click();
        }
      }
    } else {
      new RodPeek(hud).show(ROD[id]);
    }
    await frames(4);
  },
  /** The fishing HUD over a bobber (activities/fishing/fishhud.js): arg 'jig' (the jig falling through the green), 'sink' (sinking toward a snag), 'nib' (a nibble on the jig), 'dead' (a line out with no bait) or, on a Deep-Sea line (fishing.js deadLine), 'reelin' (the server holds no line, the bait still on) or 'baitlost' (a fish took it). */
  async fishhud(arg = 'jig') {
    const { fishHud, paintTackle } = await import('../src/activities/fishing/fishhud.js');
    document.body.style.background = '#3f6f86';
    const hud = Object.assign(document.createElement('div'), { id: 'hud' });
    document.body.append(hud);
    const el = fishHud(hud), at = 'translate(' + innerWidth / 2 + 'px,' + innerHeight / 2 + 'px)';
    if (arg === 'dead' || arg === 'reelin' || arg === 'baitlost') {
      const [{ Fishing }, { ROD }] = await Promise.all([import('../src/activities/fishing/fishing.js'), import('../src/activities/fishing/roddata.js')]);
      const f = { equipped: true, state: 'wait', wet: true, bait: null, castRod: arg === 'dead' ? null : ROD.deep, gear: arg === 'baitlost' || arg === 'dead' ? 'bare' : 'bait' };
      el.dead.hidden = false;
      el.dead.style.transform = at;
      el.deadName.textContent = Fishing.prototype.deadLine.call(f);
    } else {
      const tk = { jig: { k: 'jig drop', v: 0.22, g: 0.41 }, sink: { k: 'jig warn', v: 0.86, g: 0.41 }, nib: { k: 'jig drop nib', v: 0.3, g: 0.41 } }[arg];
      el.tackle.hidden = false;
      el.tackle.style.transform = at;
      paintTackle(el, { name: 'Jig', ...tk });
    }
    await frames(4);
  },
  /**
   * The Deep-Sea drop's free-spool meter (ui/kit/meter.js SpoolMeter) painted by the real Fishing.spoolHud over open
   * water: arg 'drop' (cast, no hold yet), 'hold' (the second hold running), 'hot' (that hold near its overrun), 'set'
   * (the drift set it past the band-4 mark), 'tangle' (a hold past the tick, with its toast), 'late' (set at band 4, then the server's dd corrected it to band 0) or 'tip' (the first-use tip
   * over 'hold'). Reports the painted label, classes and parts (`paint`). 'live' plays it: hold the mouse, a touch or
   * Space to let line run; once it sets, a press starts the next drop (window.spoolLog lists each drop's holds and band).
   */
  async spool(arg = 'hold') {
    localStorage.clear();
    const [{ Fishing }, { SpoolMeter }, { spoolOf, DROP_END }, { ROD }, { serverNow }, { Tips }, { fillToast }, { TOUCH }] = await Promise.all([import('../src/activities/fishing/fishing.js'), import('../src/ui/kit/meter.js'), import('../src/activities/fishing/depth.js'), import('../src/activities/fishing/roddata.js'), import('../src/net/account.js'), import('../src/ui/tips.js'), import('../src/ui/toast.js'), import('../src/core/quality.js')]);
    if (TOUCH) {
      document.head.insertAdjacentHTML('beforeend', '<link rel="stylesheet" href="touch.css">');
      document.documentElement.classList.add('touch');
      document.body.classList.add('touch');
    }
    document.body.style.background = 'linear-gradient(#a9c7d8 0 30%, #6d9db0 30%, #1d4a62)';
    document.body.insertAdjacentHTML('beforeend', '<div id="hud"><div id="toast" class="ui-toast" hidden></div><div id="corner"><div id="tip-stack" aria-live="polite"></div></div></div>');
    const hud = document.getElementById('hud'), meter = new SpoolMeter(hud, 'fish-drop', 'Drop');
    if (arg === 'live') {
      let f = null, held = false;
      const log = (window.spoolLog = []), start = () => {
        const at = serverNow() + 300;
        f = { state: 'wait', castRod: ROD.deep, wet: true, bait: { line: { at, dp: 1 } }, castAt: at, holds: [], dropSet: null };
      };
      const press = (on) => {
        if (on === held) return;
        held = on;
        if (!f || (on && f.dropSet && serverNow() - f.dropSet.at > 600)) return on && start();
        const t = Math.round(serverNow() - f.castAt), last = f.holds.at(-1);
        if (f.dropSet) return;
        if (on) f.holds.push([t, null]);
        else if (last && last[1] == null) last[1] = Math.max(t, last[0] + 1);
      };
      addEventListener('pointerdown', () => press(true));
      addEventListener('pointerup', () => press(false));
      addEventListener('keydown', (e) => e.code === 'Space' && press(true));
      addEventListener('keyup', (e) => e.code === 'Space' && press(false));
      const tick = () => {
        if (f) {
          const since = serverNow() - f.castAt;
          if (!f.dropSet) {
            const sp = spoolOf(f.holds, since);
            if (sp.tangle || since >= DROP_END) {
              const last = f.holds.at(-1);
              if (last && last[1] == null) last[1] = Math.max(Math.round(since), Math.ceil(sp.stop) + 1);
              f.dropSet = { ...sp, at: serverNow() };
              log.push({ holds: f.holds.map((h) => h.slice()), band: sp.band, depth: Math.round(sp.depth), tangle: sp.tangle });
            }
          }
          meter.paint(Fishing.prototype.spoolHud.call(f));
        } else meter.paint({ v: 0, label: 'Drop' });
        requestAnimationFrame(tick);
      };
      tick();
      await frames(4);
      return { live: true };
    }
    const S = {
      drop: { since: 800, holds: [] },
      hold: { since: 1900, holds: [[700, 1540], [1720, null]] },
      hot: { since: 2340, holds: [[700, 1540], [1720, null]] },
      set: { since: 3300, holds: [[700, 1540], [1720, 2360], [2540, 3070]], set: true },
      tangle: { since: 2500, holds: [[700, 1540], [1720, 2424]], set: true },
      late: { since: 3800, holds: [[700, 1540], [1720, 2360], [2540, 3070]], set: true, dd: 0 },
      tip: { since: 1900, holds: [[700, 1540], [1720, null]] },
    }[arg];
    const at = serverNow() - S.since, f = { state: 'wait', castRod: ROD.deep, wet: true, bait: { line: { at, dp: 1 } }, castAt: at, holds: S.holds, dropSet: S.set ? spoolOf(S.holds) : null, dropBand: S.dd ?? null };
    const paint = Fishing.prototype.spoolHud.call(f);
    meter.paint(paint);
    if (arg === 'tangle') {
      const toast = document.getElementById('toast');
      fillToast(toast, 'Overrun · still fishing');
      toast.hidden = false;
    }
    if (arg === 'tip') new Tips(() => {}).show('drop');
    await frames(4);
    return { paint, cls: meter.el.className, text: meter.el.textContent, box: meter.el.getBoundingClientRect().toJSON() };
  },
  /**
   * A Fabled fight's reel over the bobber (activities/fishing/fishhud.js paintReel), no creature in frame: arg a stage
   * or state, 'hooked' (stage 1), 'sounding', 'fray' (the line fraying in the sounding band's red), the signature stages
   * 'coils' (Caddy), 'ink' (Kraken), 'bite' (Old Jaws) and 'pinch' (Hoarder), 'veiled' (a signature stage before the
   * creature is named), 'breach', 'final' or 'run' (a final-stage run), each with its cue and the hint under it, and
   * 'hooked' with the first-fight tip ('&tip=0' leaves it out). Reports each part's box (`parts`).
   */
  async fabledhud(arg = 'hooked') {
    localStorage.clear();
    const [{ fishHud, paintReel, RAIL_FISH }, { newFabledFight, phaseOf, sweepTo, fabledHint, VEILED }, { catchOf, TIER_COLORS }, { Tips }, { TOUCH }] = await Promise.all([import('../src/activities/fishing/fishhud.js'), import('../src/activities/fishing/fabled.js'), import('../src/activities/fishing/fishloot.js'), import('../src/ui/tips.js'), import('../src/core/quality.js')]);
    if (TOUCH) {
      document.head.insertAdjacentHTML('beforeend', '<link rel="stylesheet" href="touch.css">');
      document.documentElement.classList.add('touch');
      document.body.classList.add('touch');
    }
    document.body.style.background = '#3f6f86';
    document.body.insertAdjacentHTML('beforeend', '<div id="hud"><div id="corner"><div id="tip-stack" aria-live="polite"></div></div></div>');
    const hud = document.getElementById('hud'), el = fishHud(hud, document.getElementById('corner'));
    const fab = { coils: 'caddy', ink: 'kraken', bite: 'oldjaws', pinch: 'hoarder', veiled: 'caddy' }[arg] || 'caddy';
    const c = catchOf(fab, 1500), m = newFabledFight({ ...c, line: { id: fab, kg: 1500, rod: 'surf', sr: [0.5, 0.5, 0.5, 0.5] } }, () => 0.5);
    const S = {
      hooked: { phase: 1, prog: 0.42, inside: true, cue: ['phase', 'Hooked!', 'phase'] },
      sounding: { phase: 2, prog: 0.55, tension: 0.52, fish: 0.06, zone: 0.02, band: true, inside: true, cue: ['phase', 'Sounding!', 'phase'] },
      fray: { phase: 2, prog: 0.5, tension: 0.84, fish: 0.06, zone: 0.02, red: true, cue: ['fray', 'Line fraying!', 'warn'] },
      coils: { phase: 3, prog: 0.5, coil: { dir: 1, t: 1, held: 0 }, pull: 1, rod: -0.2, inside: true, cue: ['coil', 'Coiling!', 'warn'] },
      ink: { phase: 3, prog: 0.48, ink: 2, fake: true, pull: 0.8, rod: 0, inside: true, cue: ['ink', 'Ink!', 'warn'] },
      bite: { phase: 3, prog: 0.5, thrash: 0.5, tension: 0.55, inside: true, cue: ['thrash', 'Slack!', 'run'] },
      pinch: { phase: 3, prog: 0.5, thrash: 0.5, tension: 0.55, inside: true, cue: ['thrash', 'Slack!', 'run'] },
      veiled: { phase: 3, prog: 0.5, coil: { dir: -1, t: 1, held: 0.2 }, pull: -1, rod: 0.9, inside: true, cue: ['coil', VEILED.coil, 'warn'] },
      breach: { phase: 4, prog: 0.62, run: 0.4, tension: 0.4, fish: 0.7, cue: ['breach', 'Let go!', 'breach'] },
      final: { phase: 5, prog: 0.66, stamina: 0.25, zoneH: 0.24 * 0.85, inside: true, cue: ['phase', 'Final pull!', 'phase'] },
      run: { phase: 5, prog: 0.6, run: 1, tension: 0.78, fish: 0.86, zone: 0.45, zoneH: 0.24 * 0.85, cue: ['run', 'Ease off!', 'run'] },
    }[arg];
    if (!S) throw new Error('unknown Fabled HUD state ' + arg);
    const { cue, ...st } = S;
    Object.assign(m, { fish: 0.5, zone: 0.38, tension: 0.2, run: 0, warn: false, pull: 0, rod: 0 }, st);
    m.show = m.ink > 0 && m.fake ? -m.pull : m.pull;
    el.reel.style.setProperty('--tier', TIER_COLORS[m.tier]);
    el.fishEl.innerHTML = RAIL_FISH[5];
    el.reel.className = 'tier5 fight legend fabled';
    el.reel.hidden = false;
    el.reel.style.transform = 'translate(' + Math.round(innerWidth / 2) + 'px,' + Math.round(innerHeight * 0.58) + 'px)';
    paintReel(el, m, phaseOf(m, arg !== 'veiled'), sweepTo(m));
    el.alert.textContent = cue[1];
    el.alert.className = 'fr-alert ' + cue[2];
    const hint = fabledHint(cue[0], m, TOUCH);
    if (hint) el.alert.append(Object.assign(document.createElement('small'), { textContent: hint }));
    if (arg === 'hooked' && q.get('tip') !== '0') new Tips(() => {}).show('fabled');
    await frames(4);
    const box = (e) => { const r = e?.getBoundingClientRect(); return r && r.width ? [r.x, r.y, r.width, r.height].map(Math.round) : null; };
    const parts = { prog: box(el.prog.parentElement), pips: box(el.pips[0].parentElement), track: box(el.reel.querySelector('.fr-track')), zone: box(el.zoneEl), fish: box(el.fishEl), dir: box(el.dirs.find((d) => d.classList.contains('on'))), alert: box(el.alert), tip: box(document.querySelector('#tip-stack aside')) };
    return { parts: Object.fromEntries(Object.entries(parts).filter(([, v]) => v)), hint };
  },
  /**
   * The catch streak chip in the corner stack (activities/fishing/fishhud.js streakChip): arg '<rod>:<sk>' steps joined
   * by '>', each repainting the same chip as fishing.js does (rod 'starter' is the starter rod), e.g. 'glass:8>glass:0'
   * (a reset) or 'glass:8>surf:8' (a swap). '&hand=<n>' shows a spoon's hot hand of n over the bobber, '&tip=1' the first-use tip
   * as fishing.js fires it (only while the chip shows), '&bg=sky|water|night' a bright sky or lake behind it.
   */
  async fishstreak(arg = 'glass:4') {
    localStorage.clear();
    const [{ fishHud, paintTackle, streakChip, paintStreak }, { ROD }, { Tips }, { TOUCH }] = await Promise.all([import('../src/activities/fishing/fishhud.js'), import('../src/activities/fishing/roddata.js'), import('../src/ui/tips.js'), import('../src/core/quality.js')]);
    if (TOUCH) {
      document.head.insertAdjacentHTML('beforeend', '<link rel="stylesheet" href="touch.css">');
      document.documentElement.classList.add('touch');
      document.body.classList.add('touch');
    }
    document.body.style.background = { sky: 'linear-gradient(#cfe6f7, #f4f8fb)', water: 'linear-gradient(#5c8fa8, #1f4a5e)', night: '#0a1424' }[q.get('bg')] ?? '#3f6f86';
    document.body.insertAdjacentHTML('beforeend', '<div id="hud"><div id="corner"><div id="tip-stack" aria-live="polite"></div><div id="speedo" class="ui-hudtext on"><b>0</b><span class="ui-hudcap">km/h</span></div></div></div>');
    const hud = document.getElementById('hud'), el = fishHud(hud, document.getElementById('corner')), shown = [];
    for (const step of arg.split('>')) {
      const [id, sk] = step.split(':'), c = streakChip(id === 'starter' ? null : ROD[id], +sk);
      el.streak.hidden = !c;
      if (c) paintStreak(el, c);
      shown.push(c ? String(c.n) : 'none');
    }
    if (q.get('hand') != null) {
      const full = ROD.glass.tackle.full, n = +q.get('hand');
      el.tackle.hidden = false;
      el.tackle.style.transform = 'translate(' + innerWidth / 2 + 'px,' + innerHeight / 2 + 'px)';
      paintTackle(el, { k: 'hot' + (n >= full ? ' full' : ''), name: 'Hot hand', v: n / full });
    }
    if (q.get('tip') && !el.streak.hidden) new Tips(() => {}).show('streak');
    await frames(4);
    return { tip: !!document.querySelector('#tip-stack .ui-nudge'), shown: shown.join(' > '), text: el.streak.hidden ? '' : el.streak.textContent };
  },
  /**
   * Game terms (ui/kit/terms.js, ui/kit/termdata.js) styled in copy: the real tips that name grades, tiers and mechanics in the
   * corner stack, a toast and a paper card, over a bright sky or a lake ('&bg=sky|water'; '&touch=1' for the touch HUD).
   */
  async terms() {
    localStorage.clear();
    const [{ Tips }, { fillToast }, { markTerms }, { TOUCH }] = await Promise.all([import('../src/ui/tips.js'), import('../src/ui/toast.js'), import('../src/ui/kit/terms.js'), import('../src/core/quality.js')]);
    if (TOUCH) {
      document.documentElement.classList.add('touch');
      document.body.classList.add('touch');
    }
    document.body.style.background = { sky: 'linear-gradient(#cfe6f7, #f4f8fb)', water: 'linear-gradient(#5c8fa8, #1f4a5e)' }[q.get('bg')] ?? 'linear-gradient(#cfe6f7, #f4f8fb)';
    document.body.insertAdjacentHTML('beforeend', '<div id="hud"><div id="toast" class="ui-toast" style="top:auto;bottom:calc(var(--ui-edge) + 112px)"></div><div id="corner"><div id="tip-stack" aria-live="polite"></div></div></div>'
      + '<div class="ui-print ui-panel" style="position:fixed;left:16px;bottom:16px;max-width:300px;padding:12px"><p style="margin:0">Common, Uncommon, Rare, Epic, Legendary and Fabled fish. A Nice, Great or Excellent catch builds your streak.</p></div>');
    fillToast(document.getElementById('toast'), 'Your last line was snagged · cut it');
    document.getElementById('toast').hidden = false;
    for (const id of ['streak', 'heavy', 'gear', 'research', 'snag']) new Tips(() => {}).show(id);
    markTerms(document.querySelector('.ui-print'));
    await frames(4);
    return { terms: document.querySelectorAll('.ui-term').length };
  },
  async feedback(kind) {
    const [{ Feedback }, { TOUCH }] = await Promise.all([import('../src/ui/feedback.js'), import('../src/core/quality.js')]);
    if (TOUCH) {
      document.head.insertAdjacentHTML('beforeend', '<link rel="stylesheet" href="touch.css">');
      document.documentElement.classList.add('touch');
      document.body.classList.add('touch');
    }
    const fb = new Feedback({ can: () => true, context: () => ({ place: 'Gordon Shrum Building, University Boulevard' }), opened() {}, closed() {}, toast() {} });
    fb.show();
    if (kind) fb.pick(kind);
    await new Promise((done) => setTimeout(done, 400));
    await frames(4);
  },
  /**
   * Chat open with the command list (ui/chatcmds.js): every command after / (no arg), names for /pay (name), the pick list
   * an ambiguous name raises (pick), or in Nearby a line that @mentions you highlighted under the @ names list (at).
   */
  async chatcmds(arg) {
    localStorage.clear();
    const [{ Chat }, { chatCommands }, { TOUCH }] = await Promise.all([import('../src/net/chat.js'), import('../src/ui/chatcmds.js'), import('../src/core/quality.js')]);
    if (TOUCH) {
      document.documentElement.classList.add('touch');
      document.body.classList.add('touch');
    }
    document.body.insertAdjacentHTML('beforeend', '<div id="hud"><div id="chat"><ol id="chat-log"></ol><input id="chat-input" class="ui-input" autocomplete="off" spellcheck="false" placeholder="Say something to everyone here · Enter to send, Esc to cancel"></div></div>');
    const people = [['LUCA4K2', 'Lucas Chan'], ['LUNA7Q3', 'Luna Park'], ['SAMX2M8', 'Sam'], ['SAMR9P4', 'Sam'], ['MAYA3H6', 'Maya']];
    const friends = new Map(people.slice(0, 2).map(([code, name]) => [code, { code, name }]));
    const net = { kind: 'relay', status: 'online', on() {}, send() {}, peers: new Map(people.map(([code, name], i) => [i, { code, name, state: { x: (arg === 'at' ? 10 : 20) * i, z: 0 } }])) };
    const social = { code: 'ME7Q4KX', ready: true, friends, incoming: [], threads: [], online: new Map([...friends.keys()].map((c) => [c, {}])), listen() {},
      relation: (c) => (friends.has(c) ? 'friend' : null), isFriend: (c) => friends.has(c), name: (c) => friends.get(c)?.name || null };
    const safety = { onMute() {}, isMuted: () => false, hear() {}, show: (t) => t, reported: new Set() };
    const chat = new Chat({ net, players: { say() {}, clearBubbles() {} }, safety, enabled: true, name: () => 'Andrew', onClose() {}, tips: null });
    chat.command('p', () => {});
    chatCommands({ chat, social, safety, net, people: { dist: (x, z) => Math.hypot(x, z) }, toast() {}, tips: null, party: {}, flip: {}, bank: {}, emotes: {}, call() {}, ping() {}, profile() {}, phone() {} });
    if (arg === 'at') {
      chat.setScope('local');
      chat.add('Lucas Chan', 'who has a spare rod', 'peer', 'LUCA4K2', 'LUCA4K2', 'local');
      chat.add('Maya', '@Andrew grab the rod by the pier?', 'peer', 'MAYA3H6', 'MAYA3H6', 'local', true);
      chat.add('Sam', '@Maya on my way', 'peer', 'SAMX2M8', 'SAMX2M8', 'local');
    } else chat.add('Maya', 'anyone fishing at spanish banks?', 'peer', 1, 'MAYA3H6');
    chat.open();
    const type = (v) => { chat.input.value = v; chat.input.dispatchEvent(new Event('input')); };
    if (arg === 'pick') {
      type('/msg sa meet at the nest');
      chat.run(chat.input.value);
    } else type(arg === 'at' ? 'ok @sa' : arg === 'name' ? '/pay lu' : '/');
    await frames(4);
  },
  /** The Bank form as /pay opens it: friend, amount and memo filled in, waiting on Send and Confirm. */
  async bank() {
    localStorage.clear();
    const [{ Phone }, { bankApp }, { TOUCH }] = await Promise.all([import('../src/ui/phone/phone.js'), import('../src/ui/phone/bank.js'), import('../src/core/quality.js')]);
    if (TOUCH) {
      document.documentElement.classList.add('touch');
      document.body.classList.add('touch');
    }
    const friends = new Map([['LUCA4K2', { code: 'LUCA4K2', name: 'Lucas Chan' }], ['MAYA3H6', { code: 'MAYA3H6', name: 'Maya' }]]);
    const social = { friends, name: (c) => friends.get(c)?.name || null, listen() {} };
    const transfers = { open: [], history: [], waiting: [], verified: true, left: 500000, listen() {}, refresh() {} };
    const root = Object.assign(document.createElement('div'), { id: 'phone' });
    document.body.append(root);
    const phone = new Phone({ root, place: 'UBC', name: () => 'Andrew', look: () => null, isOut: () => true, putAway() {}, buzz() {}, play() {} });
    const bank = bankApp({ transfers, social, mask: (t) => t, open() {} });
    phone.addApp(bank);
    root.classList.add('held-in');
    bank.compose('LUCA4K2', 'send', { c: 1250, memo: 'lunch' });
    phone.openApp('bank');
    await frames(4);
  },
  /** The Mod app as a mod: the Players tab after a search (no arg; the first row tracked), the Log tab (log), or the print queue: prints (in review), printsreject (a reason picked next), printsok (approved images), printsrevoke (its confirm sheet), printsview (the first print enlarged), printsviewreject (its reasons), the Market tab: market (sales), marketdone (scrolled to a reversed sale), marketwhy (a reason picked next), marketsheet (the reversal confirm), from stand-in answers. */
  async mod(arg = 'find') {
    localStorage.clear();
    const failed = arg === 'failedban' || arg === 'failedrevoke';
    if (failed) arg = arg === 'failedban' ? 'case' : 'listing';
    let plays = 0;
    const writes = [];
    const [{ Phone }, { modPanelApp }, { account }, { staffTrack }] = await Promise.all([import('../src/ui/phone/phone.js'), import('../src/ui/phone/modpanel.js'), import('../src/net/account.js'), import('../src/net/locate.js')]);
    const now = Date.now();
    const focus = { case: 'auto&focus=29', group: 'reports&focus=TARA7Q2', listing: 'prints&focus=b1b2c3d4e5f60718' }[arg];
    if (focus) history.replaceState(null, '', location.pathname + '?mod=' + focus);
    const answers = {
      find: { players: [{ code: 'TARA7Q2', name: 'Tara', role: null, online: true }, { code: 'TARO5K9', name: 'Taro', role: null, online: true }, { code: 'TAR3M8B', name: 'Tarquin', role: null, online: false }] },
      audit: { actions: [
        { id: 3, at: now - 60000, actor: 'm', role: 'mod', action: 'locate', actor_name: 'Moe', actor_code: 'MOE2K4Q', target_name: 'Tara', target_code: 'TARA7Q2', detail: {} },
        { id: 2, at: now - 300000, actor: 'm', role: 'mod', action: 'kick', actor_name: 'Moe', actor_code: 'MOE2K4Q', target_name: 'Taro', target_code: 'TARO5K9', detail: {} },
        { id: 1, at: now - 3600000, actor: 'h', role: 'helper', action: 'mute', actor_name: 'Hal', actor_code: 'HAL8P3W', target_name: 'Taro', target_code: 'TARO5K9', detail: { ms: 3600000 } },
      ], page: 0, more: false },
      locate: { code: 'TARA7Q2', name: 'Tara', room: 'world', x: 100, z: -40, away: false },
      autoban: { actions: [{ id: 29, at: now - 60000, name: 'Tara', code: 'TARA7Q2', action: 'review', ms: 86400e3 }] },
      queue: { players: arg === 'group' ? [{ name: 'Tara', code: 'TARA7Q2', last: now - 60000, reports: 2, reporters: 2, reasons: [['spam', 2]], lines: ['Anyone trading?', 'Anyone trading?'] }] : [], page: 0, more: false },
      pending: { prints: [
        { id: 'a1b2c3d4e5f60718', poster: 'p1', c: 2500, created_at: now - 26 * 3600e3, code: 'JUNE4K2', name: 'June', role: null, reports: 0, others: {}, rejected: 0 },
        { id: 'b1b2c3d4e5f60718', poster: 'p2', c: 12000, created_at: now - 3 * 3600e3, code: 'RIO7M3Q', name: 'Rio', role: null, reports: 2, others: { open: 1, pending: 1 }, rejected: 1 },
        { id: 'c1b2c3d4e5f60718', poster: 'p3', c: 500, created_at: now - 600000, code: 'ASH2P8W', name: 'Ash', role: null, reports: 0, others: {}, rejected: 0 },
      ], page: 0, more: false },
      approved: { images: [
        { hash: 'f'.repeat(64), poster_id: 'p4', at: now - 2 * 86400e3, code: 'RIO7M3Q', name: 'Rio', role: null, sold: 3, reports: 2 },
        { hash: 'e'.repeat(64), poster_id: 'p5', at: now - 5 * 86400e3, code: 'JUNE4K2', name: 'June', role: null, sold: 1, reports: 0 },
      ], page: 0, more: false },
      market: { trades: [
        { id: 'd1b2c3d4e5f60718', item: { k: 'catch', id: 'tyee', kg: 20 }, name: 'Tyee salmon', c: 11200, ref: 5600, fee: 1120, sold: now - 40 * 60000, state: 'paid', seller: { name: 'June', code: 'JUNE4K2', role: null }, buyer: { name: 'Rio', code: 'RIO7M3Q', role: null }, reversal: null, holds: 'held' },
        { id: 'e1b2c3d4e5f60718', item: { decor: 'arcade' }, name: 'Arcade cabinet', c: 48000, ref: 24000, fee: 4800, sold: now - 5 * 3600e3, state: 'paid', seller: { name: 'Ash', code: 'ASH2P8W', role: null }, buyer: { name: 'Rio', code: 'RIO7M3Q', role: null }, reversal: null, holds: 'gone' },
        { id: 'f1b2c3d4e5f60718', item: { k: 'catch', id: 'tyee', kg: 22, shiny: true }, name: 'Shiny Tyee salmon', c: 180000, ref: 61600, fee: 18000, sold: now - 26 * 3600e3, state: 'paid', seller: { name: 'Tara', code: 'TARA7Q2', role: null }, buyer: { name: 'Taro', code: 'TARO5K9', role: null }, reversal: null, holds: 'held' },
        { id: 'a9b2c3d4e5f60718', item: { k: 'fungi', id: 'matsutake', kg: 0.3 }, name: 'Matsutake', c: 9000, ref: 1800, fee: 900, sold: now - 2 * 86400e3, state: 'reversed', seller: { name: 'Tarquin', code: 'TAR3M8B', role: null }, buyer: { name: 'June', code: 'JUNE4K2', role: null },
          reversal: { why: 'scam', note: '', mode: 'full', rule: 'refund', item: 'back', refund: 9000, clawed: 8100, short: 0, at: now - 86400e3, by: 'Moe' }, holds: null },
      ], page: 0, more: false },
    };
    if (arg === 'listing') answers.approved.images.length = 1;
    window.fetch = async (url, init) => {
      if (init?.method === 'POST') {
        writes.push(JSON.parse(init.body).action);
        return Response.json({ error: 'forbidden' }, { status: 403 });
      }
      const key = /prints\?state=(\w+)/.exec(String(url))?.[1] || /\/api\/admin\/(\w+)/.exec(String(url))?.[1];
      return new Response(JSON.stringify(answers[key] || {}), { status: answers[key] ? 200 : 404, headers: { 'Content-Type': 'application/json' } });
    };
    Object.assign(account, { online: true, role: failed ? 'admin' : 'mod', roles: new Map([['MOE2K4Q', 'mod']]) });
    const root = Object.assign(document.createElement('div'), { id: 'phone' });
    document.body.append(root);
    const phone = new Phone({ root, place: 'UBC', name: () => 'Moe', look: () => null, isOut: () => true, putAway() {}, buzz() {}, play() { plays++; } });
    if (focus) phone.setStatus('', true);
    const app = modPanelApp({ toast() {} });
    phone.addApp(app);
    root.classList.add('held-in');
    phone.showApp('mod', true);
    if (focus) {
      await frames(4);
      await Promise.allSettled(root.getAnimations({ subtree: true }).filter((a) => Number.isFinite(a.effect.getComputedTiming().endTime)).map((a) => a.finished));
      const all = root.querySelector('[data-act="all"]');
      if (!all || !root.querySelector('.mp-item') || writes.length) throw new Error('Expected read-only moderation row');
      const hit = all.getBoundingClientRect().height;
      if (hit < parseFloat(getComputedStyle(all).getPropertyValue('--ui-hit'))) throw new Error('Short Show all hit area: ' + hit);
      if (failed) {
        root.querySelector(arg === 'case' ? '[data-act="confirm"]' : '[data-act="prevoke"]').click();
        root.querySelector('.ui-confirm .danger').click();
        await frames(4);
        if (plays || writes.length !== 1 || writes[0] !== (arg === 'case' ? 'confirm' : 'revoke')) throw new Error('Unexpected Play or moderation writes: ' + JSON.stringify({ plays, writes }));
      }
      if (arg === 'listing') paintArt(document, '.mp-art');
      return { hit, plays, writes };
    }
    phone.openApp('mod');
    await frames(2);
    const tab = root.querySelector('[data-tab="' + (arg === 'log' ? 'log' : arg.startsWith('prints') ? 'prints' : arg.startsWith('market') ? 'market' : 'find') + '"]');
    tab?.click();
    await frames(2);
    if (arg.startsWith('prints')) {
      await new Promise((r) => setTimeout(r, 100));
      if (arg === 'printsok' || arg === 'printsrevoke') root.querySelector('[data-shelf="approved"]').click();
      await new Promise((r) => setTimeout(r, 100));
      if (arg === 'printsreject') root.querySelector('[data-act="preject"]').click();
      if (arg === 'printsrevoke') root.querySelector('[data-act="prevoke"]').click();
      if (arg.startsWith('printsview')) root.querySelector('[data-zoom]').click();
      await new Promise((r) => setTimeout(r, 300));
      if (arg === 'printsviewreject') document.querySelector('[data-act="vreject"]').click();
      paintArt(document, '.mp-art, .mp-big');
    } else if (arg.startsWith('market')) {
      await new Promise((r) => setTimeout(r, 100));
      if (arg === 'marketdone') root.querySelector('.mp-item:last-child').scrollIntoView({ block: 'end' });
      else if (arg !== 'market') root.querySelector('[data-act="mrev"]').click();
      if (arg === 'marketsheet') root.querySelector('[data-act="mwhy"][data-why="scam"]').click();
    } else if (arg !== 'log') {
      await staffTrack.start('TARA7Q2', 'Tara');
      const input = root.querySelector('.mp-find input');
      input.value = 'Tar';
      input.form.requestSubmit();
    }
    await new Promise((r) => setTimeout(r, 200));
    await frames(4);
  },
  /** The staff kick screen over a Presence socket (net/social.js) on a stand-in WebSocket: window.kickTest.opened lists the sockets opened, and drop(code) closes the newest as the server would. */
  async kick() {
    localStorage.clear();
    const opened = [];
    window.WebSocket = class {
      constructor(url) {
        this.url = url;
        this.readyState = 1;
        opened.push(this);
        setTimeout(() => this.onopen?.(), 0);
      }
      send() {}
      close(code = 1000) {
        if (this.readyState === 3) return;
        this.readyState = 3;
        this.onclose?.({ code });
      }
    };
    window.fetch = async () => new Response('{}', { status: 404, headers: { 'Content-Type': 'application/json' } });
    const [{ Social }, { watchKicks }] = await Promise.all([import('../src/net/social.js'), import('../src/ui/kicked.js')]);
    watchKicks();
    const social = new Social({ where: () => null });
    social.open();
    window.kickTest = { opened, drop: (code) => opened.at(-1).close(code) };
    await frames(2);
  },
  /** The report picker in a dialog (the phone apps' Report), or inside the chat-name menu (menu), with a reason picked. */
  async report(arg) {
    const [{ reportForm, reportDialog, pickReason }, { TOUCH }] = await Promise.all([import('../src/ui/phone/reportpick.js'), import('../src/core/quality.js')]);
    if (TOUCH) {
      document.head.insertAdjacentHTML('beforeend', '<link rel="stylesheet" href="touch.css">');
      document.documentElement.classList.add('touch');
      document.body.classList.add('touch');
    }
    let root = document;
    if (arg === 'menu') {
      document.head.insertAdjacentHTML('beforeend', '<link rel="stylesheet" href="src/ui/chatmenu.css">');
      root = document.createElement('div');
      root.className = 'ui-pop chat-menu';
      root.style.left = root.style.top = '24px';
      root.dataset.side = 'bottom';
      root.style.setProperty('--x', '40px');
      root.innerHTML = '<b class="cm-name">Report Koerner Ghost</b>' + reportForm() + '<div class="cm-row"><button type="button" class="ui-btn sm ghost">Cancel</button><button type="button" class="ui-btn sm primary">Send</button></div>';
      document.body.append(root);
    } else reportDialog('Koerner Ghost');
    pickReason(root, root.querySelector('[data-reason="harassment"]'));
    await new Promise((done) => setTimeout(done, 400));
    await frames(4);
  },
  /** The phone open on Nearby (no arg, a busy room), your profile (me), its editor (edit), a stranger's (other) or a friend's (friend), Friends (friends) or the home screen (home), with stand-in players. A profile arg ending .stats scrolls to its Stats. */
  async phone(arg) {
    localStorage.clear();
    const [{ fresh }, { store }] = await Promise.all([import('../src/economy/actions.js'), import('../src/core/store.js')]);
    const pieces = [['thunderbird.l.mascot'], ['thunderbird.x.aurora'], ['thunderbird.e.crest'], ['thunderbird.e.frosh'], ['tidewater.windbreaker.solid.kelp']].map(([id], i) => ({ u: 'piece00' + i, id, w: 0.08, s: 1, at: i }));
    const awarded = String(arg).endsWith('.award');
    const bag = [{ k: 'catch', id: 'lingcod', kg: 6.2, u: 1, at: 1 }, { k: 'catch', id: 'chinook', kg: 9.4, shiny: true, u: 2, at: 2 }, ...(awarded ? AWARD_ITEMS.map((e, i) => ({ ...e, u: 3 + i, at: 3 + i })) : [])];
    store.set('ledger.base', { ...fresh(), wallet: { cents: 9120, owned: [] }, closet: { v: 2, pieces }, backpack: { ...fresh().backpack, next: 3, items: bag } });
    const [{ Phone }, { nearApp }, { profileApp }, { starterLook }, { account }, { friendsApp }, { ICONS }] = await Promise.all([import('../src/ui/phone/phone.js'), import('../src/ui/phone/near.js'),
      import('../src/ui/phone/profile.js'), import('../src/player/look.js'), import('../src/net/account.js'), import('../src/ui/phone/friends.js'), import('../src/ui/phone/icons.js')]);
    let seed = 7;
    const rng = () => ((seed = Math.imul(seed ^ (seed >>> 15), 0x2c1b3c6d) + 0x6d2b79f5) >>> 0) / 4294967296;
    const NAMES = ['Thunderbird_22', 'maya.k', 'Koerner Ghost', 'Arjun', 'wreckbeach', 'Sophie L', 'nitobe_fan', 'Jordan', 'Bus 99 Survivor', 'Priya', 'Owen', 'Lena', 'Kai', 'Imogen', 'Dev', 'Aiyana', 'Mateo', 'Hana', 'Tomas', 'Rin'];
    const players = NAMES.map((name, i) => ({ code: 'CODE' + String(i).padStart(3, '0'), name, look: starterLook(name, rng), x: (i < 8 ? 6 : 140) + i * 9, z: 4, mode: ['walk', 'sit', 'ride', 'swim'][i % 4] }));
    const friendSet = new Set(players.slice(0, 3).map((p) => p.code));
    const me = { ...starterLook('Andrew', rng), name: 'Andrew' };
    const card = { code: 'ME7Q4KX', level: 5, races: [['grandloop', 361230]], fish: [['spanish', 'big', 'sculpin', 1.42, false]], peak: 184250, worth: 172040, flip: 2500, wallet: 9120,
      bio: 'Koerner at 3am, Wreck Beach by noon', tint: 'thunderbird', showcase: awarded ? { ...AWARD_ITEMS[0], u: 3 } : { k: 'piece', u: 'piece000', id: 'thunderbird.l.mascot', w: 0.08 },
      stats: { fish: [412, 168, 57, 14, 2, 0], rod: 'surf', spot: 'spanish', races: [23, 17, 6],
        casino: [['bj', 64, 29, 18450, 12000], ['roulette', 41, 12, -9200, 7000], ['flip', 7, 4, 2500, 2500], ['liars', 3, 1, -400, 1200]] } };
    const other = { bio: 'Fishing the Spanish Banks every weekend', tint: 'tidewater', showcase: { k: 'catch', u: 4, id: 'chinook', kg: 9.4, shiny: true } };
    const listeners = [];
    const social = {
      code: 'ME7Q4KX', ready: true, friends: new Map(players.filter((p) => friendSet.has(p.code)).map((p) => [p.code, { ...p, since: Date.UTC(2026, 10, 3) }])),
      online: new Map(players.filter((p) => friendSet.has(p.code)).map((p) => [p.code, { room: 'ubc', x: p.x, z: p.z }])), incoming: [], outgoing: [], blocked: [],
      isFriend: (c) => friendSet.has(c), canWave: (c) => c !== players[1].code, wave: async () => 'ok',
      relation: (c) => (c === 'ME7Q4KX' ? 'self' : friendSet.has(c) ? 'friend' : c === 'CODE005' ? 'outgoing' : null),
      name: (c) => players.find((p) => p.code === c)?.name || null,
      listen: (t, fn) => listeners.push(fn),
      player: async (c) => (c === 'ME7Q4KX' ? card : { code: c, ...other, races: [['grandloop', 372810]], fish: [], peak: 40210, ...(c === players[0].code ? { level: 11 } : {}), ...(friendSet.has(c) ? { wallet: 3120, worth: 52000, flip: 0 } : {}),
        stats: { fish: [96, 31, 8, 1, 0, 0], rod: 'starter', spot: 'nitobe', races: [5, 4, 1], ...(friendSet.has(c) ? { casino: [['dice', 12, 5, 800, 600], ['flip', 2, 0, -400, 0]] } : {}) } }),
    };
    account.staff = new Set(['ME7Q4KX']);
    const peers = new Map(players.slice(0, 8).map((p, i) => [i, { code: p.code, name: p.name, look: p.look, state: { x: p.x, z: p.z, mode: p.mode } }]));
    const rows = new Map(players.slice(8).map((p, i) => [i, { tid: i, code: p.code, name: p.name, look: p.look, x: p.x, z: p.z }]));
    const mp = { code: null, net: { peers, status: 'live', population: players.length + 1 } };
    const list = { rows, summary: null, live: true, fresh: true, listen() {}, watch() {} };
    const find = (c) => { const p = players.find((q) => q.code === c); return p && { ...p, d: Math.hypot(p.x, p.z), here: true, where: null }; };
    const people = { dist: (x, z) => Math.hypot(x, z), find, peer: () => null };
    const root = Object.assign(document.createElement('div'), { id: 'phone' });
    document.body.append(root);
    const phone = new Phone({ root, place: 'UBC', name: () => me.name, look: () => me, isOut: () => true, putAway() {}, buzz() {}, play() {} });
    const profile = profileApp({ social, wave: social, safety: { isMuted: () => false, reported: new Set() }, flip: { busy: false }, people, message() {}, call() {}, marks: { pinned: () => false }, ping() {}, toast() {}, done() {}, open: (id) => phone.openApp(id), me: () => me });
    phone.addApp(profile);
    const hosting = String(arg).startsWith('host'), visits = hosting ? { hosting, isGuest: (code) => code === players[0].code || code === players[3]?.code, offer: (code) => (social.online.has(code) ? 'invite' : null), invite: async () => null, remove: async () => null } : null;
    phone.addApp(nearApp({ mp, social, visits, list, people, profile: (code, from) => { profile.show(code ? { code } : { self: true }, from); phone.openApp('profile'); }, message() {}, toast() {}, me: () => me }));
    phone.addApp(friendsApp({ social, wave: social, visits, me: () => me, marks: { pinned: () => false }, message() {}, toast() {}, where: () => ({ room: 'ubc', x: 0, z: 0 }), ping() {}, call() {}, profile: (code, from) => { profile.show(code ? { code } : { self: true }, from); phone.openApp('profile'); } }));
    phone.addApp({ id: 'me', name: 'My profile', icon: ICONS.me, onOpen: () => { profile.show({ self: true }); phone.openApp('profile'); } });
    if (String(arg) === 'hostparty') {
      const [{ partyApp }, { VisitCrew }] = await Promise.all([import('../src/ui/phone/party.js'), import('../src/activities/residences/visitcrew.js')]);
      const guests = [players[0], players[3]];
      const net = { room: 'realm:unit:me', status: 'online', kind: 'relay', peers: new Map(guests.map((p, i) => [i, { code: p.code, name: p.name, look: p.look, state: { x: p.x, z: p.z } }])) };
      const party = { id: null, lead: null, members: [], invites: new Map(), call: new Map(), size: 0, ready: true, canInvite: true, has: () => false, peerOf: () => null, listen() {} };
      const crew = new VisitCrew({ read: async () => ({ ok: true, members: [players[1], players[5], players[6], players[9]].map((p, i) => [p.code, p.name, i === 3 ? 0 : 1]) }) });
      await crew.refresh();
      const look = (c) => players.find((p) => p.code === c)?.look;
      phone.addApp(partyApp({ party, call: { on: false }, net, social, player: { pos: { x: 0, z: 0 } }, me: () => social.code, look, visits: { ...visits, isGuest: () => false, invite: async () => null }, crew, toast() {} }));
    }
    for (const fn of listeners) fn();
    root.classList.add('held-in');
    const [view, at] = String(arg).split('.');
    if (view === 'home') phone.home();
    else if (view === 'flip') {
      profile.show({ code: players[0].code, name: players[0].name, look: players[0].look, wager: 1250 });
      phone.openApp('profile');
    } else if (view === 'messages') {
      const { messagesApp } = await import('../src/ui/phone/messages.js');
      const thread = Array.from({ length: 40 }, (_, i) => ({ id: i + 1, from: i % 3 ? players[0].code : social.code, to: i % 3 ? social.code : players[0].code, body: 'message ' + (i + 1) + ' about the derby at Spanish Banks', at: Date.UTC(2026, 11, 6, 12, i) }));
      Object.assign(social, { threads: [], conversation: async () => thread, markRead() {} });
      const dm = messagesApp({ social, safety: { show: (t) => t, reported: new Set() }, isOpen: () => true, toast() {} });
      phone.addApp(dm);
      phone.openApp('messages');
      await dm.open(players[0].code);
    } else phone.openApp(view === 'friends' || view === 'host' ? 'friends' : view === 'hostparty' ? 'party' : 'near');
    if (view === 'hostnear' && at === 'arm') {
      await frames(2);
      root.querySelector('[data-act="remove"]')?.click();
    }
    if (view === 'me' || view === 'edit' || view === 'other' || view === 'friend') {
      await frames(2);
      root.querySelector(view === 'me' || view === 'edit' ? '.nm-me' : '[data-act="profile"][data-code="' + (view === 'friend' ? players[0].code : 'CODE004') + '"]').click();
      await new Promise((r) => setTimeout(r, 50));
      if (view === 'edit') {
        root.querySelector('[data-act="edit"]').click();
        root.querySelector('.pf-bio-in')?.blur();
      }
      if (at === 'stats') root.querySelector('.pst')?.previousElementSibling.scrollIntoView({ block: 'start' });
    }
    for (let i = 0; i < 40 && root.querySelector('canvas[data-face]:not([data-thumb]), canvas[data-cell]:not([data-thumb])'); i++) await frames(4);
    await new Promise((r) => setTimeout(r, 400));
    await frames(4);
  },
  /** A course's starting grid (arg: course id, grandloop by default) from data alone: top-down, world x right and z down, for 1, 2, 6 and 12 entrants; the start line in white, the heading to the first checkpoint in gold, each slot as its racer's footprint. */
  /** The charge ring around the crosshair at a few fills (a shot with its mark, on the mark, a full windup, the gold flash) over a sky, and the ball fight's out-of-zone countdown. */
  /** The bus route board at UBC Exchange with the 99 at the stand and three found stops; arg 'veil' shows the ride veil to one of them instead. */
  /** The paint tin's swatch strip (ui/paintbar.js) on the third colour, the walls on the first. */
  /**
   * The decorating dock (ui/decorbar.js): the decor box's tray (a bookshelf packed away, then the shop) over the bar. arg buy
   * has the beanbag, which you don't own, in hand (Buy and its price); else your bookshelf.
   */
  async decorbar(arg) {
    const [{ DecorBar }, { decorPrice }, { money }, { DECOR_PIECES }] = await Promise.all([import('../src/ui/decorbar.js'), import('../src/economy/prices.js'), import('../src/economy/format.js'), import('../src/activities/residences/decordata.js')]);
    const bar = new DecorBar(), buy = arg === 'buy', prints = arg === 'prints';
    if (prints) stubPosters();
    bar.show({});
    bar.set({ turn: true, turnback: true, smaller: true, bigger: true, nudge: true, store: true, next: false, place: true, buy: buy ? 'Buy · ' + money(decorPrice('beanbag')) : null });
    const shop = DECOR_PIECES.filter((p) => !p.store).map((p) => [p.id, '$' + decorPrice(p.id) / 100]);
    if (prints) bar.fill([['bookshelf', '1'], ['print:3', '', posterAt(1)]], [['print', '', 'add'], ...shop], 'print', [1, 2, 3].map((n) => ['poster:' + posterAt(n), n === 1 ? '✓' : '+', posterAt(n)]));
    else bar.fill(buy ? [['bookshelf', '1']] : [], shop, buy ? 'beanbag' : 'bookshelf');
    if (q.has('homekeys')) window.homeFixture = { bar };
    await bar.thumbs.load('all');
    await new Promise((r) => setTimeout(r, 400));
  },
  async paintbar() {
    const [{ PaintBar }, { PAINTS }, { HOME }, { money }] = await Promise.all([import('../src/ui/paintbar.js'), import('../src/activities/residences/homedata.js'), import('../src/economy/prices.js'), import('../src/economy/format.js')]);
    const bar = new PaintBar(PAINTS);
    bar.show({ pick() {}, paint() {}, cancel() {} });
    bar.set(2, 0, 'Paint · ' + money(HOME.paint), true);
    if (q.has('homekeys')) window.homeFixture = { bar };
    await new Promise((r) => setTimeout(r, 400));
  },
  async busboard(arg) {
    localStorage.clear();
    const { BusStops } = await import('../src/world/busstops.js');
    const at = (name, x, z) => ({ name, ref: '', x, z, arrive: { x, z, heading: 0 } });
    const b = Object.assign(Object.create(BusStops.prototype), {
      list: [at('UBC Exchange', -300, -585), at('Lower Mall at University Blvd', -841.5, -294.7), at('Agronomy Rd at West Mall', -611.2, 0.3), at('East Mall at Eagles Dr', 6, 271.5)],
      ctx: { next: (x) => (x === -300 ? { line: '99 B-Line', wait: 0 } : null), sound: {}, arrive() {}, resume() {} },
      esc: () => {},
    });
    b.found = new Set(b.list.map((s) => s.name));
    b.near = b.list[0];
    b.buildUi();
    b.veil = Object.assign(document.createElement('div'), { id: 'bus-veil', hidden: true });
    document.body.append(b.veil);
    if (arg === 'veil') {
      b.ride(b.list[1], '99 B-Line');
      await new Promise((r) => setTimeout(r, 700));
    } else b.show();
    await frames(4);
  },
  async charge() {
    const { ChargeRing } = await import('../src/activities/sports/chargering.js');
    stage.style.cssText = 'display:flex;flex-wrap:wrap;width:720px;background:linear-gradient(#8fb6d9,#c9d8e4 60%,#6d7f5a 60%)';
    const cell = () => {
      const c = Object.assign(document.createElement('div'), { innerHTML: '<div id="bf-cross" style="position:absolute"></div>' });
      c.style.cssText = 'position:relative;width:180px;height:140px;transform:translateZ(0)';
      stage.append(c);
      return c;
    };
    const mark = { at: 0.62, tol: 0.06 };
    for (const [fill, m, flash] of [[0.35, mark], [0.62, mark], [1, null], [1, null, true]]) {
      const r = new ChargeRing(cell());
      r.el.style.position = 'absolute';
      r.show(fill, m);
      r.update(0.016);
      if (flash) {
        r.flash(true);
        r.update(0.016);
      }
    }
    const c = cell();
    c.style.width = '720px';
    c.style.height = '200px';
    c.insertAdjacentHTML('beforeend', '<div id="bf-out" class="ui-hudtext ui-count" style="position:absolute;top:50%"><span>Back to the fight</span><b>3</b></div>');
    await frames(4);
  },
  /** The touch quickswap routes (tools/capture-quickswap.js): `car` (default), `rod` or `rodon`, with every vehicle or rod owned, over the real touch layout; run with --touch. */
  async quickswap(arg) {
    return (await import('./capture-quickswap.js')).quickswapShot(arg);
  },
  /** The flight controls on a touch phone, seated at the controls of craft `arg` (0 floatplane, 1 helicopter): the touch HUD and the seated prompt (tools/craftouch-test.mjs). */
  async craftouch(arg) {
    await UI.cinematic('hud');
    return (await import('./capture-craftouch.js')).craftouch(arg, window.__cine.touch);
  },
  async touchhold(arg) {
    await UI.cinematic('hud');
    return (await import('./capture-touchhold.js')).touchhold(arg, window.__cine.touch);
  },
  /** The touch play HUD as touch.css and ui/touch.js lay it out over a third-person view (tools/capture-touchhud.js): `idle`, `busy` (default: party, waypoint, chat, Talk to Kenji, a friend request) or `timed` (busy with a Courier clock); run with --touch. tools/touchhud-test.mjs drives it. */
  async touchhud(arg) {
    return (await import('./capture-touchhud.js')).touchhud(arg || 'busy');
  },
  /** A venue's HUD mid-run in the club HUD (activities/venues): 'bluechip', a lunch-rush counter shift with one item of
   * a two-item order made (or 'dabao'), or a rhythm venue ('dance', 'spin', 'choir') with its lanes mid-routine. No interior stands behind it; shoot it with a small
   * viewport (--viewport 420x300). */
  async venue(arg = 'bluechip') {
    localStorage.clear();
    const [{ VENUES }, { venues }, { ClubUI }] = await Promise.all([import('../src/activities/venues/venuedata.js'), import('../src/activities/venues/venues.js'), import('../src/activities/kit/clubkit.js')]);
    document.body.style.background = 'linear-gradient(#6f7c88,#c9c2b3)';
    document.body.insertAdjacentHTML('beforeend', '<div id="hud" style="position:fixed;inset:0"></div>');
    const [id, payout] = arg.split(':');
    const ui = new ClubUI(), V = VENUES.find((x) => x.id === id);
    const ctx = { scene: new THREE.Scene(), player: { pos: new THREE.Vector3() }, state: () => 'play', toast() {}, hour: () => 12 };
    const v = venues(ctx, ui).find((x) => x.V === V);
    if (V.kind === 'shift') {
      v.shift = { left: 48, rush: true, tips: 185, pay: 150, served: 3, lost: 0, wrong: 0, streak: 3, tray: [V.menu[0].id] };
      if (payout) {
        const [{ fresh, apply }, { account }, { owner }, { onWallet, money }] = await Promise.all([
          import('../src/economy/actions.js'), import('../src/net/account.js'), import('../src/net/saves.js'), import('../src/economy/wallet.js')]);
        const state = fresh(), now = Date.now(), gains = [];
        const expected = { normal: 335, partial: 121, capped: 0, pending: 'Pending', refused: 'Refused', duplicate: 'Unconfirmed' }[payout];
        const meter = { pay: { [id]: { left: expected, at: now } } };
        onWallet((_, gain, src) => { if (gain > 0) gains.push([src, gain]); });
        const real = window.fetch;
        window.fetch = async (url, opts) => {
          if (new URL(url, location.href).pathname !== '/api/econ') return real(url, opts);
          const [a] = JSON.parse(opts.body).acts;
          if (a.src !== id || a.c !== 335) throw new Error('Unexpected shift claim');
          const result = payout === 'refused' ? { ok: false, err: 'bad_source' } : payout === 'duplicate' ? { dup: true } : apply(state, a, { now, meter, server: true });
          return Response.json({ version: 2, from: 1, seen: a.n, sections: { all: { keys: state } }, results: [{ n: a.n, ...result }] });
        };
        v.finish();
        const credit = ui.card.querySelector('[data-credit]');
        if (credit.textContent !== 'Pending' || gains.length) throw new Error('Premature shift credit');
        if (payout !== 'pending') {
          account.online = true;
          owner.start();
          for (let i = 0; i < 60 && credit.textContent === 'Pending'; i++) await frames(1);
        }
        await frames(4);
        if (credit.textContent !== (typeof expected === 'number' ? money(expected) : expected)
          || JSON.stringify(gains) !== JSON.stringify(expected > 0 ? [[id, expected]] : [])) throw new Error('Shift credit mismatch: ' + credit.textContent + JSON.stringify(gains));
        return { credit: credit.textContent, gains };
      }
      v.queue = [{ state: 'order', name: 'Maya', order: [V.menu[0].id, V.menu[2].id], patience: 9, max: 14 }, { state: 'wait' }, { state: 'wait' }];
    } else {
      const t = v.groove.now(), g = Math.floor(t / v.bar) - 2, notes = [];
      for (let b = g; b < g + V.bars; b++) notes.push(...v.noteTimes(b, V.loop).map((n) => ({ ...n, hit: n.t < t - 0.2 ? 'great' : null })));
      v.run = { g, loop: V.loop, notes, score: 4150, combo: 11, maxCombo: 11, counts: { perfect: 6, great: 5, ok: 0, miss: 0 }, move: 'L', at: t, lat: 0, last: 'Great' };
    }
    ui.setHud(v.hud());
    await frames(4);
  },
  /** The ball fight's HUD in three states, each with a fighter in front: full (all at rest), low (one pip left, a pip just lost, charges spent and reloading, a KO scored) and regenerating (a pip coming back in mint, the charges full). The charges sit on the arc under the crosshair, your pips at the bottom, and the fighter's own pips stack on their left in the same colours. */
  async fighthud() {
    const [{ FightHud, peerStack, setStack }, { Avatar }, { DEFAULT_LOOK }, { draw: shoot, LightRig, LIGHTS }] = await Promise.all([import('../src/activities/ballfight/fighthud.js'), import('../src/player/avatar.js'), import('../src/player/look.js'), import('../src/render/dressroom.js')]);
    stage.style.cssText = 'display:flex;gap:8px;width:1296px;background:#1b2230';
    const scene = new THREE.Scene(), lights = new LightRig();
    lights.set(LIGHTS.day);
    lights.aim(0.6);
    const avatar = new Avatar({ ...DEFAULT_LOOK, name: 'Theo', topColor: '#b8322a', top: 'tee' });
    avatar.tag.visible = false;
    for (let t = 0; t < 1; t += 1 / 60) avatar.animate(1 / 60, 'ground', 0, { vel: new THREE.Vector3(), vy: 0 });
    avatar.root.rotation.y = 0.3;
    avatar.root.updateMatrixWorld(true);
    scene.add(lights.group, avatar.root);
    const cam = new THREE.PerspectiveCamera(20, 0.5, 0.1, 100);
    cam.position.set(0, 1.0, 8);
    cam.lookAt(0, 0.95, 0);
    const states = [
      { name: 'Full', pips: 3, regen: 0, ammo: [1, 1, 1, 1, 1], peer: [3, false] },
      { name: 'Low', pips: 1, regen: 0.05, ammo: [1, 0.15, 0.4, 0, 0], lost: 1, ko: 'Priya', peer: [1, false] },
      { name: 'Regenerating', pips: 2, regen: 0.55, ammo: [1, 1, 1, 1, 0.6], peer: [2, true] },
    ];
    for (const st of states) {
      const c = Object.assign(document.createElement('div'), { innerHTML: '<div id="bf-cross" style="position:absolute"></div>' });
      c.style.cssText = 'position:relative;width:426px;height:340px;overflow:hidden;transform:translateZ(0);background:linear-gradient(#8fb6d9,#c9d8e4 52%,#6d7f5a 52%,#56663f)';
      stage.append(c);
      const fig = Object.assign(document.createElement('canvas'), { width: 120, height: 240 });
      fig.style.cssText = 'position:absolute;left:153px;top:58px;width:120px;height:240px';
      c.prepend(fig);
      await shoot(fig, scene, cam, LIGHTS.day);
      const stack = peerStack();
      stack.style.transform = 'translate(172px,140px) translate(-100%,-50%)';
      c.append(stack);
      setStack(stack, st.peer[0], false, st.peer[1]);
      const hud = new FightHud(c);
      hud.root.style.position = hud.hpEl.style.position = hud.koEl.style.position = 'absolute';
      hud.show(true);
      hud.draw(st.pips, st.regen, st.ammo, false);
      if (st.lost != null) hud.lost(st.lost);
      if (st.ko) hud.ko(st.ko);
      c.insertAdjacentHTML('beforeend', '<span class="ui-hudtext" style="position:absolute;left:10px;top:8px;font:700 13px var(--ui-font)">' + st.name + '</span>');
    }
    await frames(4);
  },
  /** The touch layout (ui/touch.js) over the real HUD markup from index.html: in a ball fight (default), holding club gear (`gear`), on foot (`foot`), or on foot with the out-of-bounds count at 3 s (`bounds`). Shoot with a phone viewport, e.g. --viewport 844x390. */
  async touch(arg = 'fight') {
    const [{ TouchControls }, html] = await Promise.all([import('../src/ui/touch.js'), fetch('index.html').then((r) => r.text())]);
    const hud = new DOMParser().parseFromString(html, 'text/html').getElementById('hud');
    hud.hidden = false;
    document.body.append(hud);
    document.body.style.background = 'linear-gradient(#8fb6d9, #c9d8e4 52%, #6d7f5a 52%, #56663f)';
    const gear = arg === 'gear', fight = arg === 'fight', none = () => false;
    const { Emotes } = await import('../src/player/emotes.js');
    const emotes = new Emotes({ hud, playing: () => true, busy: () => gear || fight, avatar: { emote() {} }, net: { send() {} }, tips: { show() {} } });
    const t = new TouchControls({
      emotes, sound: { start() {} },
      state: () => 'play', fight: { active: fight }, fishing: { equipped: false }, sports: { ready: none, release() {} }, fun: none, driving: none, bikeCallable: () => true, chatty: () => true,
      clubGear: { active: gear, ads: false, list: gear ? [{}, {}] : [], weapon: { name: 'Paint' }, releaseFire() {} }, look() {}, openMap() {}, phoneOut: none, putAway() {},
    });
    t.update();
    if (arg === 'bounds') {
      const { BoundsHud } = await import('../src/ui/boundshud.js');
      new BoundsHud(hud).show(3, 0.375);
    }
    await frames(4);
  },
  /**
   * The deep-sea heads-up over the real HUD markup from index.html, with the touch layout under &touch=1: the location
   * line from ui/location.js at a deep-sea mark off Tower Beach (offshore.js deepSea) and the toast fishing.js gives on the way in.
   */
  /**
   * A race's next checkpoint marked like a waypoint (ui/marks/marks.js over activities/races/beam.js raceBeam) over the
   * real HUD markup: the beam in the car meets' orange (meets.js route colour) 320 m ahead with the arrow and distance over it (`on`, the
   * default), behind and to the right, the arrow pinned to the screen edge (`off`), or close, well below and to the right,
   * the arrow pinned to the bottom (`low`). Under --touch the touch layout
   * (ui/touch.js) shows as while driving, and the result names any touch button the arrow overlaps.
   */
  async racewaypoint(arg) {
    arg ||= 'on';
    localStorage.clear();
    const [{ Beam, raceBeam }, { Marks }, { ORANGE }, { TOUCH }, html] = await Promise.all([import('../src/activities/races/beam.js'), import('../src/ui/marks/marks.js'), import('../src/activities/races/meetdress.js'), import('../src/core/quality.js'), fetch('index.html').then((r) => r.text())]);
    const doc = new DOMParser().parseFromString(html, 'text/html'), hudEl = doc.getElementById('hud');
    hudEl.hidden = false;
    document.body.append(hudEl);
    if (TOUCH) {
      const { TouchControls } = await import('../src/ui/touch.js'), none = () => false;
      new TouchControls({ state: () => 'play', fight: { active: false }, fishing: { equipped: false }, sports: { ready: none }, fun: none, driving: () => true, bikeCallable: () => true, chatty: () => true, clubGear: { active: false, ads: false, list: [], weapon: {} }, look() {}, openMap() {}, phoneOut: none, putAway() {} }).update();
    }
    const canvas = document.createElement('canvas');
    canvas.style.cssText = 'position:fixed;inset:0;width:100vw;height:100vh';
    stage.append(canvas);
    const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
    renderer.setSize(innerWidth, innerHeight, false);
    const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(70, innerWidth / innerHeight, 0.1, 5000);
    scene.background = new THREE.Color('#9fc3e0');
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(6000, 6000).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#6d7f5a' }));
    scene.add(ground);
    camera.position.set(0, 1.7, 0);
    camera.lookAt(0, 1.7, -10);
    camera.updateMatrixWorld();
    const color = ORANGE, beam = new Beam(scene, { race: true });
    beam.at(arg === 'low' ? { x: 8, z: 6 } : arg === 'off' ? { x: 260, z: 140 } : { x: 60, z: -320 }, arg === 'low' ? -30 : 0, color);
    beam.update(0);
    const marks = new Marks({ tracker: { show() {}, clear() {} }, scene, camera, player: { pos: camera.position }, ground: () => 0, physics: {}, sound: {}, toast() {}, party: { listen() {}, id: null }, labels: document.getElementById('labels') || hudEl, hud: hudEl, load: [], save() {}, can: () => true });
    marks.update(true, raceBeam());
    renderer.render(scene, camera);
    await frames(4);
    const el = marks.raceEl, r = el.getBoundingClientRect();
    const hits = (b) => b.width && b.height && b.left < r.right && b.right > r.left && b.top < r.bottom && b.bottom > r.top;
    const overlaps = TOUCH ? [...document.querySelectorAll('#touch .t-btn')].filter((b) => getComputedStyle(b).display !== 'none' && hits(b.getBoundingClientRect())).map((b) => b.dataset.act) : undefined;
    return { shown: !el.hidden, x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2), box: [r.left, r.top, r.right, r.bottom].map(Math.round), dist: el.lastChild.textContent, tone: getComputedStyle(el).getPropertyValue('--c').trim(), overlaps };
  },
  /**
   * The helm fishfinder tile (activities/fishing/sonar.js) in the corner stack of the real HUD markup over open water:
   * arg 'off' (no return, nothing shows), 'cold' (a faint return off the port bow), 'warm' (to starboard), 'hot' (strong,
   * dead ahead), 'full' (maximum signal), 'bearing' (a warm return astern), 'lost' (the signal just dropped, before the fade) or 'tip'
   * (warm with its first-time tip). Under --touch the touch layout (ui/touch.js) shows, and the result names any touch
   * button the tile overlaps.
   */
  async sonar(arg) {
    arg ||= 'warm';
    localStorage.clear();
    const [{ Sonar }, { Tips }, { TOUCH }, html] = await Promise.all([import('../src/activities/fishing/sonar.js'), import('../src/ui/tips.js'), import('../src/core/quality.js'), fetch('index.html').then((r) => r.text())]);
    const doc = new DOMParser().parseFromString(html, 'text/html'), hudEl = doc.getElementById('hud');
    hudEl.hidden = false;
    document.body.append(hudEl, doc.getElementById('tip-stack'));
    document.body.style.background = 'linear-gradient(#8fb6d9, #c9d8e4 46%, #2f5a78 46%, #1f415a)';
    if (TOUCH) {
      document.documentElement.classList.add('touch');
      document.body.classList.add('touch');
      const { TouchControls } = await import('../src/ui/touch.js'), none = () => false;
      new TouchControls({ state: () => 'play', fight: { active: false }, fishing: { equipped: false }, sports: { ready: none }, fun: none, driving: none, bikeCallable: none, chatty: () => true, clubGear: { active: false, ads: false, list: [], weapon: {} }, look() {}, openMap() {}, phoneOut: none, putAway() {} }).update();
    }
    const tips = new Tips(() => {}), sonar = new Sonar({ corner: document.getElementById('corner'), holding: () => true, tips: arg === 'tip' ? tips : null, touch: TOUCH });
    const read = { off: [0, 0], cold: [0.2, 7], warm: [0.55, 2], hot: [0.94, 0], full: [1, 0], bearing: [0.5, 4], lost: [0.6, 1], tip: [0.55, 2] }[arg];
    sonar.heard(read);
    if (arg === 'lost') sonar.heard([0, 0]);
    sonar.frame();
    await frames(6);
    const el = sonar.el, r = el.getBoundingClientRect(), tile = sonar.tile.getBoundingClientRect(), dir = sonar.tile.querySelector('.sn-dir').getBoundingClientRect();
    const hits = (b) => b.width && b.height && b.left < r.right && b.right > r.left && b.top < r.bottom && b.bottom > r.top;
    const overlaps = TOUCH ? [...document.querySelectorAll('#touch .t-btn')].filter((b) => getComputedStyle(b).display !== 'none' && hits(b.getBoundingClientRect())).map((b) => b.dataset.act) : undefined;
    return { shown: !el.hidden, cls: sonar.tile.className, box: [r.left, r.top, r.right, r.bottom].map(Math.round), tile: [tile.width, tile.height], arrow: [Math.round(dir.width), Math.round(dir.height)], clearRight: Math.round(innerWidth - r.right), overlaps, tip: document.querySelector('#tip-stack .ui-nudge')?.textContent };
  },
  async deepsea() {
    localStorage.clear();
    const [{ Locator }, { DEEP_SEA }, { TOUCH }, { fillToast }, html] = await Promise.all([import('../src/ui/location.js'), import('../src/activities/fishing/offshore.js'), import('../src/core/quality.js'), import('../src/ui/toast.js'), fetch('index.html').then((r) => r.text())]);
    const doc = new DOMParser().parseFromString(html, 'text/html'), hudEl = doc.getElementById('hud');
    hudEl.hidden = false;
    document.body.append(hudEl);
    if (TOUCH) {
      document.documentElement.classList.add('touch');
      document.body.classList.add('touch');
    }
    document.body.style.background = 'linear-gradient(#8fb6d9, #c9d8e4 52%, #2f5a78 52%, #1f415a)';
    document.getElementById('cash').innerHTML = '<b>$42.50</b>';
    const none = () => null, $ = (id) => document.getElementById(id);
    const loc = new Locator({ player: { pos: { x: -1620, y: 0, z: -1180 }, swimming: false }, physics: { buildingAt: none, nearestNamed: none }, interiors: { inside: null, locate: none }, surface: { at: () => ({ kind: 'water', t: 0 }) }, world: { storefronts: { near: none }, namedAreas: [], namedRoads: [] }, district: none, nameEl: $('location-name'), subEl: $('location-sub') });
    loc.update(1e9);
    const el = $('toast');
    fillToast(el, DEEP_SEA.note);
    el.hidden = false;
    await frames(6);
  },
  /**
   * Cinematic mode (ui/cinematic.js) over the real HUD markup from index.html, with the touch layout under &touch=1, after
   * 10 s driving: `nudge` (default) the one-time nudge, `on` the mode with its corner chip (touch), `faded` the chip
   * 2.4 s later, `call` an incoming call still showing in the mode, `restored` the UI back after a tap on the chip.
   */
  async cinematic(arg) {
    arg ||= 'nudge';
    localStorage.clear();
    const [{ TouchControls }, { Cinematic }, { Hud }, { TOUCH }, { Notices, callNote }, { fillToast }, { autoclose }, html] = await Promise.all([import('../src/ui/touch.js'), import('../src/ui/cinematic.js'),
      import('../src/ui/hud.js'), import('../src/core/quality.js'), import('../src/ui/notices.js'), import('../src/ui/toast.js'), import('../src/ui/ui.js'), fetch('index.html').then((r) => r.text())]);
    const doc = new DOMParser().parseFromString(html, 'text/html'), hudEl = doc.getElementById('hud'), phone = doc.getElementById('phone');
    hudEl.hidden = false;
    phone.hidden = true;
    document.body.append(phone, hudEl);
    document.body.style.background = 'linear-gradient(#8fb6d9, #c9d8e4 52%, #6d7f5a 52%, #56663f)';
    document.getElementById('cash').innerHTML = '<b>$42.50</b>';
    const none = () => false, P = { grounded: true, driving: {}, vel: { x: 0, y: 0, z: 0 } };
    const touch = TOUCH ? new TouchControls({
      state: () => 'play', fight: { active: false }, fishing: { equipped: false }, sports: { ready: none, release() {} }, fun: none, driving: () => true, bikeCallable: none, chatty: () => true,
      clubGear: { active: false, ads: false, list: [], weapon: { name: '' }, releaseFire() {} }, look() {}, openMap() {}, phoneOut: none, putAway() {}, sound: { start() {} }, sling() {},
    }) : null;
    let cine = null;
    const hud = new Hud({ mp: { net: { peers: new Map() } }, player: P, avatar: { tag: { material: {} } }, settings: {}, save() {}, state: () => 'play', mark() {}, onUi: (on) => cine.changed(on) });
    cine = new Cinematic({ hud, tips: { active: null, toast: null, crowded: () => false }, player: P, fishing: { equipped: false }, drone: { on: false }, playing: () => true, busy: none, host: () => document.getElementById('tip-stack'), close() {} });
    window.__cine = { cine, hud, touch };
    if (arg === 'hud') return touch?.update();
    const tick = () => { cine.update(1 / 30); touch?.update(); };
    for (let i = 0; i < 302; i++) cine.update(1 / 30);
    touch?.update();
    await frames(30);
    if (arg !== 'nudge') {
      if (TOUCH) cine.el?.querySelector('.cine-go')?.click() ?? cine.enter();
      else hud.setUi(false);
      tick();
    }
    if (arg === 'faded') await new Promise((r) => setTimeout(r, 2400));
    if (arg === 'call') {
      const toast = (text, ms = 2600) => { const el = document.getElementById('toast'); fillToast(el, text); el.hidden = false; autoclose(el, ms, () => { el.hidden = true; }); };
      const notices = new Notices({ phone: { ctx: {}, notify() {}, renderNotes() {} }, el: document.getElementById('toast'), toast, out: none, open() {} });
      notices.post(callNote({ call: { phase: 'ringing' }, accept() {}, decline() {} }, 'Maya is calling'));
    }
    if (arg === 'restored') {
      if (TOUCH) document.getElementById('cine-chip').click();
      else hud.setUi(true);
      tick();
      await new Promise((r) => setTimeout(r, 400));
    }
    window.__tick = tick;
    await frames(4);
  },
  /** The end of a ball fight round and the round's HUD. `podium` (default) is the results shot at Thunderbird Stadium in
   * `&season=` (snow, leaf, balloon or petal): the podium, the top 3 cheering in their looks, names and KOs over their heads, your pay and the
   * next round's count in the letterbox; `hud` is the round strip mid-round, the countdown, the solo line and the held-open board. */
  async fightround(arg = 'podium') {
    const [{ Podium }, { FightRound }, { ZONES }, { DEFAULT_LOOK }, { draw: shoot, LightRig, LIGHTS }] = await Promise.all([import('../src/activities/ballfight/podium.js'), import('../src/activities/ballfight/fightround.js'), import('../src/activities/ballfight/fightdata.js'), import('../src/player/look.js'), import('../src/render/dressroom.js')]);
    await document.fonts.ready;
    const zone = ZONES.findIndex((z) => z.id === 'stadium');
    const board = [['maya', 'Maya', 20, 6, 1], ['me', 'Jun', 16, 7, 2], ['theo', 'Theo', 13, 8, 3], ['ana', 'Ana', 9, 10, 4], ['kai', 'Kai', 7, 4, 0], ['priya', 'Priya', 2, 3, 5]];
    if (arg === 'hudfit') {
      stage.style.cssText = 'background:#1b2230;width:100vw';
      const c = Object.assign(document.createElement('div'), { id: 'hud' });
      c.style.cssText = 'position:relative;width:100%;height:120px;overflow:hidden;transform:translateZ(0);background:linear-gradient(#8fb6d9,#c9d8e4)';
      stage.append(c);
      const r = new FightRound(c, () => true);
      r.set({ zone, ph: 'live', left: 221e3, board }, zone, 'me', 0);
      r.update(0);
      await frames(4);
      return;
    }
    if (arg === 'hud' || arg === 'hudremap') {
      if (arg === 'hudremap') (await import('../src/core/bindings.js')).bindings.set('players', 0, 'KeyG');
      stage.style.cssText = 'display:grid;grid-template-columns:repeat(2,640px);gap:8px;background:#1b2230';
      const panes = [['Live', { zone, ph: 'live', left: 221e3, board: board.map((r) => [...r.slice(0, 2), Math.max(0, r[2] - 6), ...r.slice(3)]) }], ['Countdown', { zone, ph: 'count', left: 7e3, board }], ['Alone', { zone, ph: 'open', left: 0, board: [board[1]] }], ['Board', { zone, ph: 'live', left: 221e3, board: board.map((r) => [...r.slice(0, 2), Math.max(0, r[2] - 6), ...r.slice(3)]) }]];
      for (const [name, d] of panes) {
        const c = Object.assign(document.createElement('div'), { id: 'hud' });
        c.style.cssText = 'position:relative;width:640px;height:' + (name === 'Board' ? 420 : name === 'Countdown' ? 320 : 200) + 'px;overflow:hidden;transform:translateZ(0);background:linear-gradient(#8fb6d9,#c9d8e4 52%,#6d7f5a 52%,#56663f)';
        stage.append(c);
        const r = new FightRound(c, () => true);
        r.set(d, zone, 'me', 0);
        r.update(0);
        if (name === 'Board') r.open(true);
        c.insertAdjacentHTML('beforeend', '<span class="ui-hudtext" style="position:absolute;left:10px;bottom:8px;font:700 13px var(--ui-font)">' + name + '</span>');
      }
      await frames(4);
      return;
    }
    if (arg === 'announce' || arg === 'positions') {
      const { bindings: K } = await import('../src/core/bindings.js');
      const { startSpot } = await import('../src/activities/ballfight/fightdata.js');
      const bz = ZONES.findIndex((z) => z.id === 'spanish'), Z = ZONES[bz];
      stage.style.cssText = 'display:flex;gap:8px;background:#1b2230';
      const c = Object.assign(document.createElement('div'), { id: 'hud' });
      c.style.cssText = 'position:relative;width:960px;height:540px;overflow:hidden;transform:translateZ(0);background:linear-gradient(#8fb6d9,#c9d8e4 52%,#6d7f5a 52%,#56663f)';
      stage.append(c);
      const r = new FightRound(c, () => true);
      const two = [['me', 'Jun', 0, 0, 0], ['maya', 'Maya', 0, 0, 0]];
      r.set(arg === 'announce' ? { zone: bz, ph: 'open', left: 0, board: [two[0]] } : { zone: bz, ph: 'count', left: 7e3, board: two }, bz, 'me', 0);
      r.update(0);
      c.insertAdjacentHTML('beforeend', '<div id="bf-cross"' + (arg === 'positions' ? ' class="held"' : '') + '></div><div id="prompt" class="ui-prompt bare">' + K.hint('interact') + ' Announce in Global</div>');
      for (const el of c.children) if (el.id === 'bf-cross') el.style.position = 'absolute';
      if (arg === 'positions') {
        const S = 540, k = S / (Z.r * 2.4), cv = Object.assign(document.createElement('canvas'), { width: S, height: S }), g = cv.getContext('2d');
        const at = (x, z) => [S / 2 + (x - Z.x) * k, S / 2 + (z - Z.z) * k];
        g.fillStyle = '#56663f';
        g.fillRect(0, 0, S, S);
        g.strokeStyle = '#ffffff';
        g.lineWidth = 2;
        g.beginPath();
        g.arc(S / 2, S / 2, Z.r * k, 0, Math.PI * 2);
        g.stroke();
        g.font = '700 13px sans-serif';
        for (let i = 0; i < 8; i++) {
          const s = startSpot(Z, i), [x, y] = at(s[0], s[2]), h = Math.atan2(Z.x - s[0], Z.z - s[2]);
          g.fillStyle = i < Z.spawns.length ? '#f2a900' : '#bfe6ff';
          g.beginPath();
          g.arc(x, y, 5, 0, Math.PI * 2);
          g.fill();
          g.strokeStyle = g.fillStyle;
          g.beginPath();
          g.moveTo(x, y);
          g.lineTo(x + Math.sin(h) * 18, y + Math.cos(h) * 18);
          g.stroke();
          g.fillText(String(i + 1), x + 8, y - 6);
        }
        stage.append(cv);
      }
      await frames(4);
      return;
    }
    const W = 1280, H = 720, season = q.get('season') || 'snow';
    stage.style.cssText = 'position:relative;width:' + W + 'px;height:' + H + 'px;overflow:hidden;transform:translateZ(0)';
    Object.defineProperty(window, 'innerWidth', { value: W, configurable: true });
    Object.defineProperty(window, 'innerHeight', { value: H, configurable: true });
    const scene = new THREE.Scene(), lights = new LightRig();
    lights.set(LIGHTS.day);
    lights.aim(-0.6);
    scene.add(lights.group);
    scene.background = new THREE.Color('#a9c6de');
    const ground = new THREE.Mesh(new THREE.CircleGeometry(40, 48).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#56703f', roughness: 1 }));
    scene.add(ground);
    const looks = { maya: { topColor: '#f2a900', pantsColor: '#2f3a4a', top: 'hoodie', hair: 'short', skin: '#e0b48f' }, me: { topColor: '#002145', pantsColor: '#5b4a3a', top: 'tee', skin: '#c58c63', hair: 'long', hairColor: '#1a1410' }, theo: { topColor: '#e8e4da', pantsColor: '#2f3a4a', top: 'jacket', skin: '#8a5a3c' } };
    const me = { root: { visible: true } };
    const pod = new Podium({ scene, avatar: me, selfId: () => 'me', look: (id) => ({ ...DEFAULT_LOOK, ...looks[id] }) });
    pod.show(zone, season, board.filter((r) => r[4]).sort((a, b) => a[4] - b[4]).map(([id, name, kos]) => ({ id, name, kos })), true, 12e3);
    pod.paid(1200);
    pod.root.position.set(0, 0, 0);
    pod.root.updateMatrixWorld(true);
    pod.base.set(0, 0, 0);
    for (let t = 0; t < +(q.get('t') ?? 4); t += 1 / 60) pod.update(1 / 60);
    const cam = new THREE.PerspectiveCamera(50, W / H, 0.1, 400);
    pod.aim(cam);
    const cv = Object.assign(document.createElement('canvas'), { width: W, height: H });
    stage.append(cv);
    await shoot(cv, scene, cam, LIGHTS.day);
    const el = document.getElementById('bf-podium');
    el.style.position = 'absolute';
    stage.append(el);
    await frames(4);
  },
  /**
   * A car meet's lock-in over the real race HUD (ui/racehud.js, raceview.js runView) on the Grand Loop: arg driver (the
   * in-car prompt meets.seatTarget shows after an interact tap, hidden until then), hold (the same with the key held half
   * way to quitting), passenger (the read-only run a rider sees, with the seat toast) or swap (the driver's seat-switch toast).
   */
  async racelock(arg) {
    arg ||= 'driver';
    let out;
    localStorage.clear();
    const [{ RaceHud }, { QuestTracker }, { runView }, { course }, { COURSES }, { bindings: K }, { fillToast }] = await Promise.all([
      import('../src/ui/racehud.js'), import('../src/ui/tracker.js'), import('../src/activities/races/raceview.js'), import('../src/activities/races/racerules.js'),
      import('../src/activities/races/coursedata.js'), import('../src/core/bindings.js'), import('../src/ui/toast.js')]);
    stage.style.background = 'linear-gradient(#8fb6d9, #c9d8e4 60%, #6d7f5a 60%)';
    document.body.insertAdjacentHTML('beforeend', '<div id="hud"><div id="race-card" class="ui-card" hidden><div class="rc-head"><span id="rc-name"></span><b id="rc-time"></b></div><ol id="rc-list" class="ui-list"></ol><div id="rc-foot"></div><div id="rc-quit" class="race-quit"></div></div>'
      + '<div id="prompt" class="ui-prompt bare" hidden></div><div id="toast" class="ui-toast" hidden></div>'
      + '<div id="tracker" class="ui-hudtext" role="status" hidden><span id="tk-name"></span><span class="tk-row"><i id="tk-dir" hidden></i><b id="tk-value"></b></span><ol id="tk-list"></ol><div id="tk-foot" class="race-quit"></div></div></div>');
    const def = COURSES.find((c) => c.id === 'grandloop'), plan = course(def.id), now = 1e6;
    const route = { def, id: def.id, name: def.name, short: 'Grand Loop', plan };
    const run = { route, at: now - 83400, phase: 'go', k: 3, splits: [24100, 51800, 79900], time: 83400, net: true };
    const racing = { now: () => now, field: () => ({ n: 4, done: 0 }) };
    const P = { x: plan.seq[3].x - 180, y: 0, z: plan.seq[3].z + 240 };
    const hud = new RaceHud({ tracker: new QuestTracker() });
    hud.show('meets', { run: runView(route, run, P, racing, 'Lap 1/2'), quit: arg === 'passenger' ? null : () => {} });
    const toast = document.getElementById('toast'), prompt = document.getElementById('prompt');
    if (arg === 'driver' || arg === 'hold') {
      const [{ Meets }, { PressHold, stackPrompt }, { LEAVE_HOLD }] = await Promise.all([import('../src/activities/races/meets.js'), import('../src/core/interact.js'), import('../src/ui/leave.js')]);
      const meets = Object.assign(Object.create(Meets.prototype), { ctx: { player: { driving: { it: { T: { kind: 'coupe' }, loan: true }, idx: 0 } } }, run: { ...run, route: { ...route, def } }, ride: { run: null }, racing: { race: null } });
      const hidden = !meets.seatTarget().prompt, press = new PressHold(), t0 = performance.now();
      press.down(meets.seatTarget(), t0);
      if (arg === 'driver') press.up(meets.seatTarget(), t0 + 100)?.();
      const target = meets.seatTarget();
      prompt.innerHTML = stackPrompt(target.prompt, target.hold?.label);
      prompt.classList.toggle('hold', !!target.hold);
      prompt.style.setProperty('--hold', (arg === 'hold' ? press.step(target, t0 + LEAVE_HOLD / 2) : 0).toFixed(3));
      prompt.hidden = !target.prompt;
      out = { hiddenBefore: hidden, shownAfter: !!target.prompt };
    } else {
      fillToast(toast, arg === 'passenger' ? 'Riding until the finish' : 'Not during a race');
      toast.hidden = false;
    }
    await frames(4);
    return out;
  },
  async racegrid(arg) {
    const [{ COURSES }, { gridSlots, startLine, GRID }] = await Promise.all([import('../src/activities/races/coursedata.js'), import('../src/activities/races/grid.js')]);
    const def = COURSES.find((c) => c.id === (arg || 'grandloop'));
    if (!def) throw new Error('no course ' + arg);
    const G = GRID[def.kind], L = startLine(def), FOOT = { car: [1.9, 4.6], bike: [0.6, 1.8] }[def.kind] || [0.7, 0.7];
    const counts = [1, 2, 6, 12], W = 300, H = 380, cv = Object.assign(document.createElement('canvas'), { width: W * counts.length, height: H });
    cv.style.cssText = 'display:block;background:#1d2126';
    stage.append(cv);
    const g = cv.getContext('2d'), all = gridSlots(def.id, 12);
    const fx = Math.sin(L.heading), fz = Math.cos(L.heading), span = Math.max(...all.map(([x, z]) => Math.hypot(x - L.x, z - L.z))) + 4;
    const pts = [...all, [L.x + fx * span * 0.6, L.z + fz * span * 0.6]], xs = pts.map((q) => q[0]), zs = pts.map((q) => q[1]);
    const cx = (Math.min(...xs) + Math.max(...xs)) / 2, cz = (Math.min(...zs) + Math.max(...zs)) / 2;
    const k = Math.min((W - 40) / (Math.max(...xs) - Math.min(...xs) + 8), (H - 80) / (Math.max(...zs) - Math.min(...zs) + 8));
    counts.forEach((n, p) => {
      const ox = p * W + W / 2, oy = H / 2 + 12, to = (x, z) => [ox + (x - cx) * k, oy + (z - cz) * k];
      g.save();
      g.beginPath();
      g.rect(p * W, 0, W, H);
      g.clip();
      g.strokeStyle = '#2c3239';
      g.lineWidth = 1;
      for (let m = -60; m <= 60; m += 5) {
        g.beginPath(); g.moveTo(...to(L.x + m, L.z - 200)); g.lineTo(...to(L.x + m, L.z + 200)); g.stroke();
        g.beginPath(); g.moveTo(...to(L.x - 200, L.z + m)); g.lineTo(...to(L.x + 200, L.z + m)); g.stroke();
      }
      const half = ((G.row - 1) / 2) * G.across + 3;
      g.strokeStyle = '#fff';
      g.lineWidth = 3;
      g.beginPath(); g.moveTo(...to(L.x + fz * half, L.z - fx * half)); g.lineTo(...to(L.x - fz * half, L.z + fx * half)); g.stroke();
      g.strokeStyle = '#f2a900';
      g.lineWidth = 2;
      const tip = to(L.x + fx * span * 0.6, L.z + fz * span * 0.6);
      g.beginPath(); g.moveTo(...to(L.x, L.z)); g.lineTo(...tip); g.stroke();
      g.beginPath(); g.arc(...tip, 4, 0, Math.PI * 2); g.fillStyle = '#f2a900'; g.fill();
      gridSlots(def.id, n).forEach(([x, z, h], i) => {
        g.save();
        g.translate(...to(x, z));
        g.rotate(-h);
        g.fillStyle = i ? '#5aa9e6' : '#7bd88f';
        g.fillRect((-FOOT[0] / 2) * k, (-FOOT[1] / 2) * k, FOOT[0] * k, FOOT[1] * k);
        g.restore();
      });
      g.restore();
      g.fillStyle = '#e8e3d6';
      g.font = '600 15px system-ui, sans-serif';
      g.fillText(def.name + ' · ' + n, p * W + 12, 22);
      g.fillStyle = '#3a4048';
      g.fillRect(p * W + W - 1, 0, 1, H);
    });
    g.fillStyle = '#e8e3d6';
    g.fillRect(12, H - 14, 5 * k, 3);
    g.font = '12px system-ui, sans-serif';
    g.fillText('5 m', 16 + 5 * k, H - 9);
  },
  /** Settings, Display with the preset switched from the boot tier (High) to arg (Medium by default; `arg=advanced` opens Advanced too). */
  async display(arg) {
    localStorage.clear();
    const doc = new DOMParser().parseFromString(await (await fetch('index.html')).text(), 'text/html');
    const [{ Phone }, { settingsApp }, { GraphicsPanel }] = await Promise.all([import('../src/ui/phone/phone.js'), import('../src/ui/phone/settings.js'), import('../src/ui/graphics.js')]);
    const root = Object.assign(document.createElement('div'), { id: 'phone', className: 'held-in' });
    root.append(doc.querySelector('#phone > [data-app="settings"]'));
    document.body.append(root);
    const noop = () => {};
    const phone = new Phone({ root, place: 'UBC', name: () => 'Sam', look: () => null, rename: async () => true, setFun: noop, pov: () => false, setPov: noop, spawn: () => '', dressRandom: noop, play: noop, openBag: noop, isOut: () => true, putAway: noop, buzz: noop });
    phone.addApp(settingsApp({ sync: noop }));
    phone.openApp('settings');
    root.querySelector('[data-tab="display"]').click();
    root.querySelector('#opt-fpscap').value = '0';
    const $ = (id) => root.querySelector('#' + id), advanced = arg === 'advanced';
    const panel = new GraphicsPanel({
      preset: $('opt-graphics'), bench: { button: $('btn-bench'), value: $('opt-bench-val') }, advanced: $('opt-advanced'), toggle: $('opt-advanced-on'),
      reload: { row: $('opt-reload-row'), button: $('btn-gfx-reload') }, change: (g) => panel.sync(g), run: noop, restart: noop,
    });
    panel.sync({ preset: advanced || !arg ? 'medium' : arg, over: {}, bench: null });
    if (advanced) {
      $('opt-advanced-on').checked = true;
      $('opt-advanced').hidden = false;
    }
    await new Promise((done) => setTimeout(done, 300));
    await frames(4);
  },
  /** Settings, Controls: the Camera group (Look sensitivity, or Touch sensitivity with touch=1, and Invert Y) over the key bindings; arg sets both sensitivities (1.5) and turns Invert Y on. */
  /** The Tips guidebook (ui/phone/tipsguide.js) in the phone, on one topic (arg, e.g. chatcmds) or the index (no arg); &seen=<id,...> marks those tips shown first and &chapter=<n> opens that chapter of the index, scrolled to its end. */
  async guide(arg) {
    localStorage.clear();
    if (q.get('seen')) localStorage.setItem('ubcsim.tips', JSON.stringify(Object.fromEntries(q.get('seen').split(',').map((id) => [id, 1]))));
    const [{ Phone }, { mountGuide }] = await Promise.all([import('../src/ui/phone/phone.js'), import('../src/ui/phone/tipsguide.js')]);
    const root = Object.assign(document.createElement('div'), { id: 'phone', className: 'held-in' });
    document.body.append(root);
    const noop = () => {};
    const phone = new Phone({ root, place: 'UBC', name: () => 'Sam', look: () => null, isOut: () => true, putAway: noop, buzz: noop, play: noop });
    phone.addApp({ id: 'tips', name: 'Tips', icon: '', onOpen: (topic) => mountGuide(phone.apps.get('tips').el, topic) });
    phone.openApp('tips', arg || undefined);
    const chapter = q.get('chapter') && root.querySelectorAll('.tg-group')[+q.get('chapter')];
    if (chapter) {
      chapter.setAttribute('open', '');
      chapter.querySelector('.tg-topics').lastElementChild.scrollIntoView({ block: 'end' });
    }
    await new Promise((done) => setTimeout(done, 300));
    await frames(4);
  },
  /** The desktop HUD buttons from index.html (#hud-btns) with their live key chips, over a sky. */
  async hudbtns() {
    localStorage.clear();
    const [{ refresh }, html] = await Promise.all([import('../src/core/bindings.js'), fetch('index.html').then((r) => r.text())]);
    const hud = new DOMParser().parseFromString(html, 'text/html').getElementById('hud');
    hud.hidden = false;
    for (const el of [...hud.children]) if (el.id !== 'hud-btns') el.remove();
    stage.style.background = 'linear-gradient(#8fb6d9, #c9d8e4 60%, #6d7f5a 60%)';
    document.body.append(hud);
    refresh(hud);
    await frames(4);
  },
  /**
   * The in-play HUD around the Notebook button: the real #hud from index.html with its top-right row, the minimap frame,
   * the wallet, the party card and the quest tracker (ui/tracker.js), and the real Notebook's button (ui/notebook/notebook.js)
   * with its live key. arg is a comma list: track (a tracked waypoint over Homecoming's step), way (the waypoint alone),
   * quest (the step alone), courier (a Courier job; with medal, a quoted job's Gold countdown), race (a race in the slot), long (a long step), party (a
   * party of three above the tracker), home (the house and decor buttons in the row). Under &touch=1, the touch layout;
   * &keep=1 keeps the saved key bindings (tools/journal-keys-test.mjs reloads with them).
   */
  async journalhud(arg = '') {
    if (!q.has('keep')) localStorage.clear();
    const on = new Set((arg || '').split(',').filter(Boolean));
    const [{ TOUCH }, { refresh, bindings }, { QuestTracker }, { Notebook }, { QuestBook }, html] = await Promise.all([import('../src/core/quality.js'), import('../src/core/bindings.js'), import('../src/ui/tracker.js'), import('../src/ui/notebook/notebook.js'), import('../src/activities/quests/questbook.js'), fetch('index.html').then((r) => r.text())]);
    const hud = new DOMParser().parseFromString(html, 'text/html').getElementById('hud');
    hud.hidden = false;
    if (!TOUCH) for (const el of [...hud.children]) if (!['hud-btns', 'minimap', 'map-key', 'cash', 'party-hud', 'tracker', 'location', 'prompt', 'call-chip', 'voice-me', 'fare-chip'].includes(el.id)) el.remove();
    document.body.style.background = 'linear-gradient(#8fb6d9, #c9d8e4 55%, #6d7f5a 55%)';
    document.body.append(hud);
    hud.querySelector('#cash').innerHTML = '<b>$1,284.50</b>';
    if (TOUCH) {
      document.documentElement.classList.add('touch');
      document.body.classList.add('touch');
      const { TouchControls } = await import('../src/ui/touch.js'), none = () => false;
      new TouchControls({ state: () => 'play', fight: { active: false }, fishing: { equipped: false }, sports: { ready: none, release() {} }, fun: none, driving: none, bikeCallable: () => true, chatty: () => true, clubGear: { active: false, ads: false, list: [], weapon: {}, releaseFire() {} }, sound: { start() {} }, look() {}, openMap() {}, phoneOut: none, putAway() {} }).update();
    }
    if (on.has('home')) {
      const [{ Recall }, { Furnish }] = await Promise.all([import('../src/activities/residences/recall.js'), import('../src/activities/residences/furnish.js')]);
      const units = { inside: false, keyed: true, glowing: false, prepare() {}, unprep() {} }, player = { pos: { x: 0, z: 0 }, vel: { x: 0, z: 0 }, heading: 0 };
      const recall = new Recall({ units, player, rapture: { play() {} }, request: async () => ({ ok: true }), playing: () => true, hud, bar: hud.querySelector('#hud-btns') });
      Object.defineProperty(recall, 'unit', { get: () => ({ id: 'brock' }) });
      Object.defineProperty(recall, 'cooling', { get: () => 0 });
      const furnish = new Furnish({ units, decor: { editing: false, start() {}, stop() {} }, playing: () => true, bar: hud.querySelector('#hud-btns'), after: recall.btn });
      recall.update(0);
      units.inside = true;
      furnish.update();
    }
    const tracker = new QuestTracker();
    if (on.has('party')) {
      const party = hud.querySelector('#party-hud');
      party.hidden = false;
      party.innerHTML = ['Maya', 'Jun', 'Priya'].map((n) => '<span>' + n + '</span>').join('');
    }
    const views = {
      way: () => tracker.show('track', { name: 'Koerner Library', value: '240 m', dir: 0.6 }),
      courier: () => tracker.show('courier', { name: 'Blue Chip Cafe', text: 'Deliver by', value: '4:12', ...(on.has('medal') ? { medal: { text: 'Gold in', value: '1:05' } } : {}) }),
      race: () => tracker.show('race', { name: 'Wreck Beach run', value: '0:42.1', dir: 0.2, rows: [{ text: 'Gate 3 of 8', cls: 'next' }] }),
      quest: (long) => tracker.show('quest', { name: 'Thunderbird Homecoming', step: long ? 'Bring the catch to the Thunderbird statue by the Student Union Building before the evening crowd' : 'Catch a fish', detail: long ? 'Ask around the Nest about the old homecoming route' : 'Any fish', at: 'Spanish Banks' }),
    };
    if (on.has('track') || on.has('way')) views.way();
    if (on.has('courier')) views.courier();
    if (on.has('race')) views.race();
    if (on.has('track') || on.has('long') || on.has('quest')) views.quest(on.has('long'));
    bindings.context(() => ({}));
    const quests = new QuestBook();
    const nb = new Notebook({ quests, player: { pos: { x: 0, z: 0 } }, bike: {}, sound: null, close() {}, name: () => 'Sam', look: () => null, photo: () => null });
    tracker.onQuest = (el) => nb.dock?.(el);
    nb.dock?.(tracker.quest);
    nb.update(0, true);
    refresh(hud);
    await frames(4);
    const measure = () => {
      const box = (el) => { const r = el?.getBoundingClientRect(); return el && el.checkVisibility() ? [Math.round(r.left), Math.round(r.top), Math.round(r.right), Math.round(r.bottom)] : null; };
      const ids = ['minimap', 'map-key', 'cash', 'party-hud', 'tracker', 'nb-cue', 'location', 'home-btn', 'decor-btn', 'feedback-btn', 'tips-btn', 'parcels-btn', 'inv-btn', 'phone-btn', 't-bag'];
      const boxes = Object.fromEntries(ids.map((id) => [id, box(document.getElementById(id))]));
      const hit = (a, b) => a && b && a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];
      const overlaps = [];
      for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++) if (!(ids[i] === 'minimap' && ids[j] === 'map-key') && !(ids[i] === 'map-key' && ids[j] === 'cash') && hit(boxes[ids[i]], boxes[ids[j]])) overlaps.push(ids[i] + '/' + ids[j]);
      const keys = Object.fromEntries([...document.querySelectorAll('.hud-btn')].filter((b) => b.checkVisibility()).map((b) => [b.id, b.querySelector('kbd')?.checkVisibility() ? b.querySelector('kbd').textContent : '']));
      const at = nb.cue.parentElement;
      return { boxes, overlaps, keys, cue: at.id === 'hud-btns' ? 'row:' + (nb.cue.previousElementSibling?.id || '') : at === tracker.el ? 'tracker' : at.matches('li.quest') ? 'quest-row' : at.id || at.tagName, viewport: [innerWidth, innerHeight] };
    };
    window.journalhud = { nb, tracker, views, measure };
    return measure();
  },
  /**
   * The Parcels nudge (ui/parcels/unseen.js) over the real HUD markup from index.html: `on` (default) with a parcel the player hasn't seen, `off` once
   * Parcels has been open. Desktop shows the K button; under &touch=1 the touch layout shows the Inventory button, where Parcels lives.
   */
  async parcelnudge(arg = 'on') {
    localStorage.clear();
    const [{ ParcelNudge, showDots }, { TOUCH }, { refresh }, html] = await Promise.all([import('../src/ui/parcels/unseen.js'), import('../src/core/quality.js'), import('../src/core/bindings.js'), fetch('index.html').then((r) => r.text())]);
    const hud = new DOMParser().parseFromString(html, 'text/html').getElementById('hud');
    hud.hidden = false;
    if (!TOUCH) for (const el of [...hud.children]) if (el.id !== 'hud-btns') el.remove();
    document.body.style.background = 'linear-gradient(#8fb6d9, #c9d8e4 60%, #6d7f5a 60%)';
    document.body.append(hud);
    if (TOUCH) {
      document.documentElement.classList.add('touch');
      document.body.classList.add('touch');
      const { TouchControls } = await import('../src/ui/touch.js'), none = () => false;
      new TouchControls({ state: () => 'play', fight: { active: false }, fishing: { equipped: false }, sports: { ready: none }, fun: none, driving: none, bikeCallable: () => true, chatty: () => true, clubGear: { active: false, ads: false, list: [], weapon: {} }, look() {}, openMap() {}, phoneOut: none, putAway() {} }).update();
    }
    refresh(hud);
    const bag = { next: 5, items: [{ k: 'box', id: 'tidewater.plain', u: 4, at: 1 }] }, save = { parcelseen: 3 };
    const nudge = new ParcelNudge({ items: () => bag.items, next: () => bag.next, get: (k) => save[k], set: (k, v) => { save[k] = v; }, show: (on) => showDots(document, on) });
    nudge.refresh();
    if (arg === 'off') nudge.open(true), nudge.open(false);
    await frames(4);
  },
  /** The party card under the wallet (ui/partyhud.js) for a party of three, or (arg 'solo') just you with Share invite link. */
  async partyhud(arg) {
    localStorage.clear();
    const [{ PartyHud }, html] = await Promise.all([import('../src/ui/partyhud.js'), fetch('index.html').then((r) => r.text())]);
    const hud = new DOMParser().parseFromString(html, 'text/html').getElementById('hud');
    hud.hidden = false;
    for (const el of [...hud.children]) if (el.id !== 'party-hud') el.remove();
    stage.style.background = 'linear-gradient(#8fb6d9, #c9d8e4 60%, #6d7f5a 60%)';
    document.body.append(hud);
    const names = ['Maya', 'Jun', 'Priya'].slice(0, arg === 'solo' ? 1 : 3);
    const fns = [];
    const party = { id: 'p1', lead: 'C0', members: names.map((name, i) => ({ code: 'C' + i, name, on: i !== 2 })), call: new Set(['C0', 'C1']), invites: new Map(), get size() { return this.members.length; }, listen: (t, fn) => t === 'change' && fns.push(fn), peerOf: () => null };
    const chat = { notice() {}, drawTabs() {}, command() {}, system() {}, partyLine() {} };
    new PartyHud({ party, call: { on: true, muted: false, linkState: () => 'live' }, chat, safety: {}, toast() {}, invite() {}, tips: null, root: document.getElementById('party-hud'), me: () => 'C0', talking: (c) => c === 'C1', open() {}, share() {}, warm() {} });
    for (const fn of fns) fn(null);
    await frames(4);
  },
  async controls(arg) {
    localStorage.clear();
    const doc = new DOMParser().parseFromString(await (await fetch('index.html')).text(), 'text/html');
    const [{ Phone }, { settingsApp }, { ControlsPanel }, { lookSettings }, { TOUCH }] = await Promise.all([import('../src/ui/phone/phone.js'), import('../src/ui/phone/settings.js'), import('../src/ui/controls.js'), import('../src/ui/looksettings.js'), import('../src/core/quality.js')]);
    if (TOUCH) {
      document.head.insertAdjacentHTML('beforeend', '<link rel="stylesheet" href="touch.css">');
      document.documentElement.classList.add('touch');
      document.body.classList.add('touch');
    }
    const root = Object.assign(document.createElement('div'), { id: 'phone', className: 'held-in' });
    root.append(doc.querySelector('#phone > [data-app="settings"]'));
    document.body.append(root);
    const noop = () => {};
    const phone = new Phone({ root, place: 'UBC', name: () => 'Sam', look: () => null, rename: async () => true, setFun: noop, pov: () => false, setPov: noop, spawn: () => '', dressRandom: noop, play: noop, openBag: noop, isOut: () => true, putAway: noop, buzz: noop });
    phone.addApp(settingsApp({ sync: noop }));
    phone.openApp('settings');
    root.querySelector('[data-tab="' + (new URLSearchParams(location.search).get('tab') || 'controls') + '"]').click();
    const panel = new ControlsPanel(root.querySelector('#keybinds'));
    const { Held } = await import('../src/player/held.js');
    const held = new Held({ player: {}, blocked: () => false, release: noop, lock: noop });
    held.register({ id: 'phone', key: 'phone', root, free: true, onKey: (e) => phone.onKey(e), onEsc: () => phone.back() });
    held.open('phone');
    root.classList.add('held-in');
    window.__controls = { phone, held, panel };
    const settings = arg ? { lookSens: +arg, touchSens: +arg, invertY: true } : { lookSens: 1, touchSens: 1, invertY: false };
    const sync = lookSettings(root, { settings, set: (k, v) => { settings[k] = v; sync(); }, touch: TOUCH });
    await new Promise((done) => setTimeout(done, 300));
    await frames(4);
  },
  /** The title loader (index.html #backdrop, ui/loader.js) while a boot stage runs (default world), over a title shot. */
  async loader(arg) {
    arg ||= 'world';
    localStorage.clear();
    const html = await (await fetch('index.html')).text();
    const doc = new DOMParser().parseFromString(html, 'text/html');
    document.body.prepend(doc.getElementById('backdrop'));
    const root = document.documentElement, phone = matchMedia('(orientation: portrait)').matches;
    Object.assign(root.dataset, { shot: 'clock', boot: 'load' });
    document.querySelector('.bd-title > span').textContent = 'Ladner Clock Tower';
    const img = document.querySelector('.bd-pan img');
    await new Promise((done) => Object.assign(img, { onload: done, onerror: done, src: 'assets/backdrop/clock-' + (phone ? 'phone' : 'desktop') + '.webp' }));
    img.classList.add('in');
    const { STAGES, stageEnd } = await import('../src/core/bootclock.js');
    const { startLoader } = await import('../src/ui/loader.js');
    startLoader();
    for (const s of STAGES.slice(0, STAGES.indexOf(arg))) stageEnd(s);
    await new Promise((done) => setTimeout(done, 1200));
    await frames(4);
  },
  /**
   * The first-load shell's screens in index.html's #backdrop (ui/loadgate.js): 'inapp' is the in-app browser's way out
   * for this page's user agent (tools/capture.mjs --ua), 'lowmem' the note while a load retries on the memory floor,
   * 'hold' the note once the floor ran out too, 'signin' the sign-in after a lost session and 'signin.sent' once its
   * link is sent; 'name' the name step with its Sign in, 'name.signin' the sign-in it opens over a typed name, and
   * 'name.back' the name step after Back, the typed name kept.
   */
  async loadgate(arg) {
    arg ||= 'inapp';
    localStorage.clear();
    const html = await (await fetch('index.html')).text();
    const start = html.indexOf('<div id="backdrop">'), end = html.indexOf('<script>', start);
    document.body.insertAdjacentHTML('afterbegin', html.slice(start, end));
    const root = document.documentElement, ua = navigator.userAgent;
    root.dataset.shot = 'clock';
    document.querySelector('#backdrop .bd-title > span').textContent = 'Ladner Clock Tower';
    const img = document.querySelector('#backdrop .bd-pan img');
    await new Promise((done) => Object.assign(img, { onload: done, onerror: done, src: 'assets/backdrop/clock-' + (innerHeight > innerWidth ? 'phone' : 'desktop') + '.webp' }));
    img.classList.add('in');
    const [{ inAppGate, lowMemory, signInGate, nameSignIn }, { appOf }, { TOUCH }] = await Promise.all([import('../src/ui/loadgate.js'), import('../src/net/arrival.js'), import('../src/core/quality.js')]);
    if (arg.startsWith('name')) {
      root.dataset.boot = 'name';
      const form = document.getElementById('shell');
      nameSignIn(form, async () => 'sent', { keys: !TOUCH });
      if (arg !== 'name') {
        form.querySelector('input').value = 'Sam';
        form.querySelector('.bd-signin').click();
      }
      if (arg === 'name.back') [...document.querySelectorAll('.bd-note .ui-btn')].find((b) => b.textContent === 'Back').click();
    } else if (arg.startsWith('signin')) {
      root.dataset.boot = 'load';
      signInGate(async () => 'sent');
      if (arg === 'signin.sent') {
        const form = document.querySelector('.bd-note form');
        form.querySelector('input').value = 'sam@student.ubc.ca';
        form.requestSubmit();
      }
    } else if (arg === 'inapp') {
      if (!appOf(ua)) throw new Error('not an in-app browser: ' + ua);
      root.dataset.boot = 'inapp';
      inAppGate(/\b(iPhone|iPad|iPod)\b/.test(ua));
    } else {
      root.dataset.boot = arg === 'hold' ? 'hold' : 'load';
      document.documentElement.style.setProperty('--load', '0.3');
      lowMemory(arg === 'hold');
    }
    await frames(4);
  },
  /** The loader phone's first onboarding step over a title shot's wallpaper (clock, chan or fountain; index.html #backdrop). */
  async onboard(arg = 'clock') {
    localStorage.clear();
    const wait = arg === 'wait';
    if (wait) arg = 'clock';
    document.documentElement.dataset.shot = arg;
    const { Phone } = await import('../src/ui/phone/phone.js');
    const root = Object.assign(document.createElement('div'), { id: 'phone', className: 'held-in' });
    document.body.append(root);
    const noop = () => {};
    const phone = new Phone({ root, place: 'UBC', name: () => 'Sam', look: () => null, rename: async () => true, setFun: noop, pov: () => false, setPov: noop, spawn: () => '', dressRandom: noop, play: noop, openBag: noop, isOut: () => true, putAway: noop, buzz: noop });
    phone.onboard(true);
    if (wait) {
      document.documentElement.style.setProperty('--load', '0.62');
      phone.setStatus('Warming up…', false);
      phone.go('play');
    }
    await Promise.all([...document.querySelectorAll('.ph-screen')].flatMap((el) => [...getComputedStyle(el).backgroundImage.matchAll(/url\("?([^")]+)"?\)/g)])
      .map(([, src]) => new Promise((done) => Object.assign(new Image(), { onload: done, onerror: done, src }))));
    await frames(4);
  },
  /** The phone's home grid with every app tile (home), or the Posters app with stock (4 of 4 up) and three drafts (posters). */
  /** The Lyme scooter's kick meter (ui/kickmeter.js) in the corner stack over the speedometer, or the touch kick button with --touch: ui=kickmeter&arg=<charges>.<next %> (default 1.40). */
  async kickmeter(arg = '1.40') {
    const [n, pct] = String(arg).split('.').map(Number), { KickMeter } = await import('../src/ui/kickmeter.js'), { TOUCH } = await import('../src/core/quality.js');
    document.body.insertAdjacentHTML('beforeend', '<div id="hud"><div id="corner" style="position:absolute"><div id="speedo" class="ui-hudtext on"><b>112</b><span class="ui-hudcap">km/h</span></div></div></div>');
    let touchRoot = null;
    if (TOUCH) {
      touchRoot = Object.assign(document.createElement('div'), { id: 'touch', innerHTML: '<div class="t-pad" style="position:fixed;right:24px;bottom:24px"></div>' });
      document.body.append(touchRoot);
    }
    stage.classList.add('model');
    const drive = { scoot: { meter: { n, max: 3, next: n >= 3 ? 1 : (pct || 0) / 100 }, kicks: 0 }, pressKick() {} };
    const m = new KickMeter({ drive, canvas: document.createElement('canvas'), touchRoot, live: () => true, playing: () => true });
    m.update();
    await frames(3);
    return { hidden: m.el.hidden, empty: m.el.classList.contains('empty'), key: m.key?.textContent ?? null };
  },
  /** The phone's home screen and where every app lives (tools/capture-phonehome.js): ui=phonehome&arg=<new|resident|staff>[.<view>]. */
  phonehome: async (arg) => (await import('./capture-phonehome.js')).phonehome(arg, frames),
  /** The level notice wired as main.js wires it (tools/capture-levelnote.js): ui=levelnote&arg=<seen>[.<level>]. */
  levelnote: async (arg) => (await import('./capture-levelnote.js')).levelnote(arg, frames),
  /** The Closet's backdrop and controls over an avatar under the real sky (tools/capture-closetstudio.js): ui=closetstudio&arg=<backdrop id|none>[.<hour>[.<outfit piece id>]]. */
  /** The Closet app in the real phone and its category strip (tools/capture-closet.js): ui=closet&arg=<start|end|last|reopen|hair[.<style id>]>. */
  closet: async (arg) => (await import('./capture-closet.js')).closetShot(arg || 'start', frames),
  closetstudio: async (arg) => (await import('./capture-closetstudio.js')).closetStudio(arg, frames),
  wallet: async (arg) => (await import('./capture-wallet.js')).wallet(arg, frames),
  /** Poster shortcuts: the Posters app, the editor, a close-up (view, mine) or placing (tools/capture-posterkeys.js): ui=posterkeys&arg=<app|editor|view|mine|place>. */
  posterkeys: async (arg) => (await import('./capture-posterkeys.js')).posterKeys(arg || 'app', frames),
  /** The staff print review page the logs channel links (tools/capture-modprint.js): ui=modprint&arg=<staff|reject|decided|signedout>. */
  modprint: async (arg) => (await import('./capture-modprint.js')).modPrint(arg || 'staff', frames),
  iosbench: async () => {
    const panel = document.createElement('iframe');
    panel.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;border:0';
    panel.src = '/tools/ios-bench/index.html';
    const ready = new Promise((resolve) => { panel.onload = resolve; });
    document.body.append(panel);
    await ready;
    return { start: !!panel.contentDocument.querySelector('#start') };
  },
  /** The staff newsletter photo gallery #ops links (tools/capture-newsphotos.js): ui=modphotos&arg=<week|focus|reject|picked|helper|signedout>. */
  modphotos: async (arg) => (await import('./capture-newsphotos.js')).modPhotos(arg || 'week', frames),
  /** The Photos app's Submit to newsletter panel (tools/capture-newsphotos.js): ui=newsphoto&arg=<submit|form|sent|picked|asked|closed>. */
  newsphoto: async (arg) => (await import('./capture-newsphotos.js')).newsPhoto(arg || 'submit', frames),
  campusidentity: async (arg) => (await import('./capture-campusidentity.js')).campusIdentity(arg, frames),
  /** A stranger's profile card head, its level chip on the avatar and its tag row: ui=profile&arg=<staff|staffbare|player|playerbare|staffnolv|staffpronouns|playerother|staffcontrib|playercontrib> (tools/capture-campusidentity.js), or an admin's staff actions on a player: arg=staffview[.menu|.mod][.armed|.ban] (tools/capture-staffacts.js). */
  profile: async (arg) => arg?.startsWith('staffview') ? (await import('./capture-staffacts.js')).staffView(arg, frames) : (await import('./capture-campusidentity.js')).profileCard(arg || 'staff', frames),
  async apps(arg) {
    arg ||= 'home';
    localStorage.clear();
    const [{ Phone }, { ICONS }, { icon }] = await Promise.all([import('../src/ui/phone/phone.js'), import('../src/ui/phone/icons.js'), import('../src/ui/kit/icons.js')]);
    const root = Object.assign(document.createElement('div'), { id: 'phone', className: 'held-in' });
    document.body.append(root);
    const noop = () => {};
    const phone = new Phone({ root, place: 'UBC', name: () => 'Sam', look: () => null, rename: async () => true, setFun: noop, pov: () => false, setPov: noop, spawn: () => '', dressRandom: noop, play: noop, openBag: noop, isOut: () => true, putAway: noop, buzz: noop });
    const now = Date.now();
    const apps = {
      posters: async () => (await import('../src/ui/phone/posters.js')).postersApp({
        posters: { mine: { left: 3, live: 4, next: now + 2 * 86400e3 + 5 * 3600e3, verified: true }, blocked: () => 'max_live', refresh: async () => {}, make: noop, place: noop },
        phone, close: noop, open: noop,
      }),
    };
    const HOME = [['camera', 'Camera'], ['settings', 'Settings'], ['map', 'Map'], ['friends', 'Friends'], ['me', 'My profile'], ['look', 'Closet'], ['near', 'Nearby'], ['messages', 'Messages'], ['party', 'Party'],
      ['bank', 'Bank'], ['photos', 'Photos'], ['study', 'Study'], ['decor', 'Decor', 'armchair'], ['posters', 'Posters'], ['tips', 'Tips'], ['about', 'About']];
    for (const [id, name, glyph] of HOME) phone.addApp(apps[id] && id === arg ? await apps[id]() : { id, name, icon: ICONS[id] || icon(glyph) });
    if (arg === 'posters') {
      document.head.append(Object.assign(document.createElement('link'), { rel: 'stylesheet', href: 'src/ui/posters/posterview.css' }));
      const { saveDraft } = await import('../src/ui/posters/drafts.js');
      const sheet = (bg, ink) => {
        const c = Object.assign(document.createElement('canvas'), { width: 384, height: 512 }), g = c.getContext('2d');
        g.fillStyle = bg; g.fillRect(0, 0, 384, 512); g.fillStyle = ink; g.fillRect(40, 60, 304, 90); g.beginPath(); g.arc(192, 330, 110, 0, 7); g.fill();
        return new Promise((done) => c.toBlob(done));
      };
      for (const [bg, ink] of [['#f4ead2', '#b83b2b'], ['#1f3a5f', '#f2a900'], ['#2e7d4f', '#fbf7ee']]) await saveDraft('guest', { image: await sheet(bg, ink) });
    }
    if (arg === 'home') phone.home();
    else phone.openApp(arg);
    await new Promise((done) => setTimeout(done, 300));
    await frames(4);
  },
  /**
   * The Decor app (ui/phone/decor.js) on a Brock Commons lease with five pieces out and a bookshelf packed: home (in the
   * room), away (elsewhere: Go home), item (a piece's page in the room, its fit checked against the room) or new (in the
   * room, nothing owned).
   */
  async decor(arg = 'home') {
    localStorage.clear();
    const [{ fresh }, { store }, { HOME }] = await Promise.all([import('../src/economy/actions.js'), import('../src/core/store.js'), import('../src/economy/prices.js')]);
    const until = Date.now() + 3 * HOME.week;
    const decor = arg === 'new' ? [] : [['rug', 2.25, 6, 0], ['plant', 1.5, 7, 0], ['poster', 0.01, 4, 1], ['duvetubc', 3.55, 6.5, 0], ['desklamp', 0.25, 5.5, 0], ['bookshelf']].map(([id, s, t, r]) => (s == null ? { id } : { id, s, t, r }));
    store.set('ledger.base', { ...fresh(), wallet: { cents: 9120, owned: [] }, home: { ...fresh().home, unit: 'brock', since: until - 4 * HOME.week, until, decor } });
    const [{ Phone }, { decorApp }] = await Promise.all([import('../src/ui/phone/phone.js'), import('../src/ui/phone/decor.js')]);
    const root = Object.assign(document.createElement('div'), { id: 'phone', className: 'held-in' });
    document.body.append(root);
    const noop = () => {};
    const phone = new Phone({ root, place: 'UBC', name: () => 'Sam', look: () => null, rename: async () => true, setFun: noop, pov: () => false, setPov: noop, spawn: () => '', dressRandom: noop, play: noop, openBag: noop, isOut: () => true, putAway: noop, buzz: noop });
    phone.addApp(decorApp({ decor: { start: noop }, units: { inside: arg !== 'away' }, close: noop, toast: noop, sound: null, goHome: noop }));
    phone.openApp('decor');
    if (arg === 'item') document.querySelector('[data-open="beanbag"]').click();
    if (q.has('homekeys')) window.homeFixture = { phone };
    await new Promise((done) => setTimeout(done, 400));
    await frames(4);
  },
  /**
   * The Shop app (ui/phone/shop.js) with the stock as shipped (the hero is the pompom beanie): today (the drop, three pieces hearted), catalogue (the Catalogue, Top picked), item (a piece's
   * page, second colourway picked), owned (the same, owned in that colourway), short (the same, with too little on the meal plan),
   * tryon (the same, hearted and being tried on), wish (the Catalogue filtered to the wishlist) or outfit (the Game Day outfit's
   * page with its cap owned), y2k (the Y2K Errand outfit page), bottoms (the Catalogue, Bottom picked), eyewear (the Catalogue, Eyewear picked), frames (the Square Frames' page), costumes (Today on a day with the Rare and Epic costumes in the drop), onesie (the Bunny Onesie's page from that Today), boxes (the Boxes tab, a few Tidewater pieces owned) box (the Tidewater Stylebox's page, with
   * pity under way and the intro price) boxbuy (the same, scrolled to its Buy and odds), pack (the Kitchen Reserve Stylebox's Buy and Buy 10, intro used up) or packintro (the same with 3 left at the intro price).
   */
  async shop(arg = 'today') {
    localStorage.clear();
    await parcelLevel();
    const [{ fresh }, { store }, { CATALOG, PIECE }] = await Promise.all([import('../src/economy/actions.js'), import('../src/core/store.js'), import('../src/player/cosmeticdata.js')]);
    const hero = PIECE['campus.pompom-beanie'];
    const s = fresh();
    if (arg === 'owned') s.closet = { v: 2, pieces: [{ u: 'capshop1', id: hero.id, c: 1, s: 0, at: 1 }] };
    if (arg === 'outfit') s.closet = { v: 2, pieces: [{ u: 'capshop2', id: 'campus.ball-cap', c: 0, s: 0, at: 1 }] };
    if (arg === 'pack' || arg === 'packintro') s.closet = { v: 2, pieces: [], intro: { reserve: arg === 'pack' ? 10 : 7 } };
    if (['boxes', 'box', 'boxbuy'].includes(arg)) s.closet = { v: 2, pieces: CATALOG.filter((p) => p.box === 'tidewater').filter((_, i) => i % 23 === 0).map((p, i) => ({ u: 'capbox' + i, id: p.id, s: 0, at: 1 })), pity: { style: { e: 9, l: 37 } }, intro: { style: 3 } };
    store.set('shopWish', ['today', 'wish', 'tryon'].includes(arg) ? [hero.id, 'campus.varsity', 'campus.knit-scarf'] : []);
    store.set('ledger.base', { ...s, wallet: { cents: arg === 'short' ? 420 : ['pack', 'packintro'].includes(arg) ? 91200 : 9120, owned: [] } });
    const [{ Phone }, { shopApp }] = await Promise.all([import('../src/ui/phone/phone.js'), import('../src/ui/phone/shop.js')]);
    const root = Object.assign(document.createElement('div'), { id: 'phone', className: 'held-in' });
    document.body.append(root);
    const noop = () => {};
    const phone = new Phone({ root, place: 'UBC', name: () => 'Sam', look: () => null, rename: async () => true, setFun: noop, pov: () => false, setPov: noop, spawn: () => '', dressRandom: noop, play: noop, openBag: noop, isOut: () => true, putAway: noop, buzz: noop });
    phone.addApp(shopApp({ toast: noop, sound: null, tryOn: noop, endTryOn: noop, selfie: noop, now: () => (['costumes', 'onesie'].includes(arg) ? Date.UTC(2026, 11, 22, 20) : Date.UTC(2026, 11, 12, 18)) }));
    phone.openApp('shop');
    if (arg === 'wish') document.querySelector('[data-act="wishes"]').click();
    else if (['boxes', 'box', 'boxbuy', 'pack', 'packintro'].includes(arg)) document.querySelector('[data-tab="boxes"]').click();
    else if (!['today', 'costumes', 'onesie'].includes(arg)) document.querySelector('[data-tab="catalogue"]').click();
    if (arg === 'bottoms') document.querySelector('[data-slot="bottom"]').click();
    if (arg === 'eyewear' || arg === 'frames') document.querySelector('[data-slot="eyes"]').click();
    if (arg === 'onesie') document.querySelector('[data-open="costume.bunny-onesie"]').click();
    if (arg === 'frames') document.querySelector('[data-open="eyewear.square-frames"]').click();
    if (arg === 'box' || arg === 'boxbuy') document.querySelector('[data-open="b:tidewater"]').click();
    if (arg === 'catalogue') document.querySelector('[data-slot="top"]').click();
    if (['item', 'owned', 'short', 'tryon'].includes(arg)) {
      document.querySelector('[data-open="' + hero.id + '"]').click();
      document.querySelector('[data-way="1"]').click();
    }
    if (arg === 'tryon') document.querySelector('[data-act="try"]').click();
    if (arg === 'outfit') {
      document.querySelector('[data-open="campus.wordmark-hoodie"]').click();
      document.querySelector('[data-open="o:gameday"]').click();
    }
    if (arg === 'y2k') {
      document.querySelector('[data-open="street.leopard-babytee"]').click();
      document.querySelector('[data-open="o:y2k"]').click();
    }
    if (arg === 'pack' || arg === 'packintro') {
      document.querySelector('[data-open="b:kitchen"]').click();
      document.querySelector('[data-tier="reserve"]').click();
      document.querySelector('.ph-shop-boxrow').scrollIntoView({ block: 'center' });
    }
    if (arg === 'boxbuy') document.querySelector('.ph-shop-boxrow').scrollIntoView({ block: 'center' });
    await new Promise((done) => setTimeout(done, 1200));
    await frames(4);
  },
  /**
   * Parcels (ui/parcels/parcels.js) panel with the Shop app on: empty (no parcels, Shop boxes offered) or shelf (two
   * Tidewater boxes, none selected) or keys (every type, ten copies of the selected Reserve). `&level=0` (also on shop and inventory,
   * and stall) locks parcels as an account below the visible Level 1 sees them; the default is Level 1.
   */
  async parcels(arg = 'empty') {
    localStorage.clear();
    await parcelLevel();
    const [THREE, { fresh }, { store }] = await Promise.all([import('three'), import('../src/economy/actions.js'), import('../src/core/store.js')]);
    const s = fresh();
    if (arg === 'shelf') s.backpack = { ...s.backpack, next: 3, items: [{ k: 'box', id: 'tidewater', u: 1, at: 1 }, { k: 'box', id: 'tidewater-reserve', u: 2, at: 1 }] };
    if (arg === 'keys') {
      const { TOUCH } = await import('../src/core/quality.js');
      document.documentElement.classList.toggle('touch', TOUCH);
      document.body.classList.toggle('touch', TOUCH);
      const { BOX } = await import('../src/player/cosmeticdata.js');
      const ids = [...Object.keys(BOX), ...Array(9).fill('tidewater-reserve')];
      s.backpack = { ...s.backpack, next: ids.length + 1, items: ids.map((id, i) => ({ k: 'box', id, u: i + 1, at: 1 })) };
    }
    store.set('ledger.base', { ...s, wallet: { cents: 9120, owned: [] } });
    const { Parcels } = await import('../src/ui/parcels/parcels.js');
    const parcels = new Parcels({ scene: new THREE.Scene(), camera: new THREE.PerspectiveCamera(), avatar: null, sound: null, toast: () => {}, tips: null, net: null, settings: {}, chat: null, players: new Map(), shop: () => {} });
    if (arg === 'keys') {
      window.parcels = parcels;
      parcels.select('tidewater-reserve');
    }
    parcels.show(true);
    await new Promise((done) => setTimeout(done, 800));
    await frames(4);
  },
  /**
   * A seller's counter (activities/shops/stall.js) seen from the customer's side: arg is the seller id (default fish). `&level=0` locks
   * parcels, so the tags and the board show the level, and the stats carry the focused parcel's prompt, its hold line and a buy's say.
   */
  async stall(arg = 'fish') {
    localStorage.clear();
    await parcelLevel();
    const [THREE_, { fresh }, { store }, { Stall }, { SHOPS }] = await Promise.all([import('three'), import('../src/economy/actions.js'), import('../src/core/store.js'), import('../src/activities/shops/stall.js'), import('../src/activities/shops/shopdata.js')]);
    store.set('ledger.base', { ...fresh(), wallet: { cents: 91200, owned: [] } });
    const canvas = document.createElement('canvas');
    canvas.style.cssText = 'position:fixed;inset:0;width:100vw;height:100vh';
    stage.append(canvas);
    const renderer = new THREE_.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
    renderer.setSize(innerWidth, innerHeight, false);
    const scene = new THREE_.Scene(), camera = new THREE_.PerspectiveCamera(50, innerWidth / innerHeight, 0.05, 50);
    scene.background = new THREE_.Color('#9fc3e0');
    const sun = new THREE_.DirectionalLight('#ffffff', 2.4);
    sun.position.set(2, 4, 3);
    scene.add(new THREE_.AmbientLight('#ffffff', 2.2), sun);
    const said = [], shop = SHOPS.find((x) => x.id === arg);
    const stall = new Stall({ id: shop.id, parent: scene, top: 0.88, width: 2, tray: false, till: 0.62, board: { x: 1.65, z: 1.22, yaw: -0.35 }, say: (t) => said.push(t), env: () => ({}) });
    const info = { title: shop.title, buys: 'fish', time: null, glut: null, next: null };
    stall.refresh(info);
    const t = stall.targets.find((x) => x.kind === 'box');
    stall.setFocus(t);
    stall.refresh(info);
    camera.position.set(1.3, 1.2, 4.2);
    camera.lookAt(1.2, 1.0, 0.5);
    camera.updateMatrixWorld();
    await new Promise((done) => setTimeout(done, 600));
    stall.refresh(info);
    renderer.render(scene, camera);
    const prompt = stall.prompt, bulk = stall.bulk(t.box);
    stall.buy();
    await frames(4);
    return { open: (await import('../src/economy/parcelgate.js')).parcelGate.open, prompt, bulk, said };
  },
  /**
   * The Marketplace app (ui/phone/market.js) on a Brock Commons lease holding a packed arcade cabinet, with a backpack
   * of a shiny Excellent Tyee and a Matsutake. Market closed (store stock only): list, lamps (the Lamps filter), f-<group> (any filter, such as f-bed), duvet (the Cherry Blossom duvet's page), item (the Chesterfield sofa's page), cars (the Cars filter), car (the Sports coupe's page, its second paint picked), carkeys (the coupe bought, keys waiting) or norent (no residence: buttons
   * off). Market open, against a stand-in net/market.js: mixed (Buy with three players' listings), listing (a listed
   * Kraken mount's page), armed (the Sturgeon listing's price button after one tap), sell (what you can sell), price (pricing the Tyee) or mine (two listed, one waiting for room,
   * one sold); printbuy (the Prints filter, each with its artist and what is left of its edition), printpage (a print's page), printlist (Sell with a poster 18 left and one sold out), printsell (pricing a print of your poster) or printmine (a print in review, one listed, one rejected, one returned unreviewed, a sold one and a bought print, each with its number); resalebuy (a resold print among the Prints: its artist and number), resalepage (its page: number and seller), resalelist (Sell with a bought print) or resalesell (pricing it: fee, artist royalty and what you get); clothes (the Clothing filter with two listed pieces), clotheslist (Sell with two closet pieces) or clothessell (pricing a closet piece), with clothing on.
   * The stand-in records buys and delists in window.marketCalls, answers a buy with window.marketAnswer(row) when set,
   * and window.marketPing() redraws the app as a market poll does; toasts land in window.toasts (tools/marketbuy-test.mjs).
   * window.__market is the stand-in itself, for tools/phonemoney-test.mjs.
   */
  async market(arg = 'list', tips = null) {
    localStorage.clear();
    const [{ fresh }, { store }, { HOME }] = await Promise.all([import('../src/economy/actions.js'), import('../src/core/store.js'), import('../src/economy/prices.js')]);
    const until = Date.now() + 3 * HOME.week, at = Date.now(), H = 3600e3;
    const s = fresh();
    s.backpack.items = [{ k: 'catch', id: 'tyee', kg: 32.4, shiny: true, q: 3, u: 1, at }, { k: 'fungi', id: 'matsutake', kg: 1.1, u: 2, at }];
    s.backpack.next = 3;
    if (arg.startsWith('clothes')) s.closet = { v: 2, pieces: [{ u: 'capmk001', id: 'campus.pompom-beanie', c: 1, s: 0, at }, { u: 'capmk002', id: 'tidewater.e.oilskin', s: 0, at }] };
    if (arg === 'carkeys') s.garage = { cars: [{ id: 'coupe', paint: 1, got: at, keys: 0, spot: 'thunderbird' }] };
    store.set('ledger.base', { ...s, wallet: { cents: 512040, owned: [] }, home: arg === 'norent' ? fresh().home : { ...fresh().home, unit: 'brock', since: until - 4 * HOME.week, until, decor: [{ id: 'arcade' }, ...(arg.startsWith('resale') ? [{ id: 'print', poster: posterAt(2), m: '00000000000000b1' }] : [])] } });
    const [{ Phone }, { marketApp }] = await Promise.all([import('../src/ui/phone/phone.js'), import('../src/ui/phone/market.js')]);
    const root = Object.assign(document.createElement('div'), { id: 'phone', className: 'held-in' });
    document.body.append(root);
    const noop = () => {};
    const row = (id, item, c, ref, hours, extra = {}) => ({ id, item, c, ref, state: 'open', until: at + hours * H, mine: false, seller: { code: 'K' + id, name: extra.name || 'kelpie' }, ...extra });
    const on = ['mixed', 'listing', 'sell', 'price', 'mine', 'armed', 'printmine', 'printsell', 'printbuy', 'printpage', 'printlist', 'resalebuy', 'resalepage', 'resalelist', 'resalesell', 'clothes', 'clothessell', 'clotheslist'].includes(arg);
    const market = on ? {
      on: true, max: 10,
      open: [row('a1', { k: 'trophy', id: 'kraken', kg: 410, q: 2 }, 450000, 216000, 50, { name: 'ms_frizzle' }), row('a2', { k: 'catch', id: 'sturgeon', kg: 184, q: 1 }, 14500, 12000, 120, { name: 'tbird_angler' }), row('a3', { decor: 'tv' }, 11000, 6000, 96, { name: 'gage4life' }),
        ...(arg === 'resalebuy' || arg === 'resalepage' ? [row('a8', { print: 'p3', m: '00000000000000b1', roy: 800 }, 8000, 500, 90, { name: 'kelpie', by: { code: 'KJ', name: 'june_paints' }, ed: { sold: 12, of: 25 }, no: 7 })] : []),
        ...(arg === 'printbuy' || arg === 'printpage' || arg === 'resalebuy' ? [row('a4', { print: 'p1' }, 2500, 500, 150, { name: 'june_paints', ed: { sold: 7, of: 25 } }), row('a5', { print: 'p2' }, 12000, 500, 30, { name: 'rio.draws', ed: { sold: 24, of: 25 } })] : []),
        ...(arg === 'clothes' ? [row('a6', { piece: 'campus.pompom-beanie', c: 1, s: 0 }, 2500, 1000, 140, { name: 'june_paints' }), row('a7', { piece: 'tidewater.e.oilskin', s: 0 }, 9000, 6000, 60, { name: 'tbird_angler' })] : [])],
      mine: arg === 'mine' ? [
        { ...row('m1', { k: 'catch', id: 'tyee', kg: 22.4, shiny: true, q: 3 }, 240000, 156000, 167), mine: true, fee: 24000 },
        { ...row('m2', { k: 'fungi', id: 'chanterelle', kg: 0.8 }, 6800, 4500, 3), mine: true, fee: 680 },
        { ...row('m3', { k: 'catch', id: 'coho', kg: 4.2 }, 1600, 1200, 0), mine: true, state: 'returning', why: 'expired' },
        { ...row('m4', { decor: 'beanbag' }, 4000, 1750, 0), mine: true, state: 'paid', fee: 400, buyer: 'Kelpie', sold: at - 2 * H },
      ] : arg === 'printmine' ? [
        { ...row('q1', { print: 'p1' }, 2500, 500, 167), mine: true, state: 'pending', fee: 250 },
        { ...row('q2', { print: 'p2' }, 6000, 500, 120), mine: true, fee: 600 },
        { ...row('q3', { print: 'p3' }, 1500, 500, 0), mine: true, state: 'rejected', why: 'text' },
        { ...row('q4', { print: 'p4' }, 1500, 500, 0), mine: true, state: 'returned', why: 'stale' },
        { ...row('q6', { print: 'p2' }, 6000, 500, 0, { ed: { sold: 3, of: 25 }, no: 3 }), mine: true, state: 'paid', fee: 600, buyer: 'Kelpie', sold: at - 3 * H },
      ] : [],
      bought: arg.startsWith('resale') ? [{ ...row('00000000000000b1', { print: posterAt(2) }, 4000, 500, 0, { name: 'june_paints', ed: { sold: 12, of: 25 }, no: 7 }), state: 'paid', bought: true, sold: at - 5 * H }] : arg === 'printmine' ? [{ ...row('q5', { print: 'p5' }, 4000, 500, 0, { name: 'june_paints', ed: { sold: 12, of: 25 }, no: 7 }), state: 'paid', bought: true, sold: at - 5 * H }] : [],
      listen: (fn) => (window.marketPing = fn), refresh: noop,
      buy: (r) => { (window.marketCalls ||= []).push(['buy', r.id, r.c]); return window.marketAnswer ? window.marketAnswer(r) : Promise.resolve(null); },
      delist: (id) => { (window.marketCalls ||= []).push(['delist', id]); return Promise.resolve(null); },
    } : null;
    window.__market = market;
    const phone = new Phone({ root, place: 'UBC', name: () => 'Sam', look: () => null, rename: async () => true, setFun: noop, pov: () => false, setPov: noop, spawn: () => '', dressRandom: noop, play: noop, openBag: noop, isOut: () => true, putAway: noop, buzz: noop });
    phone.addApp(marketApp({ market, toast: (t) => (window.toasts ||= []).push(t), sound: null, tips, carsOn: true, clothesOn: arg.startsWith('clothes') }));
    phone.openApp('market');
    const click = (q) => document.querySelector(q).click();
    if (arg === 'lamps') click('[data-filter="lamp"]');
    if (arg.startsWith('f-')) click('[data-filter="' + arg.slice(2) + '"]');
    if (arg === 'duvet') click('[data-open="s:duvetblossom"] .ph-decor-name');
    if (arg === 'armed') click('[data-buy="l:a2"]');
    if (arg === 'item') click('[data-open="s:chesterfield"] .ph-decor-name');
    if (arg === 'listing') click('[data-open="l:a1"] .ph-decor-name');
    if (arg === 'sell' || arg === 'price') click('[data-mode="sell"]');
    if (arg === 'price') { click('[data-sell="u:1"] .ph-decor-name'); const input = document.querySelector('.ph-mk-price'); input.value = '2400'; input.dispatchEvent(new Event('input')); }
    if (arg === 'mine') click('[data-mode="mine"]');
    if (arg === 'printmine') click('[data-mode="mine"]');
    if (arg === 'printbuy') click('[data-filter="print"]');
    if (arg === 'printpage') click('[data-open="l:a4"] .ph-decor-name');
    if (arg === 'resalebuy') click('[data-filter="print"]');
    if (arg === 'resalepage') click('[data-open="l:a8"] .ph-decor-name');
    if (arg === 'resalelist' || arg === 'resalesell') {
      window.fetch = async () => new Response(JSON.stringify({ posters: [] }), { headers: { 'Content-Type': 'application/json' } });
      click('[data-mode="sell"]');
      await new Promise((done) => setTimeout(done, 100));
    }
    if (arg === 'resalesell') {
      click('[data-sell="d:1"] .ph-decor-name');
      const input = document.querySelector('.ph-mk-price');
      input.value = '80';
      input.dispatchEvent(new Event('input'));
    }
    if (arg === 'printlist') {
      window.fetch = async () => new Response(JSON.stringify({ posters: [{ id: posterAt(1), at, sold: 7, of: 25 }, { id: posterAt(2), at, sold: 25, of: 25 }] }), { headers: { 'Content-Type': 'application/json' } });
      click('[data-mode="sell"]');
      await new Promise((done) => setTimeout(done, 100));
    }
    if (arg === 'printsell') {
      window.fetch = async () => new Response(JSON.stringify({ posters: [{ id: '00000000-0000-4000-8000-000000000001', at }] }), { headers: { 'Content-Type': 'application/json' } });
      click('[data-mode="sell"]');
      await new Promise((done) => setTimeout(done, 100));
      click('[data-sell^="p:"] .ph-decor-name');
      const input = document.querySelector('.ph-mk-price');
      input.value = '25';
      input.dispatchEvent(new Event('input'));
    }
    if (arg === 'clothes') click('[data-filter="piece"]');
    if (arg === 'clotheslist') click('[data-mode="sell"]');
    if (arg === 'clothessell') { click('[data-mode="sell"]'); click('[data-sell="k:capmk001"] .ph-decor-name'); }
    if (arg === 'cars') click('[data-filter="car"]');
    if (arg === 'car') { click('[data-open="c:coupe"] .ph-decor-name'); click('[data-paint="1"]'); }
    if (arg === 'carkeys') click('[data-open="c:coupe"] .ph-decor-name');
    await new Promise((done) => setTimeout(done, 600));
    paintArt(document, '.ph-mk-art');
    await frames(4);
  },

  /**
   * Actionable notifications (ui/notices.js) with stand-in friends, party, call and flip: hud is a party invite on the
   * HUD toast holding the interact key, phone a friend request on the phone's banner, tray the tray with every kind
   * (the call already ended, so it has no answers), stale the toast after answering a withdrawn friend request, who the
   * identity question on the HUD toast and whotray that question in the tray under a friend request; joined the
   * friend-joined toast with Wave, wave a friend's wave on the HUD toast with Wave back and wavetray the same in the tray; fixed is the
   * fixed-feedback notice on the HUD toast (ui/feedback.js greetFixed) and fixedtray two of them in the tray; market a
   * Marketplace reversal note (net/marketnotes.js) on the phone's banner, markettray the same in the tray under a friend request.
   */
  /**
   * The Fish Derby app (ui/phone/derby.js) against stand-in events routes: soon (2 d out), live (a busy board, your
   * rows marked, one of yours below the top 3) or over; tip is live with the first-open nudge; note is the login
   * notice on the phone's banner, hud the same on the HUD toast with the phone away.
   */
  async derby(arg = 'live') {
    localStorage.clear();
    const phase = ['soon', 'over'].includes(arg) ? arg : 'live', hud = arg === 'hud';
    await fakeEvents(phase === 'live' && (arg === 'note' || hud) ? 'soon' : phase);
    const [{ Phone }, { Notices }, { derbyApp, greetDerby }, { Tips }, { fillToast }, { autoclose }, { TOUCH }] = await Promise.all([import('../src/ui/phone/phone.js'), import('../src/ui/notices.js'),
      import('../src/ui/phone/derby.js'), import('../src/ui/tips.js'), import('../src/ui/toast.js'), import('../src/ui/ui.js'), import('../src/core/quality.js')]);
    if (TOUCH) {
      document.documentElement.classList.add('touch');
      document.body.classList.add('touch');
    }
    if (hud) stage.style.background = 'linear-gradient(#8fb6d9, #c9d8e4 60%, #6d7f5a 60%)';
    document.body.insertAdjacentHTML('beforeend', '<div id="hud"><div id="toast" class="ui-toast" hidden></div></div><div id="tip-stack" aria-live="polite"></div>');
    const el = document.getElementById('toast');
    const toast = (text, ms = 2600, intent) => {
      fillToast(el, text, intent);
      el.hidden = false;
      autoclose(el, ms, () => { el.hidden = true; });
    };
    const root = Object.assign(document.createElement('div'), { id: 'phone', className: 'held-in' });
    root.hidden = hud;
    document.body.append(root);
    const noop = () => {};
    const phone = new Phone({ root, place: 'UBC', name: () => 'Sam', look: () => null, isOut: () => !hud, putAway: noop, buzz: noop, play: noop });
    phone.addApp(derbyApp({ tips: arg === 'tip' ? new Tips(noop) : null }));
    if (arg === 'note' || hud) {
      phone.home();
      greetDerby((n) => new Notices({ phone, el, toast, out: () => !hud, open: noop }).post(n));
    } else phone.openApp('derby');
    await new Promise((done) => setTimeout(done, 300));
    await frames(6);
  },
  /**
   * The Newsletter app (ui/phone/newsletter.js) against stand-in newsletter routes: issue (No. 12, ties on the boards,
   * the anonymous loss, new fish records, race bests), midweek, past (the list), live (the week so far), note (the
   * publish notice on the phone's banner), hud (the same on the HUD toast with the phone away) or photos (the issue with
   * its Photos of the week, scrolled to them). A board id after a dot (issue.casino) scrolls that board to the top.
   */
  async news(arg = 'issue') {
    localStorage.clear();
    let board;
    [arg, board] = (arg || 'issue').split('.');
    const hud = arg === 'hud', photos = arg === 'photos';
    if (photos) arg = 'issue';
    await fakeNewsletter(photos);
    const [{ Phone }, { Notices }, { newsletterApp, issueNote }, { latest }, { fillToast }, { autoclose }, { TOUCH }] = await Promise.all([import('../src/ui/phone/phone.js'), import('../src/ui/notices.js'),
      import('../src/ui/phone/newsletter.js'), import('../src/net/newsletter.js'), import('../src/ui/toast.js'), import('../src/ui/ui.js'), import('../src/core/quality.js')]);
    if (TOUCH) {
      document.documentElement.classList.add('touch');
      document.body.classList.add('touch');
    }
    if (hud) stage.style.background = 'linear-gradient(#8fb6d9, #c9d8e4 60%, #6d7f5a 60%)';
    document.body.insertAdjacentHTML('beforeend', '<div id="hud"><div id="toast" class="ui-toast" hidden></div></div>');
    const el = document.getElementById('toast');
    const toast = (text, ms = 2600, intent) => {
      fillToast(el, text, intent);
      el.hidden = false;
      autoclose(el, ms, () => { el.hidden = true; });
    };
    const root = Object.assign(document.createElement('div'), { id: 'phone', className: 'held-in' });
    root.hidden = hud;
    document.body.append(root);
    const noop = () => {};
    const phone = new Phone({ root, place: 'UBC', name: () => 'Sam', look: () => null, isOut: () => !hud, putAway: noop, buzz: noop, play: noop });
    phone.addApp(newsletterApp());
    if (arg === 'note' || hud) {
      phone.home();
      new Notices({ phone, el, toast, out: () => !hud, open: noop }).post(issueNote(latest()));
    } else phone.openApp('news', arg);
    if (photos) {
      const { scene } = await import('./capture-newsphotos.js');
      const imgs = [...root.querySelectorAll('.nl-photo img')];
      imgs.forEach((img, i) => (img.loading = 'eager', img.closest('figure').hidden = false, img.src = scene(i + 1, 640, 360).toDataURL('image/jpeg', 0.85)));
      await Promise.all(imgs.map((img) => img.decode().catch(() => {})));
      root.querySelector('.nl-photos')?.scrollIntoView({ block: 'end' });
    }
    if (board) {
      const { BOARDS } = await import('../src/activities/newsletter/newsdata.js');
      const h = [...root.querySelectorAll('.nl-pane .ui-h')].find((x) => x.textContent === BOARDS[board]);
      if (h) (h.style.scrollMarginTop = 'var(--ui-s6)'), h.scrollIntoView({ block: 'start' });
    }
    await new Promise((done) => setTimeout(done, 300));
    await frames(6);
  },
  /**
   * The Courier app (ui/phone/courier.js) against a stand-in /api/courier: jobs (a Level 3 board, the far tier locked),
   * active (a picked-up job with its clock running) or late (the same past its par). A `.quote` suffix serves the board
   * and job with COURIER_QUOTES quotes, $3.10 of pay pending, and a take answered `requote` with lower pay
   * (jobs.quote.requote shows the row after that tap); .cut has the pay limit cut two Nearby quotes (one to $0) and
   * .cap puts the day at COURIER.max; .l5 unlocks the far tier (Level 5) and .end scrolls the board to its last tier.
   */
  async courier(arg = 'jobs') {
    localStorage.clear();
    const [view, ...flags] = arg.split('.'), quoted = flags.includes('quote');
    arg = view;
    const now = Date.UTC(2026, 11, 7, 20, 0, 0), w = Math.floor(now / 900e3);
    const [{ PAIRS, TIERS, distOf, parOf, medalsOf }, { courierPay, courierFare, COURIER, COURIER_SPEED }, { Phone }, { Courier }, { courierApp }, { TOUCH }] = await Promise.all([import('../src/activities/courier/courierdata.js'), import('../src/economy/prices.js'), import('../src/ui/phone/phone.js'),
      import('../src/activities/courier/courier.js'), import('../src/ui/phone/courier.js'), import('../src/core/quality.js')]);
    if (TOUCH) {
      document.documentElement.classList.add('touch');
      document.body.classList.add('touch');
    }
    const board = Object.keys(TIERS).flatMap((tier) => PAIRS[tier].filter((_, i) => i % 7 === 3).slice(0, TIERS[tier].slots).map(([from, to], i) => {
      const dist = distOf(from, to);
      const pay = courierPay(tier, dist), par = parOf(tier, dist);
      const on = courierFare(tier, dist), quote = quoted && { on, silver: Math.round(on * (1 + COURIER_SPEED.silver)), gold: Math.round(on * (1 + COURIER_SPEED.gold)), late: Math.round(on * COURIER.late), tip: Math.floor(on * COURIER.tip), ...medalsOf(par) };
      return { id: w + '.' + tier + '.' + i, tier, from, to, dist, pay, par, ...(tier === 'far' && !flags.includes('l5') ? { lock: 5 } : {}), ...(quote ? { quote } : {}) };
    }));
    if (flags.includes('cut')) {
      const near = board.filter((b) => b.tier === 'near');
      near[1].quote = { ...near[1].quote, on: 150, silver: 150, gold: 150, late: 75, tip: 0, full: near[1].pay, wait: 307000 };
      near[2].quote = { ...near[2].quote, on: 0, silver: 0, gold: 0, late: 0, tip: 0, full: near[2].pay, wait: 487000 };
    }
    const pick = board[0], job = arg === 'jobs' ? null : { ...pick, state: 'picked', took: now - 120e3, picked: now - (arg === 'late' ? pick.par + 40e3 : 45e3) };
    const real = window.fetch;
    window.fetch = async (url, o) => {
      if (!new URL(url, location.href).pathname.startsWith('/api/courier')) return real(url, o);
      if (o?.method === 'POST' && quoted) {
        const b = board.find((x) => x.id === JSON.parse(o.body).id), quote = { ...b.quote, on: b.quote.on - 40, silver: b.quote.on - 40, gold: b.quote.on - 40, late: b.quote.late - 20, tip: 0, full: b.quote.full ?? b.quote.on, wait: 48000 };
        return new Response(JSON.stringify({ error: 'requote', quote }), { status: 409, headers: { 'Content-Type': 'application/json', 'X-Server-Time': String(now) } });
      }
      return new Response(JSON.stringify({ board, job, today: flags.includes('cap') ? COURIER.max : 3, cool: {}, next: (w + 1) * 900e3, level: flags.includes('l5') ? 5 : 3, ...(quoted ? { pending: 310, max: 40 } : {}) }), { headers: { 'Content-Type': 'application/json', 'X-Server-Time': String(now) } });
    };
    const root = Object.assign(document.createElement('div'), { id: 'phone', className: 'held-in' });
    document.body.append(root);
    const noop = () => {};
    const phone = new Phone({ root, place: 'UBC', name: () => 'Sam', look: () => null, isOut: () => true, putAway: noop, buzz: noop, play: noop });
    const courier = new Courier({ player: { pos: { x: 0, z: 0 } }, marks: { list: [], track: noop, remove: noop }, toast: noop, tips: { show: noop }, sync: noop, mark: noop });
    await courier.refresh();
    phone.addApp(courierApp({ courier }));
    const { Held } = await import('../src/player/held.js');
    const held = new Held({ player: {}, blocked: () => false, release: noop, lock: noop });
    held.register({ id: 'phone', key: 'phone', root, free: true, onKey: (e) => phone.onKey(e), onEsc: () => phone.back() });
    held.open('phone');
    root.classList.add('held-in');
    window.__courier = { phone, courier, held };
    phone.openApp('courier');
    await new Promise((done) => setTimeout(done, 300));
    if (flags.includes('requote')) {
      root.querySelector('[data-take]').click();
      await new Promise((done) => setTimeout(done, 300));
    }
    if (flags.includes('end')) [...root.querySelectorAll('.cx-job-list')].pop()?.scrollIntoView({ block: 'end' });
    await frames(6);
  },
  /**
   * The Progress app (ui/phone/transcript.js) against a stand-in /api/progress: app (leveled, milestones in progress
   * and passed) veteran (all milestones) or zero (revealed with no XP; the stats carry its summary and whether parcels are open). Its level notice is ui=levelnote.
   */
  async transcript(arg = 'app') {
    localStorage.clear();
    const [{ COURSES, milestoneTotal, levelOf }, { Phone }, { transcriptApp }, { TOUCH }] = await Promise.all([import('../src/activities/transcript/transcriptdata.js'),
      import('../src/ui/phone/phone.js'), import('../src/ui/phone/transcript.js'), import('../src/core/quality.js')]);
    if (TOUCH) {
      document.documentElement.classList.add('touch');
      document.body.classList.add('touch');
    }
    const veteran = arg === 'veteran', now = Date.UTC(2026, 11, 7, 20, 0, 0);
    const passed = COURSES.filter((c, i) => (veteran ? true : i % 4 === 0)).slice(0, veteran ? COURSES.length : 10).map((c, i) => [c.id, now - (20 - i) * 86400e3]);
    const xp = milestoneTotal(passed.map(([id]) => id)), got = new Set(passed.map(([id]) => id));
    const have = Object.fromEntries(COURSES.filter((c) => !got.has(c.id)).map((c, i) => [c.id, i % 3 ? Math.floor((c.need * (i % 5)) / 5) : 0]));
    const zero = arg === 'zero';
    const body = zero ? { revealed: true, xp: 0, level: levelOf(0), done: [], fresh: [], have: {} } : { revealed: true, xp, level: levelOf(xp), done: passed, fresh: [], have };
    const real = window.fetch;
    window.fetch = async (url, o) => (new URL(url, location.href).pathname.startsWith('/api/progress') ? new Response(JSON.stringify(body), { headers: { 'Content-Type': 'application/json' } }) : real(url, o));
    document.body.insertAdjacentHTML('beforeend', '<div id="hud"><div id="toast" class="ui-toast" hidden></div></div>');
    const root = Object.assign(document.createElement('div'), { id: 'phone', className: 'held-in' });
    document.body.append(root);
    const noop = () => {};
    const phone = new Phone({ root, place: 'UBC', name: () => 'Sam', look: () => null, isOut: () => true, putAway: noop, buzz: noop, play: noop });
    const app = transcriptApp({ phone, hud: noop });
    phone.addApp(app);
    await app.load();
    phone.openApp('transcript');
    await new Promise((done) => setTimeout(done, 300));
    await frames(6);
    const { parcelGate } = await import('../src/economy/parcelgate.js');
    parcelGate.reset();
    parcelGate.link({ net: { level: 0, on() {} }, progress: app })();
    return { summary: app.summary(), parcels: parcelGate.open };
  },
  async notes(arg = 'hud') {
    localStorage.clear();
    const [{ TOUCH }, { Phone }, { Notices, friendNote, partyNote, messageNote, callNote, flipNote, whoNote, openNote, visitNote, visitAskNote, joinNote, waveNote }, { fillToast }, { autoclose }] = await Promise.all([import('../src/core/quality.js'),
      import('../src/ui/phone/phone.js'), import('../src/ui/notices.js'), import('../src/ui/toast.js'), import('../src/ui/ui.js')]);
    if (TOUCH) {
      document.documentElement.classList.add('touch');
      document.body.classList.add('touch');
    }
    const hud = arg === 'hud' || arg === 'call' || arg === 'stale' || arg === 'who' || arg === 'fixed' || arg === 'visit' || arg === 'joined' || arg === 'wave';
    if (hud) stage.style.background = 'linear-gradient(#8fb6d9, #c9d8e4 60%, #6d7f5a 60%)';
    document.body.insertAdjacentHTML('beforeend', '<div id="hud"><div id="toast" class="ui-toast" hidden></div></div>');
    const el = document.getElementById('toast');
    const toast = (text, ms = 2600, intent) => {
      fillToast(el, text, intent);
      el.hidden = false;
      autoclose(el, ms, () => { el.hidden = true; });
    };
    const root = Object.assign(document.createElement('div'), { id: 'phone', className: 'held-in' });
    root.hidden = hud;
    document.body.append(root);
    const noop = () => {};
    const phone = new Phone({ root, place: 'UBC', name: () => 'Sam', look: () => null, isOut: () => !hud, putAway: noop, buzz: noop, play: noop });
    phone.home();
    const { pushEsc } = await import('../src/core/escape.js');
    const phoneEsc = () => phone.back();
    if (!hud) pushEsc(phoneEsc);
    const notices = new Notices({ phone, el, toast, out: () => !hud, phoneEsc: () => phoneEsc, open: noop });
    window.__notices = notices;
    const incoming = new Set(['CODE001']);
    const social = { relation: (c) => (incoming.has(c) ? 'incoming' : null), isFriend: (c) => c === 'CODE005', act: async () => null, name: (c) => (c === 'CODE005' ? 'Sophie L' : null), canWave: () => true, wave: async () => 'ok' };
    const party = { id: null, invites: new Map([['CODE002', {}]]), accept: () => true, decline: noop };
    const calls = { call: { code: 'CODE003', dir: 'in', phase: 'ringing' }, accept: noop, decline: noop };
    const flip = { cur: { dir: 'in', phase: 'ask' } };
    if (arg === 'tray') phone.openTray(true);
    if (arg === 'tray') {
      notices.post(openNote({ icon: 'cloud', from: 'UBC IT', text: 'Your progress only lives in this browser. Add an email to keep it.', open: ['settings', 'account'] }, 'Add email'));
      notices.post(flipNote(flip, 'Koerner Ghost wants to flip for $5.00'));
      notices.post(messageNote('CODE004', 'Jordan', 'you at the nest?'));
      notices.post(callNote(calls, 'Priya is calling'));
      calls.call = null;
      notices.post(friendNote(social, { code: 'CODE001', name: 'Sophie L' }));
      notices.post(partyNote(party, 'CODE002', 'maya.k'));
    } else if (arg === 'phone') notices.post(friendNote(social, { code: 'CODE001', name: 'Sophie L' }));
    else if (arg === 'call') notices.post(callNote(calls, 'Priya is calling'));
    else if (arg === 'who' || arg === 'whotray') {
      const { FUNNEL } = await import('../src/net/protocol.js');
      if (arg === 'whotray') {
        phone.openTray(true);
        notices.post(friendNote(social, { code: 'CODE001', name: 'Sophie L' }));
      }
      notices.post(whoNote(FUNNEL.who, noop));
    }
    else if (arg === 'fixed' || arg === 'fixedtray') {
      const real = window.fetch, items = [{ id: 1, kind: 'bug', text: 'The bus clips straight through the Nest…' }, { id: 2, kind: 'idea', text: 'Benches at Wreck Beach' }];
      window.fetch = async (url, o) => (new URL(url, location.href).pathname === '/api/feedback/fixed' ? new Response(JSON.stringify({ items: arg === 'fixed' ? items.slice(0, 1) : items }), { headers: { 'Content-Type': 'application/json' } }) : real(url, o));
      if (arg === 'fixedtray') phone.openTray(true);
      await (await import('../src/ui/feedback.js')).greetFixed((n) => notices.post(n));
    } else if (arg === 'visit' || arg === 'visittray') {
      const inv = { id: 'inv1', from: ['CODE002', 'maya.k'], expires: Date.now() + 5 * 60e3 }, visits = { invites: new Map([['inv1', inv]]), hosting: true, go: async () => null, invite: async () => null };
      if (arg === 'visittray') {
        phone.openTray(true);
        notices.post(visitAskNote(visits, 'CODE001', 'Sophie L'));
      }
      notices.post(visitNote(visits, inv));
    } else if (arg === 'market' || arg === 'markettray') {
      if (arg === 'markettray') {
        phone.openTray(true);
        notices.post(friendNote(social, { code: 'CODE001', name: 'Sophie L' }));
      }
      notices.post(openNote({ icon: 'store', from: 'Marketplace', text: 'A moderator reversed your purchase of Tyee salmon (Scam). $112.00 refunded. The item was taken back.', open: ['market'] }));
    } else if (arg === 'joined') notices.show(joinNote(social, 'Sophie L joined', [{ code: 'CODE005', name: 'Sophie L' }]));
    else if (arg === 'wave' || arg === 'wavetray') {
      if (arg === 'wavetray') {
        phone.openTray(true);
        notices.post(friendNote(social, { code: 'CODE001', name: 'Sophie L' }));
      }
      notices.post(waveNote(social, 'CODE005'));
    } else if (arg === 'stale') {
      notices.post(friendNote(social, { code: 'CODE001', name: 'Sophie L' }));
      incoming.clear();
      await notices.answer(notices.top.note, 0);
    } else notices.post(partyNote(party, 'CODE002', 'maya.k'));
    notices.arm(notices.target()?.notice);
    await frames(6);
  },
  /**
   * The B picker for personal vehicles (activities/garage/garage.js) held open over a sky, with a Sports coupe and a
   * Pickup owned: on a road (no arg) or with no road in reach (noroad), each car's card saying so.
   */
  async carswap(arg) {
    localStorage.clear();
    const [{ fresh }, { store }, { TOUCH }] = await Promise.all([import('../src/economy/actions.js'), import('../src/core/store.js'), import('../src/core/quality.js')]);
    if (TOUCH) {
      document.documentElement.classList.add('touch');
      document.body.classList.add('touch');
    }
    store.set('ledger.base', { ...fresh(), garage: { cars: [{ id: 'coupe', paint: 1, got: 0, keys: 1 }, { id: 'pickup', paint: 0, got: 0, keys: 1 }] } });
    store.set('vehicle.last', 'coupe');
    stage.style.background = 'linear-gradient(#8fb6d9, #c9d8e4 55%, #6d7f5a 55%, #3e5a35)';
    document.body.insertAdjacentHTML('beforeend', '<div id="hud"></div>');
    const { Garage } = await import('../src/activities/garage/garage.js');
    const noop = () => {};
    const garage = new Garage({ net: { on: noop, send: (t, d) => (window.sent ||= []).push([t, d]) }, hud: document.getElementById('hud'), player: { pos: { x: 0, z: 0 } }, roads: () => (arg === 'noroad' ? [] : [{ t: 'road', w: 9, p: [-50, 0, 50, 0] }]), vehicles: { near: noop, own: new Map() }, indoors: () => false, callBike: noop, toast: noop });
    await garage.thumbs.load('all');
    garage.open();
    if (arg === 'noroad') garage.swap.select(1);
    await frames(4);
  },
  /**
   * A first-time tip on the one tip surface (ui/tips.js), placed clear of the frame it is about: the inventory (paper, the
   * real locks tip, with the locked fish's page open on a narrow screen), the Marketplace's Sell tab on the phone (phone),
   * the decorating dock (decor), or over a sky with a HUD toast up (the cast tip, bounds, cars; hwaccel the passive toast).
   */
  async tips(arg) {
    arg ||= 'paper';
    localStorage.clear();
    const bag = [['catch', 'coho', 1], ['catch', 'herring'], ['fungi', 'oyster']].map(([k, id, lk], i) => ({ k, id, u: i + 1, at: i, ...(lk ? { lk: 1 } : {}) }));
    const [{ fresh }, { store }] = await Promise.all([import('../src/economy/actions.js'), import('../src/core/store.js')]);
    store.set('ledger.base', { ...fresh(), wallet: { cents: 4250, owned: [] }, backpack: { ...fresh().backpack, next: bag.length + 1, items: bag } });
    const [{ Tips }, { TOUCH }] = await Promise.all([import('../src/ui/tips.js'), import('../src/core/quality.js')]);
    if (TOUCH) {
      document.documentElement.classList.add('touch');
      document.body.classList.add('touch');
    }
    const tips = new Tips(() => {}), sky = !['paper', 'phone', 'decor'].includes(arg);
    if (sky) stage.style.background = 'linear-gradient(#8fb6d9, #c9d8e4 60%, #6d7f5a 60%)';
    document.body.insertAdjacentHTML('beforeend', '<div id="hud">' + (sky ? '<div id="toast" class="ui-toast">' + 'Sold 3 fish for $12.40' + '</div>' : '') + '<div id="corner"></div></div><div id="tip-stack" aria-live="polite"></div>');
    if (arg === 'paper') {
      const [{ Inventory }, { bagItemModel }] = await Promise.all([import('../src/ui/inventory/inventory.js'), import('../src/ui/inventory/itemmodel.js')]);
      const inv = new Inventory({ model: (e) => bagItemModel(e, null), close() {}, tips });
      document.body.append(inv.root);
      inv.root.hidden = false;
      inv.show(true);
      await frames(2);
      if (inv.narrow) inv.pick(inv.groups.find((g) => g.locked));
    } else if (arg === 'phone') await this.market('sell', tips);
    else if (arg === 'decor') {
      await this.decorbar();
      tips.show('decorbox', document.querySelector('.dc-dock'));
    } else if (arg === 'hwaccel') {
      tips.watch({ playing: () => true, quiet: () => false, onFoot: () => true, pos: () => ({ x: 0, z: 0 }), settings: {}, now: { software: () => true }, host: () => document.getElementById('tip-stack') });
      tips.tick(0.1);
    } else tips.show(['bounds', 'cars', 'nocommons', 'courierhand'].includes(arg) ? arg : 'cast');
    for (let i = 0; i < 20 && !document.querySelector('.ui-nudge'); i++) await frames(2);
    await frames(4);
    const at = document.getElementById('tip-stack'), r = at.getBoundingClientRect();
    return { at: at.dataset.at || 'hud', tip: [r.left, r.top, r.right, r.bottom].map(Math.round).join(' ') };
  },
  /**
   * The chat with its channel tabs (net/chat.js) over a sky, with stand-in lines in Global, Party and Nearby: open on
   * Global, the default, with unread counts and the first-time tip (no arg), closed with the unread chips (closed), on
   * Party out of a party (noparty), on Nearby (nearby), open on Nearby after 40 more lines (long), or on a conversation
   * tab beside two more with unread messages, open (dm) or closed with their chips (dmclosed). Actions: a live
   * call with On my way selected (actions), or the player menu (menu).
   */
  async chat(arg) {
    localStorage.clear();
    const [{ Chat }, { ChatSafety }, { Tips }, { TOUCH }] = await Promise.all([import('../src/net/chat.js'), import('../src/net/chatsafety.js'), import('../src/ui/tips.js'), import('../src/core/quality.js')]);
    if (TOUCH) {
      document.documentElement.classList.add('touch');
      document.body.classList.add('touch');
    }
    stage.style.background = 'linear-gradient(#8fb6d9, #c9d8e4 45%, #6d7f5a 45%, #3e5a35)';
    document.body.insertAdjacentHTML('beforeend', '<div id="hud"><div id="chat"><ol id="chat-log"></ol><input id="chat-input" class="ui-input" autocomplete="off" spellcheck="false"></div><div id="corner"></div></div><div id="tip-stack" aria-live="polite"></div>');
    const noop = () => {};
    const chat = new Chat({ net: { on: noop, send: noop, kind: 'relay' }, players: { say: noop, clearBubbles: noop }, safety: new ChatSafety(), enabled: true, name: () => 'Sam', tips: new Tips(noop) });
    chat.party = { has: () => arg !== 'noparty', open: noop };
    window.chat = chat;
    if (arg === 'actions' || arg === 'menu') {
      if (TOUCH) {
        document.documentElement.style.setProperty('--ui-safe-t', '40px');
        document.documentElement.style.setProperty('--ui-safe-b', '24px');
      }
      const { chatMenu } = await import('../src/ui/chatmenu.js');
      chat.safety.report = noop;
      chatMenu({ chat, social: { ready: true, relation: noop, act: noop }, safety: chat.safety, toast: noop, profile: noop, message: noop });
      chat.onGo = noop;
    }
    if (arg === 'noparty') chat.setScope('party');
    else if (arg === 'nearby' || arg === 'long') chat.setScope('local');
    chat.receive('anyone fishing off the wreck?', 'p1', { name: 'Koerner Ghost', code: 'KGHOST2' });
    chat.add('Sam', 'yeah heading there now', 'self', null, null, 'local');
    chat.receive('bring bait', 'p2', { name: 'Mika', code: 'MIKA234' });
    if (arg !== 'noparty') chat.partyLine('Tess', 'meet at the nest', 'TESS234');
    chat.global(['JUNJUN2', 'Jun'], 'who has the derby lead');
    chat.notice(['Rowan landed the ', { text: 'Chinook', color: 'var(--ui-gold-hi)' }, ' · 9.4 kg'], 'roster');
    chat.global(['ROWAN23', 'Rowan'], 'casino is busy tonight');
    chat.fightCall({ code: 'TESS234', name: 'Tess', z: 0, ball: 'snowball', ...(arg === 'actions' ? { id: 'a1', ms: 600000 } : {}) });
    if (arg === 'long') for (let i = 1; i <= 40; i++) chat.add(['Koerner Ghost', 'Mika', 'Tess', 'Jun', 'Rowan'][i % 5], 'line ' + i + ' of a long talk near the fountain', 'peer', 'p' + (i % 5), 'CODE' + (i % 5) + '23', 'local');
    if (arg === 'dm' || arg === 'dmclosed') {
      const unread = { MIKA234: 2, KGHOST2: 1 };
      chat.dmUnread = (code) => unread[code] || 0;
      chat.dmRead = (code) => { unread[code] = 0; };
      chat.openDm('WESLEY2', 'wesley');
      chat.dmLine('WESLEY2', null, 'where are you rn', true);
      chat.dmLine('WESLEY2', 'wesley', 'at the nest, come thru', false);
      chat.dmLine('WESLEY2', 'wesley', 'bring the rod', false);
      chat.dmLine('WESLEY2', null, 'omw', true);
      chat.dmLine('WESLEY2', 'wesley', 'nice, the long pier past the boathouse', false);
      chat.openDm('MIKA234', 'Mika');
      chat.openDm('KGHOST2', 'Koerner Ghost');
      chat.setScope('dm:WESLEY2');
    }
    if (arg !== 'closed' && arg !== 'dmclosed') chat.open();
    await new Promise((done) => setTimeout(done, 300));
    if (arg === 'actions' && !TOUCH) chat.input.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', code: 'ArrowLeft', cancelable: true }));
    if (arg === 'menu') chat.log.querySelector('[data-code="ROWAN23"] .who').click();
    await frames(4);
  },
  /**
   * On my way on ball fight calls in Global (net/chat.js fightCall, fightGo): a fresh call with its button, one with two
   * on their way, one you answered among four; '&arg=caller' is the caller's own call as three answer, '&arg=closed' the log closed.
   */
  async fightgo(arg) {
    localStorage.clear();
    const [{ Chat }, { ChatSafety }, { Tips }, { TOUCH }] = await Promise.all([import('../src/net/chat.js'), import('../src/net/chatsafety.js'), import('../src/ui/tips.js'), import('../src/core/quality.js')]);
    if (TOUCH) {
      document.documentElement.classList.add('touch');
      document.body.classList.add('touch');
    }
    stage.style.background = 'linear-gradient(#8fb6d9, #c9d8e4 45%, #6d7f5a 45%, #3e5a35)';
    document.body.insertAdjacentHTML('beforeend', '<div id="hud"><div id="chat"><ol id="chat-log"></ol><input id="chat-input" class="ui-input" autocomplete="off" spellcheck="false"></div><div id="corner"><div id="tip-stack" aria-live="polite"></div></div></div>');
    const noop = () => {};
    const chat = new Chat({ net: { on: noop, send: noop, kind: 'relay' }, players: { say: noop, clearBubbles: noop }, safety: new ChatSafety(), enabled: true, name: () => 'Sam', tips: new Tips(noop) });
    chat.party = { has: () => true, open: noop };
    window.chat = chat;
    const ms = 600000, ball = 'snowball';
    chat.global(['JUNJUN2', 'Jun'], 'anyone up for a fight');
    if (arg === 'caller') {
      chat.fightCall({ code: 'SAM2345', name: 'Sam', z: 0, ball, id: 'a1', ms }, true);
      chat.global(['ROWAN23', 'Rowan'], 'casino is busy tonight');
      chat.fightGo({ id: 'a1', code: 'MIKA234', name: 'Mika', n: 1 });
      chat.fightGo({ id: 'a1', code: 'JUNJUN2', name: 'Jun', n: 2 });
      chat.fightGo({ id: 'a1', code: 'ROWAN23', name: 'Rowan', n: 3 });
    } else {
      chat.fightCall({ code: 'TESS234', name: 'Tess', z: 0, ball, id: 'a1', ms });
      chat.fightCall({ code: 'ROWAN23', name: 'Rowan', z: 1, ball, id: 'a2', ms });
      chat.fightGo({ id: 'a2', code: 'MIKA234', name: 'Mika', n: 1 });
      chat.fightGo({ id: 'a2', code: 'JUNJUN2', name: 'Jun', n: 2 });
      chat.fightCall({ code: 'ELLIE23', name: 'Ellie', z: 0, ball, id: 'a3', ms });
      for (const [i, [code, name]] of [['MIKA234', 'Mika'], ['JUNJUN2', 'Jun'], ['TESS234', 'Tess']].entries()) chat.fightGo({ id: 'a3', code, name, n: i + 1 });
      chat.fightGo({ id: 'a3', code: 'SAM2345', name: 'Sam', n: 4 }, true);
    }
    if (arg !== 'closed') chat.open();
    await new Promise((done) => setTimeout(done, 300));
    await frames(4);
  },
  /**
   * Every chat channel in one log (net/chat.js): Nearby, Global, Party, a mention, a ball fight call, a catch shout and a system line, all shown at once,
   * then staff lines (Dev, Mod, Helper) beside plain ones: on Global, Nearby, Party and DM, a mention + Lv + staff line and a wrapped staff line.
   * '&sky=1' sets the sky behind to its brightest; '&arg=staff' makes you a Dev, so your own lines lead with Dev;
   * '&arg=contrib' also makes you, Andrew (Dev), Kai and Jun contributors, so their lines carry the Contributor badge after the lead chip.
   */
  async chatmix(arg) {
    localStorage.clear();
    const [{ Chat }, { ChatSafety }, { Tips }, { TOUCH }, { Multiplayer }, { account }] = await Promise.all([import('../src/net/chat.js'), import('../src/net/chatsafety.js'), import('../src/ui/tips.js'), import('../src/core/quality.js'), import('../src/net/multiplayer.js'), import('../src/net/account.js')]);
    account.role = arg === 'staff' || arg === 'contrib' ? 'admin' : null;
    for (const [code, role] of [['ANDREW2', 'admin'], ['PRIYA23', 'mod'], ['OWEN234', 'helper']]) account.roles.set(code, role);
    account.contributor = arg === 'contrib';
    account.contributors = new Set(arg === 'contrib' ? ['ANDREW2', 'KAI2345', 'JUNJUN2'] : []);
    if (TOUCH) {
      document.documentElement.classList.add('touch');
      document.body.classList.add('touch');
    }
    stage.style.background = q.get('bg') === 'water' ? 'linear-gradient(#10304c, #164a6b 45%, #082a40 45%, #041622)' : 'linear-gradient(#bfe0ff, #e9f3fb 55%, #cfe3f1 55%, #9fb98a)';
    document.body.insertAdjacentHTML('beforeend', '<div id="hud"><div id="chat"><ol id="chat-log"></ol><input id="chat-input" class="ui-input" autocomplete="off" spellcheck="false"></div><div id="corner"><div id="tip-stack" aria-live="polite"></div></div></div><style>#chat.open #chat-log, body.touch #chat.open #chat-log { max-height: none; }</style>');
    const noop = () => {};
    const chat = new Chat({ net: { on: noop, send: noop, kind: 'relay', level: 12 }, players: { say: noop, clearBubbles: noop }, safety: new ChatSafety(), enabled: true, name: () => 'Sam', tips: new Tips(noop) });
    chat.party = { has: () => true, open: noop };
    chat.receive('anyone fishing off the wreck?', 'p1', { name: 'Koerner Ghost', code: 'KGHOST2', level: 5 });
    chat.add('Sam', 'yeah heading there now', 'self', null, null, 'local');
    chat.global(['JUNJUN2', 'Jun', 99], 'who has the derby lead');
    chat.partyLine('Tess', 'meet at the nest', 'TESS234', false, false, 23);
    chat.partyLine('Tess', '@Sam bring the rod', 'TESS234', false, true, 23);
    chat.receive('@Sam bring bait', 'p2', { name: 'Mika', code: 'MIKA234', level: 1 }, 1);
    chat.global(['ROWAN23', 'Rowan', 23], '@Sam casino is busy tonight', true);
    chat.notice(['Rowan landed the ', { text: 'Chinook', color: 'var(--ui-gold-hi)' }, ' · 9.4 kg'], 'roster');
    chat.fightCall({ code: 'TESS234', name: 'Tess', z: 0, ball: 'snowball' });
    Multiplayer.prototype.feedLine.call({ chat, me: () => 'MECODE2', players: { isFriend: () => false }, who: Multiplayer.prototype.who }, { k: 'fish', id: 'chinook', shiny: true, kg: 11.2, name: 'Sam', code: 'MECODE2' });
    chat.notice([{ who: 'Alex', code: 'ALEX234' }, ' joined for the first time'], 'roster first', 'global');
    chat.system('Muted a player for a minute');
    chat.seen.set('WESLEY2', 41);
    chat.dmLine('WESLEY2', 'Wes', 'where are you rn', false);
    chat.dmLine('WESLEY2', null, 'at the nest', true);
    chat.dmLine('WESLEY2', 'Wes', '@Sam bring the rod', false);
    chat.log.querySelectorAll('li.dm.peer').forEach((li) => { if (li.textContent.includes('@Sam')) li.classList.add('mention'); });
    chat.global(['JUNJUN2', 'Jun', 99], 'test');
    chat.global(['ANDREW2', 'Andrew', 8], 'test');
    chat.receive('bus is late again', 'p5', { name: 'Lena', code: 'LENA234' });
    chat.receive('bus is late again', 'p3', { name: 'Kai', code: 'KAI2345', level: 3 });
    chat.receive('bus is late again', 'p4', { name: 'Priya', code: 'PRIYA23', level: 31 });
    chat.partyLine('Tess', 'grab snacks', 'TESS234', false, false, 23);
    chat.partyLine('Owen', 'grab snacks', 'OWEN234', false, false, 14);
    chat.partyLine('Owen', 'no level yet', 'OWEN234', false, false, 0);
    chat.dmLine('ANDREW2', 'Andrew', 'ping me when you are back', false);
    chat.global(['ANDREW2', 'Andrew', 8], '@Sam test the new rod at the pier', true);
    chat.global(['PRIYA23', 'Priya', 31], 'server restarts in ten minutes, finish your race and save before then', false);
    chat.open();
    chat.root.dataset.scope = 'mixed';
    await new Promise((done) => setTimeout(done, 300));
    await frames(4);
  },
  /**
   * System lines with no backing over the world (net/chat.js notice and system, net/multiplayer.js feedLine), between
   * player, self, mention, Party and DM lines, with the log closed: '&bg=sky|water|night' a bright sky (the default),
   * the lake or a night sky behind it. The default set is a busy room feed (casino, joins, an ambush, a frenzy, a shiny
   * catch); '&arg=more' has every other coloured run (each fish tier, Fabled, a ban, the sky events, Party joins, chat
   * commands) and the lines that keep a backing (the /r hint, a ball fight call). tools/contrast-audit.mjs measures both.
   */
  async sysmix(arg) {
    localStorage.clear();
    const [{ Chat }, { ChatSafety }, { Tips }, { TOUCH }, { Multiplayer }, { LOOT }] = await Promise.all([import('../src/net/chat.js'), import('../src/net/chatsafety.js'), import('../src/ui/tips.js'), import('../src/core/quality.js'), import('../src/net/multiplayer.js'), import('../src/activities/fishing/fishloot.js')]);
    if (TOUCH) {
      document.documentElement.classList.add('touch');
      document.body.classList.add('touch');
    }
    stage.style.background = { water: 'linear-gradient(#10304c, #164a6b 45%, #082a40 45%, #041622)', night: 'linear-gradient(#050b18, #0a1424)' }[q.get('bg')] ?? 'linear-gradient(#9fd0ff, #d6ebfb 50%, #eef6fc)';
    document.body.insertAdjacentHTML('beforeend', '<div id="hud"><div id="chat"><ol id="chat-log"></ol><input id="chat-input" class="ui-input" autocomplete="off" spellcheck="false"></div><div id="corner"><div id="tip-stack" aria-live="polite"></div></div></div><style>#chat-log, body.touch #chat-log { max-height: none; }</style>');
    const noop = () => {};
    const chat = new Chat({ net: { on: noop, send: noop, kind: 'relay', level: 12 }, players: { say: noop, clearBubbles: noop }, safety: new ChatSafety(), enabled: true, name: () => 'Sam', tips: new Tips(noop) });
    chat.party = { has: () => true, open: noop };
    chat.setScope('global');
    const mp = { chat, me: () => 'MECODE2', players: { isFriend: (c) => c === 'JUNJUN2' }, who: Multiplayer.prototype.who };
    const feed = (it) => Multiplayer.prototype.feedLine.call(mp, it);
    const say = (code, name, text, level, named) => chat.global([code, name, level], text, named);
    const fish = (tier) => LOOT.find((f) => f.tier === tier && f.kind === 'fish').id;
    if (arg === 'more') {
      feed({ k: 'frenzy', id: fish(0), zone: 'spanish' });
      feed({ k: 'frenzy', id: fish(1), zone: 'spanish' });
      feed({ k: 'fish', id: fish(3), kg: 18.2, name: 'Nathan', code: 'NATHAN2' });
      say('MIKA234', 'Mika', 'derby is close tonight', 7);
      feed({ k: 'derby', id: fish(4), kg: 96.4, name: 'Priya', code: 'PRIYA23' });
      feed({ k: 'forage', id: 'chanterelle', kg: 0.4, name: 'Dana', code: 'DANA234' });
      feed({ k: 'fabled', st: 'on', name: 'Ellie', code: 'ELLIE23', id: 'kraken', zone: 'spanish' });
      feed({ k: 'fabled', st: 'won', name: 'Ellie', code: 'ELLIE23', id: 'kraken', zone: 'spanish' });
      feed({ k: 'ban', n: 0, name: 'Spammer' });
      for (const id of ['meteors', 'aurora', 'bioglow', 'snowfall']) feed({ k: 'sky', id, end: Date.now() + 600000 });
      feed({ k: 'fightwin', z: 0, kos: 7, n: 9, name: 'Tess', code: 'TESS234' });
      chat.system('Muted Koerner Ghost for a minute for spamming');
      chat.notice([{ text: 'Commands', color: 'var(--ui-text-strong)' }, ' /msg /r /pay /party /mute /help'], 'system');
      chat.notice([{ text: 'Ines', color: 'var(--ui-party)' }, ' joined the party'], 'roster', 'party');
      chat.notice(['You joined a party'], 'roster', 'all');
      chat.partyLine('Ines', 'meet at the pier', 'INES234', false, false, 9);
      chat.fightCall({ code: 'TESS234', name: 'Tess', z: 0, ball: 'snowball' });
      chat.seen.set('WESLEY2', 41);
      chat.dmLine('WESLEY2', 'Wes', 'where are you rn', false);
    } else {
      chat.notice([{ who: 'Tata', code: 'TATA234' }, ' joined for the first time'], 'roster first', 'global');
      feed({ k: 'win', game: 'Blackjack', c: 7500, name: 'Nathan', code: 'NATHAN2' });
      say('MIKA234', 'Mika', 'anyone near spanish banks?', 7);
      feed({ k: 'frenzy', id: 'ratfish', zone: 'spanish' });
      feed({ k: 'loss', game: 'Roulette', c: 12000, name: 'Priya', code: 'PRIYA23' });
      feed({ k: 'fish', id: 'mako', amb: true, kg: 140, name: 'Sam', code: 'MECODE2' });
      say('ROWAN23', 'Rowan', '@Sam nice mako, where?', 23, true);
      chat.notice([{ friend: 'Jun' }, ' and Kai joined'], 'roster');
      chat.add('Sam', 'off the pier, frenzy still on', 'self', null, null, 'global');
      feed({ k: 'flip', c: 4000, name: 'Wes', code: 'WESLEY2', who: 'Dana', wc: 'DANA234' });
      feed({ k: 'win', game: 'Poker', c: 25000, name: 'Dana', code: 'DANA234' });
      say('KGHOST2', 'Koerner Ghost', 'casino is packed lol', 5);
      feed({ k: 'fish', id: 'chinook', shiny: true, kg: 11.2, name: 'Rowan', code: 'ROWAN23' });
      feed({ k: 'loss', game: 'the races', c: 50000, name: 'Ellie', code: 'ELLIE23' });
      feed({ k: 'issue', n: 12 });
    }
    chat.root.dataset.scope = 'mixed';
    await new Promise((done) => setTimeout(done, 300));
    await frames(4);
  },
  /**
   * One line of every scope in a chat log: Global, Nearby, Party and DM lines (yours and theirs), global news, and
   * personal system lines (italic), on one tab ('&arg=global|local|party') or, by default, all together (a test-only scope that filters nothing).
   * '&touch=1' for the touch layout.
   */
  async chatscopes(arg) {
    localStorage.clear();
    const [{ Chat }, { ChatSafety }, { Tips }, { TOUCH }, { Multiplayer }] = await Promise.all([import('../src/net/chat.js'), import('../src/net/chatsafety.js'), import('../src/ui/tips.js'), import('../src/core/quality.js'), import('../src/net/multiplayer.js')]);
    if (TOUCH) {
      document.documentElement.classList.add('touch');
      document.body.classList.add('touch');
    }
    stage.style.background = 'linear-gradient(#9fd0ff, #d6ebfb 50%, #6d7f5a 50%, #3e5a35)';
    document.body.insertAdjacentHTML('beforeend', '<div id="hud"><div id="chat"><ol id="chat-log"></ol><input id="chat-input" class="ui-input" autocomplete="off" spellcheck="false"></div><div id="corner"><div id="tip-stack" aria-live="polite"></div></div></div><style>#chat-log, body.touch #chat-log { max-height: none; }</style>');
    const noop = () => {};
    const chat = new Chat({ net: { on: noop, send: noop, kind: 'relay', level: 12 }, players: { say: noop, clearBubbles: noop }, safety: new ChatSafety(), enabled: true, name: () => 'Sam', tips: new Tips(noop) });
    chat.party = { has: () => true, open: noop };
    chat.setScope(['global', 'local', 'party'].includes(arg) ? arg : 'global');
    const peers = new Map([[1, { code: 'NEAR234', state: { x: 12, y: 0, z: 5 } }], [2, { code: 'FAR2345', state: { x: 180, y: 0, z: 40 } }]]);
    const mp = { chat, me: () => 'MECODE2', players: { isFriend: () => false }, who: Multiplayer.prototype.who, nearTrigger: Multiplayer.prototype.nearTrigger, feedBody: Multiplayer.prototype.feedBody, safety: chat.safety, at: { x: 0, y: 0, z: 0 }, net: { peers } };
    const feed = (it) => Multiplayer.prototype.feedLine.call(mp, it);
    chat.global(['MIKA234', 'Mika', 7], 'anyone near spanish banks?');
    chat.receive('ladder is open, come play', 'p1', { code: 'ROWAN23', name: 'Rowan', level: 23 }, 0);
    chat.partyLine('Ines', 'meet at the pier', 'INES234', false, false, 9);
    chat.add('Sam', 'on my way', 'self', null, null, 'party');
    chat.add('Sam', 'anyone selling a rod?', 'self', null, null, 'local');
    chat.seen.set('WESLEY2', 41);
    chat.dmLine('WESLEY2', 'Wes', 'where are you rn', false);
    feed({ k: 'win', game: 'Blackjack', c: 10200, name: 'Far', code: 'FAR2345' });
    feed({ k: 'fish', id: 'chinook', kg: 9.4, name: 'Near', code: 'NEAR234' });
    const near = chat.root.querySelectorAll('li.near');
    if (near.length !== 1 || !near[0].textContent.includes('Near')) throw new Error('nearby shout: expected only the in-range one, got ' + near.length);
    chat.system('Slow down a little, one message a second');
    chat.notice(['You joined a party'], 'roster personal', 'all');
    chat.root.classList.add('open');
    if (!['global', 'local', 'party'].includes(arg)) chat.root.dataset.scope = 'mixed';
    chat.root.style.setProperty('bottom', 'auto', 'important');
    chat.root.style.top = '200px';
    Object.assign(document.getElementById('chat-log').style, { maxHeight: 'none', overflow: 'visible' });
    await new Promise((done) => setTimeout(done, 300));
    await frames(4);
  },
  /**
   * Private social lines (ui/sociallines.js, and ui/partyhud.js's joins) in Global with chat open, between room feed
   * lines: a friend request and its acceptance, waves, a party invite and the join, a dorm room invite and a coin flip
   * challenge, from Ann's side (the default) or '&arg=sam' from Sam's, each through the real modules fed the events
   * that side's client gets. '&touch=1' for the touch layout.
   */
  async sociallines(arg) {
    localStorage.clear();
    const [{ Chat }, { ChatSafety }, { Tips }, { TOUCH }, { Multiplayer }, { Party }, { PartyHud }, { SocialLines }] = await Promise.all([import('../src/net/chat.js'), import('../src/net/chatsafety.js'), import('../src/ui/tips.js'), import('../src/core/quality.js'), import('../src/net/multiplayer.js'), import('../src/net/party.js'), import('../src/ui/partyhud.js'), import('../src/ui/sociallines.js')]);
    if (TOUCH) {
      document.documentElement.classList.add('touch');
      document.body.classList.add('touch');
    }
    stage.style.background = 'linear-gradient(#9fd0ff, #d6ebfb 50%, #6d7f5a 50%, #3e5a35)';
    document.body.insertAdjacentHTML('beforeend', '<div id="hud"><div id="chat"><ol id="chat-log"></ol><input id="chat-input" class="ui-input" autocomplete="off" spellcheck="false"></div><div id="corner"><div id="tip-stack" aria-live="polite"></div></div><div id="party-hud" hidden></div></div><style>#chat-log, body.touch #chat-log, body.touch #chat.open #chat-log { max-height: none; } #party-hud, #tip-stack { display: none !important; }</style>');
    const noop = () => {};
    const sam = arg === 'sam', me = sam ? ['SAM2345', 'Sam'] : ['ANN2345', 'Ann'], them = sam ? ['ANN2345', 'Ann'] : ['SAM2345', 'Sam'];
    const safety = new ChatSafety();
    const chat = new Chat({ net: { on: noop, send: noop, kind: 'relay', level: 12 }, players: { say: noop, clearBubbles: noop }, safety, enabled: true, name: () => me[1], tips: new Tips(noop) });
    const fns = new Map(), friend = { code: them[0], name: them[1] };
    const social = {
      code: me[0], loaded: true, friends: new Map(), incoming: [], outgoing: [],
      listen: (t, fn) => fns.set(t, [...(fns.get(t) ?? []), fn]),
      emit: (t, ...a) => { for (const fn of fns.get(t) ?? []) fn(...a); },
      isFriend(c) { return this.friends.has(c); },
      name(c) { return this.friends.get(c)?.name ?? null; },
      relation(c) { return this.friends.has(c) ? 'friend' : null; },
      apply(l) { Object.assign(this, { friends: new Map((l.friends ?? []).map((f) => [f.code, f])), incoming: l.incoming ?? [], outgoing: l.outgoing ?? [] }); this.emit('friends', []); },
    };
    const pnet = { on: (t, fn) => fns.set('net:' + t, [...(fns.get('net:' + t) ?? []), fn]), kind: 'relay', status: 'online', peers: new Map(), send: noop };
    const party = new Party({ net: pnet, me: () => me[0] });
    const toParty = (m) => { for (const fn of fns.get('net:party') ?? []) fn(m); };
    new PartyHud({ party, call: { on: false }, chat, safety, toast: noop, invite: noop, root: document.getElementById('party-hud'), me: () => me[0], talking: () => false, open: noop });
    const lines = new SocialLines({ chat, social, party, safety, visits: { on: true } });
    const mp = { chat, me: () => me[0], players: { isFriend: () => false }, who: Multiplayer.prototype.who };
    const feed = (it) => Multiplayer.prototype.feedLine.call(mp, it);
    chat.setScope('global');
    chat.notice(['Kai and Mika joined'], 'roster');
    feed({ k: 'fish', id: 'chinook', kg: 9.4, name: 'Rowan', code: 'ROWAN23' });
    social.apply(sam ? { incoming: [friend] } : { outgoing: [friend] });
    social.apply({ friends: [friend] });
    feed({ k: 'win', game: 'Blackjack', c: 10200, name: 'Nathan', code: 'NATHAN2' });
    social.emit(sam ? 'wave' : 'waved', them[0]);
    social.emit(sam ? 'waved' : 'wave', them[0]);
    if (sam) toParty({ t: 'invite', from: them });
    else toParty({ t: 'note', why: 'sent', code: them[0] });
    toParty({ t: 'state', id: 'P1', lead: 'ANN2345', members: [['ANN2345', 'Ann', 1], ['SAM2345', 'Sam', 1]] });
    chat.notice(['Jun joined'], 'roster');
    if (sam) social.emit('visit', 'invite', { id: 'v1', from: them });
    else lines.visited('invite', them[0]);
    social.emit('duel', sam ? { t: 'ask', id: 'd1', from: them[0], name: them[1], c: 500 } : { t: 'sent', id: 'd1', to: them[0], c: 500 });
    if (!sam) social.emit('duel', { t: 'off', id: 'd1', to: them[0], why: 'declined' });
    feed({ k: 'fish', id: 'mako', kg: 140, name: 'Priya', code: 'PRIYA23' });
    chat.system('charlotte led a 27650 spin class at the ARC', true);
    chat.system('Slow down a little, one message a second');
    chat.open();
    await new Promise((done) => setTimeout(done, 300));
    await frames(4);
  },
  /**
   * Player levels beside chat names (net/chat.js nameChip): a busy Global log with levels 1, 5, 23 and 99, a Dev, a
   * player with none, your own line (net.level) and the shiny catch feed line. '&scope=local' adds a nearby line.
   */
  async chatlevel() {
    localStorage.clear();
    const [{ Chat }, { ChatSafety }, { Tips }, { TOUCH }, { account }, { Multiplayer }] = await Promise.all([import('../src/net/chat.js'), import('../src/net/chatsafety.js'), import('../src/ui/tips.js'), import('../src/core/quality.js'), import('../src/net/account.js'), import('../src/net/multiplayer.js')]);
    if (TOUCH) {
      document.documentElement.classList.add('touch');
      document.body.classList.add('touch');
    }
    stage.style.background = 'linear-gradient(#8fb6d9, #c9d8e4 45%, #6d7f5a 45%, #3e5a35)';
    document.body.insertAdjacentHTML('beforeend', '<div id="hud"><div id="chat"><ol id="chat-log"></ol><input id="chat-input" class="ui-input" autocomplete="off" spellcheck="false"></div><div id="corner"><div id="tip-stack" aria-live="polite"></div></div></div>');
    const noop = () => {};
    account.role = null;
    account.roles.set('DEV2345', 'admin');
    const chat = new Chat({ net: { on: noop, send: noop, kind: 'relay', level: 12 }, players: { say: noop, clearBubbles: noop }, safety: new ChatSafety(), enabled: true, name: () => 'Sam', tips: new Tips(noop) });
    chat.party = { has: () => false, open: noop };
    chat.setScope('global');
    const say = (code, name, text, level) => chat.global(level ? [code, name, level] : [code, name], text);
    say('MIKA234', 'Mika', 'anyone fishing off the wreck?', 1);
    say('ROWAN23', 'Rowan', 'just landed a chinook', 23);
    chat.add('Sam', 'yeah heading there now', 'self', null, null, 'global');
    say('JUNJUN2', 'Jun', 'who has the derby lead', 99);
    say('KGHOST2', 'Koerner Ghost', 'bring bait', 5);
    say('DEV2345', 'Dev Dana', 'server restarts in 10 min, save up', 41);
    say('NEWBIE2', 'Newbie', 'hi, first time here', 0);
    say('TESS234', 'Tess', 'meet at the nest, I brought a very long line about the fountain and the hill so this one wraps', 5);
    chat.add('Sam', 'omw', 'self', null, null, 'global');
    chat.dmLine('MIKA234', 'Mika', 'saw your catch', false);
    chat.dmLine('MIKA234', null, 'thanks', true);
    Multiplayer.prototype.feedLine.call({ chat, me: () => 'MECODE2', players: { isFriend: () => false }, who: Multiplayer.prototype.who }, { k: 'fish', id: 'chinook', shiny: true, kg: 11.2, name: 'Sam', code: 'MECODE2' });
    chat.open();
    await new Promise((done) => setTimeout(done, 300));
    await frames(4);
  },
  /**
   * The real RemotePlayers name labels over an empty scene at 5, 12, 20 and 45 m (net/players.js): the lead chip shows within 15 m, a staff badge (Rowan Dev, Tess Mod, Koerner Ghost Helper) in place of the level.
   * '&arg=contrib' makes Rowan (Dev), Mika and Koerner Ghost contributors: their labels carry the Contributor mark after the lead chip, within the same 15 m.
   */
  async labellevel(arg) {
    localStorage.clear();
    const [{ RemotePlayers }, { TOUCH }, { DEFAULT_LOOK }, { account }] = await Promise.all([import('../src/net/players.js'), import('../src/core/quality.js'), import('../src/player/look.js'), import('../src/net/account.js')]);
    const roles = { Rowan: 'admin', Tess: 'mod', 'Koerner Ghost': 'helper', Jun: 'admin' };
    if (TOUCH) {
      document.documentElement.classList.add('touch');
      document.body.classList.add('touch');
    }
    const W = innerWidth, H = innerHeight, scene = new THREE.Scene(), lights = new LightRig();
    lights.set(LIGHTS.day);
    lights.aim(-0.6);
    scene.add(lights.group);
    scene.background = new THREE.Color('#a9c6de');
    scene.add(new THREE.Mesh(new THREE.CircleGeometry(120, 48).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#56703f', roughness: 1 })));
    const cam = new THREE.PerspectiveCamera(70, W / H, 0.1, 400);
    cam.position.set(0, 4.5, 0);
    cam.rotation.x = -0.12;
    cam.updateMatrixWorld(true);
    const half = Math.tan((70 * Math.PI) / 360) * (W / H);
    const rows = [[5, [[-0.5, 'Mika', 1], [0.5, 'Rowan', 23]]], [12, [[-0.55, 'Koerner Ghost', 5], [0.55, 'Tess', 99]]], [20, [[-0.65, 'Alexandria Montgom', 23], [0.2, 'Sam', 0]]], [45, [[-0.6, 'Wesley', 99], [0.6, 'Jun', 5]]]];
    const peers = new Map(), layer = Object.assign(document.createElement('div'), { id: 'labels' });
    let n = 0;
    for (const [d, list] of rows) for (const [f, name, level] of list) {
      const id = 'p' + n++, look = { ...DEFAULT_LOOK, name, topColor: ['#f2a900', '#002145', '#e8e4da', '#7a1f2b'][n % 4], hair: ['short', 'long'][n % 2] };
      if (roles[name]) account.roles.set('C' + n, roles[name]);
      if (arg === 'contrib' && ['Rowan', 'Mika', 'Koerner Ghost'].includes(name)) account.contributors.add('C' + n);
      peers.set(id, { id, code: 'C' + n, name, look, level, state: { x: f * d * half, y: 0, z: -d, heading: Math.PI, mode: 'idle', speed: 0, pose: 0 } });
    }
    layer.style.cssText = 'position:fixed;inset:0;pointer-events:none;overflow:hidden';
    document.body.append(layer);
    const rp = new RemotePlayers(scene, { on() {}, peers }, layer);
    const cv = Object.assign(document.createElement('canvas'), { width: W, height: H });
    stage.append(cv);
    rp.pickAt = -1e9;
    for (let i = 0; i < 60; i++) rp.update(1 / 30, cam, new THREE.Vector3(0, 0, 0), true, null);
    await draw(cv, scene, cam, LIGHTS.day);
    await frames(4);
  },
  /** The poster editor: a self-crossing figure-eight stroke at 30% opacity and a wave at full, dense pointer paths, with the colour wheel open (wheel) or shut. */
  async editor(arg) {
    const { openPosterEditor } = await import('../src/ui/posters/editor.js');
    openPosterEditor();
    await new Promise((done) => setTimeout(done, 400));
    const pe = document.querySelector('.pe'), $ = (s) => pe.querySelector(s), canvas = $('canvas');
    canvas.setPointerCapture = () => {};
    const set = (el, v) => {
      el.value = v;
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
    };
    const stroke = (pts) => {
      const r = canvas.getBoundingClientRect(), at = ([x, y]) => ({ pointerId: 7, isPrimary: true, button: 0, bubbles: true, clientX: r.left + x * r.width / 384, clientY: r.top + y * r.height / 512 });
      canvas.dispatchEvent(new PointerEvent('pointerdown', at(pts[0])));
      for (const p of pts.slice(1)) canvas.dispatchEvent(new PointerEvent('pointermove', at(p)));
      canvas.dispatchEvent(new PointerEvent('pointerup', at(pts[pts.length - 1])));
    };
    const path = (n, f) => Array.from({ length: n + 1 }, (_, i) => f(i / n));
    const loop = path(240, (t) => [192 + 140 * Math.sin(t * 2 * Math.PI), 110 + 55 * Math.sin(t * 4 * Math.PI)]);
    const wave = path(160, (t) => [40 + 304 * t, 280 + 45 * Math.sin(t * 3 * Math.PI)]);
    set($('.pe-hex'), '#2f6fd6');
    set($('.pe-size'), '28');
    set($('.pe-alpha'), '30');
    stroke(loop);
    set($('.pe-hex'), 'b83b2b');
    set($('.pe-size'), '12');
    set($('.pe-alpha'), '100');
    stroke(wave);
    set($('.pe-hex'), 'e0a');
    if (arg === 'wheel') $('.pe-wheel').click();
    await frames(4);
  },
  /** The fight-zone nudge (activities/ballfight/fightnudge.js) in the corner tip stack with its Track chip, from a spot west of the Nest, in a season's skin (arg: 0 spring .. 3 winter, default fall). */
  /** The Leave activity nudge (ui/leave.js) under the prompt, the key held half way: arg archery (default), studying, or fight (held inside the exit lock). */
  /** The out-of-bounds count (ui/boundshud.js) over a sky with its edge vignette: arg the seconds left (4 to 1, default 3); the vignette follows. */
  async bounds(arg) {
    const left = Math.min(4, Math.max(1, Number(arg) || 3));
    const { BoundsHud } = await import('../src/ui/boundshud.js');
    stage.style.background = 'linear-gradient(#8fb6d9, #c9d8e4 60%, #6d7f5a 60%)';
    document.body.insertAdjacentHTML('beforeend', '<div id="hud"></div>');
    new BoundsHud(document.getElementById('hud')).show(left, (4 - left + 0.5) / 4);
    await frames(30);
  },
  async leave(arg) {
    arg ||= 'archery';
    localStorage.clear();
    const [{ LeaveNudge }, { bindings: K }] = await Promise.all([import('../src/ui/leave.js'), import('../src/core/bindings.js')]);
    stage.style.background = 'linear-gradient(#8fb6d9, #c9d8e4 60%, #6d7f5a 60%)';
    const prompt = arg === 'archery' ? K.hint('interact') + ' Sign out' : '';
    document.body.insertAdjacentHTML('beforeend', '<div id="hud"><div id="prompt" class="ui-prompt bare"' + (prompt ? '' : ' hidden') + '>' + prompt + '</div><div id="leave" class="ui-hudtext race-quit" hidden></div></div>');
    const it = { archery: { name: 'archery' }, studying: { name: 'studying' }, fight: { name: 'the ball fight', lock: () => 3.4 } }[arg];
    const nudge = new LeaveNudge([() => ({ ...it, go() {} })]);
    nudge.update(true, false);
    nudge.update(true, true);
    await new Promise((r) => setTimeout(r, 250));
    nudge.update(true, true);
    await frames(2);
  },
  async fightnudge(arg) {
    localStorage.clear();
    const [{ FightNudge, nearestZone }, { SKINS }, { TrackOffer }] = await Promise.all([import('../src/activities/ballfight/fightnudge.js'), import('../src/activities/ballfight/fightdata.js'), import('../src/ui/marks/track.js')]);
    stage.style.background = 'linear-gradient(#8fb6d9, #c9d8e4 60%, #6d7f5a 60%)';
    document.body.insertAdjacentHTML('beforeend', '<div id="hud"><div id="corner"><div id="tip-stack" aria-live="polite"></div></div></div>');
    const host = document.getElementById('tip-stack'), pos = { x: -900, z: -700 };
    const track = new TrackOffer({ marks: { tracked: null, track() {}, untrack() {} }, resolve: (t) => t, ready: () => true });
    new FightNudge({ playing: () => true, free: () => true, quiet: () => false, pos: () => pos, skin: () => SKINS[Number(arg ?? 2) & 3].name, host: () => host, track }).show(host, nearestZone(pos.x, pos.z));
    await frames(6);
  },
  /**
   * The phone's Map app (ui/map.js FullMap) on the baked map (data/map/, node tools/bake-map.mjs) at the phone screen's
   * size (capped to the viewport, as a landscape phone shows it), at a view: arg 'open' (the fountain as M opens it), 'near' (Maple and Arbutus House at the closest zoom),
   * 'mid' (the same at 1.6 px/m), 'se' / 'nw' (panned as far as it goes into a corner) or 'out' (zoomed all the way out),
   * or '<x>,<z>,<k>'; with '-light' after it, as a light boot (Lean) draws it, without the overview. window.mapapp
   * reports the view after the Map app clamped it and the frames its tiles took to paint.
   */
  async mapapp(arg = 'open') {
    const [{ FullMap }, { MapTiles, loadMap }] = await Promise.all([import('../src/ui/map.js'), import('../src/ui/maptiles.js')]);
    const light = arg.endsWith('-light');
    arg = arg.replace(/-light$/, '');
    const baked = await loadMap('data/map/ubc/', { overview: !light });
    if (!baked) throw new Error('no baked map: run node tools/bake-map.mjs');
    const views = { open: [-603, -475, 1.1], near: [-815, -322, 6], mid: [-815, -322, 1.6], se: [1e5, 1e5, 0.4], nw: [-1e5, -1e5, 0.4], out: [-603, -475, 0.01] };
    const [x, z, k] = views[arg] || arg.split(',').map(Number);
    stage.innerHTML = '<div id="map" style="position:relative;width:min(var(--ui-phone-w), 100vw);height:min(var(--ui-phone-h), calc(100vh - 32px));overflow:hidden;border-radius:var(--ui-r-lg)"><div class="map-view"><canvas id="map-canvas" style="width:100%;height:100%"></canvas><div id="map-tip" class="ui-tip" hidden></div><div class="map-ctl"><button type="button" class="ui-btn icon map-recenter" aria-label="Re-centre" hidden></button><div class="map-zoom"><button type="button" data-zoom="1.6">+</button><button type="button" data-zoom="0.625">&minus;</button></div></div><p class="map-attr">© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors</p></div></div>';
    const tiles = new MapTiles({ baked });
    const map = new FullMap(document.getElementById('map'), tiles, { physics: { buildingAt: () => null }, places: [], markers: () => ({ player: { x: -603, z: -475, heading: 0 }, players: [] }), locate: () => ({ x: -603, z: -475 }) });
    map.view = { x, z, k };
    map.draw();
    let n = 0;
    for (; tiles.wanted.length && n < 600; n++) {
      await frames(1);
      map.draw();
    }
    window.mapapp = { ...map.view, frames: n };
    await frames(2);
  },
  /**
   * The Map app following the player (ui/map.js FullMap) at the phone screen's size, on the baked map when there is one
   * (else plain land), the player driving south-east with the view turned to their yaw as the minimap turns: arg
   * 'centred' (following), 'panned' (dragged away: the re-centre button shows) or 'recentred' (the button pressed after
   * the player drove on). window.mapfollow holds the map, the player and drive (whether the frame loop moves them), for
   * tools/mapfollow-test.mjs.
   */
  async mapfollow(arg = 'centred') {
    const [{ FullMap }, { MapTiles, loadMap }] = await Promise.all([import('../src/ui/map.js'), import('../src/ui/maptiles.js')]);
    const baked = await loadMap('data/map/ubc/', { overview: true }).catch(() => null);
    const tiles = baked ? new MapTiles({ baked }) : { paint: (g, x0, z0, x1, z1) => { g.fillStyle = '#e3e8d6'; g.fillRect(x0, z0, x1 - x0, z1 - z0); g.strokeStyle = '#ffffff'; g.lineWidth = 6; for (let x = Math.floor(x0 / 60) * 60; x < x1; x += 60) { g.beginPath(); g.moveTo(x, z0); g.lineTo(x, z1); g.stroke(); } }, wanted: [] };
    stage.innerHTML = '<div id="map" style="position:relative;width:min(var(--ui-phone-w), 100vw);height:min(var(--ui-phone-h), calc(100vh - 32px));overflow:hidden;border-radius:var(--ui-r-lg)"><div class="map-view"><canvas id="map-canvas" style="width:100%;height:100%"></canvas><div id="map-tip" class="ui-tip" hidden></div><div class="map-ctl"><button type="button" class="ui-btn icon map-recenter" aria-label="Re-centre" hidden></button><div class="map-zoom"><button type="button" data-zoom="1.6">+</button><button type="button" data-zoom="0.625">&minus;</button></div></div><p class="map-attr">© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors</p></div></div>';
    const face = { n: 0, ne: 1, e: 2, se: 3, s: 4, sw: 5, w: 6, nw: 7 }[q.get('face')];
    const player = { x: -603, z: -475, heading: face == null ? 2.4 : Math.PI - face * Math.PI / 4 }, picks = [];
    const map = new FullMap(document.getElementById('map'), tiles, { physics: { buildingAt: () => null }, places: [], markers: () => ({ player, players: [] }), onPick: (x, z) => picks.push([x, z]), locate: () => player });
    const state = (window.mapfollow = { map, player, picks, drive: true, view: () => ({ ...map.view, follow: map.follow, button: !map.root.querySelector('.map-recenter').hidden }) });
    const ms = [];
    const tick = () => {
      if (state.drive) {
        player.x += Math.sin(player.heading) * 0.4;
        player.z += Math.cos(player.heading) * 0.4;
        if (face == null) player.heading += 0.004;
      }
      const t = performance.now();
      map.draw();
      if (state.drive) ms.push(performance.now() - t);
      requestAnimationFrame(tick);
    };
    map.open(player);
    requestAnimationFrame(tick);
    await frames(60);
    if (arg === 'panned' || arg === 'recentred') {
      map.unfollow();
      map.anchor(...map.toWorld(map.cv.clientWidth / 2 - 90, map.cv.clientHeight / 2 + 140), map.cv.clientWidth / 2, map.cv.clientHeight / 2);
      await frames(20);
    }
    if (arg === 'recentred') {
      map.recenter();
      await frames(10);
    }
    state.drive = false;
    for (let n = 0; tiles.wanted.length && n < 600; n++) await frames(1);
    await frames(2);
    ms.sort((a, b) => a - b);
    return { follow: map.follow, drawMs: { frames: ms.length, median: +ms[ms.length >> 1].toFixed(2), p95: +ms[Math.floor(ms.length * 0.95)].toFixed(2) } };
  },
  /**
   * The race HUD (ui/racehud.js) over a sky: the in-race counter in the quest tracker's slot with its arrow to the next
   * gate (the player on the Grand Loop facing along the road, the gate off to the right), and the call #race-count makes:
   * arg 'run' (none), 'cp' (Checkpoint 3/6 crossed), 'final' (into the Grand Loop's last lap), 'pass' (the Hillclimb's
   * Pass 2/3), 'finish' or 'count' (the countdown's 3, for scale). '&touch=1' for the touch layout.
   */
  async racehud(arg = 'run') {
    if (q.get('touch') === '1') {
      document.documentElement.classList.add('touch');
      document.body.classList.add('touch');
    }
    const [{ RaceHud }, { QuestTracker }, { runView, milestone }, { course }, { COURSES }] = await Promise.all([import('../src/ui/racehud.js'), import('../src/ui/tracker.js'), import('../src/activities/races/raceview.js'), import('../src/activities/races/racerules.js'), import('../src/activities/races/coursedata.js')]);
    stage.style.background = 'linear-gradient(#8fb6d9, #c9d8e4 55%, #6d7f5a 55%)';
    document.body.insertAdjacentHTML('beforeend', '<div id="hud"><div id="race-card" class="ui-card" hidden><div class="rc-head"><span id="rc-name"></span><b id="rc-time"></b></div><ol id="rc-list" class="ui-list"></ol><div id="rc-foot"></div><div id="rc-quit" class="race-quit"></div></div><div id="race-count" class="ui-hudtext ui-crit" hidden></div><div id="tracker" class="ui-hudtext" role="status" hidden><span id="tk-name"></span><span class="tk-row"><i id="tk-dir" hidden><svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 3 20 20 12 15.5 4 20z"/></svg></i><b id="tk-value"></b></span><ol id="tk-list"></ol><div id="tk-foot" class="race-quit"></div></div></div>');
    const id = arg === 'pass' ? 'hillclimb' : 'grandloop', def = COURSES.find((c) => c.id === id), plan = course(id);
    const route = { def, name: def.name, plan }, k = { run: 2, cp: 3, final: plan.per, pass: plan.per, finish: plan.seq.length }[arg] ?? 1;
    const g = plan.seq[Math.min(k, plan.seq.length - 1)], prev = plan.seq[Math.max(0, Math.min(k, plan.seq.length - 1) - 1)];
    const h = Math.atan2(g.x - prev.x, g.z - prev.z), pos = { x: g.x - Math.sin(h + 0.6) * 180, y: 0, z: g.z - Math.cos(h + 0.6) * 180 };
    const camera = new THREE.PerspectiveCamera(70, innerWidth / innerHeight, 0.1, 1000);
    camera.position.set(pos.x - Math.sin(h) * 6, 3, pos.z - Math.cos(h) * 6);
    camera.lookAt(pos.x + Math.sin(h) * 20, 2, pos.z + Math.cos(h) * 20);
    camera.updateMatrixWorld();
    const hud = new RaceHud({ tracker: new QuestTracker(), camera }), now = 1e6;
    const run = { route, at: now - 141000, phase: 'go', k, splits: Array.from({ length: k }, (_, i) => 22000 * (i + 1)), time: 141000, net: false };
    if (arg === 'finish') run.phase = 'wait';
    hud.show('cap', { run: runView(route, run, pos, { now: () => now, field: () => ({ n: 1, done: 0 }) }, arg === 'pass' ? 'Pass 2/3 · down' : k >= plan.per ? 'Lap 2/2' : 'Lap 1/2'), quit: () => {} });
    if (arg === 'count') hud.count('3');
    else if (arg !== 'run') hud.mark(milestone(route, k));
    clearTimeout(hud.countAt);
    await new Promise((r) => setTimeout(r, 500));
    return { dir: +hud.bearing(g).toFixed(2), call: document.getElementById('race-count').hidden ? null : document.getElementById('race-count').textContent };
  },
  /** The minimap and the Map app's canvas (ui/map.js) around the Nest and Buchanan fight zones before joining, in a season's tint (arg: 0 spring .. 3 winter, default fall); plain land stands in for the baked map. */
  async fightmap(arg) {
    const [{ Minimap, FullMap }, { ZONES, SKINS }] = await Promise.all([import('../src/ui/map.js'), import('../src/activities/ballfight/fightdata.js')]);
    const skin = SKINS[Number(arg ?? 2) & 3];
    document.body.insertAdjacentHTML('beforeend', '<div style="display:flex;gap:24px;padding:24px;align-items:flex-start"><canvas id="cap-mini" style="width:var(--ui-minimap);height:var(--ui-minimap);border-radius:50%"></canvas><div id="cap-map" style="width:560px;height:420px"><canvas style="width:100%;height:100%"></canvas><div id="map-tip" hidden></div><div class="map-ctl" hidden></div></div></div>');
    const img = { bounds: [-3000, -3000, 3000, 3000], paint: (g, x0, z0, x1, z1) => { g.fillStyle = '#e3e8d6'; g.fillRect(x0, z0, x1 - x0, z1 - z0); } };
    const fightZones = ZONES.map((z) => ({ x: z.x, z: z.z, r: z.r, name: z.name, tint: skin.rim }));
    const spanish = ZONES.find((z) => z.id === 'spanish');
    const m = { player: { x: spanish.x - 190, z: spanish.z - 40, heading: Math.PI / 2 }, players: [], fightZones };
    new Minimap(document.getElementById('cap-mini'), img).draw(m, 0);
    const map = new FullMap(document.getElementById('cap-map'), img, { physics: { buildingAt: () => null }, places: [], markers: () => m });
    map.view = { x: spanish.x - 95, z: spanish.z, k: 0.9 };
    map.draw();
    await frames(2);
  },
  /**
   * The found nudge (ui/kit/findcard.js) as fishing's catch card and foraging's find card show it, one above the other on a
   * sky backdrop: arg 'common' (a coho beside an oyster mushroom), 'rare' (default: a chinook beside a first-find
   * chanterelle), 'top' (a shiny sturgeon beside the Thunderbird's Nest) or 'toxic' (a lost line beside a fly agaric).
   */
  async findcard(arg = 'rare') {
    localStorage.clear();
    const [{ FindCard }, { catchFind, catchPrice, gradeLine }, { fungiFind }, { BY_ID: FISH }, { BY_ID: FUNGI }] = await Promise.all([import('../src/ui/kit/findcard.js'), import('../src/activities/fishing/catchfind.js'), import('../src/activities/foraging/fungifind.js'), import('../src/activities/fishing/fishloot.js'), import('../src/activities/foraging/fungiloot.js')]);
    if (arg === 'graded') {
      const [{ Tips }, { TOUCH }] = await Promise.all([import('../src/ui/tips.js'), import('../src/core/quality.js')]);
      if (TOUCH) {
        document.documentElement.classList.add('touch');
        document.body.classList.add('touch');
      }
      stage.style.background = 'linear-gradient(#8fb6d9, #c9d8e4 60%, #6d7f5a 60%)';
      document.body.insertAdjacentHTML('beforeend', '<div id="hud"><div id="corner"><div id="tip-stack" aria-live="polite"></div></div></div>');
      const c = { item: FISH.chinook, kg: 11.2, cm: 107 }, card = new FindCard(document.getElementById('hud'), 'fish-card');
      card.show(catchFind(c, true, false, true));
      card.el.querySelector('.fc-price').textContent = catchPrice(c, 2);
      card.el.querySelector('.fc-grade').className = 'fc-grade g2 pop';
      card.el.querySelector('.fc-grade').innerHTML = gradeLine(2);
      new Tips(() => {}).show('grade');
      await new Promise((done) => setTimeout(done, 500));
      return frames(4);
    }
    stage.style.cssText = 'display:flex;flex-direction:column;background:linear-gradient(#8fb6d9, #c9d8e4 60%, #6d7f5a 60%)';
    const hud = () => {
      const h = Object.assign(document.createElement('div'), { id: 'hud' });
      h.style.cssText = 'position:relative;width:100vw;height:50vh';
      stage.append(h);
      return h;
    };
    const [[fid, kg, shiny, lost], [mid, mkg, best]] = { common: [['coho', 3.4], ['oyster', 0.8, '']], rare: [['chinook', 11.2], ['chanterelle', 1.4, 'First find']], top: [['sturgeon', 182, 1], ['thunderbird', 5.2, 'First find']], toxic: [['coho', 0, 0, 1], ['amanita', 0.9, 'Heaviest yet']] }[arg];
    new FindCard(hud(), 'fish-card').show(catchFind({ item: FISH[fid], kg, cm: kg ? Math.round(40 + kg * 6) : 0, shiny: !!shiny }, !lost, false, true));
    new FindCard(hud(), 'fungi-card').show(fungiFind(FUNGI[mid], mkg, best));
    await new Promise((done) => setTimeout(done, 500));
    await frames(4);
  },
  /**
   * The notebook (ui/notebook/notebook.js) held open as main.js opens it, on a save: 'new' (nothing yet), 'full' (every
   * fish and event fish caught, a v2 handbook) or 'legacy' (a v1 handbook and an old fish book), at a page (@<n>, else
   * the first) with the HUD shown or hidden (!hud). 'mastery@dex&pick=finish' focuses an unlocked finish.
   * window.notebook reports what the open spread shows.
   */
  async notebook(arg = 'full') {
    localStorage.clear();
    if (matchMedia('(pointer: coarse)').matches) {
      document.body.classList.add('touch');
      document.documentElement.style.setProperty('--ui-safe-t', '40px');
      document.documentElement.style.setProperty('--ui-safe-b', '24px');
    }
    const [save, at] = arg.replace('!hud', '').split('@'), now = Date.UTC(2026, 11, 7, 20, 0, 0);
    const { LOOT } = await import('../src/activities/fishing/fishloot.js');
    const caught = (it, i) => [it.id, { n: 1 + (i % 4), kg: Array.isArray(it.kg) ? it.kg[0] : 1, cm: Array.isArray(it.cm) ? it.cm[0] : 0, first: now - i * 86400e3, at: 'Spanish Banks', c: ['day', 'sand'], g: 1 + (i % 3), ...(i % 5 ? {} : { s: 1, p: 1 }) }];
    const put = (k, v) => localStorage.setItem('ubcsim.' + k, JSON.stringify(v));
    if (save === 'full' || save === 'mastery') {
      const fish = LOOT.filter((it, i) => !it.fabled && i % 3 !== 1);
      const species = Object.fromEntries(fish.map(caught));
      if (save === 'mastery') for (const v of Object.values(species)) v.x = 100;
      put('fishbook', { total: fish.length * 2, species });
      put('handbook', { v: 2, found: { fishing: now - 9e8, bike: now - 9e8 }, stamps: {}, dex: {}, unread: [] });
      put('stats', { 'bike.m': 12000, 'bike.top': 12 });
    } else if (save === 'legacy') {
      put('fishbook', { total: 3, species: { coho: { n: 2, kg: 3.1, at: 'Spanish Banks' }, chinook: { n: 1, kg: 9 } } });
      put('handbook', { v: 1, seen: { 'Spanish Banks': now - 9e8 }, moves: { 'Ride the bike': now - 9e8 }, rec: { bike: 9 }, tot: { bike: 4000 } });
    }
    const { Notebook } = await import('../src/ui/notebook/notebook.js');
    if (!arg.includes('!hud')) document.body.insertAdjacentHTML('beforeend', '<div id="hud"><div id="hud-btns"></div></div>');
    const { QuestBook } = await import('../src/activities/quests/questbook.js');
    const quests = new QuestBook();
    if (save === 'quests' || save === 'mastery') {
      quests.load([{ id: 'homecoming', step: 2 }], 'capture');
      quests.update({ state: 'taken', from: 'bluechip', to: 'totem' });
    }
    const { Held } = await import('../src/player/held.js');
    const { bindings } = await import('../src/core/bindings.js');
    bindings.context(() => { throw new Error('Binding context read before notebook startup finished'); });
    const held = new Held({ player: {}, blocked: () => false, release() {}, lock() {} });
    const close = () => held.close();
    const nb = new Notebook({ quests, player: { pos: { x: 0, z: 0 } }, bike: {}, sound: null, close, name: () => 'Sam', look: () => null, photo: () => null });
    bindings.context(() => ({}));
    nb.update(0, true);
    held.register({ id: 'notebook', root: nb.root, onKey: (e) => nb.onKey(e), onOpen: () => { nb.show(true, held.esc); nb.root.classList.add('held-in'); }, onClose: () => nb.show(false) });
    nb.onCue = () => held.toggle('notebook');
    document.body.append(nb.root);
    const report = () => ({ page: nb.page, pages: nb.pages?.length ?? 0, hidden: nb.root.hidden, left: nb.left.textContent.trim().length, right: nb.right.textContent.trim().length, svgs: nb.root.querySelectorAll('.nb-page svg').length, keys: [nb.pages?.[nb.page]?.key, nb.pages?.[nb.page + 1]?.key] });
    window.notebook = { nb, held, report, cycle: [] };
    nb.onCue();
    window.notebook.cycle.push(report());
    close();
    nb.onCue();
    window.notebook.cycle.push(report());
    if (at) {
      const i = at === 'last' ? nb.pages.length - 1 : at === 'event' ? nb.pages.findIndex((p) => p.ids?.includes('fish:starryflounder')) : Number.isNaN(+at) ? nb.pages.findIndex((p) => p.key === at) : +at;
      nb.page = nb.pageAt(i);
      nb.render();
    }
    if (q.has('pick')) {
      const pick = q.get('pick');
      if (pick === 'cue') close();
      else {
        nb.book.querySelector(pick === 'finish' ? '[data-finish]' : '[data-go]').focus();
        nb.keys.sync();
      }
    }
    window.notebook.cycle.push(report());
    await frames(4);
  },
  /**
   * The field guide on a fishing spot's sign (activities/fishing/signboard.js) opened as E opens it: arg is the spot
   * (fishzones.js ZONES id, e.g. spanish,
   * nitobe), @<n> a page (else the first spread; last for the last), !hud with the HUD hidden. window.guide reports what the open spread shows.
   */
  async fieldguide(arg = 'spanish') {
    localStorage.clear();
    if (matchMedia('(pointer: coarse)').matches) {
      document.body.classList.add('touch');
      document.documentElement.style.setProperty('--ui-safe-t', '40px');
      document.documentElement.style.setProperty('--ui-safe-b', '24px');
    }
    const [id = 'spanish', at] = arg.replace('!hud', '').split('@');
    const real = window.fetch;
    window.fetch = async (url, o) => (new URL(url, location.href).pathname.startsWith('/api/') ? new Response(JSON.stringify({ big: { id: 'coho', kg: 6.2, cm: 70, name: 'Sam' } }), { headers: { 'Content-Type': 'application/json' } }) : real(url, o));
    const [{ SignBoard }, { ZONES }] = await Promise.all([import('../src/activities/fishing/signboard.js'), import('../src/activities/fishing/fishzones.js')]);
    if (!arg.includes('!hud')) document.body.insertAdjacentHTML('beforeend', '<div id="hud"><div id="hud-btns"></div></div>');
    const book = { species: { coho: { n: 2, kg: 3.1, w: [ZONES[id].name] } } };
    const g = new SignBoard({ player: { pos: { x: 0, z: 0 } }, weather: () => 'clear', book: () => book, resume() {}, sound: null });
    const report = () => ({ page: g.page, hidden: g.root.hidden, left: g.left.textContent.trim().length, right: g.right.textContent.trim().length, svgs: g.root.querySelectorAll('.nb-page svg').length });
    const sign = { x: 0, z: 0, zone: ZONES[id] }, errors = [];
    window.guide = { g, report, cycle: [], errors };
    const step = (fn) => { try { fn(); } catch (e) { errors.push(String(e.stack || e).split('\n').slice(0, 3).join(' | ')); } window.guide.cycle.push(report()); };
    step(() => g.show(sign));
    step(() => g.close(true));
    step(() => g.show(sign));
    if (at) step(() => { g.page = at === 'last' ? 1e3 : +at; g.render(); });
    await new Promise((done) => setTimeout(done, 200));
    await frames(4);
  },
  /** The chat log with room-news lines (net/multiplayer.js feedLine): the local player's as "You", beside another player's and a friend's. */
  async chatfeed() {
    const [{ Chat }, { Multiplayer }, { TOUCH }] = await Promise.all([import('../src/net/chat.js'), import('../src/net/multiplayer.js'), import('../src/core/quality.js')]);
    if (TOUCH) {
      document.head.insertAdjacentHTML('beforeend', '<link rel="stylesheet" href="touch.css">');
      document.body.classList.add('touch');
    }
    document.body.insertAdjacentHTML('beforeend', '<div id="hud"><div id="chat"><ol id="chat-log"></ol><input id="chat-input" hidden></div></div>');
    const chat = new Chat({ net: { on() {} }, players: {}, safety: { onMute() {} }, enabled: true, name: () => 'Ann' });
    const mp = { chat, me: () => 'MECODE2', players: { isFriend: (code) => code === 'FRIEND2' }, who: Multiplayer.prototype.who };
    const me = { name: 'Ann', code: 'MECODE2' }, mina = { name: 'Mina', code: 'OTHER23' }, theo = { name: 'Theo', code: 'FRIEND2' };
    for (const it of [
      { k: 'fabled', st: 'on', id: 'caddy', zone: 'spanish', ...me },
      { k: 'fabled', st: 'lost', id: 'caddy', zone: 'spanish', ...me },
      { k: 'derby', id: 'lingcod', kg: 14.6, ...me },
      { k: 'ko', who: 'Theo', wc: 'FRIEND2', z: 3, ...mina },
      { k: 'flip', c: 4000, who: 'Ann', wc: 'MECODE2', ...mina },
      { k: 'win', game: 'Blackjack', c: 25000, ...theo },
      { k: 'record', rec: 'rich', c: 1_402_000, ...mina },
      { k: 'fish', id: 'sturgeon', amb: 1, ...me },
      { k: 'fish', id: 'coho', kg: 3.4, ...mina },
      { k: 'fish', id: 'chinook', shiny: true, kg: 11.2, ...me },
      { k: 'fish', id: 'coho', kg: 2.9, ...theo },
      { k: 'fish', id: 'coho', shiny: true, kg: 3.1, ...mina },
      { k: 'fish', id: 'sturgeon', amb: 1, shiny: true, ...mina },
      { k: 'forage', id: 'chanterelle', kg: 1.4, ...mina },
      { k: 'forage', id: 'thunderbird', kg: 5.2, ...me },
    ]) Multiplayer.prototype.feedLine.call(mp, it);
    await frames(4);
  },
  /** The Global lines for the rare sky events starting (net/multiplayer.js feedLine, { k: 'sky' }). */
  async chatsky() {
    const [{ Chat }, { Multiplayer }, { SKY }] = await Promise.all([import('../src/net/chat.js'), import('../src/net/multiplayer.js'), import('../src/core/skydata.js')]);
    document.body.insertAdjacentHTML('beforeend', '<div id="hud"><div id="chat" class="open"><ol id="chat-log"></ol><input id="chat-input" hidden></div></div>');
    const chat = new Chat({ net: { on() {} }, players: {}, safety: { onMute() {} }, enabled: true, name: () => 'Ann' });
    const mp = { chat, me: () => 'MECODE2', players: { isFriend: () => false }, who: Multiplayer.prototype.who };
    const now = Date.now();
    for (const id of Object.keys(SKY.events)) Multiplayer.prototype.feedLine.call(mp, { k: 'sky', id, start: now, end: now + 1800000 });
    await frames(4);
  },
  async eventshout(arg) {
    await UI.cinematic('hud');
    const [{ Chat }, { Notices }, { eventShouts }, { EVENTS }, { fillToast }, { autoclose }] = await Promise.all([
      import('../src/net/chat.js'), import('../src/ui/notices.js'), import('../src/activities/events/shouts.js'), import('../src/activities/events/eventdata.js'),
      import('../src/ui/toast.js'), import('../src/ui/ui.js'),
    ]);
    const el = document.getElementById('toast');
    const notices = new Notices({ el, phone: { ctx: {}, renderNotes() {} }, out: () => false, open: (id) => { el.dataset.opened = id; }, toast(text, ms) {
      fillToast(el, text);
      el.hidden = false;
      autoclose(el, ms, () => { el.hidden = true; });
    } });
    const chat = new Chat({ net: { on() {} }, players: { clearBubbles() {} }, safety: { onMute() {} }, enabled: arg !== 'hidden', name: () => 'Ann' });
    chat.setScope('global');
    const ev = { ...EVENTS[0], state: 'soon' };
    let t = ev.start - 3600e3;
    const update = eventShouts(chat, notices, () => t);
    t = ev.start - (arg === 'lead' ? 300e3 : 42500);
    update([ev], t);
    if (arg !== 'lead') {
      t = ev.start - 12500;
      update([ev], t);
      if (arg !== 'clock') {
        t = ev.start;
        update([{ ...ev, state: 'live' }], t);
      }
    }
    await new Promise((done) => setTimeout(done, 350));
  },
  /** The chat log with roster news (net/multiplayer.js rosterNews): a first-time join beside plain joins, a coalesced burst of first-timers, and a join beside a leave side (older servers), which shows no line. */
  async chatjoin() {
    const [{ Chat }, { Multiplayer }, { TOUCH }] = await Promise.all([import('../src/net/chat.js'), import('../src/net/multiplayer.js'), import('../src/core/quality.js')]);
    if (TOUCH) {
      document.head.insertAdjacentHTML('beforeend', '<link rel="stylesheet" href="touch.css">');
      document.body.classList.add('touch');
    }
    document.body.insertAdjacentHTML('beforeend', '<div id="hud"><div id="chat" class="open"><ol id="chat-log"></ol><input id="chat-input" hidden></div></div>');
    const chat = new Chat({ net: { on() {} }, players: {}, safety: { onMute() {} }, enabled: true, name: () => 'Ann' });
    const mp = Object.assign(Object.create(Multiplayer.prototype), { chat, announce: true, joined() {}, players: { isFriend: (code) => code === 'FRIEND2' } });
    const side = (...w) => ({ n: w.length, names: w });
    const first = [['Priya', 'PRIYA23']], burst = [['N1', 'NEWAAA2'], ['N2', 'NEWBBB2'], ['N3', 'NEWCCC2'], ['N4', 'NEWDDD2']];
    mp.rosterNews({ join: side(['Theo', 'FRIEND2'], ...first, ['Mina', 'OTHER23']), leave: null, first: side(...first) });
    mp.rosterNews({ join: side(...burst), leave: null, first: side(...burst) });
    mp.rosterNews({ join: side(['Koa', 'KOAKOA2']), leave: side(['Mina', 'OTHER23']) });
    await frames(4);
  },
};

/** Model targets: (id) => { object, view? } for dressroom.frame. */
const MODEL = {
  async piece(id) {
    const [{ PIECE }, { pieceModel }, { pieceView }] = await Promise.all([import('../src/player/cosmeticdata.js'), import('../src/player/garments.js'), import('../src/ui/parcels/pieceshot.js')]);
    const [pid, c] = id.split('@'), p = PIECE[pid];
    if (!p) throw new Error('no piece ' + pid);
    return { object: pieceModel(p, { c: c == null ? null : +c, w: 0.05, s: 0 }), view: pieceView(p) };
  },
  async item(id) {
    const [{ bagItemModel, ITEM_VIEW }, { LootModels }, { BY_ID }] = await Promise.all([import('../src/ui/inventory/itemmodel.js'), import('../src/activities/fishing/fishmodels.js'), import('../src/activities/fishing/fishloot.js')]);
    const [k, rest = ''] = id.split(':'), shiny = rest.endsWith('*');
    const fish = new LootModels(new THREE.WebGLRenderer(), BY_ID);
    return { object: bagItemModel({ k, id: rest.replace('*', ''), shiny }, fish), view: ITEM_VIEW };
  },
  /** A specialty rod (activities/fishing/roddata.js) or 'starter' lying flat, with its lure at six times size beside the reel. */
  async rod(id) {
    const [{ ROD }, { rodGeometry, rodLook, lureGeometry, ROD_LEN }] = await Promise.all([import('../src/activities/fishing/roddata.js'), import('../src/activities/fishing/rodmodel.js')]);
    const rod = ROD[id];
    if (!rod && id !== 'starter') throw new Error('no rod ' + id);
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6 }), group = new THREE.Group();
    const blank = new THREE.Mesh(rodGeometry(rod ? rodLook(rod) : undefined), mat);
    blank.rotation.z = -Math.PI / 2;
    const lure = new THREE.Mesh(lureGeometry(rod?.tackle?.lure), mat);
    lure.scale.setScalar(6);
    lure.position.set(ROD_LEN * 0.45, 0.2, 0);
    group.add(blank, lure);
    return { object: group, view: { yaw: 0, elev: 0.5, pad: 1.05 } };
  },
  async prop(id) {
    const make = PROPS[id];
    if (!make) throw new Error('no prop ' + id);
    return make();
  },
};

/** The Asian Centre's site for its capture: the footprint (campus data) and the terrain round it, sampled every 4 m
 *  from data/terrain.bin along the building's axes (u along its longest wall, v across), bilinear between samples. */
const ASIAN = {
  p: [-1040.5, -666.1, -1007.1, -683.9, -1013.6, -695.8, -1012.2, -696.5, -1016.2, -703.9, -1017.8, -703.0, -1024.3, -715.8, -1028.2, -713.7, -1028.0, -713.4, -1051.3, -700.9, -1051.5, -701.2, -1057.7, -697.9, -1045.1, -674.6, -1046.1, -674.0, -1043.3, -668.7, -1042.2, -669.3],
  o: { x: -1032.244, z: -691.033, a: -0.48965 },
  h: [
    [77.0, 77.1, 77.1, 77.1, 77.2, 77.2, 77.1, 77.1, 77.1, 77.0, 77.0, 77.0, 77.0, 77.0],
    [77.1, 77.1, 77.1, 77.2, 77.2, 77.2, 77.2, 77.1, 77.1, 77.1, 77.1, 77.0, 77.0, 77.0],
    [77.1, 77.1, 77.1, 77.2, 77.2, 77.2, 77.2, 77.2, 77.2, 77.2, 77.1, 77.1, 77.0, 77.0],
    [77.1, 77.1, 77.2, 77.2, 77.2, 77.2, 77.2, 77.2, 77.2, 77.2, 77.2, 77.2, 77.1, 77.0],
    [77.2, 77.1, 77.1, 77.1, 77.2, 77.2, 77.2, 77.2, 77.2, 77.2, 77.2, 77.2, 77.1, 77.1],
    [77.1, 77.0, 77.0, 77.0, 77.0, 77.0, 77.1, 77.1, 77.1, 77.1, 77.1, 77.1, 77.1, 77.1],
    [77.0, 76.8, 76.7, 76.6, 76.6, 76.6, 76.7, 76.7, 76.7, 76.8, 76.8, 76.9, 77.0, 77.1],
    [76.8, 76.5, 76.2, 76.0, 75.9, 75.9, 75.9, 76.0, 76.0, 76.1, 76.3, 76.5, 76.7, 76.9],
    [76.6, 76.1, 75.6, 75.2, 75.1, 75.0, 75.0, 75.1, 75.1, 75.3, 75.5, 75.9, 76.4, 76.7],
    [76.4, 75.7, 75.0, 74.5, 74.2, 74.1, 74.0, 74.1, 74.2, 74.4, 74.7, 75.3, 75.9, 76.5],
    [76.1, 75.3, 74.4, 73.7, 73.4, 73.2, 73.1, 73.2, 73.3, 73.6, 74.1, 74.8, 75.6, 76.3],
    [75.7, 74.9, 74.0, 73.2, 72.9, 72.7, 72.6, 72.7, 72.8, 73.2, 73.7, 74.6, 75.5, 76.3],
    [75.5, 74.7, 73.9, 73.3, 72.9, 72.9, 72.9, 72.8, 73.0, 73.3, 73.9, 74.8, 75.6, 76.3],
    [75.6, 75.0, 74.4, 74.0, 73.8, 73.7, 73.7, 73.7, 73.8, 74.0, 74.6, 75.2, 75.9, 76.5],
  ],
};
const asianGround = (x, z) => {
  const { o, h } = ASIAN, c = Math.cos(o.a), s = Math.sin(o.a), dx = x - o.x, dz = z - o.z;
  const fu = Math.min(12.999, Math.max(0, ((dx * c + dz * s) + 26) / 4)), fv = Math.min(12.999, Math.max(0, ((-dx * s + dz * c) + 26) / 4));
  const i = Math.floor(fu), j = Math.floor(fv), a = fu - i, b = fv - j;
  return (h[j][i] * (1 - a) + h[j][i + 1] * a) * (1 - b) + (h[j + 1][i] * (1 - a) + h[j + 1][i + 1] * a) * b;
};
/** The stand-in lawn: a 60 m square on the building's axes following asianGround. */
const asianLawn = () => {
  const { o } = ASIAN, c = Math.cos(o.a), s = Math.sin(o.a), g = new THREE.PlaneGeometry(60, 60, 60, 60).rotateX(-Math.PI / 2), pos = g.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const u = pos.getX(i), v = pos.getZ(i), x = o.x + c * u - s * v, z = o.z + s * u + c * v;
    pos.setXYZ(i, x, asianGround(x, z) - 0.02, z);
  }
  g.computeVertexNormals();
  return new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: '#7d9a5e', roughness: 0.95 }));
};

/** World props: builders run against a stand-in for their world context, then re-centred on the origin. */
const PROPS = {
  /** A derby's poster stand and a fishing sign post with its countdown placard (activities/events/derbyprops.js), the derby 2 d out. */
  async derby() {
    await fakeEvents('soon');
    const { DerbyProps } = await import('../src/activities/events/derbyprops.js');
    const group = new THREE.Group(), post = new THREE.Mesh(new THREE.BoxGeometry(0.09, 1.02, 0.09).translate(0, 0.51, 0), new THREE.MeshStandardMaterial({ color: '#6b4a2f', roughness: 0.8 }));
    post.position.set(0.9, 0, 0.4);
    group.add(post);
    new DerbyProps({ scene: group, ground: () => 0, signs: [{ x: 0.9, z: 0.4, face: 0 }], spots: [{ x: -0.8, z: -7 }], open: () => true });
    return { object: group, view: { yaw: 0.35, elev: 0.12, pad: 1.1 } };
  },
  /** The newsletter's bulletin board (activities/newsletter/board.js) with a stand-in issue pinned to it. */
  async newsboard() {
    await fakeNewsletter();
    const [{ NewsBoard }, { loadNewsletter }] = await Promise.all([import('../src/activities/newsletter/board.js'), import('../src/net/newsletter.js')]);
    await loadNewsletter();
    const group = new THREE.Group();
    const board = new NewsBoard({ scene: group, ground: () => 0, open: () => true, player: { pos: { x: 0, y: 0, z: 0 } }, read: () => {}, place: { x: 0, z: 0 } });
    const c = new THREE.Box3().setFromObject(group).getCenter(new THREE.Vector3());
    group.position.set(-c.x, 0, -c.z);
    return { object: group, view: { yaw: board.at.face + 0.3, elev: 0.08, pad: 1.05 } };
  },
  async ubcsign() {
    const [{ addUbcSign, UBC_SIGN }, { Merge, T }] = await Promise.all([import('../src/landmarks/ubcsign.js'), import('../src/landmarks/shapes.js')]);
    const merges = new Map(), group = new THREE.Group();
    const M = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.85, ...o });
    addUbcSign({ M, T, merge: (mat) => merges.get(mat) || merges.set(mat, new Merge()).get(mat) });
    for (const [mat, m] of merges) group.add(new THREE.Mesh(m.geometry(), mat));
    const c = new THREE.Box3().setFromObject(group).getCenter(new THREE.Vector3());
    group.position.set(-c.x, 0, -c.z);
    return { object: group, view: { yaw: Math.atan2(UBC_SIGN.face[0], UBC_SIGN.face[1]) + 0.35, elev: 0.12, pad: 1.1 } };
  },
  /** The four curved Main Mall ledges on a stand-in lawn matching the local terrain grade. */
  async mallterraces() {
    const [{ addMallTerraces }, { Merge }, { libraryMaterial }, { paintMaterial }] = await Promise.all([
      import('../src/landmarks/mallterraces.js'), import('../src/landmarks/shapes.js'), import('../src/buildings/materials.js'), import('../src/render/paint.js'),
    ]);
    const group = new THREE.Group(), batches = new Map();
    const material = color => new THREE.MeshStandardMaterial({ color, roughness: 0.95 });
    const mats = {
      stone: libraryMaterial('stone', { color: '#cdc7bb', far: true }),
      concrete: libraryMaterial('concrete-board', { color: '#dcd8cf', roughness: 0.9, far: true }),
      darkConcrete: libraryMaterial('concrete-board', { color: '#c2bdb2', roughness: 0.92, far: true }),
      soil: material('#5b4636'), turf: paintMaterial(material('#86ab62'), { far: true, ground: true }),
    };
    // Local game elevation and centred gradients over 16 m east-west and 12 m north-south.
    const groundAt = (x, z) => 83.6 + 0.105 * (x + 688) - 0.2 * (z + 751);
    addMallTerraces({ groundAt, mats, merge: mat => batches.get(mat) || batches.set(mat, new Merge()).get(mat) });
    for (const [mat, batch] of batches) group.add(new THREE.Mesh(batch.geometry(), mat));
    const bounds = new THREE.Box3().setFromObject(group), size = bounds.getSize(new THREE.Vector3()), centre = bounds.getCenter(new THREE.Vector3());
    const lawn = new THREE.BoxGeometry(size.x + 3, 0.32, size.z + 3);
    const positions = lawn.attributes.position;
    for (let i = 0; i < positions.count; i++) {
      const x = centre.x + positions.getX(i), z = centre.z + positions.getZ(i);
      positions.setXYZ(i, x, groundAt(x, z) + positions.getY(i) - 0.16, z);
    }
    lawn.computeVertexNormals();
    const grass = paintMaterial(material('#86ab62'), { ground: true });
    group.add(new THREE.Mesh(lawn, [mats.soil, mats.soil, grass, mats.soil, mats.soil, mats.soil]));
    group.position.set(-centre.x, -centre.y, -centre.z);
    return { object: group, view: { yaw: -1.02, elev: 0.64, pad: 1.22 } };
  },
  /** The Chan Centre's exterior (landmarks/chan.js) on flat ground: the base, the Rotunda, the Telus block and the hall drum. */
  async chan() {
    const { addChan } = await import('../src/landmarks/chan.js'), group = new THREE.Group(), merges = new Map();
    // No world data: the footprint from PLACES and flat ground 3.6 m under the door level (the grove side's fall).
    const P = { p: PLACES.chan.p, door: 3.0 };
    const M = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.85, ...o });
    const mats = { concrete: M('#dcd8cf', { roughness: 0.9 }), glass: M('#7fb4b8', { roughness: 0.15, transparent: true, opacity: 0.82 }), hedge: M('#466f37', { roughness: 0.95, flatShading: true }), darkMetal: M('#4b5257') };
    const { Merge } = await import('../src/landmarks/shapes.js');
    const canvasTex = (w, h, draw, repeat) => {
      const cv = Object.assign(document.createElement('canvas'), { width: w, height: h });
      draw(cv.getContext('2d'), w, h);
      const t = new THREE.CanvasTexture(cv);
      t.colorSpace = THREE.SRGBColorSpace;
      if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(...repeat); }
      return t;
    };
    const mesh = (geo, mat, m) => { const me = new THREE.Mesh(geo, mat); if (m) me.applyMatrix4(m); group.add(me); return me; };
    addChan(P, { M, mats, merge: (mat) => merges.get(mat) || merges.set(mat, new Merge()).get(mat), mesh, paint: (m) => m, canvasTex });
    for (const [mat, m] of merges) group.add(new THREE.Mesh(m.geometry(), mat));
    const c = new THREE.Box3().setFromObject(group).getCenter(new THREE.Vector3());
    group.position.set(-c.x, 0, -c.z);
    return { object: group, view: { yaw: +(q.get('yaw') ?? 5.5), elev: 0.3, pad: 0.9 } };
  },
  /** The Asian Centre (landmarks/asian.js) on its footprint and a stand-in of its sloping site (ASIAN); &yaw, &elev, &pad. */
  async asian() {
    await import('../src/render/instancecolor.js');
    const [{ planAsianCentre, addAsianCentre }, { Merge }, { libraryMaterial }] = await Promise.all([import('../src/landmarks/asian.js'), import('../src/landmarks/shapes.js'), import('../src/buildings/materials.js')]);
    const group = new THREE.Group(), merges = new Map();
    const M = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.85, ...o });
    const mats = {
      darkGlass: M('#2c3843', { roughness: 0.25, metalness: 0.3 }), paving: libraryMaterial('pavers', { color: '#d6d0c4', roughness: 0.95 }),
      glass: M('#7fb4b8', { roughness: 0.15, metalness: 0.1, transparent: true, opacity: 0.82 }),
    };
    const b = { n: 'Asian Centre', id: 4376, p: ASIAN.p.slice() };
    addAsianCentre(planAsianCentre(b, 72.674, asianGround), { merge: (mat) => merges.get(mat) || merges.set(mat, new Merge()).get(mat), M, mats });
    for (const [mat, m] of merges) group.add(new THREE.Mesh(m.geometry(), mat));
    group.add(asianLawn());
    const c = new THREE.Box3().setFromObject(group).getCenter(new THREE.Vector3());
    group.position.set(-c.x, 0, -c.z);
    return { object: group, view: { yaw: +(q.get('yaw') ?? 0.6), elev: +(q.get('elev') ?? 0.2), pad: +(q.get('pad') ?? 0.9) } };
  },
  /** Storefront fascia signs from the real sign atlas (buildings/storefronts.js), at the tier's `art` scale: add &quality=low or &lean=1. */
  async signs() {
    const { signAtlas } = await import('../src/buildings/storefronts.js'), group = new THREE.Group();
    const looks = [['Blue Chip Cookies', '#2f5d50', 'serif'], ['The Delly', '#7a2e2e', 'round'], ['Grand Noodle Emporium', '#1f3b63', 'sans'], ['Bean Around the World', '#5b4a2f', 'slab']];
    const fronts = looks.map(([n, fascia, font]) => ({ shop: { n }, look: { fascia, ink: '#fff8ea', font, caps: false } }));
    const { tex, rows } = signAtlas(fronts), COLS = 4, mat = new THREE.MeshBasicMaterial({ map: tex });
    fronts.forEach((f, i) => {
      const g = new THREE.PlaneGeometry(4.2, 0.79), uv = g.attributes.uv;
      const u0 = (f.cell % COLS) / COLS, v1 = 1 - Math.floor(f.cell / COLS) / rows;
      for (let k = 0; k < uv.count; k++) uv.setXY(k, u0 + uv.getX(k) / COLS, v1 - (1 - uv.getY(k)) / rows);
      group.add(new THREE.Mesh(g, mat).translateY(-i * 0.95));
    });
    return { object: group, view: { yaw: 0, elev: 0, pad: 1.05 } };
  },
  /** Garden and shore rock and shrub prototypes (world/beach.js rock, landmarks/gardenkit.js P.ball) merged as their builders merge them; &lean=1 shows the lean floor's lower-poly ones. */
  async rocks() {
    const [{ Acc, STONE }, { P, at }] = await Promise.all([import('../src/world/beach.js'), import('../src/landmarks/gardenkit.js')]), still = new Acc();
    const green = new THREE.Color('#3f6b35');
    P.rocks.forEach((g, i) => still.add(g, at(i * 1.6 - 2.4, 0, 0, i, 0.7, 0.5, 0.6), STONE[i % STONE.length], 0.16));
    for (let i = 0; i < 3; i++) still.add(P.ball, at(i * 1.8 - 1.8, 0.2, 1.8, i, 0.8, 0.5, 0.75), green, 0.12);
    const mesh = still.mesh(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.93, flatShading: true }), false);
    return { object: new THREE.Group().add(mesh), view: { yaw: 0.4, elev: 0.35, pad: 1.1 } };
  },
  /** The UBC Bookstore's exterior (landmarks/blvd.js) on its OSM outline from PLACES, on flat ground. */
  async bookstore() {
    const { prepareBlvd, addBlvd } = await import('../src/landmarks/blvd.js'), group = new THREE.Group();
    const data = { buildings: [{ id: 5465, n: 'UBC Bookstore', p: PLACES.bookstore.ip.slice(), H: 10 }] };
    addBlvd({ list: prepareBlvd(data), group, paint: (m) => m });
    const c = new THREE.Box3().setFromObject(group).getCenter(new THREE.Vector3());
    group.position.set(-c.x, 0, -c.z);
    return { object: group, view: { yaw: +(q.get('yaw') ?? 3.6), elev: +(q.get('elev') ?? 0.25), pad: 0.9 } };
  },
  /** Night-market beachgoers (activities/venues/festival.js): swimwear and underwear looks lying, sitting and standing on towels, one clothed patron for comparison. */
  async beach() {
    const { Cast, castLook, beachLook } = await import('../src/npc/cast.js');
    const group = new THREE.Group();
    const cast = new Cast({ scene: group, player: { pos: new THREE.Vector3(0, 0, 99) } }, 8);
    const people = [
      [-2.4, 'lie', beachLook(71, '#1f8a8a', '#1f8a8a'), '#e86a33'],
      [-1.2, 'sit', beachLook(72, null, '#c8102e'), '#f2a900'],
      [0, 'sit', beachLook(79, '#2b2b30', '#2b2b30'), '#c8102e'],
      [1.2, 'lie', beachLook(78, null, '#f1ece2'), '#9fb8d6'],
      [2.4, 'stand', castLook(47, '#e86a33', '#1d2430'), null],
    ];
    for (const [x, act, look, towel] of people) {
      cast.add({ x, z: 0, heading: 0, act, look, seat: 0.12 });
      if (towel) group.add(new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.025, 1.9).translate(x, 0, act === 'lie' ? -0.85 : 0.15), new THREE.MeshStandardMaterial({ color: towel, roughness: 0.9 })));
    }
    cast.update(1 / 60, true);
    cast.bodies.people.frustumCulled = false;
    group.add(new THREE.Mesh(new THREE.BoxGeometry(6, 1.8, 2), new THREE.MeshBasicMaterial({ visible: false })).translateY(0.9));
    return { object: group, view: { yaw: 0.5, elev: 0.35, pad: 1.05 } };
  },
};

/**
 * First-person shots (?fp=<shot>[@<look>]): your own avatar alone in an empty scene, animated in the shot's pose and
 * seen through the CameraRig's first-person eye, hide mask and near plane at the default fov. pitch > 0 looks down;
 * yaw turns the view off the body's heading; sun puts the key light behind (radians) with shadows on.
 */
const FP = {
  ahead: { mode: 'ground', speed: 0, pitch: 0 },
  down: { mode: 'ground', speed: 0, pitch: 1.35 },
  sprint: { mode: 'ground', speed: 14, pitch: 0.35, t: 1.37 },
  sprintdown: { mode: 'ground', speed: 14, pitch: 1.2, t: 1.37 },
  ride: { mode: 'ride', speed: 13, pitch: 0.5, riding: true },
  rideside: { mode: 'ride', speed: 13, pitch: 1.05, yaw: 1.2, riding: true },
  sit: { mode: 'sit', speed: 0, pitch: 1.1 },
  swim: { mode: 'swim', speed: 4, pitch: 0.3, t: 1.23, swimming: true },
  shadow: { mode: 'ground', speed: 0, pitch: 0.8, sun: Math.PI },
  backflip: { run: 'backflip', pitch: 0.2 },
  tumble: { run: 'tumble', pitch: 0.8 },
  roll: { run: 'roll', pitch: 0.2 },
  jump: { run: 'jump', pitch: 0.2 },
  throw: { run: 'throw', pitch: 0.15 },
  throwside: { run: 'throw', pitch: 0.15, side: true },
};
/** Looks for first-person shots: the default look, or a high collar, a scarf, a wide hat and a backpack. */
const FP_LOOK = {
  plain: {},
  dressed: { fit: { top: ['curio.zip.solid.claret'], acc: ['understory.scarf.solid.moss'], head: ['harvest.sunhat.solid.wheat'], bag: ['understory.backpack.solid.moss'] } },
};

async function firstPerson(spec) {
  const [id, lookId = 'plain'] = spec.split('@'), shot = FP[id];
  if (!shot) throw new Error('fp shots: ' + Object.keys(FP).join(', '));
  if (!FP_LOOK[lookId]) throw new Error('fp looks: ' + Object.keys(FP_LOOK).join(', '));
  const [{ Avatar }, { DEFAULT_LOOK }, { CameraRig, BASE_FOV }, { stage: room }] = await Promise.all([import('../src/player/avatar.js'), import('../src/player/look.js'), import('../src/player/camera.js'), import('../src/render/dressroom.js')]);
  const avatar = new Avatar({ ...DEFAULT_LOOK, name: 'Me', ...FP_LOOK[lookId] });
  const scene = new THREE.Scene(), lights = new LightRig();
  lights.set(LIGHTS.day);
  lights.aim(shot.sun ?? 0.7);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(60, 60).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#9aa58a', roughness: 1 }));
  const grid = new THREE.GridHelper(60, 60, '#6d7760', '#7f8a70');
  grid.position.y = 0.002;
  scene.add(lights.group, floor, grid, avatar.root);
  if (shot.sun != null) {
    room().renderer.shadowMap.enabled = true;
    Object.assign(lights.key.shadow.camera, { left: -3, right: 3, top: 3, bottom: -3 });
    lights.key.shadow.mapSize.set(2048, 2048);
    lights.key.castShadow = floor.receiveShadow = true;
  }
  if (shot.run) return fpRun(shot, avatar, scene);
  const vel = new THREE.Vector3(0, 0, shot.speed);
  const P = { pos: new THREE.Vector3(), vel, heading: 0, riding: !!shot.riding, swimming: !!shot.swimming };
  const camera = new THREE.PerspectiveCamera(BASE_FOV, 16 / 9, 0.1, 7000);
  const cam = { yaw: Math.PI + (shot.yaw || 0), pitch: shot.pitch, view: 0, fpView: true };
  const rig = new CameraRig({
    camera, cam, player: P, avatar, baseFov: BASE_FOV, views: [{ fp: true }],
    physics: { solidAt: () => false }, interiors: { inside: false, open: new Map() }, rolling: () => false, flip: () => 0,
  });
  const dt = 1 / 60;
  for (let t = 0; t < (shot.t ?? 1.5); t += dt) {
    P.pos.addScaledVector(vel, dt);
    avatar.root.position.copy(P.pos);
    avatar.animate(dt, shot.mode, shot.speed, { vel, vy: 0 });
    avatar.root.updateMatrixWorld(true);
    rig.follow(dt, P.pos.y + (P.riding ? 1.75 : P.swimming ? 1.5 : 1.55) + 0.12, 0.5);
  }
  avatar.setVisible(true);
  avatar.hide(1);
  avatar.tag.visible = false;
  rig.clip(true);
  const q = -cam.pitch;
  camera.position.copy(rig.eye);
  camera.lookAt(rig.look.set(-Math.sin(cam.yaw) * Math.cos(q), Math.sin(q), -Math.cos(cam.yaw) * Math.cos(q)).add(camera.position));
  const out = Object.assign(document.createElement('canvas'), { width: Math.round((SIZE * 16) / 9), height: SIZE, className: 'shot wide' });
  stage.classList.add('model');
  stage.append(out);
  await draw(out, scene, camera, LIGHTS.day);
}

/**
 * Scripted first-person runs (fp=backflip|tumble|roll|jump|throw): the player's body driven through the real Tumble and the
 * trick roll, the view through the whole CameraRig.update at 60 Hz. The shot is a strip of frames across the move; the
 * capture also reports the camera's angular velocity (deg/s, max and p95) over the run.
 */
async function fpRun(shot, avatar, scene) {
  const [{ CameraRig, BASE_FOV }, { Tumble }, { GRAVITY, JUMP }] = await Promise.all([import('../src/player/camera.js'), import('../src/player/tumble.js'), import('../src/player/movedata.js')]);
  const TURN = Math.PI * 2, dt = 1 / 60, ledge = shot.run === 'tumble' ? 8 : 0;
  if (ledge) scene.add(new THREE.Mesh(new THREE.BoxGeometry(6, ledge, 6).translate(0, ledge / 2, -2), new THREE.MeshStandardMaterial({ color: '#8b8f86', roughness: 1 })));
  const T = new Tumble(), tr = { flip: 0, kind: null, goal: 0 };
  const ball = shot.run === 'throw' ? (await import('../src/activities/ballfight/fightlook.js')).skinMaterial(new THREE.MeshStandardMaterial({ color: '#ffffff' })) : null;
  const P = { pos: new THREE.Vector3(0, ledge, 0), vel: new THREE.Vector3(), heading: 0, grounded: true, riding: false, swimming: false, crouch: 0, slide: 0 };
  const camera = new THREE.PerspectiveCamera(BASE_FOV, 16 / 9, 0.1, 7000);
  const cam = { yaw: Math.PI, pitch: shot.pitch, view: 0, fpView: true, ads: 0, shoulder: 1, lastMouse: 0 };
  const none = () => null;
  const rig = new CameraRig({
    camera, cam, player: P, avatar, baseFov: BASE_FOV, views: [{ fp: true }], bike: { speed: 0 },
    settings: { shake: true, shakeAmt: 50, fov: BASE_FOV, speedFx: 'full' }, knockcam: { active: false }, clubGear: { aiming: false, active: false, zoomed: false },
    vehicles: { cockpit() {}, view() {} }, interiors: { inside: false, open: new Map() },
    physics: { solidAt: () => false, terrainAt: () => 0, groundAt: (x, z) => (ledge && Math.abs(x) < 3 && z > -5 && z < 1 ? ledge : 0), contains: () => false },
    state: () => 'play', selfie: none, drone: none, focus: none, held: none, speedFov: () => 0, speed: () => 0, surge: () => 0, fpArms: () => false,
    flip: () => tr.flip, rolling: () => tr.kind === 'roll', tumble: () => T,
  });
  const floor = () => (ledge && Math.abs(P.pos.x) < 3 && P.pos.z > -5 && P.pos.z < 1 ? ledge : 0);
  const impact = () => {
    const a = GRAVITY * 1.2, vy = P.vel.y, d = P.pos.y - floor();
    return d <= 0 ? 0 : (vy + Math.sqrt(vy * vy + 2 * a * d)) / a;
  };
  const script = {
    backflip: { dur: 2.2, at: [0.15, 1.6], step(t, s) {
      if (s.k === 0 && t >= 0.2) { P.vel.y = 9; P.grounded = false; s.k = 1; }
      if (s.k === 1 && P.vel.y < 1) { P.vel.y = JUMP.double; T.kick(-1, 0); s.k = 2; }
      return { fwdIn: -1, tuck: s.k === 2 };
    } },
    tumble: { dur: 2.6, at: [0.15, 2.1], step(t, s) {
      if (s.k === 0) { P.vel.z = 9; s.k = 1; }
      if (s.k === 1 && !P.grounded && t > 0.35) { T.kick(0.2, 1); s.k = 2; }
      if (s.k === 2 && t > 0.75) { T.kick(-1, 0); s.k = 3; }
      return { fwdIn: 1, sideIn: 1, tuck: s.k >= 2 };
    } },
    jump: { dur: 1.4, at: [0.15, 1.2], step(t, s) {
      if (s.k === 0 && t >= 0.2) { P.vel.set(0, 9, 4); P.grounded = false; s.k = 1; }
      return { fwdIn: 1 };
    } },
    throw: { dur: 1.3, at: [0.25, 0.32, 0.36, 0.42, 0.48, 0.56, 0.76, 1.28], step(t, s) {
      avatar.holdBall(ball);
      if (s.k < 4 && t >= 0.3 + 0.2 * s.k) { avatar.throwBall(); s.k++; }
      return {};
    } },
    roll: { dur: 1.6, at: [0.15, 1.2], step(t, s) {
      if (s.k === 0 && t >= 0.2) { tr.kind = 'roll'; tr.goal = TURN; s.k = 1; }
      P.vel.z = tr.kind === 'roll' ? 6 : Math.max(0, P.vel.z - 12 * dt);
      return {};
    } },
  }[shot.run];
  const W = 320, H = 180, N = 8, strip = Object.assign(document.createElement('canvas'), { width: W * 4, height: H * 2, className: 'shot wide' });
  const g = strip.getContext('2d'), tile = Object.assign(document.createElement('canvas'), { width: W, height: H });
  const times = script.at.length === N ? script.at : Array.from({ length: N }, (_, i) => script.at[0] + ((script.at[1] - script.at[0]) * i) / (N - 1));
  const rates = [], whips = [], prev = new THREE.Quaternion(), rel = new THREE.Vector3(), last = new THREE.Vector3(), s = { k: 0 };
  let n = 0;
  stage.classList.add('model');
  stage.append(strip);
  for (let i = 0, t = 0; t < script.dur; i++, t = i * dt) {
    const o = script.step(t, s);
    if (!P.grounded) P.vel.y -= GRAVITY * dt;
    P.pos.addScaledVector(P.vel, dt);
    const was = P.grounded, fl = floor();
    if (P.pos.y <= fl && P.vel.y <= 0) {
      Object.assign(P, { grounded: true }).pos.y = fl;
      P.vel.y = 0;
      P.vel.z *= was ? 0.97 : 0.6;
    } else if (P.pos.y > fl + 0.01) P.grounded = false;
    if (tr.kind === 'roll') {
      tr.flip = Math.min(tr.goal, tr.flip + 10.5 * dt);
      if (tr.flip >= tr.goal) { tr.kind = null; tr.flip = 0; }
    }
    if (!P.grounded) T.air(dt, { vel: P.vel, tuck: o.tuck, fwdIn: o.fwdIn || 0, sideIn: o.sideIn || 0, impact: impact() });
    else {
      if (!was) T.land(Math.hypot(P.vel.x, P.vel.z));
      T.settle(dt);
    }
    const hs = Math.hypot(P.vel.x, P.vel.z), mode = !P.grounded ? 'air' : hs > 0.3 ? 'walk' : 'idle';
    avatar.root.position.copy(P.pos);
    avatar.root.rotation.y = P.heading;
    avatar.animate(dt, mode, hs, { flip: tr.flip, trick: tr.kind, tumble: T, vy: P.vel.y, vel: P.vel });
    avatar.root.updateMatrixWorld(true);
    rig.update(dt);
    if (shot.side) {
      avatar.hide(0);
      camera.position.set(-1.5, 1.55, 1.1);
      camera.lookAt(0, 1.3, 0.1);
    }
    camera.updateMatrixWorld(true);
    if (i) rates.push(THREE.MathUtils.radToDeg(prev.angleTo(camera.quaternion)) / dt);
    prev.copy(camera.quaternion);
    rel.subVectors(camera.position, P.pos);
    if (i) whips.push(rel.distanceTo(last) / dt);
    last.copy(rel);
    if (n < N && t + 1e-6 >= times[n]) {
      camera.aspect = W / H;
      camera.updateProjectionMatrix();
      await draw(tile, scene, camera, LIGHTS.day);
      g.drawImage(tile, (n % 4) * W, Math.floor(n / 4) * H);
      g.fillStyle = '#fff';
      g.font = '600 14px system-ui';
      g.fillText(t.toFixed(2) + ' s', (n % 4) * W + 8, Math.floor(n / 4) * H + 20);
      n++;
    }
  }
  const top = (a, k) => +[...a].sort((x, y) => x - y)[Math.min(a.length - 1, Math.floor(a.length * k))].toFixed(2);
  return { run: shot.run, maxDegS: Math.round(top(rates, 1)), p95DegS: Math.round(top(rates, 0.95)), eyeMaxMS: top(whips, 1), eyeP95MS: top(whips, 0.95) };
}

/**
 * Interiors (?interior=<place>[@<view>]): a place layout run the way Interiors.openEntry runs it, against a stand-in
 * entry for its building (its layout file and the kits, not the world; footprint, frame, door level and roof as the game prepares them, copied from campus data),
 * then drawn alone in local space (s right, t down the page) with flat lighting. Views: plan:<level>[,<cut>] cuts the building
 * just under the next level (or <cut> m over that floor) and looks straight down, with the room labels; iso:<level>[,<cut>] the same cut seen at an angle;
 * eye:<s>,<t>,<level>,<yaw degrees>[,<pitch degrees>[,<eye>]] stands a camera 1.6 m (or <eye> m) above that floor.
 * `node tools/place-dump.mjs <campus id> [name]` prints an entry from the isolated world. A door is [x, z] (2.2 × 2.6 m) or
 * { x, z, w, h, ... }; fallback: 'shell' opens a building with no layout as ?interiors=all does; fronts are its street
 * storefronts, seated as useStorefronts seats them. &seats marks every seat of the level (Room.seats: mint facing a table,
 * blue not); &sit=<i>[,<j>…] sits a player on those seats; &lift=<i>,<j>,<k> stands lift i's car (Room.lifts) at the j-th floor
 * it serves (a fraction: that far on the way to the next) with its doors k open (0 shut, 1 open).
 */
const PLACES = {
  ikb: {
    file: 'places/ikb', name: 'Irving K. Barber Learning Centre', id: 2116, H: 14.6, y: 87.04, roof: 100.65,
    frame: { x: -604.0866, z: -784.0276, a: 1.0571364, L: 137.3079, W: 59.312 },
    p: [-650.2, -825.7, -624.4, -780, -633.1, -775.1, -616.2, -745.2, -605.6, -751.1, -604.7, -749.4, -603.4, -750.1, -601.2, -746.2, -606.1, -743.5, -605, -741.5, -606, -740.9, -596.8, -724.4, -595.1, -725.3, -588.8, -714.1, -551.8, -734.7, -553.4, -737.5, -546.1, -741.6, -607.2, -849.9, -621.5, -842, -626.1, -850.3, -643, -840.9, -638.2, -832.4],
    doors: [[-588.8, -714.1], [-554.7, -733.1]],
    shops: [{ n: "Ike's Café", t: 'cafe', k: 'cafe', x: -595.4, z: -752.1 }],
    base: 83.14, clock: [-666.5, -757.4], outside: 'ikb',
  },
  chan: {
    file: 'places/chan', name: 'Chan Centre for the Performing Arts', id: 7955, H: 7.8, y: 84.369, roof: 88.583,
    frame: { x: -778.4344, z: -1028.2993, a: 5.7052834, L: 95.2982, W: 64.394 },
    p: [-801, -996.1, -805, -992.2, -806.1, -989.7, -806.4, -987.3, -806.1, -984.4, -804.8, -981.5, -802.9, -979.8, -800, -978.7, -796.7, -978.8, -793.4, -980.1, -790.8, -982.2, -789.2, -986.1, -788.6, -985.8, -783.9, -997.3, -780.7, -996.4, -778.3, -996.3, -769.6, -997.7, -760, -1003.4, -750.5, -1012, -746.5, -1020.9, -745.6, -1026.4, -746.2, -1032.5, -742.3, -1034.1, -731.3, -1020.6, -723, -1026.8, -734.2, -1047.7, -739.6, -1044.5, -760.8, -1063.8, -769.1, -1062.2, -769.6, -1063.8, -790.3, -1059, -790.2, -1057.4, -787.9, -1058.2, -787.1, -1056.7, -791, -1053.6, -792.2, -1047.2, -790, -1041.3, -790.4, -1036.6, -791.9, -1030.9, -794.6, -1024.4, -797.3, -1015.3, -797.9, -1007.1, -795.8, -999.9],
    doors: [[-806.4, -987.3], [-787.4, -988.7]],
  },
  nest: {
    file: 'places/nest', name: 'AMS Student Nest', id: 426, H: 21.9, y: 86.934, roof: 105.908,
    frame: { x: -391.9263, z: -676.0459, a: 1.0799102, L: 90.026, W: 48.181 },
    p: [-432.1, -700.1, -406.8, -652.9, -385.1, -664.8, -374.2, -644.3, -379.3, -641.4, -375.1, -634, -349.7, -647.6, -391.9, -727.1, -431, -706.2, -432.1, -703.6, -432.4, -702],
    ip: [-372.9, -635.2, -394.5, -623.4, -412, -656.7, -409.6, -657.9, -435.6, -706.7, -391.5, -730.1, -389.9, -727, -387.9, -728.1, -380.2, -713.2, -381.9, -712.2, -354.4, -660.3, -351.6, -661.8, -329.9, -623.4, -345.8, -614.8, -346.8, -616.6, -352.3, -613.6],
    /** The wings as landmarks/nest.js joins them, standing from lo (null: the ground) to hi above the door level: the
     *  south-west block, the north and east strips of the upper floors and the Great Hall's box. */
    blocks: [
      { p: [-412, -656.7, -394.5, -623.4, -375.1, -634, -379.3, -641.4, -374.2, -644.3, -385.1, -664.8, -406.8, -652.9, -409.6, -657.9], lo: null, hi: 14.69 },
      { p: [-350.7, -660.2, -351.6, -661.8, -354.4, -660.3, -381.9, -712.2, -380.2, -713.2, -387.9, -728.1, -389.9, -727, -391.5, -730.1, -435.6, -706.7, -432.1, -700.1, -432.4, -702, -432.1, -703.6, -431, -706.2, -391.9, -727.1, -355.1, -657.8], lo: 5.74, hi: 19.07 },
      { p: [-349.7, -647.6, -372.9, -635.2, -352.3, -613.6, -346.8, -616.6, -345.8, -614.8, -329.9, -623.4, -350.7, -660.2, -355.1, -657.8], lo: 4.69, hi: 15.69 },
    ],
    doors: [[-370.4, -686.7], [-370.6, -636.4], [-423.6, -684.3]],
    shops: [
      { n: 'The Pit', t: 'bar', k: 'pub', x: -411.9, z: -671.9 }, { n: 'Honour Roll', t: 'food', k: 'restaurant', x: -408.8, z: -711.3, c: 'sushi' },
      { n: 'Freshslice Pizza', t: 'food', k: 'fast_food', x: -397.6, z: -700.3, c: 'pizza' }, { n: 'Grand Noodle Emporium', t: 'food', k: 'restaurant', x: -397.2, z: -712, c: 'asian' },
      { n: 'El Cartel', t: 'food', k: 'restaurant', x: -396.8, z: -698.8, c: 'mexican' }, { n: 'Teadot', t: 'cafe', k: 'cafe', x: -396.1, z: -672.3, c: 'tea' },
      { n: 'Blue Chip Cafe', t: 'cafe', k: 'cafe', x: -391.7, z: -644.9, c: 'bagel' }, { n: 'Kyros Kitchen', t: 'food', k: 'restaurant', x: -391.3, z: -683.4, c: 'middle eastern' },
      { n: 'WirelessWave', t: 'shop', k: 'mobile_phone', x: -390.6, z: -721.1 }, { n: 'Campus Vision', t: 'service', k: 'optician', x: -386.3, z: -684.4 },
      { n: 'International News Market', t: 'grocery', k: 'supermarket', x: -382.3, z: -677.1 }, { n: 'Merit Travel', t: 'shop', k: 'travel_agency', x: -372.9, z: -681.9 },
      { n: 'RBC', t: 'bank', k: 'bank', x: -372.3, z: -671.6 }, { n: 'Seoul Hotdog UBC', t: 'food', k: 'restaurant', x: -359.7, z: -657.9, c: 'korean' },
      { n: 'Grocery Checkout', t: 'grocery', k: 'supermarket', x: -353.1, z: -649, lv: 0 },
    ],
  },
  bookstore: {
    file: 'places/bookstore', name: 'UBC Bookstore', id: 5465, H: 7.45, y: 86.129, roof: 93.179,
    frame: { x: -446.069, z: -499.9666, a: 5.7922717, L: 52.1351, W: 48.3327 },
    p: [-472.9, -513, -472, -511.4, -479.1, -507.6, -472.9, -495.9, -471.1, -496.9, -459.4, -475.4, -461.8, -474.1, -457.6, -466.4, -414.2, -489.6, -424.1, -508, -421.5, -509.3, -425.71, -517.08, -428.55, -515.57, -435.86, -529.24, -456.59, -518.16, -458.07, -520.94],
    ip: [-421.5, -509.3, -424.1, -508, -414.2, -489.6, -457.6, -466.4, -461.8, -474.1, -459.4, -475.4, -471.1, -496.9, -472.9, -495.9, -479.1, -507.6, -472, -511.4, -472.9, -513, -434.6, -533.5],
    /** The overhang over the arcade as landmarks/blvd.js splits the record (the mezzanine), from the soffit to the roof. */
    blocks: [{ p: [-425.71, -517.08, -434.6, -533.5, -458.07, -520.94, -456.59, -518.16, -435.86, -529.24, -428.55, -515.57], lo: 3.3, hi: 7.05 }],
    doors: [[-425.5, -517.5]],
    shops: [
      { n: 'Corner Store', t: 'grocery', k: 'convenience', x: -475.1, z: -512 }, { n: 'Starbucks', t: 'cafe', k: 'cafe', x: -456.4, z: -521.6, c: 'coffee shop' },
      { n: 'UBC Bookstore', t: 'books', k: 'books', x: -448.7, z: -502.2 },
    ],
  },
  /** Underground (data.under): its entry comes from the plan's record, as interiors.js prepares it. */
  life: {
    file: 'places/life-building', name: 'Life Building', id: 6722, H: 11.75, y: 86.84, roof: 95.838,
    frame: { x: -404.5913, z: -767.0895, a: 5.7881015, L: 92.6065, W: 71.5765 },
    p: [-346.9, -757.7, -380.7, -820.3, -427.3, -795.5, -441.7, -786.1, -461.7, -775.4, -428.6, -714.2, -394.5, -732, -388.9, -735.3, -387.4, -735.7],
    doors: [[-448.6, -782.4], [-387.8, -735.6]],
    shops: [{ n: 'Sprouts', t: 'cafe', k: 'cafe', x: -441.2, z: -791.1, c: 'american' }, { n: 'UBC Bike Kitchen', t: 'shop', k: 'bicycle', x: -429.4, z: -733.1 }, { n: 'Starbucks', t: 'cafe', k: 'cafe', x: -394.4, z: -748.7, c: 'coffee shop' }, { n: 'Booster Juice', t: 'food', k: 'fast_food', x: -381.7, z: -755.2, c: 'juice' }, { n: 'Subway', t: 'food', k: 'fast_food', x: -370.3, z: -763.2, c: 'sandwich' }],
  },
  buchanan: {
    file: 'places/buchanan', name: 'Buchanan Building Block A', id: 4888, H: 11.2, y: 88.017, roof: 95.6524,
    frame: { x: -758.1257, z: -876.7122, a: 1.0761324, L: 56.6792, W: 31.4056 },
    p: [-766.9, -861.6, -758.5, -865.9, -749.5, -849.2, -737.2, -855.8, -746.4, -872.7, -739.9, -876, -757.7, -909, -785.4, -894.2],
    doors: [[-755.7, -860.3], [-741.9, -864.5]],
  },
  allard: {
    file: 'places/allard', name: 'Allard School of Law', id: 2514, H: 14.6, y: 82.341, roof: 95.996,
    frame: { x: -642.4809, z: -1058.3026, a: 1.0681002, L: 67.7088, W: 60.871 },
    p: [-653, -1014.3, -599.5, -1043.3, -628.2, -1095.5, -650.2, -1082.6, -654.5, -1090.1, -663.1, -1085.6, -654.9, -1071.8, -652.3, -1072.8, -645.2, -1061.7, -654.4, -1056.7, -663.3, -1072.9, -669, -1069.8, -671.3, -1074.1, -682.6, -1068.1],
    doors: [[-637.8, -1022.6]],
  },
  beaty: {
    file: 'places/beaty', name: 'Beaty Biodiversity Museum', id: 5086, H: 7.8, y: 92.067, roof: 99.745,
    frame: { x: -466.85, z: -300.05, a: 1.0776214, L: 53.0749, W: 14.0469 },
    p: [-448.1, -280, -473.2, -326.7, -485.6, -320.1, -460.5, -273.4],
    doors: [[-475.0, -325.7], [-454.6, -275.6]], base: 91.945, outside: 'beaty',
  },
  rosegarden: { file: 'places/rosegarden', plan: 'places/rosegarden/plan', doors: [] },
  sauder: {
    // node tools/place-dump.mjs 9162 'Henry Angus Building'
    file: 'places/sauder', name: 'Henry Angus Building', id: 9162, H: 14.6, y: 89.573, roof: 101.254,
    frame: { x: -686.4263, z: -506.3088, a: 1.1440621, L: 91.0264, W: 53.4448 },
    p: [-674.4, -492, -671.5, -486.6, -700, -471.6, -692.5, -457.7, -664.1, -472.8, -660.5, -468.1, -643.7, -476.9, -677.9, -540.1, -675.8, -547.5, -681.6, -558.5, -720.6, -537.9, -714.7, -527, -711, -528.9, -707.1, -521.5, -699.4, -525.6, -697.7, -522.3, -692.2, -525.2, -690.1, -521.4, -708.9, -511.4, -693.2, -482.1],
    doors: [{ x: -658.4, z: -504.1, h: 2.5, leaves: 2, acc: true }, { x: -665, z: -472.3, w: 1.2, h: 2.3, leaves: 1, acc: true }],
    base: 86.65,
  },
  iona: {
    // node tools/place-dump.mjs 1344 'Vancouver School of Economics' (no layout: opened with the shell fallback)
    file: 'types/shell', name: 'Vancouver School of Economics', id: 1344, H: 16, y: 87.248, roof: 100.662, fallback: 'shell',
    frame: { x: -420.6616, z: -1157.5158, a: 5.761351, L: 92.4902, W: 25.8576 },
    p: [-416.2, -1174.3, -438.8, -1162, -437.1, -1158.8, -465.5, -1143.6, -458.3, -1130.2, -450, -1134.5, -446.9, -1128.3, -439.1, -1132, -442.8, -1138.9, -424.1, -1149, -423.1, -1147, -412.3, -1153, -413, -1154.4, -409, -1156.2, -406.6, -1151.1, -399.1, -1155, -396.3, -1156.8, -398.7, -1161.6, -402.4, -1159.2, -403.9, -1161.9, -377.6, -1175.4, -384.9, -1187.3, -414.5, -1171.3],
    doors: [{ x: -417.5, z: -1150.1, w: 1.2, h: 2.3, leaves: 1, acc: true }, { x: -427, z: -1168.4, w: 1.2, h: 2.3, leaves: 1, acc: false }],
    base: 84.66,
  },
  macmillan: {
    // node tools/place-dump.mjs 6251 'HR MacMillan Building'
    file: 'types/shops', name: 'HR MacMillan Building', id: 6251, H: 17, y: 90.949, roof: 106.623,
    frame: { x: -451.5476, z: -59.8233, a: 7.3704163, L: 82.1563, W: 82.1237 },
    p: [-408.3, -46.9, -405.1, -48.6, -408.4, -54.7, -422.5, -47.3, -424.2, -50.6, -449, -37.5, -450.1, -39.5, -453.8, -37.6, -471.5, -70.7, -469.3, -71.8, -470.7, -74.4, -439.4, -90.9, -425.1, -64.2, -411.3, -71.5, -433.3, -112.6, -442.1, -108, -443.4, -110.5, -498.7, -81.4, -472.2, -31.9, -480.9, -27.4, -474.2, -14.9, -459.1, -22.9, -453.5, -12.4, -403.8, -38.5],
    doors: [{ x: -486.2, z: -58, w: 1.2, h: 2.3, leaves: 1, acc: true }],
    fronts: [{ shop: { n: 'Agora', t: 'cafe', k: 'cafe', x: -476.5, z: -50.1, c: 'coffee shop' }, bays: 3, door: 0, x: -480.7309, z: -47.835, ux: 0.472, uz: 0.8816, nx: -0.8816, nz: 0.472, w: 3.6, g: 90.56 }],
    base: 89.62,
  },
};

/**
 * What stands round a place for its ext:<s>,<t>,<y>,<yaw>[,<pitch>] views (camera at (s, t) y metres over the door
 * level): the landmark that dresses its shell, on flat ground, in world coordinates with heights over the door level.
 * The generic shell (buildings/buildings.js) needs the world, so the interior's own glass and walls stand in for it.
 */
const OUTSIDE = {
  /** IKB's heritage core (landmarks/ikb.js): its stonework and granite steps, and its granite blocks (generic shells in
   *  the game) as plain prisms, down to flat ground rise m under the door level. */
  async ikb(P, room, rise = 2.8) {
    const [{ addIkb, prepareIkb }, { Merge }] = await Promise.all([import('../src/landmarks/ikb.js'), import('../src/landmarks/shapes.js')]);
    const group = new THREE.Group(), merges = new Map(), base = P.base - P.y, blocks = [];
    const M = (color, o = {}) => doorCut(new THREE.MeshStandardMaterial({ color, roughness: 0.85, ...o }), room);
    const data = { buildings: [{ id: P.id, n: P.name, p: P.p.slice(), H: P.H, y: base }] };
    // No terrain in a capture: the plan's floor comes out of flat ground at 0, so put its door level back at 0.
    const plan = prepareIkb(data, (p, H, k) => blocks.push({ p, H, m: k.m ?? 0 }), P.clock), dy0 = plan.dy;
    Object.assign(plan, { dy: -base, ground: -rise });
    const mats = { darkGlass: M('#2c3843', { roughness: 0.25, metalness: 0.3 }), metal: M('#b4bcc0', { roughness: 0.4, metalness: 0.55 }) };
    const frameM = (o) => new THREE.Matrix4().makeRotationY(-o.a).setPosition(o.x, o.y, o.z);
    addIkb(plan, { M, mats, merge: (mat) => merges.get(mat) || merges.set(mat, new Merge()).get(mat), box: (w, h, d) => new THREE.BoxGeometry(w, h, d), frameM });
    for (const [mat, m] of merges) group.add(new THREE.Mesh(m.geometry(), mat));
    const granite = M('#cfd0cd');
    for (const b of blocks) {
      const lo = b.m ? b.m - dy0 : -rise - 0.5, hi = b.H - dy0;
      const shape = new THREE.Shape(b.p.flatMap((v, i) => (i % 2 ? [] : [new THREE.Vector2(v, -b.p[i + 1])])));
      group.add(new THREE.Mesh(new THREE.ExtrudeGeometry(shape, { depth: hi - lo, bevelEnabled: false }).rotateX(-Math.PI / 2).translate(0, lo, 0), granite));
    }
    return group;
  },
  async beaty(P) {
    const [{ addBeaty, prepareBeaty }, { Merge }] = await Promise.all([import('../src/landmarks/beaty.js'), import('../src/landmarks/shapes.js')]);
    const group = new THREE.Group(), merges = new Map(), base = P.base - P.y;
    const M = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.85, ...o });
    addBeaty(prepareBeaty({ buildings: [{ id: P.id, n: P.name, p: P.p.slice(), H: P.H, y: base }] }), { group, M, paint: (m) => m, merge: (mat) => merges.get(mat) || merges.set(mat, new Merge()).get(mat) });
    for (const [mat, m] of merges) group.add(new THREE.Mesh(m.geometry(), mat));
    const lot = new THREE.Shape([[-120, -120], [120, -120], [120, 120], [-120, 120]].map(([x, z]) => new THREE.Vector2(P.frame.x + x, -P.frame.z - z)));
    lot.holes.push(new THREE.Path(P.p.flatMap((v, i) => (i % 2 ? [] : [new THREE.Vector2(v, -P.p[i + 1])]))));
    const ground = new THREE.Mesh(new THREE.ShapeGeometry(lot).rotateX(-Math.PI / 2), M('#8d9a72', { roughness: 1, side: THREE.DoubleSide }));
    ground.position.y = base - 0.02;
    group.add(ground);
    return group;
  },
};

/**
 * &mark=<spot key> (activities/quests/spots.js, AGA-531) on hubfront= and interior=: an avatar-sized placeholder for the
 * NPC that stands there, a 1.8 m capsule as wide as the mascot's suit with a beak toward its face, on a disc of its clear
 * radius and a ring at its talk radius r; at (x, y, z) in the scene's frame, facing (dx, dz) there.
 */
function spotMarker(spot, x, y, z, dx, dz) {
  const g = new THREE.Group(), gold = new THREE.MeshLambertMaterial({ color: '#f2b632' }), navy = new THREE.MeshLambertMaterial({ color: '#0c2340' });
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.42, 0.96, 4, 16), gold);
  body.position.y = 0.9;
  const beak = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.42, 12).rotateX(Math.PI / 2), navy);
  beak.position.set(0, 1.45, 0.5);
  const flat = (geo, mat) => { const m = new THREE.Mesh(geo.rotateX(-Math.PI / 2), mat); m.position.y = 0.03; return m; };
  g.add(body, beak, flat(new THREE.CircleGeometry(spot.clear, 40), new THREE.MeshBasicMaterial({ color: '#f2b632', transparent: true, opacity: 0.35, depthWrite: false })));
  g.add(flat(new THREE.RingGeometry(spot.r - 0.06, spot.r + 0.06, 64), new THREE.MeshBasicMaterial({ color: '#0c2340', transparent: true, opacity: 0.55, depthWrite: false })));
  g.position.set(x, y, z);
  g.rotation.y = Math.atan2(dx, dz);
  return g;
}

/**
 * Hub door stand-ins (?hubfront=<key>@<door>[&view=night]): activities/hubs/hubfront.js, the outside of a hub's door
 * while the hub opens as a realm, on a plain wall standing in for the building's shell, seen from &dist m out (7) at
 * &eye m (1.7), &side m along the wall. &shell=1 (the Nest) stands the landmark's real facade (landmarks/nest.js) round
 * the stand-ins on flat ground at the door level instead, holed at the doors as the game holes it while the hub is
 * shut, with the glass's faux interior on; &hubs=0 shows the landmark as it stands with hubs off (no stand-ins); &mark=<spot>
 * stands a quest spot's placeholder (spotMarker) on the ground there (&empty=1: not).
 * &rise=<m> lowers the ground that many metres under the door level and stands the stand-ins' steps down to it
 * (hubfront.js frontSteps): 0.33, 1.26 and 0.39 at the Nest's doors 0, 1 and 2 on the real terrain.
 * &friend=1 shoots the whole screen with a friend inside the hub as the world shows them (ui/friendmarks.js, its tag at
 * the place FriendMarks.list gives, on the ground at the first door from NEST_GROUND); &ping=1 the same with a party
 * ping from inside (ui/marks/marks.js).
 */
async function hubFront(spec) {
  const [key, door = '0'] = spec.split('@');
  const [{ HUBS }, front] = await Promise.all([import('../src/interiors/hubdata.js'), import('../src/activities/hubs/hubfront.js')]);
  const { frontMaterials, frontTint, hubFronts, frontSteps } = front;
  const hub = HUBS[key], d = hub?.doors[+door];
  if (!d) throw new Error('hubfront: <' + Object.keys(HUBS).join('|') + '>@<door index>');
  const marks = q.get('friend') === '1' || q.get('ping') === '1';
  const night = q.get('view') === 'night', w = marks ? innerWidth : Math.round((SIZE * 16) / 9), h = marks ? innerHeight : SIZE, shell = q.get('shell') === '1', on = q.get('hubs') !== '0';
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(night ? '#0e1726' : '#c9dbe8');
  const sun = new THREE.DirectionalLight(night ? '#9fb3d9' : '#fff4e0', night ? 0.35 : 2.2);
  sun.position.set(d.x + d.nx * 30 - d.nz * 20, hub.y + 40, d.z + d.nz * 30 + d.nx * 20);
  sun.target.position.set(d.x, hub.y, d.z);
  scene.add(sun, sun.target, new THREE.HemisphereLight(night ? '#2a3550' : '#dfe9f2', night ? '#14161a' : '#8a8478', night ? 0.5 : 1.4));
  const ry = Math.atan2(d.nx, d.nz);
  if (shell) scene.add(await nestShell(hub, night, on ? (front.frontCuts?.() ?? []).map(({ c }) => c) : [], on));
  else {
    const wall = new THREE.Mesh(new THREE.BoxGeometry(40, 9, 1), new THREE.MeshStandardMaterial({ color: '#c8c6c0', roughness: 0.9 }));
    wall.position.set(d.x - d.nx * 0.5, hub.y + 4.5, d.z - d.nz * 0.5);
    wall.rotation.y = ry;
    scene.add(wall);
  }
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(400, 400).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#9a978f', roughness: 1 }));
  const rise = Number(q.get('rise')) || 0;
  ground.position.set(d.x, hub.y - rise - 0.01, d.z);
  const mats = frontMaterials();
  frontTint(mats, night ? 1 : 0);
  scene.add(ground);
  if (on) scene.add(hubFronts(mats, rise ? frontSteps(() => hub.y - rise) : []));
  if (q.has('mark')) {
    const { SPOTS } = await import('../src/activities/quests/spots.js'), sp = SPOTS[q.get('mark')];
    if (!sp || sp.realm) throw new Error('hubfront: &mark=<an outside spot of activities/quests/spots.js>');
    if (q.get('empty') !== '1') scene.add(spotMarker(sp, sp.x, hub.y, sp.z, Math.sin(sp.face), Math.cos(sp.face)));
  }
  const out = Object.assign(document.createElement('canvas'), { width: w, height: h, className: 'shot' });
  Object.assign(out.style, { width: w + 'px', height: h + 'px' });
  const renderer = new THREE.WebGLRenderer({ canvas: out, antialias: true, preserveDrawingBuffer: true });
  const cam = new THREE.PerspectiveCamera(55, w / h, 0.05, 600), side = Number(q.get('side')) || 0, dist = Number(q.get('dist')) || 7, eye = Number(q.get('eye')) || 1.7;
  cam.position.set(d.x + d.nx * dist - d.nz * side, hub.y + eye, d.z + d.nz * dist + d.nx * side);
  cam.lookAt(d.x, hub.y + (Number(q.get('look')) || 1.5), d.z);
  renderer.setSize(w, h, false);
  renderer.render(scene, cam);
  stage.classList.add('model');
  stage.append(out);
  const tag = marks ? await hubMarks(key, d, cam) : null;
  return { draws: renderer.info.render.calls, triangles: renderer.info.render.triangles, programs: renderer.info.programs.length, ...tag };
}

/** The ground (heightAt, data/terrain.bin) at the Nest's first door, which a friend's tag stood on before hubPin. */
const NEST_GROUND = 86.467;

/** A friend inside hub `key` (&friend=1) and their party ping from inside (&ping=1), drawn by the real FriendMarks and
 *  Marks over the screen-sized shot from cam; returns where each label's foot sits over the door's floor (m). */
async function hubMarks(key, d, cam) {
  const [{ FriendMarks }, { Marks }, { HUBS }] = await Promise.all([import('../src/ui/friendmarks.js'), import('../src/ui/marks/marks.js'), import('../src/interiors/hubdata.js')]);
  const labels = Object.assign(document.createElement('div'), { id: 'labels' }), hud = Object.assign(document.createElement('div'), { id: 'hud' });
  document.body.append(labels, hud);
  cam.updateMatrixWorld();
  const player = { pos: cam.position }, out = {};
  if (q.get('friend') === '1') {
    const social = { online: new Map([['F1', { room: 'r', hub: key, x: d.x, z: d.z, name: 'Robin' }]]), friends: new Map([['F1', { name: 'Robin', look: { topColor: '#e07a5f' } }]]) };
    const fm = new FriendMarks({ social, net: { status: 'on', room: 'r', peers: new Map() }, player, camera: cam, ground: () => NEST_GROUND, layer: labels, hud, state: () => 'play' });
    fm.update(true);
    const f = fm.list()[0];
    out.friend = +(f.y + (f.lift ?? 2.2) - HUBS[key].y).toFixed(2);
  }
  if (q.get('ping') === '1') {
    const on = new Map(), party = { me: 'me', id: 'p1', name: () => 'Robin', listen: (k, fn) => on.set(k, fn) };
    const m = new Marks({ scene: new THREE.Scene(), camera: cam, player, ground: () => NEST_GROUND, party, zone: () => null, sound: {}, labels, hud, load: [] });
    on.get('ping')('F1', [d.x, HUBS[key].y, d.z], 0, key);
    m.updatePings();
    const p = [...m.pings.values()][0];
    out.ping = +(p.y + 0.4 - HUBS[key].y).toFixed(2);
  }
  return out;
}

/**
 * The Nest's exterior (landmarks/nest.js) on flat ground at the door level, in world coordinates: no world data, so its
 * parts come from PLACES.nest (the main block, and the south-west block, the upper floors' strips and the Great Hall's
 * box from its wings), and the main block's generic glass shell (buildings/buildings.js, needs the world) stands in as a
 * plain dark prism. Every material is holed at cuts (hubfront.js frontCuts, as Interiors.cut holes the shell).
 */
async function nestShell(hub, night, cuts, on) {
  const [{ addNest }, { Merge, T }, { paintMaterial }] = await Promise.all([import('../src/landmarks/nest.js'), import('../src/landmarks/shapes.js'), import('../src/render/paint.js')]);
  const faux = await import('../src/render/fauxroom.js').catch(() => null);
  if (faux) faux.FAUX.uFaux.value = on ? 1 : 0;
  const P = PLACES.nest, [sw, upper, hall] = P.blocks, y = hub.y, base = y + hub.top - 22;
  // Heights in world y over the door level; terrain reads 0 here, so what the landmark stands on the ground (columns,
  // the curtain walls' foot) reaches down under the flat ground's plane.
  const N = {
    main: { p: P.p.slice(), y: base, H: 21.9 },
    upper: { p: upper.p.slice(), y, m: upper.lo, H: upper.hi },
    hall: { p: hall.p.slice(), y, m: hall.lo, H: hall.hi },
    garden: { p: sw.p.slice(), y, H: 14.7 },
    y: base, top: y + hub.top, gy: y + 14.7,
  };
  const group = new THREE.Group(), merges = new Map();
  const M = (color, o = {}) => paintMaterial(new THREE.MeshStandardMaterial({ color, roughness: 0.85, ...o }));
  const mats = {
    glulam: M('#b98a55', { roughness: 0.8 }), concrete: M('#dcd8cf', { roughness: 0.9 }), metal: M('#b4bcc0', { roughness: 0.4, metalness: 0.55 }),
    darkMetal: M('#4b5257', { roughness: 0.5, metalness: 0.4 }), wood: M('#6d4d33'), hedge: M('#466f37', { roughness: 0.95, flatShading: true }),
    soil: M('#5b4636', { roughness: 1 }), glass: M('#7fb4b8', { roughness: 0.15, metalness: 0.1, transparent: true, opacity: 0.82 }),
  };
  const nest = addNest(N, { M, mats, merge: (mat) => merges.get(mat) || merges.set(mat, new Merge()).get(mat), box: (x, y, z) => new THREE.BoxGeometry(x, y, z), T, group });
  nest.setGlow(night ? 1 : 0);
  if (on) (await import('../src/activities/hubs/hubfront.js')).swapGlass?.(nest.glass, true, null);
  for (const [mat, m] of merges) group.add(new THREE.Mesh(m.geometry(), mat));
  const shape = new THREE.Shape(P.p.flatMap((v, i) => (i % 2 ? [] : [new THREE.Vector2(v, -P.p[i + 1])])));
  group.add(new THREE.Mesh(new THREE.ExtrudeGeometry(shape, { depth: 21.9, bevelEnabled: false }).rotateX(-Math.PI / 2).translate(0, base, 0), M('#3a4650', { roughness: 0.4 })));
  if (cuts.length) group.traverse((o) => { if (o.isMesh) for (const m of [].concat(o.material)) worldCut(m, cuts); });
  return group;
}

/** Holes a material at cuts ({ x, y, z, ux, uz, hs, hy, ht } in world space) the way interiors.js cutMaterial does. */
function worldCut(m, cuts) {
  if (m.userData.cut) return m;
  m.userData.cut = true;
  const A = cuts.map((c) => new THREE.Vector4(c.x, c.y, c.z, c.ux)), B = cuts.map((c) => new THREE.Vector4(c.hs, c.hy, c.ht, c.uz)), n = cuts.length;
  const prev = m.onBeforeCompile, key = m.customProgramCacheKey();
  m.onBeforeCompile = (sh, r) => {
    prev.call(m, sh, r);
    Object.assign(sh.uniforms, { uCutA: { value: A }, uCutB: { value: B } });
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vCutP;').replace('#include <project_vertex>', '#include <project_vertex>\nvCutP = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vCutP;\nuniform vec4 uCutA[ ' + n + ' ];\nuniform vec4 uCutB[ ' + n + ' ];')
      .replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\nfor ( int i = 0; i < ' + n + '; i++ ) {\n  vec3 d = vCutP - uCutA[ i ].xyz;\n  vec2 q = vec2( d.x * uCutA[ i ].w + d.z * uCutB[ i ].w, d.z * uCutA[ i ].w - d.x * uCutB[ i ].w );\n  if ( abs( q.x ) < uCutB[ i ].x && abs( d.y ) < uCutB[ i ].y && abs( q.y ) < uCutB[ i ].z ) discard;\n}');
  };
  m.customProgramCacheKey = () => key + '-wcut' + n;
  return m;
}

/**
 * &venues=1 on an interior target: the venues (activities/venues) bound to the layout's spots as an open interior binds
 * them, their cast stood on its marks and run for ten seconds (a counter's first customers walk in).
 */
async function standVenues(room, scene, camera) {
  const [{ VENUES }, { venues }, { ClubUI }] = await Promise.all([import('../src/activities/venues/venuedata.js'), import('../src/activities/venues/venues.js'), import('../src/activities/kit/clubkit.js')]);
  if (!document.getElementById('hud')) document.body.insertAdjacentHTML('beforeend', '<div id="hud" hidden></div>');
  const it = { frame: { x: 0, z: 0, a: 0 } }, opened = [];
  const ctx = { scene, camera, interiors: { find: () => it, on: (k, fn) => k === 'open' && opened.push(fn), inside: it }, player: { pos: new THREE.Vector3(1e4, 0, 1e4) }, state: () => 'play', toast() {}, hour: () => 10 };
  const list = venues(ctx, new ClubUI()).filter((v) => room.spots.some((sp) => sp.tag?.venue === v.V.id));
  const spots = room.spots.map((sp) => ({ ...sp, x: sp.s, z: sp.t, y: sp.y - room.y, heading: sp.heading + room.o.a }));
  for (const fn of opened) fn(it, { spots });
  for (let k = 0; k < 40; k++) for (const v of list) v.update(0.25);
  if (!list.length) throw new Error('no venue spots in this layout (' + VENUES.map((v) => v.id).join(', ') + ')');
}

/**
 * Stands the shop staff (interiors/shopstaff.js) on the layout's tagged counters as a hub realm opens them, with talk on:
 * the player stands at the camera ('&staff=1') or that many metres less one in front of it ('&staff=<m>', a third-person view), the staff in reach is talked to, and the prompt line, name tags and speech bubble are
 * drawn over the shot ('&staff=1'). stats: the staffed counters and the prompt and line of the one in reach.
 */
async function standStaff(room, scene, camera) {
  const [{ ShopStaff }, { stackPrompt }] = await Promise.all([import('../src/interiors/shopstaff.js'), import('../src/core/interact.js')]);
  if (!document.getElementById('hud')) document.body.insertAdjacentHTML('beforeend', '<div id="hud"></div>');
  const ahead = Math.max(0, Number(q.get('staff')) - 1 || 0), dir = camera.getWorldDirection(new THREE.Vector3()).setY(0).normalize();
  const opened = [], player = { pos: new THREE.Vector3(camera.position.x, camera.position.y - 1.6, camera.position.z).addScaledVector(dir, ahead) };
  const staff = new ShopStaff({ scene, camera, player, talk: () => true, state: () => 'play' }, { riders: [], on: (k, fn) => k === 'open' && opened.push(fn) });
  const spots = room.spots.map((sp) => ({ ...sp, x: sp.s, z: sp.t, y: sp.y - room.y, heading: sp.heading + room.o.a }));
  for (const fn of opened) fn(null, { spots });
  for (let k = 0; k < 4; k++) staff.update(0.25);
  const t = staff.target('<kbd>E</kbd>'), counters = spots.filter((sp) => sp.kind === 'counter' && sp.tag).map((sp) => [sp.tag.name || '', +sp.s.toFixed(1), +sp.t.toFixed(1), sp.level]);
  if (t) t.act();
  const stats = { staffed: counters.length, counters, prompt: t?.prompt ?? null, said: t?.key.bubble ?? null };
  return {
    stats,
    cast: staff.cast,
    say() {
      staff.cast.hud(true);
      if (t) document.getElementById('hud').insertAdjacentHTML('beforeend', '<div id="prompt" class="ui-prompt bare">' + stackPrompt(t.prompt) + '</div>');
    },
  };
}

/**
 * The hub's students (npc/hubfolk.js) as a hub realm opens them at game hour &folk=<h> (day 0): seated on free seats and
 * in line at counters, the seats in &sit=<i,…> held by players (&take=1: then a player takes the first student's seat,
 * who stands up beside it). The player stands at the camera; the student in reach,
 * if any, is talked to. stats: how many sit and stand, the pool's size and the GPU buffer bytes its bodies hold.
 */
async function standFolk(room, scene, camera) {
  const { HubFolk } = await import('../src/npc/hubfolk.js');
  if (!document.getElementById('hud')) document.body.insertAdjacentHTML('beforeend', '<div id="hud"></div>');
  const opened = [], hour = Number(q.get('folk')) || 12, held = new Set((q.get('sit') || '').split(',').filter(Boolean).map(Number));
  const player = { pos: new THREE.Vector3(camera.position.x, camera.position.y - 1.6, camera.position.z) };
  const st = {
    seats: room.seats.map((s) => {
      const [x, z] = room.local(s.x, s.z);
      return { x, z, y: s.y - room.y, ground: s.ground - room.y, h: s.h + room.o.a, level: s.level, table: s.table == null ? null : s.table - room.y };
    }),
    spots: room.spots.map((sp) => ({ ...sp, x: sp.s, z: sp.t, y: sp.y - room.y, heading: sp.heading + room.o.a })),
  };
  const interiors = { riders: [], hub: st, on: (k, fn) => k === 'open' && opened.push(fn) };
  const folk = new HubFolk({ scene, camera, player, held: (i) => held.has(i), state: () => 'play', game: () => ({ hour, day: 0 }) }, interiors);
  for (const fn of opened) fn(null, st);
  for (let k = 0; k < 4; k++) folk.update(0.25);
  const taken = q.has('take') ? folk.out.find((p) => p.at >= 0) : null;
  if (taken) {
    held.add(taken.at);
    for (let k = 0; k < 4; k++) folk.update(0.25);
  }
  const t = folk.target('<kbd>E</kbd>');
  if (t) t.act();
  const people = folk.cast.bodies.people, bytes = Object.values(people.geometry.attributes).reduce((a, b) => a + b.array.byteLength, 0) + (people.geometry.index?.array.byteLength || 0) + people.instanceMatrix.array.byteLength + people.instanceColor.array.byteLength + folk.size * 16 * 4 * 4;
  const out = folk.out.filter((p) => p.shown);
  return {
    stats: { pool: folk.size, seated: out.filter((p) => p.act !== 'stand').length, lined: out.filter((p) => p.act === 'stand').length, onHeld: out.filter((p) => p.at >= 0 && held.has(p.at)).length, ...(q.has('where') && { where: out.map((p) => [+p.x.toFixed(1), +p.z.toFixed(1), +p.y.toFixed(1), p.act]) }), ...(taken && { stoodUp: taken.act === 'stand' && taken.at === -1 }), folkKB: Math.round(bytes / 1024), prompt: t?.prompt ?? null },
    cast: folk.cast,
    say() {
      folk.cast.hud(true);
      if (t) document.getElementById('hud').insertAdjacentHTML('beforeend', '<div id="prompt" class="ui-prompt bare">' + t.prompt + '</div>');
    },
  };
}

/**
 * '&lit=<game hour>[,<weather>]' on an interior: the room lit as a hub realm lights it (activities/hubs/hubs.js), in
 * the game's own interior materials under the real sky's sun and hemisphere (render/sky.js, the Grounded look) with
 * the interior casting shadows on the tiers that have them (&quality=), its ceiling lights' emitters in the real light
 * pool (render/lightpool.js) and the indoor ambient set for the hour. '&me=<m>' stands a player's avatar with the
 * light kit (render/avatarlight.js) m metres in front of the camera, facing it, '&me=<m>,<side>' that far to its right.
 * '&shirt=<colour>' dresses the player's top and every cast member's shirt in it (and the cast in the player's skin), so the sampled chests compare light alone (a red such as %23c8102e: the sample keeps the pixels in a red hue). '&bare' leaves the prompt, tags and bubbles off. stats: the sun, sky and exposure, the indoor ambient, and the
 * mean colour of each person's chest on screen (`npc`: the cast member nearest the view's middle, `me`: the player),
 * of the nearest wall or floor at the view's middle (`room`), with `npcOverMe`, the two chests' luminance ratio.
 */
async function litInterior({ room, group, scene, cam, renderer, people }) {
  const [{ Sky }, { PAINT }, { LOOKS, LOOK }, { LightPool }, { QUALITY }, { KIT, kitMaterial, updateKit, kitIndoors }, { bodyAxis }, { setIndoor }] = await Promise.all([
    import('../src/render/sky.js'), import('../src/render/paint.js'), import('../src/render/looks.js'), import('../src/render/lightpool.js'), import('../src/core/quality.js'),
    import('../src/render/avatarlight.js'), import('../src/core/interact.js'), import('../src/render/indoorlight.js'),
  ]);
  const [hour, weather = 'clear'] = q.get('lit').split(','), L = LOOKS.grounded;
  LOOK.name = 'grounded';
  LOOK.sky = L.sky;
  PAINT.uBrush.value = L.paint.brush;
  PAINT.uBand.value.set(...L.paint.band);
  PAINT.uRim.value = L.paint.rim;
  PAINT.uShadeTint.value.setRGB(...L.paint.shade);
  PAINT.uTexOn.value = 0;
  PAINT.uSurf.value = L.paint.surf;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.shadowMap.enabled = !!QUALITY.shadows;
  if (QUALITY.shadows) for (const m of group.children) if (m.isMesh && !m.isInstancedMesh && m.receiveShadow) m.castShadow = true;
  const sky = new Sky(scene), pool = new LightPool(scene), focus = cam.position.clone();
  let me = null;
  if (q.has('me')) {
    const [{ Avatar }, { DEFAULT_LOOK }] = await Promise.all([import('../src/player/avatar.js'), import('../src/player/look.js')]);
    const [ahead = 2, side = 0] = q.get('me').split(',').map(Number), dir = cam.getWorldDirection(new THREE.Vector3()).setY(0).normalize();
    me = new Avatar({ ...DEFAULT_LOOK, name: 'Me', topColor: q.get('shirt') || DEFAULT_LOOK.topColor });
    kitMaterial(me.material);
    kitIndoors?.(me.material, true);
    me.tag.visible = false;
    for (let k = 0; k < 72; k++) me.animate(1 / 60, 'idle', 0);
    me.root.position.set(cam.position.x + dir.x * ahead - dir.z * side, cam.position.y - 1.6, cam.position.z + dir.z * ahead + dir.x * side);
    me.root.rotation.y = Math.atan2(-dir.x, -dir.z);
    scene.add(me.root);
  }
  if (q.has('shirt')) {
    // Everyone in the player's colours, so a chest's colour on screen compares light alone.
    const { DEFAULT_LOOK } = await import('../src/player/look.js');
    for (const cast of people.filter(Boolean)) {
      for (const n of cast.list) if (n.look) Object.assign(n.look, { shirt: new THREE.Color(q.get('shirt')), skin: new THREE.Color(DEFAULT_LOOK.skin) });
      cast.update(0, true);
    }
  }
  const opts = { hour: Number(hour), day: 200, weather: { [weather]: 1 }, shadows: !!QUALITY.shadows, storm: false };
  let at = sky.update(1 / 60, cam, focus, renderer, opts);
  at = sky.update(0, cam, focus, renderer, opts);
  PAINT.uSkyTint.value.copy(sky.uniforms.horizon.value);
  PAINT.uCloud.value = at.cover;
  updateKit(at.day);
  setIndoor(at.glow);
  for (let k = 0; k < 12; k++) pool.update(0.25, at.glow, focus, cam);
  const gl = renderer.getContext(), v = new THREE.Vector3(), v2 = new THREE.Vector3(), key = q.has('shirt') ? new THREE.Color(q.get('shirt')) : null;
  // The mean colour of a person's top on screen: the pixels round (x, y, z), a chest, that are in the shirt's hue (with &shirt), so an apron, an arm or the wall behind don't count.
  const mean = (x, y, z) => {
    v.set(x, y, z).project(cam);
    v2.set(x, y + 0.3, z).project(cam);
    if (Math.abs(v.x) > 0.98 || Math.abs(v.y) > 0.98 || v.z > 1) return null;
    const W = gl.drawingBufferWidth, H = gl.drawingBufferHeight, r = Math.max(4, Math.round(((v2.y - v.y) / 2) * H)), x0 = Math.max(0, Math.round(((v.x + 1) / 2) * W) - r), y0 = Math.max(0, Math.round(((v.y + 1) / 2) * H) - r);
    const n = Math.min(2 * r, W - x0), m = Math.min(2 * r, H - y0), px = new Uint8Array(4 * n * m), c = [0, 0, 0];
    gl.readPixels(x0, y0, n, m, gl.RGBA, gl.UNSIGNED_BYTE, px);
    let k = 0;
    for (let i = 0; i < px.length; i += 4) {
      if (key && !(px[i] > 1.6 * Math.max(px[i + 1], px[i + 2]) + 6)) continue;
      for (let ch = 0; ch < 3; ch++) c[ch] += px[i + ch];
      k++;
    }
    return k > 8 ? c.map((t) => Math.round(t / k)) : null;
  };
  const lum = (c) => (c ? 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2] : null);
  const stats = { hour: Number(hour), tier: QUALITY.tier, shadows: !!QUALITY.shadows, sun: +sky.light.intensity.toFixed(2), sky: +sky.hemi.intensity.toFixed(2), glow: +at.glow.toFixed(2), exposure: +renderer.toneMappingExposure.toFixed(2), kitRim: +KIT.uRim.value.toFixed(2) };
  return {
    stats,
    sample() {
      // The cast member nearest the middle of the view, at chest height on its body axis.
      let npc = null, best = Infinity;
      for (const cast of people.filter(Boolean)) for (const n of cast.list ?? cast.npcs ?? []) {
        if (n.shown === false) continue;
        const b = bodyAxis(n);
        v.set(b.x, b.y, b.z).project(cam);
        const d = Math.hypot(v.x, v.y);
        if (v.z < 1 && d < best && Math.abs(v.x) < 0.9 && Math.abs(v.y) < 0.9) [npc, best] = [[b.x, b.y + b.len * 0.18 * b.ay, b.z, n.look?.shirt?.getHexString?.()], d];
      }
      const a = npc && mean(npc[0], npc[1], npc[2]), b = me && mean(me.root.position.x, me.root.position.y + 1.25, me.root.position.z);
      const px = new Uint8Array(4 * 81);
      gl.readPixels(Math.round(gl.drawingBufferWidth * 0.5) - 4, Math.round(gl.drawingBufferHeight * 0.08) - 4, 9, 9, gl.RGBA, gl.UNSIGNED_BYTE, px);
      const floor = [0, 0, 0];
      for (let i = 0; i < px.length; i += 4) for (let k = 0; k < 3; k++) floor[k] += px[i + k] / 81;
      return { npc: a, npcShirt: npc?.[3] ?? null, me: b, floor: floor.map(Math.round), npcOverMe: a && b ? +(lum(a) / Math.max(1, lum(b))).toFixed(2) : null };
    },
  };
}

/**
 * A material holed at the room's doors and cuts the way an open interior holes the shell and landmarks round it
 * (interiors.js cutMaterial), in the capture's frame (the interior's s, height over the door level, t).
 */
function doorCut(m, room) {
  const A = [], B = [];
  for (const d of room.doors) {
    A.push(new THREE.Vector4(d.s, d.y - room.y + d.h / 2, d.t, d.es));
    B.push(new THREE.Vector4(d.w / 2, d.h / 2, 0.7, d.et));
  }
  for (const c of room.cuts) {
    const [s, t] = room.local(c.x, c.z);
    A.push(new THREE.Vector4(s, c.y - room.y, t, 1));
    B.push(new THREE.Vector4(c.hs, c.hy, c.ht, 0));
  }
  const n = A.length;
  if (!n) return m;
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, { uCutA: { value: A }, uCutB: { value: B } });
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vCutP;').replace('#include <project_vertex>', '#include <project_vertex>\nvCutP = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vCutP;\nuniform vec4 uCutA[ ' + n + ' ];\nuniform vec4 uCutB[ ' + n + ' ];')
      .replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\nfor ( int i = 0; i < ' + n + '; i++ ) {\n  vec3 d = vCutP - uCutA[ i ].xyz;\n  vec2 q = vec2( d.x * uCutA[ i ].w + d.z * uCutB[ i ].w, d.z * uCutA[ i ].w - d.x * uCutB[ i ].w );\n  if ( abs( q.x ) < uCutB[ i ].x && abs( d.y ) < uCutB[ i ].y && abs( q.y ) < uCutB[ i ].z ) discard;\n}');
  };
  m.customProgramCacheKey = () => 'door-cut-' + n;
  return m;
}

/**
 * &colliders=1 on an interior target: the layout's colliders (walls, props, stoops) as see-through red boxes.
 */
async function colliderBoxes(room) {
  const { colliders } = await import('../src/world/colliders.js');
  const geo = new THREE.BoxGeometry(1, 1, 1), mat = new THREE.MeshBasicMaterial({ color: '#e0302a', transparent: true, opacity: 0.35, depthWrite: false, side: THREE.DoubleSide }), group = new THREE.Group();
  for (const c of colliders.groups.get('capture') || []) {
    if (c.k === 1) continue;
    const [s, t] = room.local(c.x, c.z), me = new THREE.Mesh(geo, mat);
    me.position.set(s, (c.y0 + c.y1) / 2 - room.y, t);
    me.scale.set(c.hx * 2, c.y1 - c.y0, c.hz * 2);
    me.rotation.y = -(Math.atan2(c.uz, c.ux) - room.o.a);
    group.add(me);
  }
  return group;
}

/**
 * &shell=<rise> on an interior target: the approach from outside. A plain stand-in for the building's single-sided shell
 * (its outline up to the roof, open across the layout's doors and cuts as an open interior cuts it), flat ground <rise> m
 * under the door level, and the doors' frames and stoops as Interiors draws them for that drop.
 */
function standInShell(room, roof, rise) {
  const r = room.ring, n = r.length / 2, pos = [], y0 = -rise;
  const cuts = room.cuts.map((c) => ({ ...c, at: room.local(c.x, c.z), y: c.y - room.y }));
  const open = (s, t, u, k) => {
    for (const d of room.doors) if (d.edge === k && Math.abs(u - d.u) < d.w / 2 + 0.05) return [d.y - room.y, d.y - room.y + d.h];
    for (const c of cuts) if (Math.abs(s - c.at[0]) < c.hs && Math.abs(t - c.at[1]) < c.ht) return [c.y - c.hy, c.y + c.hy];
    return null;
  };
  const quad = (a, b, lo, hi) => {
    if (hi - lo < 0.01) return;
    pos.push(a[0], lo, a[1], b[0], hi, b[1], b[0], lo, b[1], a[0], lo, a[1], a[0], hi, a[1], b[0], hi, b[1]);
  };
  for (let k = 0; k < n; k++) {
    const a = [r[k * 2], r[k * 2 + 1]], b = [r[((k + 1) % n) * 2], r[((k + 1) % n) * 2 + 1]], len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const at = (u) => [a[0] + ((b[0] - a[0]) * u) / len, a[1] + ((b[1] - a[1]) * u) / len];
    let u0 = 0, g0 = open(...at(0.05), 0.05, k);
    for (let i = 1, m = Math.ceil(len / 0.1); i <= m; i++) {
      const um = Math.min(len, i * 0.1), g = i < m ? open(...at(um), um, k) : 'end';
      if (g !== 'end' && String(g) === String(g0)) continue;
      const p = at(u0), q2 = at(um);
      if (g0) { quad(p, q2, y0, g0[0]); quad(p, q2, g0[1], roof); } else quad(p, q2, y0, roof);
      u0 = um;
      g0 = g;
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.computeVertexNormals();
  const shell = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ color: '#b0aea6', side: THREE.FrontSide }));
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(400, 400).rotateX(-Math.PI / 2).translate(0, y0, 0), new THREE.MeshLambertMaterial({ color: '#8f8d86' }));
  return new THREE.Group().add(shell, ground);
}

async function interior(spec) {
  const [id, view = 'plan:0'] = spec.split('@'), P = PLACES[id];
  if (!P) throw new Error('interiors: ' + Object.keys(PLACES).join(', '));
  const [{ Room }, { layoutFor }] = await Promise.all([import('../src/interiors/room.js'), import('../src/interiors/templates.js')]);
  await Promise.all([P.file, 'kits/study', 'kits/lounge', 'kits/lobby', 'kits/gym'].map((f) => import('../src/interiors/' + f + '.js')));
  const H = P.roof - P.y, levels = Array.from({ length: Math.max(1, Math.floor((P.H - 0.5) / 4)) }, (_, k) => k * 4).filter((y, i) => i === 0 || y < H - 2.2);
  const rec = P.plan && (await import('../src/interiors/' + P.plan + '.js')).record();
  const entry = rec ? { id: rec.id, name: rec.n, type: 'parking', b: rec, rec: { H: rec.y + rec.H }, frame: rec.frame, under: true, y: rec.door, H: rec.y + rec.H - rec.door, levels: rec.levels.slice(), doors: [], blocks: rec.blocks, aprons: rec.aprons, seed: rec.id, walled: () => false } : { id: P.id, name: P.name, type: 'library', b: { id: P.id, n: P.name, p: P.p, H: P.H }, p: P.ip, blocks: P.blocks && [{ p: P.p, lo: -Infinity, hi: Infinity }, ...P.blocks.map((k) => ({ ...k, lo: k.lo ?? -Infinity }))], rec: { H: P.roof }, frame: P.frame, y: P.y, H, levels, seed: P.id, doors: P.doors.map((d) => (Array.isArray(d) ? { x: d[0], z: d[1], w: 2.2, h: 2.6 } : { w: 2.2, h: 2.6, ...d })), walled: () => false };
  if (P.shops || P.fronts) {
    const [{ sortShops, frontLook }, { useStorefronts }, { classify }] = await Promise.all([import('../src/buildings/storefronts.js'), import('../src/interiors/types/shops.js'), import('../src/buildings/storetypes.js')]);
    const indoor = P.shops ? sortShops({ buildings: [entry.b, ...(P.blocks || []).map((k, i) => ({ id: -1 - i, p: k.p, skip: true, wingOf: entry.b }))], shops: P.shops }).indoor.map((it) => ({ ...it, look: frontLook(it) })) : [];
    const fronts = (P.fronts || []).map((f) => ({ ...f, b: entry.b, kind: classify(f.shop) })).map((f) => ({ ...f, look: frontLook(f) }));
    useStorefronts({ fronts, indoor });
  }
  const build = layoutFor(entry, () => false, P.fallback);
  if (!build) throw new Error('no layout for ' + P.name);
  const vc = { vertexColors: true, side: THREE.DoubleSide };
  const materials = { paint: new THREE.MeshLambertMaterial(vc), glow: new THREE.MeshBasicMaterial(vc), glass: new THREE.MeshLambertMaterial({ ...vc, transparent: true, opacity: 0.35, depthWrite: false }), prop: new THREE.MeshLambertMaterial(vc), panel: new THREE.MeshLambertMaterial() };
  const map = await new THREE.TextureLoader().loadAsync('assets/gen/spines-' + (q.get('quality') === 'low' ? 512 : 1024) + '.webp');
  Object.assign(map, { colorSpace: THREE.SRGBColorSpace, wrapS: THREE.RepeatWrapping, anisotropy: 4 });
  materials.propTex = new THREE.MeshLambertMaterial({ ...vc, map });
  if (q.has('skin')) materials.prop = materials.paint = (await import('../src/interiors/indoorskin.js')).skinDetail(materials.paint);
  if (q.has('lit')) {
    // The game's own interior materials (interiors.js), so the light on them is the game's.
    const { indoorMaterial } = await import('../src/interiors/interiors.js');
    Object.assign(materials, { paint: indoorMaterial(), glow: new THREE.MeshBasicMaterial({ vertexColors: true }), glass: new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.16, depthWrite: false }) });
    materials.prop = materials.paint;
    materials.propTex = indoorMaterial(map);
  }
  const room = new Room(entry, { materials, group: 'capture' });
  room.layout(build, entry);
  const rise = q.has('shell') ? Number(q.get('shell')) || 0 : null;
  if (rise != null) (await import('../src/interiors/interiors.js')).Interiors.prototype.frames.call(null, room, (d) => d.y - room.y + rise);
  const group = room.finish();
  group.position.set(0, 0, 0);
  group.rotation.set(0, 0, 0);
  if (q.has('lift')) {
    const [i, j, k] = q.get('lift').split(',').map(Number);
    (await import('../src/interiors/lifts.js')).LiftBank.of(room, group, 0).set(i, j, k);
  }
  let [kind, arg = '0'] = view.split(':'), nums = arg.split(',').map(Number), level = nums[kind === 'eye' ? 2 : 0] || 0, marker = null;
  if (q.has('mark')) {
    // A quest spot inside a hub realm (activities/quests/spots.js), turned from the realm into the interior's frame; view
    // mark:<door> looks at it from where a player lands through that hub door (activities/hubs/hubs.js STEP_IN), view
    // markplan:<span> is the Level 1 plan round it; &empty=1 frames the same view without it (the empty spot).
    const [{ SPOTS }, { HUBS, HUB }] = await Promise.all([import('../src/activities/quests/spots.js'), import('../src/interiors/hubdata.js')]);
    const sp = SPOTS[q.get('mark')];
    if (!sp?.realm || sp.realm !== id) throw new Error('interior: &mark=<a spot of activities/quests/spots.js in ' + id + '>');
    const [s, t] = room.local(sp.x, sp.z), [fs, ft] = room.local(sp.x + Math.sin(sp.face), sp.z + Math.cos(sp.face)), y = room.ly(room.levels.indexOf(0)) + sp.y - HUB.realmY;
    if (q.get('empty') !== '1') marker = spotMarker(sp, s, y, t, fs - s, ft - t);
    if (kind === 'mark') {
      const d = HUBS[id].doors[nums[0] || 0], [ls, lt] = room.local(d.x - d.nx * 2.5, d.z - d.nz * 2.5);
      [kind, nums, level] = ['eye', [ls, lt, room.levels.indexOf(0), (Math.atan2(t - lt, s - ls) * 180) / Math.PI, 8], room.levels.indexOf(0)];
    } else if (kind === 'markplan') [kind, nums, level] = ['zoom', [room.levels.indexOf(0), s, t, nums[0] || 14], room.levels.indexOf(0)];
  }
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#f4f2ee');
  if (marker) scene.add(marker);
  if (q.has('view')) {
    // A hub's baked window view (activities/hubs/hubsky.js) round the layout from its bake point, turned from world axes
    // into the interior's frame (&flat: the bare cube map as the background, as it showed before the projection).
    const [{ CUBE, VIEW_SIZE, viewUrl }, { HUBS }, { facePoint }, { hubSky, skyMaterial }] = await Promise.all([import('../src/activities/hubs/hubviewdata.js'), import('../src/interiors/hubdata.js'), import('../src/activities/hubs/hubview.js'), import('../src/activities/hubs/hubsky.js')]);
    const cube = await new THREE.CubeTextureLoader().loadAsync(CUBE.map((f) => viewUrl(id, q.get('view'), f, VIEW_SIZE.high)));
    cube.colorSpace = THREE.SRGBColorSpace;
    const hub = HUBS[id];
    if (q.has('flat') || !hub) {
      scene.background = cube;
      scene.backgroundRotation.y = P.frame.a;
    } else {
      const at = facePoint(hub), [s, t] = room.local(at.x, at.z), mat = skyMaterial(), sky = hubSky(mat);
      mat.uniforms.map.value = cube;
      sky.position.set(s, room.ly(room.levels.indexOf(0)) + at.y - hub.y, t);
      sky.rotation.y = P.frame.a;
      sky.updateMatrix();
      scene.add(sky);
    }
  }
  if (q.has('shade')) {
    // The hub realm's contact shade (interiors/shade.js) under the furniture, round the columns and along the wall feet.
    const { roomShade, shadeMaterial } = await import('../src/interiors/shade.js');
    const shade = roomShade(room, shadeMaterial());
    if (shade) group.add(shade);
  }
  if (q.has('exits')) {
    // The hub realm's exit signs and mats (activities/hubs/hubexit.js), turned from the realm back into the interior's frame.
    const [{ HUBS, HUB }, { hubExits }] = await Promise.all([import('../src/interiors/hubdata.js'), import('../src/activities/hubs/hubexit.js')]);
    const exits = hubExits(HUBS[id], materials.glow), frame = new THREE.Matrix4().compose(new THREE.Vector3(room.o.x, HUB.realmY, room.o.z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), -room.o.a), new THREE.Vector3(1, 1, 1));
    exits.applyMatrix4(frame.invert());
    exits.position.y += room.ly(room.levels.indexOf(0));
    scene.add(exits);
  }
  scene.add(group);
  if (!q.has('lit')) scene.add(new THREE.HemisphereLight('#ffffff', '#9a9488', 2.2), new THREE.DirectionalLight('#ffffff', 1.4).translateX(-0.4).translateY(1).translateZ(0.6));
  if (rise != null) scene.add(standInShell(room, P.roof - P.y, rise));
  if (q.has('colliders')) scene.add(await colliderBoxes(room));
  const wide = kind !== 'plan', w = wide ? Math.round((SIZE * 16) / 9) : Math.round(SIZE * Math.min(2.4, room.o.L / room.o.W)), h = SIZE;
  const out = Object.assign(document.createElement('canvas'), { width: w, height: h, className: 'shot' });
  Object.assign(out.style, { width: w + 'px', height: h + 'px' });
  const renderer = new THREE.WebGLRenderer({ canvas: out, antialias: true, preserveDrawingBuffer: true });
  if (q.has('skin')) (await import('../src/render/skins.js')).bakeSkins(renderer);
  let cam;
  if (kind === 'ext') {
    if (!P.outside) throw new Error('no outside for ' + id);
    // The building's surroundings in the interior's frame: world (x, z) turned onto (s, t), heights over the door level.
    const world = new THREE.Group(), turn = new THREE.Group();
    world.position.set(-P.frame.x, 0, -P.frame.z);
    turn.rotation.y = P.frame.a;
    world.add(await OUTSIDE[P.outside](P, room, rise ?? undefined));
    turn.add(world);
    scene.add(turn);
    scene.background = new THREE.Color('#c9dbe8');
    const [s, t, y, yaw = 0, pitch = 0] = nums, a = (yaw * Math.PI) / 180, b = (pitch * Math.PI) / 180;
    cam = new THREE.PerspectiveCamera(60, w / h, 0.05, 600);
    cam.position.set(s, y, t);
    cam.lookAt(s + Math.cos(a) * Math.cos(b), y - Math.sin(b), t + Math.sin(a) * Math.cos(b));
  } else if (kind === 'eye') {
    const [s, t, , yaw = 0, pitch = 0, eye = 1.6] = nums, y = room.ly(level) + eye, a = (yaw * Math.PI) / 180, b = (pitch * Math.PI) / 180;
    cam = new THREE.PerspectiveCamera(70, w / h, 0.05, 400);
    cam.position.set(s, y, t);
    cam.lookAt(s + Math.cos(a) * Math.cos(b), y - Math.sin(b), t + Math.sin(a) * Math.cos(b));
  } else {
    const zoom = kind === 'zoom', cut = nums.length > 1 && !zoom ? room.ly(level) + nums[1] : level + 1 < room.levels.length ? room.ly(level + 1) - 0.35 : room.H - 0.65;
    renderer.clippingPlanes = [new THREE.Plane(new THREE.Vector3(0, -1, 0), cut)];
    const ss = room.ring.filter((_, i) => i % 2 === 0), ts = room.ring.filter((_, i) => i % 2 === 1);
    const cs = zoom ? nums[1] : (Math.min(...ss) + Math.max(...ss)) / 2, ct = zoom ? nums[2] : (Math.min(...ts) + Math.max(...ts)) / 2;
    const span = zoom ? nums[3] || 8 : Math.max(Math.max(...ss) - Math.min(...ss), ((Math.max(...ts) - Math.min(...ts)) * w) / h) / 2 + 2;
    if (kind === 'plan' || zoom) {
      cam = new THREE.OrthographicCamera(-span, span, (span * h) / w, (-span * h) / w, 0.1, 400);
      cam.up.set(0, 0, -1);
      cam.position.set(cs, 200, ct);
      cam.lookAt(cs, 0, ct);
      for (const lb of zoom ? [] : room.labels.filter((l) => l.level === level)) {
        const c = document.createElement('canvas'), g = c.getContext('2d');
        c.width = 512;
        c.height = 64;
        g.font = '600 30px sans-serif';
        g.fillStyle = 'rgba(255,255,255,0.75)';
        const tw = Math.min(508, g.measureText(lb.name).width + 12);
        g.fillRect((512 - tw) / 2, 12, tw, 40);
        g.fillStyle = '#1b2a6b';
        g.textAlign = 'center';
        g.fillText(lb.name, 256, 43);
        const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), depthTest: false }));
        const [s0, s1, t0, t1] = lb.rect;
        sp.position.set((s0 + s1) / 2, room.ly(level) + 3, (t0 + t1) / 2);
        sp.scale.set(16, 2, 1);
        scene.add(sp);
      }
    } else {
      cam = new THREE.PerspectiveCamera(32, w / h, 1, 600);
      cam.position.set(cs, room.ly(level) + span * 1.9, ct + span * 1.6);
      cam.lookAt(cs, room.ly(level), ct);
    }
  }
  if (q.has('venues')) await standVenues(room, scene, cam);
  if (q.has('seats')) scene.add(seatMarks(room, level));
  if (q.has('sit')) await seatRun(q.get('sit'), room, scene, renderer, cam);
  const staff = q.has('staff') ? await standStaff(room, scene, cam) : null;
  const folk = q.has('folk') ? await standFolk(room, scene, cam) : null;
  renderer.setSize(w, h, false);
  const lit = q.has('lit') ? await litInterior({ room, group, scene, cam, renderer, people: [staff?.cast, folk?.cast] }) : null;
  renderer.render(scene, cam);
  if (lit) Object.assign(lit.stats, lit.sample());
  stage.classList.add('model');
  stage.append(out);
  if (staff && !q.has('bare')) staff.say();
  if (folk && !q.has('bare')) folk.say();
  if (lit) return { ...lit.stats, ...staff?.stats, ...folk?.stats, counters: undefined };
  return { draws: renderer.info.render.calls, triangles: renderer.info.render.triangles, programs: renderer.info.programs.length, ...staff?.stats, ...folk?.stats };
}

/**
 * Residence rooms (?unit=<id>[@<view>]): a unit's room as its realm draws it (activities/residences/roomlook.js), at
 * ROOM_SCALE, alone under a daytime stand-in for the sky's sun and hemisphere, seen from the player's eye 1.65 m up.
 * Views: door (where the player appears, facing in; the default) or eye:<s>,<t>,<yaw degrees>[,<pitch degrees>] in plan
 * metres, yaw 0 facing into the room; &open=1 swings the closet doors open; &glow=<leave|closet|bed|paint|decor> outlines that
 * object as the pick does (render/highlight.js, its materials warmed with the room's); &decor=<id>[,bad][&hold=1] arranges decor (decorRun); &paint=<i>[&at=<s>] rolls paint
 * colour i on (paintRun); &acts=<JSON> runs economy acts on the home and draws it (actsRun; with it, &hang=<k:id>,... hangs finds on the hooks and &glow=seat:<key>|decor:<i> outlines a seat or a piece); &sit=<seat key|bed> sits the player on a seat or rests them on the bed (sitRun). The room's materials are drawn once first, as the game's warm-up does, and the
 * capture fails if drawing the room then compiles any program. stats: programs compiled on entry (0), the room's build
 * ms, its average render ms over 30 frames, draw calls and triangles.
 */
async function unit(spec) {
  const [id, view = 'door'] = spec.split('@');
  const [{ UNIT_PLANS, ROOM_SCALE = 1 }, { fineRoom, roomMaterials, decorMaterials }] = await Promise.all([import('../src/activities/residences/unitplan.js'), import('../src/activities/residences/roomlook.js')]);
  const P = UNIT_PLANS[id];
  if (!P) throw new Error('units: ' + Object.keys(UNIT_PLANS).join(', '));
  const [W] = P.size, K = ROOM_SCALE, w = SIZE, h = Math.round((SIZE * 10) / 16);
  const out = Object.assign(document.createElement('canvas'), { width: w, height: h, className: 'shot' });
  Object.assign(out.style, { width: w / devicePixelRatio + 'px', height: h / devicePixelRatio + 'px' });
  const renderer = new THREE.WebGLRenderer({ canvas: out, antialias: true, preserveDrawingBuffer: true });
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.9;
  renderer.setSize(w, h, false);
  const scene = new THREE.Scene(), group = new THREE.Group();
  scene.background = new THREE.Color('#1c1f24');
  const sun = new THREE.DirectionalLight('#fff4e2', 2.4);
  sun.position.set(30, 60, 20);
  sun.castShadow = true;
  sun.shadow.mapSize.setScalar(2048);
  Object.assign(sun.shadow.camera, { left: -15, right: 15, top: 15, bottom: -15, near: 1, far: 200 });
  const hemi = new THREE.HemisphereLight('#cfdcec', '#7d7466', 1);
  scene.add(hemi, sun, sun.target, group);
  const [kind, arg = ''] = view.split(':'), [s = P.door[0], t = 0.45, yaw = 0, pitch = -6] = kind === 'eye' ? arg.split(',').map(Number) : [];
  const cam = new THREE.PerspectiveCamera(65, w / h, 0.05, 100);
  cam.position.set((s - W / 2) * K, 1.65, -t * K);
  cam.rotation.set((pitch * Math.PI) / 180, (-yaw * Math.PI) / 180, 0, 'YXZ');
  const gl = renderer.getContext(), px = new Uint8Array(4), sync = () => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
  const q = new URLSearchParams(location.search), { Highlight } = await import('../src/render/highlight.js'), hl = new Highlight(scene);
  let avatar = null;
  if (q.has('paint') || q.has('sit')) {
    const [{ Avatar }, { DEFAULT_LOOK }] = await Promise.all([import('../src/player/avatar.js'), import('../src/player/look.js')]);
    avatar = new Avatar({ ...DEFAULT_LOOK, name: 'Me' });
    avatar.setVisible(true);
    avatar.tag.visible = false;
  }
  const lit = q.has('hour') ? await litRoom(q, { scene, sun, hemi }) : null;
  const fills = lit ? [lit.pool.halos, lit.pool.pools] : [];
  for (const m of fills) Object.assign(m, { visible: true, count: 1 });
  const warm = [...decorMaterials().list, ...roomMaterials().list, ...hl.materials].map((m) => Object.assign(new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 0.1), m), { castShadow: true, receiveShadow: true, frustumCulled: false }));
  warm.forEach((m, i) => m.position.set(i * 0.15, 1.65, -1));
  scene.add(...warm);
  renderer.render(scene, cam);
  scene.remove(...warm);
  for (const m of fills) Object.assign(m, { visible: false, count: 0 });
  const { bare } = await import('../src/activities/residences/decorfit.js');
  const warmed = renderer.info.programs.length, b0 = performance.now(), look = fineRoom(q.has('acts') ? bare(P) : P, P.wall), built = performance.now() - b0;
  group.scale.setScalar(K);
  group.add(look.group);
  look.update(sun.intensity, lit?.state);
  renderer.render(scene, cam);
  sync();
  const lights = lit ? await lightRun(lit, { P, W, K, group, look, renderer, scene, cam, sun }) : undefined;
  if (q.has('glow') && !q.get('glow').includes(':')) {
    hl.show({ object: look.objects[q.get('glow') || 'closet'] });
    renderer.render(scene, cam);
  }
  if (q.has('open')) {
    look.doors(true);
    for (const end = performance.now() + 400; performance.now() < end; await new Promise((r) => setTimeout(r, 16))) {
      look.update(sun.intensity);
      renderer.render(scene, cam);
    }
  }
  const arranged = q.has('acts') ? await actsRun(q, { id, P, W, group, renderer, scene, cam, hl }) : undefined;
  const decor = q.has('decor') ? await decorRun(q, { P, W, group, renderer, scene, cam, s, t, yaw }) : undefined;
  const compiled = renderer.info.programs.length - warmed;
  if (compiled) throw new Error('entering ' + id + ' compiled ' + compiled + ' programs the warm-up missed');
  const painted = avatar && q.has('paint') ? await paintRun(q, { P, K, W, avatar, look, renderer, scene, cam, sun, yaw, s, t }) : undefined;
  const sat = avatar && q.has('sit') ? await sitRun(q, { P, K, W, avatar, renderer, scene, cam }) : undefined;
  const t0 = performance.now();
  for (let i = 0; i < 30; i++) {
    renderer.render(scene, cam);
    sync();
  }
  const ms = (performance.now() - t0) / 30;
  renderer.render(scene, cam);
  stage.classList.add('model');
  stage.append(out);
  return { scale: K, compiled, ...(lights === undefined ? {} : { lights }), ...(decor === undefined ? {} : { decor }), ...(painted === undefined ? {} : { painted }), ...(sat === undefined ? {} : { sat }), ...(arranged === undefined ? {} : { arranged }), buildMs: Math.round(built), ms: +ms.toFixed(1), calls: renderer.info.render.calls, triangles: renderer.info.render.triangles };
}

/**
 * &hour=<game hour>[&lights=0][&lamp=on|off] on a unit target: the room at that hour, its window's light and glass
 * coloured by the game clock (roomlook.js roomSky) under a stand-in sky for the hour (the sun's strength drives the
 * daylight as the game's does), with the ceiling light switched off by `lights=0`. The game's light pool
 * (render/lightpool.js: a fixed set of real point lights, at the tier's count; pin one with &quality=) is in the scene
 * from the warm-up, its glow and floor-pool fills drawn there as the game's warm-up draws every scene object, as in play. `lamp` puts a floor lamp out at the free spot farthest from the room's middle, then moves it to the one nearest, as units.js
 * furnish draws it, with its emitter on or off. Every combination of the switch and the lamp is drawn in turn and the
 * capture fails if any compiles a program; it ends on the one asked for.
 */
async function litRoom(q, { scene, sun, hemi }) {
  const { LightPool } = await import('../src/render/lightpool.js');
  const hour = Number(q.get('hour')), day = hour >= 8 && hour <= 17, dusk = !day && hour > 5 && hour < 21;
  sun.intensity = day ? 2.4 : dusk ? 0.55 : 0;
  sun.color.set(dusk ? '#ffb27a' : '#fff4e2');
  hemi.intensity = day ? 1 : dusk ? 0.45 : 0.1;
  return { pool: new LightPool(scene), state: { lights: q.get('lights') !== '0', hour }, lamp: q.get('lamp') };
}

async function lightRun(lit, { P, W, group, look, renderer, scene, cam, sun }) {
  const [{ DECOR_PIECE }, { seat, fits }, { pieceBoxes, extent }, { decorMesh }, { addEmitter }, { merge }, { QUALITY }] = await Promise.all([
    import('../src/activities/residences/decordata.js'), import('../src/activities/residences/decorfit.js'), import('../src/activities/residences/decorfit.js'),
    import('../src/activities/residences/roomlook.js'), import('../src/render/emitters.js'), import('../src/activities/kit/clubkit.js'), import('../src/core/quality.js'),
  ]);
  const K = group.scale.x, [, D] = P.size, focus = cam.position.clone(), programs = () => renderer.info.programs.length;
  let emitter = null, mesh = null;
  const draw = (lights, lamp) => {
    look.update(sun.intensity, { ...lit.state, lights });
    if (emitter) emitter.on = lamp ? 1 : 0;
    for (let i = 0; i < 6; i++) lit.pool.update(0.25, 1, focus, cam);
    renderer.render(scene, cam);
  };
  const put = (at) => {
    const piece = DECOR_PIECE.floorlamp;
    if (mesh) group.remove(mesh), mesh.geometry.dispose();
    emitter?.remove();
    mesh = decorMesh(P, merge(pieceBoxes(piece, P, at).map(([s, t, y, w, h, d, c]) => [new THREE.BoxGeometry(w, h, d).translate(s - W / 2, y + h / 2, -t), c])));
    group.add(mesh);
    group.updateMatrixWorld(true);
    const [, , , , , y1] = extent(piece, P, at), p = new THREE.Vector3(at.s - W / 2, y1, -at.t).applyMatrix4(group.matrixWorld);
    emitter = addEmitter({ x: p.x, y: p.y, z: p.z, color: '#ffd9a0', power: 2 * piece.glow, range: 2.4 * K, floor: group.position.y, pool: 1.0 * K, rank: 1 });
  };
  const want = [lit.state.lights, lit.lamp !== 'off'], compiled = { place: 0, move: 0, toggle: 0 };
  const phase = (k, fn) => {
    const n = programs();
    fn();
    compiled[k] = programs() - n;
  };
  draw(true, false);
  if (lit.lamp) {
    const piece = DECOR_PIECE.floorlamp, spots = [];
    for (let s = 0.25; s < W; s += 0.25) for (let t = 0.5; t < D; t += 0.25) {
      const a = seat(piece, P, s, t, 0);
      if (a && !fits(P, [], piece, a)) spots.push([Math.hypot(s - W / 2, t - D * 0.45), a]);
    }
    spots.sort((x, y) => x[0] - y[0]);
    const far = spots.reduce((b, x) => (Math.hypot(x[1].s - spots[0][1].s, x[1].t - spots[0][1].t) > Math.hypot(b[1].s - spots[0][1].s, b[1].t - spots[0][1].t) ? x : b), spots[0]);
    phase('place', () => (put(far[1]), draw(true, true), draw(false, true)));
    phase('move', () => (put(spots[0][1]), draw(true, true), draw(false, true)));
  }
  phase('toggle', () => {
    for (const lights of [true, false]) for (const lamp of [true, false]) draw(lights, lamp);
    draw(...want);
  });
  const total = compiled.place + compiled.move + compiled.toggle;
  if (total) throw new Error('placing, moving or switching the lamp and lights compiled programs: ' + JSON.stringify(compiled));
  return { hour: lit.state.hour, on: want[0], lamp: lit.lamp ? (want[1] ? 'on' : 'off') : null, slots: lit.pool.slots.length, tier: QUALITY.tier, compiled: total, phases: compiled };
}

/**
 * &decor=<piece id>[,bad] on a unit target: arranging as decor.js does. A rug, a plant and a poster are out (one merged
 * mesh in the room-lit decor material, as units.js furnish draws them), and the piece's ghost (the ghost material) goes where it
 * fits nearest 1.6 m ahead of the eye, or with `bad` where it is nearest blocked, tinted red. Then it is put
 * down: the merged mesh is rebuilt with it. Every step draws a frame; the unit capture then fails if any compiled a
 * program the warm-up missed. Returns the ghost's fits() reason (null when it fits) and the pieces out.
 */
async function decorRun(q, { P, W, group, renderer, scene, cam, s, t, yaw }) {
  const [{ DECOR_PIECE }, { seat, fits, pieceBoxes }, { decorMaterials, decorMesh }, { merge }] = await Promise.all([import('../src/activities/residences/decordata.js'),
    import('../src/activities/residences/decorfit.js'), import('../src/activities/residences/roomlook.js'), import('../src/activities/kit/clubkit.js')]);
  const [id, bad] = q.get('decor').split(','), piece = DECOR_PIECE[id];
  if (!piece) throw new Error('decor: ' + Object.keys(DECOR_PIECE).join(', '));
  const mats = decorMaterials(), boxes = (list) => merge(list.flatMap((p) => pieceBoxes(p.piece, P, p.at)).map(([bs, bt, y, w, h, d, c]) => [new THREE.BoxGeometry(w, h, d).translate(bs - W / 2, y + h / 2, -bt), c]));
  const near = (pc, list, s0, t0, want = null) => {
    let best = null;
    for (let ds = -2; ds <= 2; ds += 0.25) for (let dt = -2; dt <= 2; dt += 0.25) {
      const at = seat(pc, P, s0 + ds, t0 + dt, pc.kind === 'wall' ? 1 : 0);
      if (at && fits(P, list, pc, at) === want && (!best || ds * ds + dt * dt < best.d)) best = { at, d: ds * ds + dt * dt };
    }
    return best?.at;
  };
  const placed = [];
  for (const [pid, ps, pt] of [['rug', W / 2, P.size[1] * 0.75], ['plant', 0.4, P.size[1] - 0.4], ['poster', 0, P.size[1] / 2]]) {
    const at = near(DECOR_PIECE[pid], placed, ps, pt);
    if (at) placed.push({ piece: DECOR_PIECE[pid], at });
  }
  let out = decorMesh(P, boxes(placed));
  group.add(out);
  const a = (yaw * Math.PI) / 180, gs = s + Math.sin(a) * 1.6, gt = t + Math.cos(a) * 1.6;
  const at = near(piece, placed, gs, gt, bad ? 'blocked' : null);
  if (!at) throw new Error('decor: no spot for ' + id);
  const why = fits(P, placed, piece, at);
  mats.ghost.color.set(why ? '#ff7a70' : '#ffffff');
  mats.ghost.opacity = why ? 0.45 : 0.75;
  const ghost = new THREE.Mesh(merge(pieceBoxes(piece, P, at).map(([bs, bt, y, w, h, d, c]) => [new THREE.BoxGeometry(w + 0.01, h + 0.01, d + 0.01).translate(bs - W / 2, y + h / 2, -bt), c])), mats.ghost);
  ghost.renderOrder = 2;
  group.add(ghost);
  renderer.render(scene, cam);
  if (!why && !q.has('hold')) {
    group.remove(ghost, out);
    out = decorMesh(P, boxes([...placed, { piece, at }]));
    group.add(out);
    renderer.render(scene, cam);
    group.add(ghost);
    ghost.visible = false;
  }
  return { why, out: placed.length + (why || q.has('hold') ? 0 : 1) };
}

/**
 * &acts=<JSON list of economy acts, or an ARRANGE preset> on a unit target: runs them (economy/actions.js apply, as the server does) on a bought
 * home in that unit and draws the result as units.js furnish does: the room without its stock chairs, the chairs not put
 * away and the decor out, through decorfit.js. Returns each act's answer (ok or its err).
 */
/** Test poster ids for prints (posterAt(n)) and a fetch stub that answers GET /api/posters/<id> with a drawn design; asked with ?m=<listing>, as a bought print asks, it adds the print's number of 25 and an artist as the server does. */
const posterAt = (n) => '00000000-0000-4000-8000-' + String(n).padStart(12, '0');
function stubPosters() {
  const real = window.fetch, hues = [0, 205, 25, 140];
  window.fetch = async (url, o) => {
    const m = /^\/api\/posters\/([\w-]{36})$/.exec(new URL(url, location.href).pathname);
    if (!m) return real(url, o);
    const cv = Object.assign(document.createElement('canvas'), { width: 384, height: 512 }), g = cv.getContext('2d'), h = hues[Number(m[1].slice(-1)) % 4];
    g.fillStyle = 'hsl(' + h + ' 55% 22%)';
    g.fillRect(0, 0, 384, 512);
    g.fillStyle = 'hsl(' + (h + 40) + ' 80% 62%)';
    g.beginPath();
    g.arc(192, 220, 120, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#f4efe6';
    g.font = 'bold 64px sans-serif';
    g.textAlign = 'center';
    g.fillText('UBC', 192, 450);
    const sale = new URL(url, location.href).searchParams.get('m');
    return new Response(await new Promise((res) => cv.toBlob(res, 'image/webp')), { headers: { 'Content-Type': 'image/webp', ...(sale ? { 'X-Print-No': String(parseInt(sale, 16) % 25 + 1), 'X-Print-Of': '25', 'X-Print-By': encodeURIComponent(sale.endsWith('f') ? 'a_very_long_artist_name_here' : 'june_paints') } : {}) } });
  };
}

const ARRANGE = {
  /** Brock Commons' desk wall: a poster print, a framed print and the sunset and Clock Tower prints ({ t: 'own', id } puts a Marketplace piece in the home as a purchase does) between the hooks, and a beanbag. */
  wallart: [{ t: 'printadd', poster: posterAt(2) }, { t: 'decorplace', i: 0, at: [0, 4.75, 1, 1, 1.25] }, { t: 'decorbuyplace', id: 'art', at: [0, 5.5, 1, 1, 1.35] },
    { t: 'own', id: 'sunsetprint' }, { t: 'decorplace', i: 2, at: [0, 6.25, 1, 0.8, 1.95] }, { t: 'own', id: 'clockprint' }, { t: 'decorplace', i: 3, at: [0, 6.2, 1, 0.8, 1.3] }, { t: 'decorbuyplace', id: 'beanbag', at: [1.6, 6.6, 0] }],
  /** Brock Commons' desk wall: a print of your own poster beside two bought on the Marketplace ({ t: 'own', id: 'print', poster, m }), numbered and signed, the second by a long name. */
  editions: [{ t: 'printadd', poster: posterAt(1) }, { t: 'decorplace', i: 0, at: [0, 4.7, 1, 1, 1.3] }, { t: 'own', id: 'print', poster: posterAt(2), m: '0000000000000006' }, { t: 'decorplace', i: 1, at: [0, 5.5, 1, 1, 1.3] },
    { t: 'own', id: 'print', poster: posterAt(3), m: '000000000000002f' }, { t: 'decorplace', i: 2, at: [0, 6.3, 1, 1, 1.3] }],
  /** Brock Commons with two prints of your posters on the walls, one scaled up and one down, and one packed away. */
  prints: [{ t: 'printadd', poster: posterAt(1) }, { t: 'printadd', poster: posterAt(2) }, { t: 'printadd', poster: posterAt(3) }, { t: 'decorplace', i: 0, at: [0, 5.6, 1, 1.2, 1.25] },
    { t: 'decorplace', i: 1, at: [0, 4.7, 1, 0.8, 1.4] }],
  /** Brock Commons: the desk chair put away for a gaming chair, a mini fridge stacked under a smaller one and a desk lamp, an LED strip panned up the wall and scaled, and a big and a small plant. */
  brock: [{ t: 'stockaway', n: 2 }, { t: 'decorbuyplace', id: 'gamechair', at: [0.95, 5.7, 1] }, { t: 'decorbuyplace', id: 'fridge', at: [2.0, 6.1, 0] }, { t: 'decorbuyplace', id: 'fridge', at: [2.0, 6.1, 0, 0.7] },
    { t: 'decorbuyplace', id: 'desklamp', at: [2.0, 6.1, 1] }, { t: 'decorbuyplace', id: 'ledstrip', at: [0, 6.2, 1, 1.2, 2.35] }, { t: 'decorbuyplace', id: 'plant', at: [3.0, 5.2, 0, 1.4] }, { t: 'decorbuyplace', id: 'plant', at: [2.6, 5.2, 0, 0.6] }],
};

async function actsRun(q, { id, P, W, group, renderer, scene, cam, hl }) {
  const [{ apply, fresh }, { DECOR_PIECE }, { pieceBoxes, stockBoxes }, { decorMesh }, { merge }] = await Promise.all([import('../src/economy/actions.js'),
    import('../src/activities/residences/decordata.js'), import('../src/activities/residences/decorfit.js'), import('../src/activities/residences/roomlook.js'), import('../src/activities/kit/clubkit.js')]);
  const st = fresh();
  st.wallet.cents = 1e8;
  st.home = { v: 1, unit: id, items: [], own: true };
  const v = q.get('acts'), acts = v.startsWith('[') ? JSON.parse(v) : ARRANGE[v];
  if (!acts) throw new Error('acts: a JSON list or one of ' + Object.keys(ARRANGE).join(', '));
  const own = ({ t, ...e }) => ((st.home.decor ||= []).push(e), { ok: true });
  const out = acts.map((a) => (a.t === 'own' ? own(a) : apply(st, a, { now: Date.now(), server: true, trusted: true }))).map((r) => r.ok || r.err);
  const h = st.home, boxes = [...stockBoxes(P, h.gone), ...(h.decor || []).flatMap((e) => (e.s != null ? pieceBoxes(DECOR_PIECE[e.id], P, e) : []))];
  group.add(decorMesh(P, merge(boxes.map(([bs, bt, y, w, hh, d, c]) => [new THREE.BoxGeometry(w, hh, d).translate(bs - W / 2, y + hh / 2, -bt), c]))));
  const prints = (h.decor || []).filter((e) => e.s != null && DECOR_PIECE[e.id]?.print), hang = q.get('hang'), glow = q.get('glow') || '';
  if (prints.length || hang || glow.includes(':')) {
    stubPosters();
    const { Units, outlineBoxes } = await import('../src/activities/residences/units.js'), b = { pl: { P }, group, prints: [], hung: new THREE.Group(), shapes: new Map() };
    Units.prototype.hangPrints.call(null, b, prints);
    for (let i = 0; i < 50 && b.prints.some((f) => !f.mesh); i++) await new Promise((res) => setTimeout(res, 50));
    if (hang) {
      const [{ bagItemModel }, { LootModels }, { BY_ID }] = await Promise.all([import('../src/ui/inventory/itemmodel.js'), import('../src/activities/fishing/fishmodels.js'), import('../src/activities/fishing/fishloot.js')]);
      const fish = new LootModels(null, BY_ID), me = { ctx: { model: (e) => bagItemModel(e, fish) } };
      group.add(b.hung);
      hang.split(',').slice(0, P.hooks.length).forEach((v, i) => {
        const [k, iid] = v.split(':');
        if (iid) Units.prototype.hang.call(me, b, { k, id: iid.replace('*', ''), shiny: iid.endsWith('*') }, i);
      });
    }
    if (glow.includes(':')) {
      const [kind, key] = [glow.slice(0, glow.indexOf(':')), glow.slice(glow.indexOf(':') + 1)], { seatsOf, seatBoxes } = await import('../src/activities/residences/seating.js');
      const e = h.decor?.[Number(key)], st = kind === 'seat' ? seatsOf(P, [], h.gone).find((x) => x.key === key) : null;
      if (kind === 'seat' ? !st : !e || e.s == null) throw new Error('glow: seat:<' + seatsOf(P, [], h.gone).map((x) => x.key).join('|') + '> or decor:<index of a piece that is out>');
      hl.show(Units.prototype.shape.call(null, b, glow, () => (st ? seatBoxes(P, st) : outlineBoxes(DECOR_PIECE[e.id], P, e))));
    }
  }
  renderer.render(scene, cam);
  return out;
}

/**
 * &paint=<colour index>[&at=<s>] on a unit target: a player stands 1.4 m ahead of the eye and rolls that colour on
 * (residences/painting.js PaintStroke), stopping at `at` seconds into the stroke or at its end. The player is drawn
 * once first (the game warms its programs at boot), then the stroke must compile nothing: roller, tin and walls' paint.
 */
async function paintRun(q, { P, K, W, avatar, look, renderer, scene, cam, sun, yaw, s, t }) {
  const [{ PaintStroke, wallPoint }, { PAINTS }] = await Promise.all([import('../src/activities/residences/painting.js'), import('../src/activities/residences/homedata.js')]);
  const a = (yaw * Math.PI) / 180, ps = s + Math.sin(a) * 1.4, pt = t + Math.cos(a) * 1.4, dt = 1 / 30, until = Number(q.get('at') || Infinity);
  avatar.root.position.set((ps - W / 2) * K, 0, -pt * K);
  avatar.root.rotation.y = Math.PI - a;
  scene.add(avatar.root);
  for (let i = 0; i < 30; i++) {
    avatar.animate(dt, 'ground', 0, { vel: new THREE.Vector3(), vy: 0 });
    avatar.root.updateMatrixWorld(true);
    renderer.render(scene, cam);
  }
  const before = renderer.info.programs.length;
  const stroke = new PaintStroke({ avatar, look, P, from: P.wall, to: PAINTS[Number(q.get('paint'))], at: wallPoint(P, ps, pt) });
  for (let time = 0; time < until; time += dt) {
    const going = stroke.update(dt);
    avatar.animate(dt, 'ground', 0, { vel: new THREE.Vector3(), vy: 0 });
    avatar.root.updateMatrixWorld(true);
    look.update(sun.intensity);
    renderer.render(scene, cam);
    if (!going) break;
  }
  const compiled = renderer.info.programs.length - before;
  if (compiled) throw new Error('painting compiled ' + compiled + ' programs');
  return compiled;
}

/** &seats on an interior: a disc on every seat of the level (Room.seats), mint where it faces a table, blue where it doesn't, with a tick the way the sitter faces. */
function seatMarks(room, level) {
  const g = new THREE.Group(), disc = new THREE.CircleGeometry(0.22, 12).rotateX(-Math.PI / 2), tick = new THREE.BoxGeometry(0.06, 0.02, 0.35);
  const mint = new THREE.MeshBasicMaterial({ color: '#21b37a', depthTest: false }), blue = new THREE.MeshBasicMaterial({ color: '#2f62b0', depthTest: false });
  for (const st of room.seats) {
    if (st.level !== level) continue;
    const [s, t] = room.local(st.x, st.z), a = st.h + room.o.a, m = st.table != null ? mint : blue;
    const d = new THREE.Mesh(disc, m), k = new THREE.Mesh(tick, m);
    d.position.set(s, st.y - room.y + 0.02, t);
    k.position.set(s + Math.sin(a) * 0.3, st.y - room.y + 0.03, t + Math.cos(a) * 0.3);
    k.rotation.y = a;
    d.renderOrder = k.renderOrder = 10;
    g.add(d, k);
  }
  return g;
}

/**
 * &sit=<i>[,<j>…] on an interior: a player on each of those seats (Room.seats, the hub keys h<i>), posed as world/furniture.js
 * Seats.hold poses them; with &study=1 each one at a table studies there instead (activities/study/study.js at a desk),
 * a laptop and a book in turn.
 */
async function seatRun(list, room, scene, renderer, cam) {
  const [{ Avatar }, { DEFAULT_LOOK }] = await Promise.all([import('../src/player/avatar.js'), import('../src/player/look.js')]);
  const tops = ['#b8322a', '#2f62b0', '#e0a526', '#3f7a4a'], people = [];
  list.split(',').map(Number).forEach((i, k) => {
    const st = room.seats[i];
    if (!st) throw new Error('sit: seats 0 to ' + (room.seats.length - 1));
    const av = new Avatar({ ...DEFAULT_LOOK, name: 'P' + k, topColor: tops[k % tops.length], top: 'tee' }), [s, t] = room.local(st.x, st.z), a = st.h + room.o.a;
    av.root.position.set(s + Math.sin(a) * 0.06, st.y - room.y - 0.45, t + Math.cos(a) * 0.06);
    av.root.rotation.set(0, a, 0);
    scene.add(av.root);
    people.push(av);
  });
  const study = q.has('study');
  people.forEach((av, k) => {
    const st = room.seats[list.split(',').map(Number)[k]];
    if (study && st.table != null) av.studyProp(k % 2 ? 'book' : 'laptop', st.table - (st.y - 0.45));
  });
  for (let f = 0; f < 40; f++) {
    for (const av of people) {
      if (av.studyKind) av.animate(1 / 30, 'study');
      else av.animate(1 / 30, 'sit', 0, { bench: true });
      av.root.updateMatrixWorld(true);
    }
    renderer.render(scene, cam);
  }
}

/**
 * &sit=<seat key|bed> on a unit target: the player sat on that seat (activities/residences/seating.js seatsOf, e.g.
 * chair:0, sofa:0:1) or resting on the bed (restOf), posed as world/furniture.js Seats.hold poses them. Returns the spot.
 */
async function sitRun(q, { P, K, W, avatar, renderer, scene, cam }) {
  const { seatsOf, restOf } = await import('../src/activities/residences/seating.js');
  const key = q.get('sit'), st = key === 'bed' ? restOf(P) : seatsOf(P).find((x) => x.key === key);
  if (!st) throw new Error('sit: ' + ['bed', ...seatsOf(P).map((x) => x.key)].join(', '));
  const h = Math.atan2(st.f[0], -st.f[1]), dt = 1 / 30;
  if (key === 'bed') {
    const body = 1.62, x = (st.s - W / 2) * K + Math.sin(h) * body, z = -st.t * K + Math.cos(h) * body;
    avatar.root.position.set(x, st.y * K + 0.13, z);
    avatar.root.rotation.set(-Math.PI / 2, h, 0, 'YXZ');
  } else {
    avatar.root.position.set((st.s - W / 2) * K + Math.sin(h) * 0.06, st.y * K - 0.45, -st.t * K + Math.cos(h) * 0.06);
    avatar.root.rotation.set(0, h, 0);
  }
  scene.add(avatar.root);
  for (let i = 0; i < 40; i++) {
    if (key === 'bed') avatar.animate(dt, 'lie', 0, {});
    else avatar.animate(dt, 'sit', 0, { bench: true });
    avatar.root.updateMatrixWorld(true);
    renderer.render(scene, cam);
  }
  return st.key;
}

/** A derby's awards as the server gives them (server/derby.js awards): a Chinook trophy and the badge. */
const AWARD_ITEMS = [
  { k: 'award', id: 'trophy', ev: 'derby26', t: "Exam Break Derby '26", d: Date.UTC(2026, 11, 14), sp: 'chinook', kg: 11.4 },
  { k: 'award', id: 'badge', ev: 'derby26', t: "Exam Break Derby '26", d: Date.UTC(2026, 11, 14) },
];

/** Answers the events routes (server/events.js) for a stand-in derby at phase (soon, live or over), on a server clock set to match, and loads the list. */
/** Stand-in newsletter routes: issue No. 12 (ties, the anonymous loss, fresh records, race bests), this week's tally, eleven past issues and a Live view. */
async function fakeNewsletter(photos = false) {
  const { weekStart, weekKey, after } = await import('../src/net/topsclock.js');
  const now = Date.UTC(2026, 6, 16, 4), start = weekStart(now), last = after(start, -7);
  const r = (rank, name, v, o = {}) => ({ rank, name, v, ...o });
  const issue = {
    v: 1, kind: 'issue', n: 12, week: weekKey(last), from: last, to: start, at: start + 60e3,
    sections: [
      { id: 'rich', rows: [r(1, 'maya.k', 1_284_050), r(2, 'Koerner Ghost', 902_000), r(3, 'Andrew', 511_275)] },
      { id: 'peak', rows: [r(1, 'maya.k', 1_402_000), r(2, 'wreckbeach', 1_150_000), r(3, 'Koerner Ghost', 902_000)] },
      { id: 'casino', rows: [r(1, 'Priya', 48_000), r(1, 'Bus 99 Survivor', 48_000), r(3, 'Jordan', 21_500)] },
      { id: 'loss', c: 62_000, n: 3 },
      { id: 'fish', rows: [r(1, 'nitobe_fan', 214), r(2, 'Sophie L', 180), r(3, 'Kai', 97), r(3, 'Andrew', 97)] },
      { id: 'big', rows: [{ rank: 1, name: 'wreckbeach', item: 'chinook', kg: 19.4, fresh: 1 }] },
      { id: 'small', rows: [{ rank: 1, name: 'Kai', item: 'herring', kg: 0.04 }] },
      { id: 'rare', rows: [{ rank: 1, name: 'maya.k', item: 'lingcod', kg: 11.2, shiny: 1, fresh: 1 }] },
      { id: 'race', routes: [{ route: 'grandloop', ms: 388_400, rows: [{ name: 'Jordan' }] }, { route: 'stairs', ms: 41_700, rows: [{ name: 'Priya' }, { name: 'Kai' }] }] },
      { id: 'grads', rows: [{ rank: 1, name: 'maya.k' }, { rank: 1, name: 'Koerner Ghost' }] },
      ...(photos ? [{ id: 'photos', rows: [{ id: '00000000000000a1', name: 'Juniper', caption: 'Rose Garden at golden hour' }, { id: '00000000000000a2', name: 'Koerner Ghost' }, { id: '00000000000000a3', name: 'maya.k', caption: 'Wreck Beach stairs, all 473 of them' }] }] : []),
    ],
  };
  const tally = { ...issue, kind: 'tally', n: undefined, week: weekKey(start), from: start, to: after(start, 7), at: after(start, 3), sections: issue.sections.filter((s) => s.id !== 'peak') };
  const live = { ...tally, kind: 'live', at: now, sections: tally.sections.filter((s) => !['big', 'small', 'rare'].includes(s.id)) };
  const issues = Array.from({ length: 11 }, (_, i) => [12 - i, weekKey(after(last, -7 * i)), after(last, -7 * i + 7)]);
  const real = window.fetch;
  window.fetch = async (url, o) => {
    const u = new URL(url, location.href);
    if (!u.pathname.startsWith('/api/newsletter')) return real(url, o);
    const body = u.pathname.endsWith('/live') ? { now, live } : u.pathname.endsWith('/me') ? { hidden: false } : u.searchParams.has('n') ? { issue } : { now, issue, tally, issues };
    return new Response(JSON.stringify(body), { headers: { 'Content-Type': 'application/json', 'X-Server-Time': String(now) } });
  };
  await (await import('../src/net/newsletter.js')).loadNewsletter();
}

async function fakeEvents(phase) {
  const { EVENTS, titleOf, endOf } = await import('../src/activities/events/eventdata.js');
  const d = EVENTS[0], start = d.start, end = endOf(d);
  const now = phase === 'soon' ? start - (2 * 86400e3 + 4 * 3600e3 + 10 * 60e3) : phase === 'live' ? start + 12 * 60e3 + 50e3 : end + 3600e3;
  const ev = { id: d.id, kind: d.kind, name: d.name, title: titleOf(d), start, end, state: phase };
  const row = (name, kg, me = false, shiny = false) => ({ name, kg, shiny, me });
  const board = phase === 'soon' ? { n: 0, catches: 0, species: [], mine: { catches: 0, best: [] } } : {
    n: 14, catches: 63, mine: { catches: 9, best: [['chinook', 9.8, 2], ['coho', 4.1, 1], ['herring', 0.31, 5]] },
    species: [
      { id: 'chinook', rows: [row('maya.k', 11.4), row('Andrew', 9.8, true, true), row('Koerner Ghost', 7.2)] },
      { id: 'lingcod', rows: [row('wreckbeach', 8.6), row('Priya', 6.1)] },
      { id: 'coho', rows: [row('Andrew', 4.1, true), row('Sophie L', 3.9), row('Bus 99 Survivor', 3.3)] },
      { id: 'herring', rows: [row('nitobe_fan', 0.42), row('Jordan', 0.38), row('Kai', 0.35)] },
    ],
  };
  const real = window.fetch;
  window.fetch = async (url, o) => {
    const u = new URL(url, location.href);
    if (!u.pathname.startsWith('/api/events')) return real(url, o);
    const body = u.pathname.endsWith('/board') ? { event: ev, now, board } : { now, events: [ev], note: true };
    return new Response(JSON.stringify(body), { headers: { 'Content-Type': 'application/json', 'X-Server-Time': String(now) } });
  };
  await (await import('../src/net/events.js')).loadEvents();
}

/**
 * Your residence (?home=door[&site=<unit>@<building>], Brock Commons by default): your own unit's facade entrance (activities/residences/entrance.js) as it stands until
 * you first walk in, outlined (render/highlight.js, the pick's warmed hull material) under its column of light
 * (activities/races/beam.js), on a stand-in wall, beside the
 * minimap and the Map app with your door's house marker (ui/map.js homeIcon). The entrance's and outline's materials
 * are drawn once first, as the game's warm-up does, and the capture fails if the glowing door then compiles a program.
 */
async function home(spec) {
  const [{ entranceGeometry }, { decorMaterials }, { Highlight, outline }, { UNIT_PLANS }, { siteOf }, { Minimap, FullMap }] = await Promise.all([
    import('../src/activities/residences/entrance.js'), import('../src/activities/residences/roomlook.js'), import('../src/render/highlight.js'),
    import('../src/activities/residences/unitplan.js'), import('../src/activities/residences/homedata.js'), import('../src/ui/map.js'),
  ]);
  const { Beam } = await import('../src/activities/races/beam.js');
  if (spec === 'channel' || spec === 'arrive') return rapture(spec);
  if (spec === 'bar') return recallBar();
  if (spec.startsWith('furnish')) return furnishBar(spec.split('@')[1] || '');
  if (spec !== 'door') throw new Error('home views: door, channel, arrive, bar, furnish[@on|@touch]');
  const unit = siteOf(...(q.get('site') || 'brock').split('@')), w = SIZE, h = Math.round((SIZE * 10) / 16);
  const out = Object.assign(document.createElement('canvas'), { width: w, height: h, className: 'shot' });
  Object.assign(out.style, { width: w / devicePixelRatio + 'px', height: h / devicePixelRatio + 'px' });
  const renderer = new THREE.WebGLRenderer({ canvas: out, antialias: true, preserveDrawingBuffer: true });
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.setSize(w, h, false);
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#9fb6c9');
  const sun = new THREE.DirectionalLight('#fff4e2', 2.2);
  sun.position.set(-8, 14, 10);
  scene.add(new THREE.HemisphereLight('#cfdcec', '#7d7466', 1.1), sun, sun.target);
  const wallMat = new THREE.MeshStandardMaterial({ color: '#8a7a68', roughness: 0.9 }), groundMat = new THREE.MeshStandardMaterial({ color: '#9a9a92', roughness: 1 });
  const wall = new THREE.Mesh(new THREE.BoxGeometry(12, 7, 0.4).translate(0, 3.5, -0.2), wallMat), ground = new THREE.Mesh(new THREE.BoxGeometry(14, 0.1, 10).translate(0, -0.05, 3), groundMat);
  const cam = new THREE.PerspectiveCamera(55, w / h, 0.05, 100);
  cam.position.set(3.4, 1.7, 8.5);
  cam.lookAt(0, 2.4, 0);
  const hl = new Highlight(scene), beam = new Beam(scene), mats = [...decorMaterials().list, ...hl.materials, beam.mat];
  beam.u.uR.value = 0.8;
  const warm = mats.map((m) => Object.assign(new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 0.1), m), { frustumCulled: false }));
  warm.forEach((m, i) => m.position.set(i * 0.15, 1.6, 4));
  scene.add(wall, ground, ...warm);
  renderer.render(scene, cam);
  scene.remove(...warm);
  const warmed = renderer.info.programs.length;
  const door = new THREE.Group();
  door.add(new THREE.Mesh(entranceGeometry(UNIT_PLANS[unit.id].door[1]), decorMaterials().placed));
  scene.add(door);
  outline(door);
  beam.place({ x: 0, z: 0.6, base: 0, color: '#7fd8ff' });
  for (let i = 0; i < 3; i++) {
    hl.show(null, 0.05);
    renderer.render(scene, cam);
  }
  const compiled = renderer.info.programs.length - warmed;
  if (compiled) throw new Error('the glowing door compiled ' + compiled + ' programs the warm-up missed');
  stage.classList.add('model');
  stage.append(out);
  const box = document.createElement('div');
  box.style.cssText = 'display:flex;gap:16px;padding:16px;align-items:flex-start;background:#0d1620';
  box.innerHTML = '<canvas id="cap-mini" style="width:var(--ui-minimap);height:var(--ui-minimap);border-radius:50%"></canvas><div id="cap-map" style="width:420px;height:280px;position:relative"><canvas style="width:100%;height:100%"></canvas><div id="map-tip" hidden></div><div class="map-ctl" hidden></div></div>';
  stage.append(box);
  const img = { bounds: [-3000, -3000, 3000, 3000], paint: (g, x0, z0, x1, z1) => { g.fillStyle = '#e3e8d6'; g.fillRect(x0, z0, x1 - x0, z1 - z0); } };
  const [x, z, yaw] = unit.door, homeAt = { x: x - Math.sin(yaw) * 2.4, z: z - Math.cos(yaw) * 2.4, name: unit.building };
  const m = { player: { x: homeAt.x + 420, z: homeAt.z - 160, heading: Math.PI / 2 }, players: [], home: homeAt };
  new Minimap(document.getElementById('cap-mini'), img).draw(m, 0);
  const map = new FullMap(document.getElementById('cap-map'), img, { physics: { buildingAt: () => null }, places: [], markers: () => m });
  map.view = { x: homeAt.x + 200, z: homeAt.z - 80, k: 0.6 };
  map.draw();
  await frames(2);
  return { compiled };
}

/**
 * The home key's recall (?home=channel|arrive): two players on a plaza under the recall's column of light
 * (activities/residences/rapture.js): `channel` is the player 5 s into the 6 s channel, lifting, beside a peer just
 * starting; `arrive` is the player coming down 0.4 s into an arrival beside a peer landing just ahead of them. The
 * avatars and the column's material are drawn first, as the warm-up does, and the capture fails if the effect then
 * compiles a program. It also builds Brock Commons' room as recall.js does during the channel (roomlook.js
 * fineRoomSteps a slice at a time within units.js PREP_MS) and reports the frames it took, its longest frame and its longest slice.
 */
async function rapture(spec) {
  const [{ Rapture }, { Avatar }, { DEFAULT_LOOK }, { UNIT_PLANS }, { fineRoomSteps, roomMaterials }] = await Promise.all([
    import('../src/activities/residences/rapture.js'), import('../src/player/avatar.js'), import('../src/player/look.js'),
    import('../src/activities/residences/unitplan.js'), import('../src/activities/residences/roomlook.js'),
  ]);
  const w = SIZE, h = Math.round((SIZE * 10) / 16);
  const out = Object.assign(document.createElement('canvas'), { width: w, height: h, className: 'shot' });
  Object.assign(out.style, { width: w / devicePixelRatio + 'px', height: h / devicePixelRatio + 'px' });
  const renderer = new THREE.WebGLRenderer({ canvas: out, antialias: true, preserveDrawingBuffer: true });
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.setSize(w, h, false);
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#7f98b4');
  const sun = new THREE.DirectionalLight('#fff4e2', 1.6);
  sun.position.set(-8, 14, 10);
  scene.add(new THREE.HemisphereLight('#cfdcec', '#5d564c', 0.9), sun, sun.target);
  scene.add(new THREE.Mesh(new THREE.BoxGeometry(30, 0.1, 30).translate(0, -0.05, 0), new THREE.MeshStandardMaterial({ color: '#8d8a80', roughness: 1 })));
  const me = new Avatar({ ...DEFAULT_LOOK, name: 'Me' }), peer = new Avatar({ ...DEFAULT_LOOK, name: 'Mina', topColor: '#c8102e' });
  for (const [a, x] of [[me, -0.9], [peer, 1.3]]) {
    a.setVisible(true);
    a.tag.visible = false;
    a.root.position.set(x, 0, 0);
    a.root.rotation.y = 0.35;
    scene.add(a.root);
  }
  const cam = new THREE.PerspectiveCamera(50, w / h, 0.05, 2000);
  cam.position.set(0.4, 1.8, 7.4);
  cam.lookAt(0.2, 1.7, 0);
  const fx = new Rapture({ scene, net: null, self: () => me, avatarOf: (id) => (id === 'mina' ? peer : null) });
  const warm = fx.materials.map((m) => Object.assign(new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 0.1), m), { frustumCulled: false }));
  warm.forEach((m, i) => m.position.set(i * 0.15, 1.6, 3));
  scene.add(...warm);
  const dt = 1 / 60, pose = () => {
    for (const a of [me, peer]) {
      a.root.position.y = 0;
      a.animate(dt, 'idle', 0, { vel: new THREE.Vector3(), vy: 0 });
      a.root.updateMatrixWorld(true);
    }
  };
  for (let i = 0; i < 4; i++) {
    pose();
    renderer.render(scene, cam);
  }
  scene.remove(...warm);
  const warmed = renderer.info.programs.length;
  const run = (s) => {
    for (let t = 0; t < s; t += dt) {
      pose();
      fx.update(dt);
    }
  };
  if (spec === 'channel') {
    fx.play('me', 'c');
    run(4.4);
    fx.play('mina', 'c', false);
    run(0.6);
  } else {
    fx.play('mina', 'a', false);
    run(0.05);
    fx.play('me', 'a');
    run(0.4);
  }
  me.root.updateMatrixWorld(true);
  peer.root.updateMatrixWorld(true);
  renderer.render(scene, cam);
  const compiled = renderer.info.programs.length - warmed;
  if (compiled) throw new Error('the recall effect compiled ' + compiled + ' programs the warm-up missed');
  roomMaterials();
  const P = UNIT_PLANS.brock, it = fineRoomSteps(P, P.wall), PREP_MS = 1.5;
  let n = 0, slice = 0, frame = 0, total = 0, done = false;
  while (!done) {
    await frames(1);
    n++;
    const t0 = performance.now();
    while (performance.now() - t0 < PREP_MS) {
      const s0 = performance.now(), r = it.next(), d = performance.now() - s0;
      slice = Math.max(slice, d);
      if ((done = r.done)) break;
    }
    const f = performance.now() - t0;
    frame = Math.max(frame, f);
    total += f;
  }
  stage.classList.add('model');
  stage.append(out);
  return { compiled, lift: +(me.root.position.y).toFixed(2), prep: { frames: n, maxFrameMs: +frame.toFixed(2), maxSliceMs: +slice.toFixed(2), totalMs: Math.round(total) } };
}

/**
 * The top bar's house button (?home=bar) on a live key, ready and cooling down, and the channel's countdown pill 2.5 s
 * in, as residences/recall.js draws them over a stand-in HUD.
 */
async function recallBar() {
  const { Recall } = await import('../src/activities/residences/recall.js');
  document.body.insertAdjacentHTML('beforeend', '<div id="hud" style="position:fixed;inset:0;background:linear-gradient(#9fb6c9,#6f8597)"><div id="hud-btns"></div></div>');
  const hud = document.getElementById('hud'), bar = document.getElementById('hud-btns');
  bar.insertAdjacentHTML('beforeend', '<button class="hud-btn" type="button"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="7" y="3" width="10" height="18" rx="2"/></svg></button>');
  const units = { inside: false, glowing: true, prepare() {}, unprep() {} }, player = { pos: { x: 0, z: 0 }, vel: { x: 0, z: 0 }, heading: 0 };
  const make = (wait) => {
    const r = new Recall({ units, player, rapture: { play() {} }, request: async () => ({ ok: true }), playing: () => true, hud, bar });
    Object.defineProperty(r, 'unit', { get: () => ({ id: 'brock' }) });
    Object.defineProperty(r, 'cooling', { get: () => wait });
    return r;
  };
  const ready = make(0), cooling = make(204000);
  ready.start();
  ready.update(2.5);
  cooling.update(0);
  await frames(2);
}

/**
 * The decor button (?home=furnish) inside your own room with its live key, after the house button (disabled at home) on
 * the real top bar from index.html, as residences/furnish.js draws it; `@on` while decorating, `@touch` in the touch side
 * column (ui/touch.js; shoot with a phone viewport, e.g. --viewport 844x390). No renderer is made, so nothing compiles.
 */
async function furnishBar(view) {
  const [{ Recall }, { Furnish }, html] = await Promise.all([import('../src/activities/residences/recall.js'), import('../src/activities/residences/furnish.js'), fetch('index.html').then((r) => r.text())]);
  const hud = new DOMParser().parseFromString(html, 'text/html').getElementById('hud');
  hud.hidden = false;
  document.body.append(hud);
  document.body.style.background = 'linear-gradient(#c9b79c, #b9a588 58%, #8a6f52 58%, #7a6146)';
  const units = { inside: true, keyed: true, glowing: false, prepare() {}, unprep() {} }, player = { pos: { x: 0, z: 0 }, vel: { x: 0, z: 0 }, heading: 0 };
  const decor = { editing: view === 'on', start() { this.editing = true; }, stop() { this.editing = false; } };
  const recall = new Recall({ units, player, rapture: { play() {} }, request: async () => ({ ok: true }), playing: () => true, hud, bar: document.getElementById('hud-btns') });
  Object.defineProperty(recall, 'unit', { get: () => ({ id: 'brock' }) });
  Object.defineProperty(recall, 'cooling', { get: () => 0 });
  const furnish = new Furnish({ units, decor, playing: () => true, bar: document.getElementById('hud-btns'), after: recall.btn });
  recall.update(0);
  furnish.update();
  if (view === 'touch') {
    const { TouchControls } = await import('../src/ui/touch.js'), none = () => false;
    const t = new TouchControls({
      state: () => 'play', fight: { active: false }, fishing: { equipped: false }, sports: { ready: none }, fun: none, driving: none, bikeCallable: none, chatty: () => true,
      clubGear: { active: false, ads: false, list: [], weapon: { name: '' } }, look() {}, openMap() {}, phoneOut: none, putAway() {}, recall, recallHidden: () => units.inside, furnish,
    });
    t.update();
  }
  await frames(4);
  const btn = document.getElementById('decor-btn');
  if (view !== 'touch' && (btn.hidden || btn.previousElementSibling !== recall.btn)) throw new Error('the decor button is not shown after the house button');
  return { shown: view === 'touch' ? !document.querySelector('#touch [data-act="decor"]').hidden : !btn.hidden, on: decor.editing, title: btn.title, programs: 0 };
}

/** Stands in for poster images (GET /api/posters/:id) under `sel` in root: a different painted card each. */
function paintArt(root, sel) {
  const hues = [12, 200, 140, 280, 45, 330];
  root.querySelectorAll(sel).forEach((img, i) => {
    const cv = Object.assign(document.createElement('canvas'), { width: 96, height: 128 }), g = cv.getContext('2d'), h = hues[i % hues.length];
    g.fillStyle = 'hsl(' + h + ' 55% 82%)';
    g.fillRect(0, 0, 96, 128);
    g.fillStyle = 'hsl(' + ((h + 160) % 360) + ' 60% 45%)';
    g.beginPath();
    g.arc(48, 52, 28, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = 'hsl(' + h + ' 40% 30%)';
    g.fillRect(16, 96, 64, 10);
    img.src = cv.toDataURL();
  });
}
const frames = (n) => new Promise((done) => { const step = () => (n-- > 0 ? requestAnimationFrame(step) : done()); step(); });

/**
 * Aircraft (world/aircraft.js) at a moment of the shared schedule, over a stand-in sea and sky (?sky=<shot>[@view]):
 * `jet` a jet and its contrail from the ground (`@zoom` through a 1.5 degree lens, `@night` after dark), `heli` a
 * helicopter on its route, `seaplane` a floatplane's takeoff run (`@land` its landing flare), and `sweep`, which times
 * update over two hours of the schedule at 30 Hz, then draws the same two hours every 10 s, and reports the update's
 * cost, the most jets up at once, the most draws and triangles the aircraft add, and any program, geometry or texture
 * made after a first draw of everything (as the game's warm-up draws).
 */
async function skyShot(spec) {
  if (EVENT_SHOTS.includes(spec.split('@')[0])) return eventShot(spec);
  const [{ Aircraft }, A] = await Promise.all([import('../src/world/aircraft.js'), import('../src/world/aircraftdata.js')]);
  const [shot, view = ''] = spec.split('@'), w = SIZE, h = Math.round((SIZE * 9) / 16), night = view === 'night';
  const out = Object.assign(document.createElement('canvas'), { width: w, height: h, className: 'shot wide' });
  stage.append(out);
  const renderer = new THREE.WebGLRenderer({ canvas: out, antialias: true, preserveDrawingBuffer: true });
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.setSize(w, h, false);
  const horizon = new THREE.Color(night ? '#1b2433' : '#cfe2f2'), scene = new THREE.Scene();
  const bg = Object.assign(document.createElement('canvas'), { width: 2, height: 256 }), g = bg.getContext('2d'), grad = g.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0, night ? '#05080f' : '#4f86c2');
  grad.addColorStop(1, '#' + horizon.getHexString());
  g.fillStyle = grad;
  g.fillRect(0, 0, 2, 256);
  scene.background = new THREE.CanvasTexture(bg);
  scene.background.colorSpace = THREE.SRGBColorSpace;
  scene.fog = new THREE.Fog(horizon, 220, 1900);
  const sun = new THREE.DirectionalLight('#fff4e2', night ? 0.15 : 2.4);
  sun.position.set(-300, 500, 200);
  scene.add(new THREE.HemisphereLight('#cfdcec', '#40505a', night ? 0.15 : 1.2), sun);
  scene.add(new THREE.Mesh(new THREE.PlaneGeometry(40000, 40000).rotateX(-Math.PI / 2).translate(0, A.WATER, 0), new THREE.MeshStandardMaterial({ color: '#3d6a80', roughness: 0.35 })));
  const sky = { horizon: { value: horizon }, sunCol: { value: new THREE.Color('#fff1dc') } };
  const air = new Aircraft({ scene, sky }), cam = new THREE.PerspectiveCamera(view === 'zoom' ? 1.5 : 50, w / h, 0.1, 7000);
  const day = night ? 0 : 1, find = (make, ok) => {
    for (let k = 9000000 / (make === A.jet ? 1 : 100); ; k++) {
      const rec = make(k, {});
      if (rec && ok(rec)) return rec;
    }
  };
  const run = (t, n = 1) => {
    for (let i = 0; i < n; i++) air.update(1 / 60, { now: (t - (n - 1 - i) / 60) * 1000, camera: cam, day, weather: 'clear' });
  };
  const p = { x: 0, y: 0, z: 0, on: false, v: 0 };
  if (shot === 'jet') {
    const rec = find(A.jet, (r) => r.low && Math.abs(r.offset) < 9000), t = rec.start + rec.fly * 0.45;
    A.jetAt(rec, t - rec.start, p);
    cam.position.set(0, 3, 0);
    if (view === 'zoom') cam.lookAt(p.x, p.y, p.z);
    else {
      A.jetAt(rec, t - rec.start - 40, p);
      cam.lookAt(p.x, p.y * 0.85, p.z);
    }
    run(t, 4);
  } else if (shot === 'heli') {
    const rec = find(A.heli, (r) => r.route.name === 'helijet'), t = rec.start + rec.fly * 0.42, q = { x: 0, y: 0, z: 0 };
    A.heliAt(rec, t - rec.start, p);
    A.heliAt(rec, t - rec.start + 1, q);
    const dx = q.x - p.x, dz = q.z - p.z, l = Math.hypot(dx, dz);
    cam.position.set(p.x - (dz / l) * 45 + (dx / l) * 20, p.y - 14, p.z + (dx / l) * 45 + (dz / l) * 20);
    cam.lookAt(p.x, p.y, p.z);
    run(t, 6);
  } else if (shot === 'seaplane') {
    const land = view === 'land', rec = find(A.seaplane, (r) => r.arrive === land), touch = A.PHASES[0].s + A.PHASES[1].s;
    const t = rec.start + (land ? touch + 4 : rec.fly - touch - 5), q = { x: 0, y: 0, z: 0 };
    A.seaplaneAt(rec, t - rec.start, p);
    A.seaplaneAt(rec, t - rec.start + 1, q);
    const dx = q.x - p.x, dz = q.z - p.z, l = Math.hypot(dx, dz);
    const ahead = land ? -22 : 22;
    cam.position.set(p.x + (dz / l) * 30 + (dx / l) * ahead, A.WATER + 6, p.z - (dx / l) * 30 + (dz / l) * ahead);
    cam.lookAt(p.x - (dx / l) * 8, A.WATER + 3, p.z - (dz / l) * 8);
    run(t, 30);
  } else if (shot === 'sweep') {
    cam.position.set(1580, A.WATER + 3, -1900);
    cam.lookAt(1580, 400, -6000);
    const t0 = 9000000 * A.JETS.slot, steps = 2 * 3600 * 30, times = new Float32Array(steps), shown = [];
    air.update(1 / 30, { now: t0 * 1000, camera: cam, day: 1, weather: 'clear' });
    scene.traverse((o) => {
      shown.push([o, o.visible, o.frustumCulled]);
      o.visible = true;
      o.frustumCulled = false;
    });
    renderer.render(scene, cam);
    for (const [o, v, c] of shown) Object.assign(o, { visible: v, frustumCulled: c });
    const programs = renderer.info.programs.length, geometries = renderer.info.memory.geometries, textures = renderer.info.memory.textures;
    let most = 0, draws = 0, tris = 0;
    const seen = { jets: 0, heli: 0, seaplane: 0 }, opts = { now: 0, camera: cam, day: 1, weather: 'clear' };
    for (let i = 0; i < steps; i++) {
      opts.now = (t0 + i / 30) * 1000;
      const a = performance.now();
      air.update(1 / 30, opts);
      times[i] = performance.now() - a;
      most = Math.max(most, air.stats.jets);
      seen.jets += air.stats.jets > 0;
      seen.heli += air.stats.heli;
      seen.seaplane += air.stats.seaplane;
    }
    for (let i = 0; i < steps; i += 300) {
      opts.now = (t0 + i / 30) * 1000;
      air.update(1 / 30, opts);
      renderer.render(scene, cam);
      draws = Math.max(draws, renderer.info.render.calls - 2);
      tris = Math.max(tris, renderer.info.render.triangles - 4);
    }
    const sorted = times.slice().sort(), r3 = (v) => Math.round(v * 1000) / 1000;
    return {
      updateMs: { mean: r3(times.reduce((a, b) => a + b, 0) / steps), p99: r3(sorted[Math.floor(steps * 0.99)]), max: r3(sorted[steps - 1]) },
      mostJets: most, share: Object.fromEntries(Object.entries(seen).map(([k, v]) => [k, Math.round((v / steps) * 100) + '%'])),
      mostDraws: draws, mostTriangles: tris,
      afterWarm: { programs: renderer.info.programs.length - programs, geometries: renderer.info.memory.geometries - geometries, textures: renderer.info.memory.textures - textures },
      tier: (await import('../src/core/quality.js')).QUALITY.tier,
    };
  } else throw new Error('sky shots: jet[@zoom|@night], heli, seaplane[@land], sweep, ' + EVENT_SHOTS.join(', '));
  renderer.render(scene, cam);
  await frames(2);
  return { draws: renderer.info.render.calls, triangles: renderer.info.render.triangles, ...air.stats };
}

const EVENT_SHOTS = ['meteors', 'aurora', 'bioglow', 'snowfall', 'lightning', 'events'];

/**
 * A rare sky event (render/skyevents.js, core/gametime.js) forced on and drawn with the real sky dome (render/sky.js)
 * over the real ocean material (render/water.js, on a stand-in shore ramp) at a night or day hour (?sky=<shot>):
 * `meteors` looking up toward the radiant, `aurora` north over the North Shore ridges, `bioglow` along breaking surf,
 * `snowfall` a cold-front snowfall by day, `lightning` a thunderstorm at a strike's peak. `events` forces every event
 * and a thunderstorm on together and times SkyEvents.update (with skyEventsAt) over two hours of the server clock at
 * 30 Hz, then draws a frame every 10 s of it with the events on and off, and reports the update's cost, the worst
 * first roll of a new day's schedule, what the events add to a frame, and anything made after the first draw.
 */
async function eventShot(spec) {
  const [{ Sky }, { SkyEvents }, G, { oceanMaterial, updateWater }, { weatherMix }, { QUALITY }] = await Promise.all([import('../src/render/sky.js'),
    import('../src/render/skyevents.js'), import('../src/core/gametime.js'), import('../src/render/water.js'), import('../src/render/weathermix.js'), import('../src/core/quality.js')]);
  const [{ WATER }, { PAINT }] = await Promise.all([import('../src/render/water.js'), import('../src/render/paint.js')]);
  const [shot, view = ''] = spec.split('@'), w = SIZE, h = Math.round((SIZE * 9) / 16);
  const out = Object.assign(document.createElement('canvas'), { width: w, height: h, className: 'shot wide' });
  stage.append(out);
  const renderer = new THREE.WebGLRenderer({ canvas: out, antialias: true, preserveDrawingBuffer: true });
  renderer.setSize(w, h, false);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  const scene = new THREE.Scene(), sky = new Sky(scene), fx = new SkyEvents({ sky });
  await Promise.race([sky.clouds.loaded, new Promise((r) => setTimeout(r, 8000))]);
  const SEA = -1.1, shore = new THREE.DataTexture(new Uint8Array(256 * 256).map((_, i) => Math.round(Math.min(1, Math.max(0, ((i % 256) / 255) * 1.2 - 0.12 + Math.sin((i >> 8) * 0.09) * 0.03)) * 255)), 256, 256, THREE.RedFormat);
  shore.magFilter = shore.minFilter = THREE.LinearFilter;
  shore.needsUpdate = true;
  const ocean = oceanMaterial(), compile = ocean.onBeforeCompile;
  ocean.onBeforeCompile = (sh, r) => {
    compile(sh, r);
    sh.uniforms.uShoreTex = { value: shore };
    sh.uniforms.uShoreBox = { value: new THREE.Vector4(-40, -400, 1 / 200, 1 / 800) };
  };
  scene.add(new THREE.Mesh(new THREE.PlaneGeometry(40000, 40000, 40, 40).rotateX(-Math.PI / 2).translate(0, SEA, 0), ocean));
  const sand = new THREE.Mesh(new THREE.PlaneGeometry(400, 800).rotateX(-Math.PI / 2).rotateZ(0.05).translate(-210, SEA + 0.2, 0), new THREE.MeshStandardMaterial({ color: '#8f826a', roughness: 0.95 }));
  scene.add(sand);
  const cam = new THREE.PerspectiveCamera(60, w / h, 0.1, 7000), now0 = Date.UTC(2026, 11, 7, 20), clock = { t: now0 };
  const night = shot !== 'snowfall', hour = night ? 23.4 : 13, day = 200;
  const force = (ids) => G.forceSky(ids.map((id) => ({ id, start: now0 - 10 * 60000, end: now0 + 3 * 3600000 })));
  const step = (dt, weather, storm = false) => {
    updateWater(dt, clock.t / 1000 % 3600, weather);
    const lit = sky.update(dt, cam, cam.position, renderer, { hour, day, weather, shadows: false, storm });
    PAINT.uSkyTint.value.copy(sky.uniforms.horizon.value);
    fx.update(dt, { now: clock.t, day: lit.day, weather, storm });
    return lit;
  };
  const settle = (weather, storm, n = 90) => {
    for (let i = 0; i < n; i++) {
      clock.t += 1000 / 30;
      step(1 / 30, weather, storm);
    }
  };
  if (shot === 'meteors') {
    force(['meteors']);
    cam.position.set(0, 2, 0);
    cam.lookAt(new THREE.Vector3(0.45, 0.8, -0.4).add(cam.position));
    const fwd = cam.getWorldDirection(new THREE.Vector3()), A = sky.uniforms.meteorA.value, B = sky.uniforms.meteorB.value;
    settle('clear', false, 30);
    let best = { seen: -1, t: clock.t };
    for (let i = 0; i < 200000 && best.seen < 4; i++) {
      clock.t += 1000 / 30;
      fx.shower(clock.t, QUALITY.level === 0);
      let seen = 0;
      for (let j = 0; j < 4; j++) if (B[j].w > 0.5 && (A[j].x - B[j].x) ** 2 + (A[j].y - B[j].y) ** 2 + (A[j].z - B[j].z) ** 2 > 0.01 && B[j].x * fwd.x + B[j].y * fwd.y + B[j].z * fwd.z > 0.8) seen += A[j].w > 2 ? 2 : 1;
      if (seen > best.seen) best = { seen, t: clock.t };
    }
    clock.t = best.t;
    step(1 / 30, 'clear');
  } else if (shot === 'aurora') {
    force(['aurora']);
    cam.position.set(0, 3, 0);
    cam.lookAt(0, 3 + Math.tan(0.2) * 100, -100);
    settle('clear', false, 300);
  } else if (shot === 'bioglow') {
    force(view === 'off' ? [] : ['bioglow']);
    cam.position.set(8, SEA + 2.6, 70);
    cam.lookAt(34, SEA, 5);
    settle('clear', false, 300);
  } else if (shot === 'snowfall') {
    force(['snowfall']);
    cam.position.set(-30, 4, 40);
    cam.lookAt(40, 2, -20);
    const weather = weatherMix(clock.t);
    settle(weather, false, 120);
    if (G.weatherAt(clock.t).event !== 'snowfall') throw new Error('the forced snowfall did not set the weather');
  } else if (shot === 'lightning') {
    G.forceSky([]);
    cam.position.set(0, 3, 0);
    cam.lookAt(0, 60, -100);
    settle('rain', true, 60);
    const L = (await import('../src/core/skydata.js')).SKY_LOOK.lightning;
    let k = Math.floor(clock.t / L.slot) + 1;
    while (!fx.bolt(k) || fx.bolt(k).a < 1) k++;
    clock.t = fx.bolt(k).at + 95;
    const az = fx.bolt(k).az;
    cam.lookAt(Math.sin(az) * 100, 3 + 30, -Math.cos(az) * 100);
    step(1 / 30, 'rain', true);
  } else if (shot === 'events') {
    cam.position.set(0, 3, 0);
    cam.lookAt(0.3, 3.4, -1);
    force(['meteors', 'aurora', 'bioglow']);
    step(1 / 30, 'clear', true);
    renderer.render(scene, cam);
    const programs = renderer.info.programs.length, geometries = renderer.info.memory.geometries, textures = renderer.info.memory.textures;
    const steps = 2 * 3600 * 30, times = new Float32Array(steps), weather = { clear: 0.7, rain: 0.3 };
    let most = 0;
    for (let i = 0; i < steps; i++) {
      clock.t = now0 + (i * 1000) / 30;
      const a = performance.now();
      fx.update(1 / 30, { now: clock.t, day: 0, weather, storm: true });
      times[i] = performance.now() - a;
      most = Math.max(most, fx.stats.meteors);
    }
    const sorted = times.slice().sort(), r3 = (v) => Math.round(v * 1000) / 1000;
    let control = 0, junk = 0;
    for (let i = 0; i < steps; i++) {
      const a = performance.now();
      junk += Math.sqrt(i);
      control = Math.max(control, performance.now() - a);
    }
    let roll = 0;
    for (let d = 0; d < 30; d++) {
      const a = performance.now();
      G.weatherAt(now0 + (400 + d) * 86400000);
      roll = Math.max(roll, performance.now() - a);
    }
    const U = sky.uniforms, gl = renderer.getContext(), px = new Uint8Array(4), modes = ['off', 'aurora', 'meteors', 'bioglow', 'lightning', 'on'], ms = Object.fromEntries(modes.map((m) => [m, []]));
    for (let i = 0; i < 16 * modes.length; i++) {
      const mode = modes[i % modes.length];
      clock.t = now0 + Math.floor(i / modes.length) * 10000;
      fx.update(1 / 30, { now: clock.t, day: 0, weather, storm: true });
      const keep = { aurora: U.auroraVis.value, meteors: U.meteorVis.value, lightning: Math.max(U.flash.value, 1) };
      U.auroraVis.value = mode === 'aurora' || mode === 'on' ? keep.aurora : 0;
      U.meteorVis.value = mode === 'meteors' || mode === 'on' ? keep.meteors : 0;
      U.flash.value = mode === 'lightning' || mode === 'on' ? keep.lightning : 0;
      WATER.uBio.value = mode === 'bioglow' || mode === 'on' ? 1 : 0;
      const a = performance.now();
      for (let r = 0; r < 4; r++) renderer.render(scene, cam);
      gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
      ms[mode].push((performance.now() - a) / 4);
    }
    const med = (v) => r3(v.sort((x, y) => x - y)[v.length >> 1]), drawn = Object.fromEntries(modes.map((m) => [m, med(ms[m])]));
    return {
      tier: QUALITY.tier, updateMs: { mean: r3(times.reduce((a, b) => a + b, 0) / steps), p99: r3(sorted[Math.floor(steps * 0.99)]), max: r3(sorted[steps - 1]), over4: times.filter((t) => t > 4).length, emptyLoopMax: r3(control + junk * 0) },
      mostMeteors: most, newDayRollMaxMs: r3(roll), drawMedianMs: drawn, draws: renderer.info.render.calls,
      afterWarm: { programs: renderer.info.programs.length - programs, geometries: renderer.info.memory.geometries - geometries, textures: renderer.info.memory.textures - textures },
    };
  }
  renderer.render(scene, cam);
  await frames(2);
  return { hour, live: G.skyEventsAt(clock.t).map((e) => e.id).join(' ') || 'none', weather: shot === 'snowfall' ? G.weatherAt(clock.t).label : shot === 'lightning' ? 'Thunderstorm' : 'Clear', look: Object.fromEntries(Object.entries(fx.look).map(([k, v]) => [k, Math.round(v * 100) / 100])), flash: Math.round(fx.flash * 100) / 100, meteors: fx.stats.meteors };
}

async function model(spec) {
  const at = spec.indexOf(':'), kind = at < 0 ? spec : spec.slice(0, at), id = at < 0 ? '' : spec.slice(at + 1);
  if (!MODEL[kind]) throw new Error('model kinds: ' + Object.keys(MODEL).join(', '));
  const shot = await MODEL[kind](id);
  const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(24, 1, 0.01, 50), lights = new LightRig();
  lights.set(LIGHTS.studio);
  lights.aim(0.7);
  scene.add(lights.group, shot.object);
  shot.object.updateMatrixWorld(true);
  frame(cam, new THREE.Box3().setFromObject(shot.object), shot.view);
  const out = Object.assign(document.createElement('canvas'), { width: SIZE, height: SIZE, className: 'shot' });
  stage.classList.add('model');
  stage.append(out);
  await draw(out, scene, cam, LIGHTS.studio);
}

/**
 * The ball fight's knockout puff (?fight=puff[&season=snow|leaf|balloon|petal]): a knocked-out peer on a stand-in pitch
 * as their seasonal puff (FightFx.puff, activities/ballfight/fightlook.js) goes up where the body leaves for its respawn
 * point. The scene is drawn first with the fight's effects in it, as the warm-up does, and the capture fails if the
 * puff then compiles a program. stats: programs compiled by the puff (0) and the particles it drew.
 */
async function fightPuff() {
  const [{ FightFx }, { SKINS, skinWeights }, { Avatar }, { DEFAULT_LOOK }] = await Promise.all([
    import('../src/activities/ballfight/fightlook.js'), import('../src/activities/ballfight/fightdata.js'), import('../src/player/avatar.js'), import('../src/player/look.js'),
  ]);
  const w = SIZE, h = Math.round((SIZE * 10) / 16);
  const out = Object.assign(document.createElement('canvas'), { width: w, height: h, className: 'shot' });
  Object.assign(out.style, { width: w / devicePixelRatio + 'px', height: h / devicePixelRatio + 'px' });
  const renderer = new THREE.WebGLRenderer({ canvas: out, antialias: true, preserveDrawingBuffer: true });
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.setSize(w, h, false);
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#9fbcd8');
  const sun = new THREE.DirectionalLight('#fff4e2', 1.6);
  sun.position.set(-8, 14, 10);
  scene.add(new THREE.HemisphereLight('#cfdcec', '#5d564c', 0.9), sun, sun.target);
  scene.add(new THREE.Mesh(new THREE.BoxGeometry(30, 0.1, 30).translate(0, -0.05, 0), new THREE.MeshStandardMaterial({ color: '#56703f', roughness: 1 })));
  const peer = new Avatar({ ...DEFAULT_LOOK, name: 'Mina', topColor: '#c8102e' });
  peer.setVisible(true);
  peer.tag.visible = false;
  scene.add(peer.root);
  const fx = new FightFx(scene);
  const cam = new THREE.PerspectiveCamera(50, w / h, 0.05, 2000);
  cam.position.set(0.6, 1.6, 4.6);
  cam.lookAt(0, 0.9, 0);
  const season = q.get('season') || 'snow', weights = skinWeights(SKINS.findIndex((k) => k.id === season) + 0.5);
  const dt = 1 / 60;
  for (let i = 0; i < 4; i++) {
    peer.animate(dt, 'idle', 0, { vel: new THREE.Vector3(), vy: 0 });
    peer.root.updateMatrixWorld(true);
    renderer.render(scene, cam);
  }
  fx.update(dt);
  peer.flop(null);
  for (let i = 0; i < 30; i++) peer.animate(dt, 'idle', 0, { vel: new THREE.Vector3(), vy: 0 });
  peer.root.updateMatrixWorld(true);
  renderer.render(scene, cam);
  const warmed = renderer.info.programs.length;
  fx.puff(peer.root.position, weights);
  for (let i = 0; i < 12; i++) fx.update(dt);
  const particles = fx.parts.length;
  renderer.render(scene, cam);
  const compiled = renderer.info.programs.length - warmed;
  if (compiled) throw new Error('the knockout puff compiled ' + compiled + ' programs the warm-up missed');
  stage.classList.add('model');
  stage.append(out);
  await frames(2);
  return { compiled, particles };
}

/**
 * The sky-event fish (activities/fishing/eventfish.js) on the catch view (?fish=events): each one plain over its shiny
 * finish, with the fishing materials drawn first on stock catches as the boot warm-up does (fishing.materials), and the
 * capture fails if an event fish then compiles a program. stats: programs compiled by them (0) and the shapes built.
 */
async function fishEvents() {
  const [{ LootModels, CatchView }, { BY_ID }, { EVENT_FISH }] = await Promise.all([import('../src/activities/fishing/fishmodels.js'), import('../src/activities/fishing/fishloot.js'), import('../src/activities/fishing/eventfish.js')]);
  const w = SIZE, h = Math.round((SIZE * 10) / 16);
  const out = Object.assign(document.createElement('canvas'), { width: w, height: h, className: 'shot' });
  Object.assign(out.style, { width: w / devicePixelRatio + 'px', height: h / devicePixelRatio + 'px' });
  const renderer = new THREE.WebGLRenderer({ canvas: out, antialias: true, preserveDrawingBuffer: true });
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.setSize(w, h, false);
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#1c2a3e');
  const sun = new THREE.DirectionalLight('#dfe8ff', 1.4);
  sun.position.set(-4, 8, 10);
  scene.add(new THREE.HemisphereLight('#b8c8e0', '#2a3040', 1.1), sun, sun.target);
  const models = new LootModels(renderer, BY_ID);
  const views = Array.from({ length: EVENT_FISH.length * 2 }, () => new CatchView(models, scene));
  const cam = new THREE.PerspectiveCamera(40, w / h, 0.05, 100);
  cam.position.set(0, 0, 4.2);
  cam.lookAt(0, 0, 0);
  const stock = [[BY_ID.coho, false], [BY_ID.coho, true], [BY_ID.herring, true]];
  stock.forEach(([it, shiny], i) => { views[i].show(it, it.cm[1], shiny); views[i].place(new THREE.Vector3(i - 1, 0.5, 0), 0.4); });
  renderer.render(scene, cam);
  const warmed = renderer.info.programs.length, built = models.cache.size;
  EVENT_FISH.forEach((it, i) => [false, true].forEach((shiny, row) => {
    const v = views[i + row * EVENT_FISH.length];
    v.show(it, it.cm[1], shiny);
    v.place(new THREE.Vector3((i - (EVENT_FISH.length - 1) / 2) * 1.05, row ? -0.25 : 1.05, 0), 0.6 + i);
  }));
  renderer.render(scene, cam);
  const compiled = renderer.info.programs.length - warmed;
  if (compiled) throw new Error('the sky-event fish compiled ' + compiled + ' programs the warm-up missed');
  stage.classList.add('model');
  stage.append(out);
  await frames(2);
  return { compiled, fish: EVENT_FISH.map((it) => it.id), shapes: models.cache.size - built };
}

/**
 * Mushroom targeting (?fungi=<step>, activities/foraging/fungitarget.js): a player among three clusters, two side by
 * side ahead and one at their heels, as the faced pick (core/interact.js) chooses and render/highlight.js outlines the
 * winner alone. step: 'left' (aiming at the chanterelle), 'right' (turning to the oyster), 'gap' (aiming between them,
 * held from 'left'), 'harvest' (the chanterelle picked: the outline moves on) or 'touch' (no aim: the camera follows the
 * walk straight ahead). The scene and the highlight materials are warmed first, as at boot (core/perf.js warmUp), and
 * the capture fails if selecting, switching or clearing a cluster compiles a program. stats: the selected cluster, the
 * prompt and programs compiled (0).
 */
async function fungiTarget(step) {
  const [{ makeCluster, hashString, random, clusterProxy, dropProxy }, { clusterParts, inReach, candidates }, { BY_ID }, { Highlight }, { pick }, { warmUp }] = await Promise.all([
    import('../src/activities/foraging/fungimodel.js'), import('../src/activities/foraging/fungitarget.js'), import('../src/activities/foraging/fungiloot.js'),
    import('../src/render/highlight.js'), import('../src/core/interact.js'), import('../src/core/perf.js'),
  ]);
  const w = SIZE, h = Math.round((SIZE * 10) / 16);
  const out = Object.assign(document.createElement('canvas'), { width: w, height: h, className: 'shot' });
  Object.assign(out.style, { width: w / devicePixelRatio + 'px', height: h / devicePixelRatio + 'px' });
  const renderer = new THREE.WebGLRenderer({ canvas: out, antialias: true, preserveDrawingBuffer: true });
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.setSize(w, h, false);
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#9fbcd8');
  const sun = new THREE.DirectionalLight('#fff4e2', 1.6);
  sun.position.set(-6, 12, 8);
  scene.add(new THREE.HemisphereLight('#cfdcec', '#4a5a3a', 1.1), sun, sun.target);
  scene.add(new THREE.Mesh(new THREE.BoxGeometry(20, 0.1, 20).translate(0, -0.05, 0), new THREE.MeshStandardMaterial({ color: '#4f6b3a', roughness: 1 })));
  const me = new THREE.Mesh(new THREE.CapsuleGeometry(0.28, 1.1, 4, 10).translate(0, 0.83, 0), new THREE.MeshStandardMaterial({ color: '#c8102e', roughness: 0.7 }));
  scene.add(me);
  const group = new THREE.Group();
  scene.add(group);
  const plant = (id, x, z) => {
    const spawn = { id, x, z, y0: 0, spec: BY_ID[id] };
    const root = makeCluster(spawn.spec, 0.5, random(hashString(id + ':model')));
    root.position.set(x, 0.04, z);
    root.updateMatrixWorld(true);
    spawn.parts = clusterParts(root);
    group.add((spawn.root = root));
    return spawn;
  };
  const L = plant('chanterelle', -0.38, -1.3), R = plant('oyster', 0.38, -1.1), heel = plant('shaggy', -0.3, 0.6);
  let spawns = [L, R, heel];
  const highlight = new Highlight(scene), pos = { x: 0, y: 0, z: 0 };
  const cam = new THREE.PerspectiveCamera(50, w / h, 0.05, 200);
  const view = (dir) => {
    cam.position.set(-dir.x * 0.9 - dir.z * 1.1, 3.4, -dir.z * 0.9 + dir.x * 1.1);
    cam.lookAt(dir.x * 0.8, 0, dir.z * 0.8);
    cam.updateMatrixWorld(true);
  };
  const toward = (x, z) => { const l = Math.hypot(x, z); return { x: x / l, z: z / l }; };
  view({ x: 0, z: -1 });
  scene.updateMatrixWorld(true);
  await warmUp(renderer, scene, cam, { shadows: false, materials: highlight.materials });
  renderer.render(scene, cam);
  const warmed = renderer.info.programs.length;
  let target = null;
  const frame = (dir) => {
    view(dir);
    target = pick(candidates(inReach(spawns, pos), '<kbd>E</kbd>', (s) => { spawns = spawns.filter((x) => x !== s); s.root.visible = false; dropProxy(s); }, (s) => clusterProxy(s, group)), pos, dir, target?.key);
    highlight.show(target?.hl, 1 / 60);
    scene.updateMatrixWorld(true);
    renderer.render(scene, cam);
  };
  const steps = { left: [toward(-0.38, -1.3)], right: [toward(-0.38, -1.3), toward(0.38, -1.1)], gap: [toward(-0.38, -1.3), { x: 0, z: -1 }], harvest: [toward(-0.38, -1.3), 'E', toward(-0.38, -1.3)], touch: [{ x: 0, z: -1 }] }[step || 'left'];
  if (!steps) throw new Error('fungi steps: left, right, gap, harvest, touch');
  for (const s of [toward(0.38, -1.1), toward(-0.38, -1.3)]) frame(s);
  target = null;
  for (const s of steps) {
    if (s === 'E') target?.act();
    else for (let i = 0; i < 3; i++) frame(s);
  }
  const compiled = renderer.info.programs.length - warmed;
  if (compiled) throw new Error('selecting, switching or clearing a cluster compiled ' + compiled + ' programs the warm-up missed');
  stage.classList.add('model');
  stage.append(out);
  await frames(2);
  return { selected: target?.key.id ?? null, prompt: target?.prompt ?? null, compiled };
}

/**
 * NPC talk rim (?npcrim=<lie[@deg]|sit|stand>): one cast NPC (npc/cast.js) on a stand-in lawn, Ray lying on his towel
 * at a heading in degrees, a seated or a standing control, with the player beside the body facing its middle. The cast's
 * talk pick (Cast.nearest) chooses the target and render/highlight.js draws its rim from the same pose-aware body axis
 * (core/interact.js bodyAxis). The cast and highlight materials are warmed first, and the capture fails if the NPC isn't
 * selected or the rim compiles a program. stats: the selected NPC, its pose and programs compiled (0).
 */
async function npcRim(arg) {
  const [{ Cast, castLook, beachLook }, { Highlight }, { bodyAxis }, { warmUp }] = await Promise.all([
    import('../src/npc/cast.js'), import('../src/render/highlight.js'), import('../src/core/interact.js'), import('../src/core/perf.js'),
  ]);
  const [act, deg] = (arg || 'lie').split('@'), heading = ((+deg || 0) * Math.PI) / 180;
  if (!['lie', 'sit', 'stand'].includes(act)) throw new Error('npcrim poses: lie[@deg], sit, stand');
  const w = SIZE, h = Math.round((SIZE * 10) / 16);
  const out = Object.assign(document.createElement('canvas'), { width: w, height: h, className: 'shot' });
  Object.assign(out.style, { width: w / devicePixelRatio + 'px', height: h / devicePixelRatio + 'px' });
  const renderer = new THREE.WebGLRenderer({ canvas: out, antialias: true, preserveDrawingBuffer: true });
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.setSize(w, h, false);
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#9fbcd8');
  const sun = new THREE.DirectionalLight('#fff4e2', 1.6);
  sun.position.set(-6, 12, 8);
  scene.add(new THREE.HemisphereLight('#cfdcec', '#4a5a3a', 1.1), sun, sun.target);
  scene.add(new THREE.Mesh(new THREE.BoxGeometry(20, 0.1, 20).translate(0, -0.05, 0), new THREE.MeshStandardMaterial({ color: '#4f6b3a', roughness: 1 })));
  const player = { pos: new THREE.Vector3() }, eye = new THREE.Object3D();
  const cast = new Cast({ scene, player, camera: eye }, 4);
  const spec = { lie: ['Ray', beachLook(78, null, '#f1ece2'), '#9fb8d6'], sit: ['Jade', beachLook(71, '#1f8a8a', '#1f8a8a'), '#e86a33'], stand: ['Theo', castLook(47, '#e86a33', '#1d2430'), null] }[act];
  const n = cast.add({ x: 0, z: 0, heading, act, look: spec[1], seat: act === 'sit' ? 0.12 : 0, name: spec[0], lines: ['Hi.'] });
  if (spec[2]) {
    const back = act === 'lie' ? -0.85 : 0.15, towel = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.025, 1.9), new THREE.MeshStandardMaterial({ color: spec[2], roughness: 0.9 }));
    towel.position.set(Math.sin(heading) * back, 0, Math.cos(heading) * back);
    towel.rotation.y = heading;
    scene.add(towel);
  }
  const b = bodyAxis(n), side = { x: Math.cos(heading), z: -Math.sin(heading) };
  player.pos.set(b.x + side.x * 1.6, 0, b.z + side.z * 1.6);
  const me = new THREE.Mesh(new THREE.CapsuleGeometry(0.28, 1.1, 4, 10).translate(0, 0.83, 0), new THREE.MeshStandardMaterial({ color: '#c8102e', roughness: 0.7 }));
  me.position.copy(player.pos);
  scene.add(me);
  eye.position.set(player.pos.x, 1.6, player.pos.z);
  eye.lookAt(b.x, 1.6, b.z);
  eye.updateMatrixWorld(true);
  const highlight = new Highlight(scene);
  const cam = new THREE.PerspectiveCamera(45, w / h, 0.05, 200);
  cam.position.set(b.x + 1.8, 3.8, b.z + 2.8);
  cam.lookAt(b.x, 0.4, b.z);
  cam.updateMatrixWorld(true);
  cast.update(1 / 60, true);
  cast.bodies.people.frustumCulled = false;
  scene.updateMatrixWorld(true);
  await warmUp(renderer, scene, cam, { shadows: false, materials: [...highlight.materials, ...cast.materials] });
  renderer.render(scene, cam);
  const warmed = renderer.info.programs.length;
  let picked = null;
  for (let i = 0; i < 4; i++) {
    cast.update(1 / 60, true);
    picked = cast.nearest;
    highlight.show(picked ? { person: picked } : null, 1 / 60);
    scene.updateMatrixWorld(true);
    renderer.render(scene, cam);
  }
  if (picked !== n) throw new Error(spec[0] + ' (' + act + ') was not selected for talk');
  const compiled = renderer.info.programs.length - warmed;
  if (compiled) throw new Error('the talk rim compiled ' + compiled + ' programs the warm-up missed');
  stage.classList.add('model');
  stage.append(out);
  await frames(2);
  return { selected: picked.name, act, heading: +deg || 0, centre: [+b.x.toFixed(2), +b.y.toFixed(2), +b.z.toFixed(2)], axis: [+b.ax.toFixed(2), b.ay, +b.az.toFixed(2)], len: +b.len.toFixed(2), compiled };
}

/**
 * A boat's sway seen through the real CameraRig.update (?boat=<driver|passenger|remote>[@<shake %>][!tp]): a rowboat-sized
 * hull floats on flat water under the real Driving.float, in 1/60 s steps drawn through a Track at a 144 Hz display
 * (main.js frame()); `remote` instead samples a remote driver's 12 Hz packets with net.js. The view is first person
 * from the seat (third person with !tp) with the Shake setting at <shake> % (0: off). The shot is a strip across the
 * run; stats: the per-frame camera pitch and roll (rad, `trace`), frames the view held still, the worst frame step
 * over the p95 step (`jump`), the slowest rig.update plus draw (`maxMs`) and programs compiled after the warm-up (0).
 */
async function boatSway(spec) {
  const [, kind = 'driver', shakePct = '0', tp] = spec.match(/^(driver|passenger|remote)?(?:@(\d+))?(!tp)?$/) || [];
  if (!spec.match(/^(driver|passenger|remote)?(?:@(\d+))?(!tp)?$/)) throw new Error('boat=<driver|passenger|remote>[@<shake %>][!tp]');
  const [{ CameraRig, BASE_FOV }, { Driving }, { DRIVE }, { FixedStep, Track, STEP }, { sample }, { warmUp }] = await Promise.all([
    import('../src/player/camera.js'), import('../src/player/driving.js'), import('../src/world/vehicledata.js'), import('../src/core/fixedstep.js'), import('../src/net/net.js'), import('../src/core/perf.js'),
  ]);
  const W = 320, H = 180, HZ = 144, SECS = 3, shake = +shakePct, wall = performance.now.bind(performance);
  let clock = 0;
  Object.defineProperty(performance, 'now', { value: () => clock, configurable: true });
  const T = { z0: -1.8, z1: 1.8, W: 1.4, H: 0.62, L: 3.6, spec: { ...DRIVE.rowboat, camDist: 6.2, camH: 1.7 }, seats: [{ x: 0, y: 0.3, z: -0.4, eye: [0, 1.05, -0.4] }, { x: 0, y: 0.3, z: 0.7, eye: [0, 1.05, 0.7] }] };
  const it = { T, slot: 1, x: 0, y: 0, z: 0, a: 0.4, pitch: 0, roll: 0, vx: 0, vz: 0, on: true, driver: null, pax: [null, null] };
  const d = new Driving({ vehicles: { kinds: [], items: [], solid() {}, pose() {}, seatAt: (o, s, out) => out.set(o.x, o.y, o.z) }, physics: { groundAt: () => -9 }, water: () => ({ level: 0 }), tip() {}, sound: {}, player: { pos: new THREE.Vector3(), vel: new THREE.Vector3() }, avatar: { queue() {}, root: new THREE.Object3D() } });
  Object.assign(d, { it, S: T.spec, idx: 0, turn: 0, net: [1, 0, 0, 0, 0, 0], touch: () => [-1, -1, -1], wash() {} });
  const weave = (t) => {
    d.turn = 0.35 * Math.sin(t * 0.6);
    d.vx = Math.sin(it.a) * 2;
    d.vz = Math.cos(it.a) * 2;
  };
  const m4 = new THREE.Matrix4(), _e = new THREE.Euler(0, 0, 0, 'YXZ'), _q = new THREE.Quaternion(), ONE = new THREE.Vector3(1, 1, 1), UP = new THREE.Vector3(0, 1, 0), _p = new THREE.Vector3();
  const matrix = () => m4.compose(_p.set(it.x, it.y - 0.04, it.z), _q.setFromEuler(_e.set(it.pitch, it.a, it.roll, 'YXZ')), ONE);
  const vehicles = {
    view(o, eye, tilt, seat = 0) {
      eye.fromArray(T.seats[seat].eye).applyMatrix4(matrix());
      return tilt.setFromEuler(_e.set(o.pitch, o.a, o.roll, 'YXZ')).multiply(_q.setFromAxisAngle(UP, -o.a));
    },
    cockpit() {},
  };
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#bcd3e2');
  scene.add(new THREE.HemisphereLight('#e8f0f8', '#5a6b70', 1.6));
  const sun = new THREE.DirectionalLight('#fff4e2', 2);
  sun.position.set(20, 40, 10);
  scene.add(sun);
  const water = new THREE.Mesh(new THREE.PlaneGeometry(400, 400).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#3f6f86', roughness: 0.4 }));
  const hull = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.5, 3.6).translate(0, 0.05, 0), new THREE.MeshStandardMaterial({ color: '#e9e4da', roughness: 0.7 }));
  hull.matrixAutoUpdate = false;
  scene.add(water, hull);
  const post = new THREE.MeshStandardMaterial({ color: '#4b3a2a', roughness: 1 });
  for (let i = 0; i < 9; i++) {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.25, 4, 8).translate(0, 2, 0), post);
    m.position.set(Math.sin(0.4 + (i - 4) * 0.12) * 40, 0, Math.cos(0.4 + (i - 4) * 0.12) * 40);
    scene.add(m);
  }
  const P = { pos: new THREE.Vector3(), vel: new THREE.Vector3(), heading: it.a, grounded: true, riding: false, swimming: false, crouch: 0, slide: 0 };
  const D = { it, idx: kind === 'passenger' ? 1 : 0, speed: 0, steer: 0, S: T.spec };
  P.driving = D;
  const camera = new THREE.PerspectiveCamera(BASE_FOV, W / H, 0.05, 2000);
  const cam = { yaw: it.a + Math.PI, pitch: 0, view: tp ? 1 : 0, fpView: !tp, ads: 0, shoulder: 1, lastMouse: 0 };
  const none = () => null, avatar = { setVisible() {}, hide() {}, show() {}, tag: {}, land: 0, w: { ground: 1, swim: 0 } };
  const rig = new CameraRig({
    camera, cam, player: P, avatar, baseFov: BASE_FOV, views: [{ fp: true }, { dist: 6, side: 0 }], bike: { speed: 0 },
    settings: { shake: shake > 0, shakeAmt: shake, fov: BASE_FOV, speedFx: 'full' }, knockcam: { active: false }, clubGear: { aiming: false, active: false, zoomed: false },
    vehicles, interiors: { inside: false, open: new Map() },
    physics: { solidAt: () => false, terrainAt: () => -9, groundAt: () => -9, contains: () => false },
    state: () => 'play', selfie: none, drone: none, focus: none, held: none, speedFov: () => 0, speed: () => 0, surge: () => 0, fpArms: () => false,
    flip: () => 0, rolling: () => false, tumble: () => null,
  });
  const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
  renderer.setSize(W, H, false);
  const packets = [];
  if (kind === 'remote') {
    const send = new FixedStep();
    let sentAt = -1e9;
    for (let t = 0; t < SECS * 1000; t += 1000 / 60) {
      clock = t;
      for (let i = send.advance(1 / 60); i > 0; i--) {
        weave(t / 1000);
        d.float(d, STEP);
      }
      d.sync();
      if (t - sentAt >= 1000 / 12) {
        sentAt = t;
        packets.push({ at: t + 55, s: { t, x: it.x, y: it.y, z: it.z, heading: it.a, mode: 'drive', speed: 2, tp: 0, drive: [...d.net], pose: 0, act: 0, light: false, tilt: 0 } });
      }
    }
    Object.assign(it, { x: 0, y: 0, z: 0, a: 0.4, pitch: 0, roll: 0 });
  }
  const fixed = new FixedStep(), track = new Track((v) => { v.length = 0; v.push(it.x, it.y, it.z, it.a, it.pitch, it.roll); }, (v) => { [it.x, it.y, it.z, it.a, it.pitch, it.roll] = v; }, { angles: [3] });
  const net = { buf: [], off: null, snap: false }, peer = { state: null };
  const draw = () => {
    hull.matrix.copy(matrix());
    hull.matrixWorldNeedsUpdate = true;
    camera.updateMatrixWorld(true);
    renderer.render(scene, camera);
  };
  scene.updateMatrixWorld(true);
  rig.update(1 / HZ);
  await warmUp(renderer, scene, camera, { shadows: false });
  draw();
  const warmed = renderer.info.programs.length;
  const strip = Object.assign(document.createElement('canvas'), { width: W * 4, height: H, className: 'shot wide' }), g = strip.getContext('2d');
  const trace = [], times = [0.6, 1.2, 1.8, 2.4], dt = 1 / HZ;
  let maxMs = 0, drawMs = 0, n = 0, k = 0;
  for (let f = 0; f * dt < SECS; f++) {
    const t = f * dt;
    clock = t * 1000;
    if (kind === 'remote') {
      const s0 = wall();
      while (k < packets.length && packets[k].at <= t * 1000) {
        const s = packets[k++].s;
        net.off = net.off == null ? t * 1000 - s.t : Math.min(t * 1000 - s.t, net.off + 0.5);
        net.buf.push(s);
      }
      if (net.buf.length) {
        sample(peer, net, t * 1000);
        const s = peer.state;
        Object.assign(it, { x: s.x, y: s.y, z: s.z, a: s.heading, pitch: Number(s.drive[3]) || 0, roll: Number(s.drive[4]) || 0 });
      }
      if (f >= HZ / 2) maxMs = Math.max(maxMs, wall() - s0);
    } else {
      const steps = fixed.advance(dt);
      for (let i = 0; i < steps; i++) {
        if (i === steps - 1) track.begin();
        if (kind === 'driver') weave(t);
        d.float(kind === 'driver' ? d : (it.rest ||= { it, vx: 0, vz: 0, vy: 0 }), STEP);
      }
      if (steps) track.end();
    }
    P.heading = it.a;
    const run = () => {
      const t0 = wall();
      vehicles.view(it, P.pos, _q);
      rig.update(dt);
      if (f >= HZ / 2) maxMs = Math.max(maxMs, wall() - t0);
      const t1 = wall();
      draw();
      drawMs = Math.max(drawMs, wall() - t1);
    };
    if (kind === 'remote') run();
    else track.lend(fixed.alpha, run);
    _e.setFromQuaternion(camera.quaternion, 'YXZ');
    trace.push([+(t * 1000).toFixed(1), +_e.x.toFixed(7), +_e.z.toFixed(7)]);
    if (n < times.length && t + 1e-6 >= times[n]) {
      g.drawImage(renderer.domElement, n * W, 0);
      g.fillStyle = '#fff';
      g.font = '600 13px system-ui';
      g.fillText(t.toFixed(1) + ' s', n * W + 8, 18);
      n++;
    }
  }
  const body = trace.slice(Math.floor(trace.length * 0.2)), steps = [];
  let holds = 0;
  for (let i = 1; i < body.length; i++) {
    const v = Math.hypot(body[i][1] - body[i - 1][1], body[i][2] - body[i - 1][2]);
    steps.push(v);
    if (v < 1e-9) holds++;
  }
  const sorted = [...steps].sort((a, b) => a - b), p95 = sorted[Math.floor(sorted.length * 0.95)];
  Object.defineProperty(performance, 'now', { value: wall, configurable: true });
  const compiled = renderer.info.programs.length - warmed;
  if (compiled) throw new Error('the boat run compiled ' + compiled + ' programs the warm-up missed');
  stage.classList.add('model');
  stage.append(strip);
  const range = (c) => +Math.max(...body.map((r) => Math.abs(r[c]))).toFixed(4);
  return { kind, view: tp ? 'tp' : 'fp', shake, hz: HZ, frames: trace.length, holds: +(holds / steps.length).toFixed(3), jump: p95 ? +(sorted[sorted.length - 1] / p95).toFixed(2) : 0, pitchMax: range(1), rollMax: range(2), maxMs: +maxMs.toFixed(2), drawMs: +drawMs.toFixed(2), compiled, trace };
}

/**
 * Vehicle lights (?lights=<kind|bike>[@night][&on=0|1][&touch=1]): one vehicle kind from world/vehicles.js (or the
 * player's bike) on a stand-in road, by day or at night (&glow=1 on the bike: the pick's outline on it, render/highlight.js), with the real Flashlight (player/flashlight.js) as its
 * headlight spot and lamp glows, seen from the front and the back side by side. The scene is precompiled as main.js
 * does (core/perf.js), then drawn through the switch's states (automatic by day, toggled on, a new ride at night,
 * toggled off) ending on the asked one: automatic unless `on` is given. Fails if any of it compiles a program after
 * the first frame. `touch=1` lays the touch HUD over it with the Lights button. stats: compiled (0), lit, mode.
 */
async function lightsShot(spec) {
  const [kind, when] = spec.split('@'), night = when === 'night';
  const [{ TYPES, vehicleGeometry }, { makeBike }, { Flashlight }, { lampsOf, BIKE_LAMPS }, { precompile }] = await Promise.all([
    import('../src/world/vehicles.js'), import('../src/player/avatar.js'), import('../src/player/flashlight.js'), import('../src/player/vehiclelights.js'), import('../src/core/perf.js'),
  ]);
  const w = Math.round(innerWidth * devicePixelRatio), h = Math.round(innerHeight * devicePixelRatio);
  const out = Object.assign(document.createElement('canvas'), { width: w, height: h, className: 'shot' });
  Object.assign(out.style, { position: 'fixed', inset: '0', width: '100vw', height: '100vh' });
  const renderer = new THREE.WebGLRenderer({ canvas: out, antialias: true, preserveDrawingBuffer: true });
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.setSize(w, h, false);
  renderer.setScissorTest(true);
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(night ? '#0a1020' : '#9fbcd8');
  const sun = new THREE.DirectionalLight(night ? '#9fb4e0' : '#fff4e2', night ? 0.12 : 1.6);
  sun.position.set(-8, 14, 10);
  scene.add(new THREE.HemisphereLight(night ? '#2a3550' : '#cfdcec', night ? '#0c0d10' : '#5d564c', night ? 0.12 : 0.9), sun, sun.target);
  scene.add(new THREE.Mesh(new THREE.BoxGeometry(80, 0.1, 80).translate(0, -0.05, 0), new THREE.MeshStandardMaterial({ color: '#3b3e42', roughness: 0.95 })));
  scene.add(new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.02, 60).translate(-2.4, 0.01, 0), new THREE.MeshStandardMaterial({ color: '#d8d2bc', roughness: 0.8 })));
  const bike = kind === 'bike', T = bike ? null : TYPES.find((t) => t.kind === kind);
  if (!bike && !T) throw new Error('lights=<' + ['bike', ...TYPES.map((t) => t.kind)].join('|') + '>[@night]');
  const L = bike ? BIKE_LAMPS : lampsOf(T);
  if (bike) {
    const mesh = makeBike();
    scene.add(mesh);
    if (q.get('glow') === '1') new (await import('../src/render/highlight.js')).Highlight(scene).show({ object: mesh });
  } else {
    const g = vehicleGeometry(T, T.paints[Math.min(1, T.paints.length - 1)]);
    const body = new THREE.Mesh(g.geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0.25 }));
    scene.add(body);
    if (g.glass) scene.add(new THREE.Mesh(g.glass, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.15, metalness: 0.5, transparent: true, opacity: 0.38, depthWrite: false })));
  }
  const fl = new Flashlight(scene);
  const len = bike ? 1.8 : T.L, tall = bike ? 1.1 : T.H ?? 1.5, d = Math.max(2.6, len * 0.35 + 2.4), cams = [1, -1].map((dir) => {
    const cam = new THREE.PerspectiveCamera(50, w / 2 / h, 0.05, 400);
    cam.position.set(d * 0.8, tall + 1.1, dir * (len / 2 + d));
    cam.lookAt(0, tall * 0.4, dir * len * 0.2);
    return cam;
  });
  const P = { pos: new THREE.Vector3(), heading: 0, driving: bike ? null : {}, riding: bike };
  const ride = { key: 'ride', bike, mine: true, x: 0, y: 0, z: 0, a: 0, lamps: L, driverLit: null };
  const draw = (dark) => {
    fl.update(P, null, ride, dark);
    cams.forEach((cam, i) => {
      renderer.setViewport(i * w / 2, 0, w / 2, h);
      renderer.setScissor(i * w / 2, 0, w / 2, h);
      renderer.render(scene, cam);
    });
  };
  await precompile(renderer, scene, cams[0], { shadows: false, target: null });
  draw(0);
  const warmed = renderer.info.programs.length;
  fl.lights();
  draw(0);
  ride.key = 'next';
  draw(1);
  fl.lights();
  draw(1);
  ride.key = 'shot';
  const dark = night ? 1 : 0;
  draw(dark);
  if (q.has('on') && fl.lit !== (q.get('on') === '1')) fl.lights();
  draw(dark);
  const compiled = renderer.info.programs.length - warmed;
  if (compiled) throw new Error('switching the vehicle lights compiled ' + compiled + ' programs the warm-up missed');
  stage.append(out);
  if (q.get('touch') === '1') {
    const [{ TouchControls }, html] = await Promise.all([import('../src/ui/touch.js'), fetch('index.html').then((r) => r.text())]);
    const hud = new DOMParser().parseFromString(html, 'text/html').getElementById('hud');
    hud.hidden = false;
    document.body.append(hud);
    const none = () => false;
    new TouchControls({
      state: () => 'play', fight: { active: false }, fishing: { equipped: false }, sports: { ready: none }, fun: none, driving: () => !bike, bikeCallable: none, chatty: () => true, lights: fl,
      clubGear: { active: false, ads: false, list: [], weapon: { name: '' } }, look() {}, openMap() {}, phoneOut: none, putAway() {},
    }).update();
  }
  await frames(4);
  return { compiled, lit: fl.lit, mode: fl.lamps.mode, lamps: L };
}

/**
 * The fishing line across a cast's landing (?fish=line[&arg=<rod>,...[@<m>,...]][&rtt=<frames>]): for each rod
 * ('starter' or a roddata.js id, default starter, surf, jig, redline, predator and glass) and each distance (default
 * 8, 25 and 50 m), a side view of the rig fishing.js draws (its own placeBobber and drawLine on a stand-in `this`) at
 * 60 fps from 6 frames before the lure lands to 12 after, the server's line arriving `rtt` frames (default 4) after
 * the landing, one row of frames per cast. stats: each cast's largest frame-to-frame jump (m) of the line's middle
 * from the landing on, and programs compiled once the line is drawn (0).
 */
async function fishLine(arg) {
  const [{ Fishing }, { ROD }, { serverNow }] = await Promise.all([import('../src/activities/fishing/fishing.js'), import('../src/activities/fishing/roddata.js'), import('../src/net/account.js')]);
  const [rodArg, dArg] = (arg || '').split('@'), rods = rodArg ? rodArg.split(',') : ['starter', 'surf', 'jig', 'redline', 'predator', 'glass'];
  const dists = dArg ? dArg.split(',').map(Number) : [8, 25, 50], rtt = +(q.get('rtt') ?? 4), BEFORE = 6, AFTER = 12, DT = 1 / 60;
  const W = 200, H = 125, LEFT = 110, TOP = 22, cols = BEFORE + AFTER + 1, rows = rods.length * dists.length;
  const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
  renderer.setSize(W, H, false);
  const sheet = Object.assign(document.createElement('canvas'), { width: LEFT + cols * W, height: TOP + rows * H, className: 'shot' });
  Object.assign(sheet.style, { width: sheet.width + 'px', height: sheet.height + 'px' });
  const g = sheet.getContext('2d');
  g.fillStyle = '#10161f';
  g.fillRect(0, 0, sheet.width, sheet.height);
  g.font = '12px monospace';
  g.fillStyle = '#d8e0ea';
  for (let c = 0; c < cols; c++) g.fillText((c === BEFORE ? 'land ' : c === BEFORE + rtt ? 'line ' : '') + (c - BEFORE > 0 ? '+' : '') + (c - BEFORE), LEFT + c * W + 6, 15);
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#b9cfe0');
  const flat = (y, color) => new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, y, -100), new THREE.Vector3(0, y, 200)]), new THREE.LineBasicMaterial({ color }));
  const bank = new THREE.Mesh(new THREE.BoxGeometry(1, 2, 4), new THREE.MeshBasicMaterial({ color: '#6b5a40' }));
  bank.position.set(0, -0.2, -1.2);
  scene.add(flat(0, '#2a5d8a'), bank);
  const f = Object.create(Fishing.prototype);
  const tip = new THREE.Vector3(0, 2.6, 0), P = { pos: new THREE.Vector3(0, 0.8, -1) };
  const lineMat = new THREE.LineBasicMaterial({ color: '#15181c' }), lureMat = new THREE.MeshBasicMaterial({ color: '#d33' });
  const N = 24, lineGeo = new THREE.BufferGeometry();
  lineGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 3), 3));
  const rig = { rod: new THREE.Object3D(), bobber: new THREE.Mesh(new THREE.SphereGeometry(0.25, 10, 8), lureMat), line: new THREE.Line(lineGeo, lineMat), N, sag: 0.05 };
  rig.line.frustumCulled = false;
  scene.add(rig.bobber, rig.line);
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 400);
  const stats = {};
  let warmed = null, row = 0;
  for (const id of rods) for (const d of dists) {
    Object.assign(f, { ctx: { cam: { yaw: 0 } }, state: 'idle', t: 0, time: 0, dip: 0, hop: 0, work: [], wet: true, gear: 'bait', bait: null, mg: null, temper: { drag: false, tell: [0, 0.5] }, castRod: ROD[id] ?? null, tip, bob: new THREE.Vector3(), land: new THREE.Vector3(0, 0, d), from: tip.clone(), tmp: new THREE.Vector3(), ring() {}, landT: undefined, flight: 0.45 + d * 0.018, arc: 1 + d * 0.22 });
    rig.sag = 0.05;
    const w = d + 8, h = (w * H) / W, top = Math.max(4 + f.arc, h * 0.4);
    Object.assign(cam, { left: -w / 2, right: w / 2, top, bottom: top - h });
    cam.position.set(60, 0, d / 2);
    cam.lookAt(0, 0, d / 2);
    cam.updateProjectionMatrix();
    f.placeBobber(DT, rig, P);
    f.state = 'flight';
    const mids = [];
    let landAt = 0;
    for (let t = DT; t < f.flight; t += DT) landAt++;
    for (let i = 0; i <= landAt + AFTER; i++) {
      f.t += DT;
      f.time += DT;
      if (f.state === 'flight') {
        const u = Math.min(1, f.t / f.flight);
        f.bob.lerpVectors(f.from, f.land, u);
        f.bob.y += f.arc * 4 * u * (1 - u);
        if (u >= 1) Object.assign(f, { state: 'wait', t: 0, landT: f.time, bait: { line: null } });
      }
      if (i === landAt + rtt) f.bait.line = { at: serverNow(), zone: 'spanish' };
      f.placeBobber(DT, rig, P);
      const arr = lineGeo.attributes.position.array, m = (N >> 1) * 3;
      mids.push(arr[m + 1]);
      const col = i - landAt + BEFORE;
      if (col < 0) continue;
      renderer.render(scene, cam);
      if (warmed === null) warmed = renderer.info.programs.length;
      g.drawImage(renderer.domElement, LEFT + col * W, TOP + row * H, W, H);
    }
    if (f.state !== 'wait' || f.landT === undefined) throw new Error(id + '@' + d + ' never landed');
    let jump = 0;
    for (let k = landAt; k < mids.length; k++) jump = Math.max(jump, Math.abs(mids[k] - mids[k - 1]));
    stats[id + '@' + d] = +jump.toFixed(2);
    g.fillStyle = '#d8e0ea';
    g.fillText(id, 8, TOP + row * H + 20);
    g.fillText(d + ' m', 8, TOP + row * H + 36);
    g.fillText('jump ' + jump.toFixed(2), 8, TOP + row * H + 52);
    row++;
  }
  const compiled = renderer.info.programs.length - warmed;
  if (compiled) throw new Error('drawing the line compiled ' + compiled + ' programs');
  stage.append(sheet);
  await frames(2);
  return { compiled, maxMidJump: stats };
}

/**
 * A charter boat (?charter=<deck|stern|helm>, world/charters.js) at its Spanish Banks anchorage on a flat stand-in sea,
 * posed from a fixed server time. helm: under way at the helm's top speed from a region record (world/charterdata.js
 * hullPose), its wake (render/wake.js) behind her, the player at the flybridge console (player/helm.js STATION) and a
 * walker on the deck; stats add whether the anchor rode is shown (false under way). deck: the player standing in the cockpit and a remote walker placed through
 * player/aboard.js from a deck-local movement state (as every other client draws a walker); stern: a swimmer at the
 * ladder and a walker on the swim platform. The charter material is warmed first, as the boot warm-up does, and the
 * capture fails if drawing the hull or a walker on it compiles a program. stats: each walker's feet above the floor
 * physics gives under them (0), whether the remote walker is inside the rails, and programs compiled (0).
 */
async function charterShot(view) {
  const [{ Charters }, { Aboard }, D, { Avatar }, { DEFAULT_LOOK }, { warmUp }, { WATER_LEVEL }, { Wake }, { Helm, STATION, LADDER }, { GAIT, GRAVITY }] = await Promise.all([
    import('../src/world/charters.js'), import('../src/player/aboard.js'), import('../src/world/charterdata.js'), import('../src/player/avatar.js'), import('../src/player/look.js'),
    import('../src/core/perf.js'), import('../src/world/terrain.js'), import('../src/render/wake.js'), import('../src/player/helm.js'), import('../src/player/movedata.js'),
  ]);
  if (!['deck', 'stern', 'helm', 'ladder'].includes(view)) throw new Error('charter views: deck, stern, helm, ladder');
  const w = SIZE, h = Math.round((SIZE * 10) / 16);
  const out = Object.assign(document.createElement('canvas'), { width: w, height: h, className: 'shot wide' });
  const renderer = new THREE.WebGLRenderer({ canvas: out, antialias: true, preserveDrawingBuffer: true });
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.setSize(w, h, false);
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#a9c3da');
  const sun = new THREE.DirectionalLight('#fff4e2', 1.7);
  sun.position.set(-30, 50, 20);
  scene.add(new THREE.HemisphereLight('#cfdcec', '#2c4a5c', 1.1), sun, sun.target);
  const wake = view === 'helm' ? new Wake(scene) : null, charters = new Charters({ scene, wake }), T = 1234500;
  let P0 = D.charterPose(0, T / 1000);
  if (view === 'helm') {
    const a = P0.a + 0.5, v = D.HELM.top;
    for (let k = 40; k >= 0; k--) {
      const t = T - k * 100, s = (40 - k) * 0.1;
      charters.apply([0, D.HELMED, P0.x + Math.sin(a) * v * s, P0.z + Math.cos(a) * v * s, a, Math.sin(a) * v, Math.cos(a) * v, 0, t, 7], t);
      charters.update(t, P0);
      wake.update(0.1);
    }
    P0 = { ...charters.poses[0] };
  }
  charters.update(T, P0);
  const sea = new THREE.Mesh(new THREE.PlaneGeometry(400, 400).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#2f5f78', roughness: 0.35, transparent: true, opacity: 0.88 }));
  sea.position.set(P0.x, WATER_LEVEL, P0.z);
  scene.add(sea);
  sun.target.position.set(P0.x, 0, P0.z);
  const put = (look, lx, ly, lz, turn, act = 'idle') => {
    const av = new Avatar({ ...DEFAULT_LOOK, ...look });
    av.setVisible(true);
    av.tag.visible = false;
    const [x, y, z] = charters.world(0, lx, ly, lz);
    av.root.position.set(x, y, z);
    av.root.rotation.set(0, P0.a + turn, 0);
    for (let i = 0; i < 20; i++) av.animate(1 / 60, act, act === 'walk' ? 1.4 : 0, { vel: new THREE.Vector3(), vy: 0 });
    scene.add(av.root);
    return av;
  };
  const feet = (av) => +(av.root.position.y - charters.groundAt(av.root.position.x, av.root.position.z, av.root.position.y + 0.1, -100)).toFixed(3);
  const stats = {};
  const cam = new THREE.PerspectiveCamera(42, w / h, 0.1, 3000);
  const at = (lx, ly, lz) => new THREE.Vector3(...charters.world(0, lx, ly, lz));
  if (view === 'ladder') {
    const me = put({ name: 'Me', topColor: '#c8102e' }, 0, D.deckAt(LADDER.lz), LADDER.lz, 0, 'idle');
    const aboard = new Aboard({ charters, player: { pos: me.root.position.clone(), vel: new THREE.Vector3() } });
    aboard.update();
    const helm = new Helm({ charters, aboard, net: { tid: 1, send() {} }, hint: () => 'E' });
    Object.assign(stats, { meFeet: feet(me), helmFromLadder: helm.near() === 0, jumpApex: +(GAIT.normal.jump ** 2 / (2 * GRAVITY)).toFixed(2), roofAboveDeck: D.CHARTER.cabin[3] });
    cam.position.copy(at(3.5, 4.5, -8));
    cam.lookAt(at(0, 2.2, -0.5));
  } else if (view === 'helm') {
    put({ name: 'Me', topColor: '#c8102e' }, 0, STATION.ly, STATION.lz, 0, 'idle');
    const mina = put({ name: 'Mina', topColor: '#1f8a8a', hair: 'long' }, -1.1, D.deckAt(-4.2), -4.2, Math.PI / 2, 'idle');
    Object.assign(stats, { peerFeet: feet(mina), rode: charters.meshes[0].children[0].visible });
    cam.position.copy(at(-14, 7, -22));
    cam.lookAt(at(0, 2, -2));
  } else if (view === 'deck') {
    const me = put({ name: 'Me', topColor: '#c8102e' }, 1.1, D.deckAt(-4.6), -4.6, 2.6, 'idle');
    const aboard = new Aboard({ charters, player: { pos: new THREE.Vector3(), vel: new THREE.Vector3() } });
    const peer = { state: { heading: 1, drive: [0, D.DECK, D.deckAt(-2.2), -1.3, -2.2, D.YAW + Math.atan2(Math.sin(P0.a - 0.2), Math.cos(P0.a - 0.2)) + Math.PI] } };
    const placed = aboard.place(peer, {});
    const mina = put({ name: 'Mina', topColor: '#1f8a8a', hair: 'long' }, -1.3, D.deckAt(-2.2), -2.2, 0, 'walk');
    mina.root.position.set(placed.x, placed.y, placed.z);
    mina.root.rotation.y = placed.heading;
    const [lx, lz] = D.toLocal(P0, placed.x, placed.z);
    Object.assign(stats, { meFeet: feet(me), peerFeet: feet(mina), peerInRails: Math.abs(lx) <= D.halfWidth(lz) - D.CHARTER.inset });
    cam.position.copy(at(9, 6.5, -15));
    cam.lookAt(at(0, 1.8, -1));
  } else {
    const sw = put({ name: 'Me', topColor: '#c8102e' }, 0.9, -0.55, D.CHARTER.swim[0] - 0.7, 0, 'swim');
    const plat = put({ name: 'Mina', topColor: '#1f8a8a', hair: 'long' }, -0.9, D.CHARTER.swim[2], D.CHARTER.swim[0] + 0.35, Math.PI, 'idle');
    Object.assign(stats, { platformFeet: feet(plat), swimmerY: +(sw.root.position.y - WATER_LEVEL).toFixed(2) });
    cam.position.copy(at(-4.5, 3.2, -15));
    cam.lookAt(at(0, 0.8, -6.3));
  }
  scene.updateMatrixWorld(true);
  await warmUp(renderer, scene, cam, { shadows: false, materials: charters.materials });
  renderer.render(scene, cam);
  const warmed = renderer.info.programs.length;
  charters.update(T + 2500, P0);
  renderer.render(scene, cam);
  const compiled = renderer.info.programs.length - warmed;
  if (compiled) throw new Error('the charter compiled ' + compiled + ' programs the warm-up missed');
  charters.update(T, P0);
  renderer.render(scene, cam);
  stage.classList.add('model');
  stage.append(out);
  await frames(2);
  return { ...stats, compiled };
}

window.capture = null;
let stats;
try {
  if (q.has('ui')) {
    if (!UI[q.get('ui')]) throw new Error('ui targets: ' + Object.keys(UI).join(', '));
    stats = await UI[q.get('ui')](q.get('arg'));
  } else if (q.get('model')?.startsWith('koerner:')) stats = await (await import('./capture-koerner.js')).koernerShot(q.get('model').slice(8), SIZE, stage);
  else if (q.get('model')?.startsWith('gateway:')) stats = await (await import('./capture-gateway.js')).gatewayShot(q.get('model').slice(8), SIZE, stage);
  else if (q.has('model')) await model(q.get('model'));
  else if (q.has('fp')) stats = await firstPerson(q.get('fp'));
  else if (q.has('interior')) stats = await interior(q.get('interior'));
  else if (q.has('hubfront')) stats = await hubFront(q.get('hubfront'));
  else if (q.has('unit')) stats = await unit(q.get('unit'));
  else if (q.has('home')) stats = await home(q.get('home'));
  else if (q.has('sky')) stats = await skyShot(q.get('sky'));
  else if (q.get('fight') === 'puff') stats = await fightPuff();
  else if (q.get('fish') === 'events') stats = await fishEvents();
  else if (q.get('fish') === 'line') stats = await fishLine(q.get('arg'));
  else if (q.get('fish') === 'drop') stats = await (await import('./capture-drop.js')).dropShot(q.get('arg'), frames, stage);
  else if (q.get('fish') === 'hull') stats = await (await import('./capture-hull.js')).hullShot(q.get('arg'), frames, stage);
  else if (q.get('fish') === 'pose') stats = await (await import('./capture-angler.js')).anglerShot(q.get('arg'), frames, stage);
  else if (q.get('fish') === 'birds') stats = await (await import('./capture-birdpile.js')).birdShot(q.get('arg') || 'near', frames, stage, SIZE);
  else if (q.has('fungi')) stats = await fungiTarget(q.get('fungi'));
  else if (q.has('previews')) stats = await (await import('./capture-previews.js')).previewsShot(frames, stage, SIZE);
  else if (q.has('npcrim')) stats = await npcRim(q.get('npcrim'));
  else if (q.has('courier')) stats = await (await import('./capture-courier.js')).courierShot(q.get('courier'), SIZE, stage, frames);
  else if (q.has('quest')) stats = await (await import('./capture-quest.js')).questShot(q.get('quest'), SIZE, stage, frames);
  else if (q.has('talk')) stats = await (await import('./capture-talk.js')).talkShot(q.get('talk'), SIZE, stage, frames);
  else if (q.has('charter')) stats = await charterShot(q.get('charter'));
  else if (q.has('ship')) stats = await (await import('./capture-ships.js')).shipShot(q.get('ship'), SIZE, stage, frames);
  else if (q.has('craft')) stats = await (await import('./capture-craft.js')).craftShot(q.get('craft'), SIZE, stage, frames);
  else if (q.has('face')) stats = await (await import('./capture-face.js')).faceShot(q.get('face'), SIZE, stage);
  else if (q.has('closetpose')) stats = await (await import('./capture-closetpose.js')).closetPoseShot(q.get('closetpose'), SIZE, stage);
  else if (q.has('hairhat')) stats = await (await import('./capture-hairhat.js')).hairHatShot(q.get('hairhat'), SIZE, stage);
  else if (q.has('garmentperf')) stats = await (await import('./capture-garmentperf.js')).garmentPerf(q.get('garmentperf'), stage);
  else if (q.has('garment')) stats = await (await import('./capture-garment.js')).garmentShot(q.get('garment'), SIZE, stage);
  else if (q.has('hairsheet')) stats = await (await import('./capture-hairsheet.js')).hairSheet(q.get('hairsheet'), SIZE, stage, (await import('../src/player/hairdata.js').catch(() => ({}))).HAIR);
  else if (q.has('hairmem')) stats = await (await import('./capture-hairmem.js')).hairMem(q.get('hairmem'), SIZE, stage);
  else if (q.has('portrait')) stats = await (await import('./capture-portrait.js')).portraitShot(q.get('portrait'), SIZE, stage);
  else if (q.has('avatarlight')) stats = await (await import('./capture-avatarlight.js')).avatarLightShot(q.get('avatarlight'), SIZE, stage);
  else if (q.has('scooter')) stats = await (await import('./capture-scooter.js')).scooterShot(q.get('scooter'), SIZE, stage, frames);
  else if (q.has('boat')) stats = await boatSway(q.get('boat'));
  else if (q.has('lights')) stats = await lightsShot(q.get('lights'));
  else if (q.has('shell')) stats = await (await import('./capture-shell.js')).shellShot(q.get('shell'), q, SIZE, stage, frames);
  else if (q.has('orchard')) stats = await (await import('./capture-orchard.js')).orchardShot(q.get('orchard'), q, SIZE, stage, frames);
  else if (q.has('shrm')) stats = await (await import('./capture-shrum.js')).shrumShot(q.get('shrm'), q, SIZE, stage);
  else if (q.has('titlecover')) stats = await (await import('./capture-titlecover.js')).titleCoverShot(q.get('titlecover'), SIZE, stage);
  else if (q.has('under')) stats = await (await import('./capture-underwater.js')).underShot(q.get('under'), SIZE, stage, frames);
  else if (q.has('dive')) stats = await (await import('./capture-dive.js')).diveShot(q.get('dive'), SIZE, stage, frames);
  else if (q.has('diveplay')) stats = await (await import('./capture-diveplay.js')).divePlayShot(q.get('diveplay'), SIZE, stage, frames);
  else if (q.get('landmark')?.startsWith('clock')) stats = await (await import('./capture-clock.js')).clockShot(q.get('landmark'), q.get('h'), SIZE, stage);
  else throw new Error('pass ?ui=<' + Object.keys(UI).join('|') + '>, ?model=<' + Object.keys(MODEL).join('|') + '>:<id> ?fp=<' + Object.keys(FP).join('|') + '> ?interior=<' + Object.keys(PLACES).join('|') + '>[@view] or ?unit=<id>[@view] or ?sky=<shot>[@view] or ?fight=puff or ?fish=events|line|birds or ?boat=<driver|passenger|remote>[@shake][!tp]');
  window.capture = { ok: true, stats };
} catch (e) {
  document.body.insertAdjacentHTML('beforeend', '<pre id="err"></pre>');
  document.getElementById('err').textContent = e.stack || String(e);
  window.capture = { ok: false, error: String(e.stack || e) };
}
