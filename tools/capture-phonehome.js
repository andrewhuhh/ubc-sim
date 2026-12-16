// The phone's home screen and where every app lives (ui/phone/homeplan.js), wired as main.js wires it with stand-in
// players, friends, a party, transfers, Progress and photos: ui=phonehome&arg=<persona>[.<view>]. persona: new (a
// fresh account), resident (a residence, a poster bought, Progress revealed, friends, a friend request, a party
// invite, unread messages and a transfer waiting) or staff (a moderator with a residence and Progress). view: home
// (default), input (tools/capture-phoneinput.js: input[.<view>]), people, friends, near, party, settings, online (Settings on its Online tab), about, mod, me, transcript, camera, photos, bank,
// booth (the Photobooth from My profile's button: booth[.<pose>[.<backdrop>[.<outfit piece id>]]], stats: programs compiled after the
// profile's portrait, 0) or card (the same card alone at its own size). window.__phone
// is the Phone and window.__cam the camera, for tools/phonehome-test.mjs; window.__transfers and __social the bank and
// social fixtures, for tools/keyconfirm-test.mjs.
export async function phonehome(arg = 'new', frames) {
  const [persona, view = 'home', ...rest] = String(arg).split('.');
  const resident = persona !== 'new', staff = persona === 'staff', busy = persona === 'resident';
  localStorage.clear();
  const [{ fresh }, { store }, { HOME }] = await Promise.all([import('../src/economy/actions.js'), import('../src/core/store.js'), import('../src/economy/prices.js')]);
  const until = Date.now() + 3 * HOME.week;
  const home = resident ? { ...fresh().home, unit: 'brock', since: until - 4 * HOME.week, until } : fresh().home;
  store.set('ledger.base', { ...fresh(), wallet: { cents: resident ? 9120 : 1500, owned: [], ...(busy ? { posters: 2 } : {}) }, home });
  const { TOUCH } = await import('../src/core/quality.js');
  if (TOUCH) { document.documentElement.classList.add('touch'); document.body.classList.add('touch'); }
  const [{ Phone }, { ICONS }, { icon }, { nearApp }, { profileApp }, { friendsApp }, { partyApp }, { settingsApp }, { aboutApp }, { transcriptApp }, { photosApp }, { add }, { starterLook }, { account }, { weatherAt }, tsd, { bankApp, bankLine }, { modPanelApp }, { phoneUnlocks }] = await Promise.all([
    import('../src/ui/phone/phone.js'), import('../src/ui/phone/icons.js'), import('../src/ui/kit/icons.js'), import('../src/ui/phone/near.js'), import('../src/ui/phone/profile.js'),
    import('../src/ui/phone/friends.js'), import('../src/ui/phone/party.js'), import('../src/ui/phone/settings.js'), import('../src/ui/phone/about.js'), import('../src/ui/phone/transcript.js'),
    import('../src/ui/phone/roll.js'), import('../src/ui/phone/photos.js'), import('../src/player/look.js'), import('../src/net/account.js'), import('../src/core/gametime.js'), import('../src/activities/transcript/transcriptdata.js'),
    import('../src/ui/phone/bank.js'), import('../src/ui/phone/modpanel.js'), import('../src/ui/phone/unlocks.js')]);
  let seed = 7;
  const rng = () => ((seed = Math.imul(seed ^ (seed >>> 15), 0x2c1b3c6d) + 0x6d2b79f5) >>> 0) / 4294967296;
  const NAMES = ['Thunderbird_22', 'maya.k', 'Koerner Ghost', 'Arjun', 'wreckbeach', 'Sophie L', 'nitobe_fan', 'Jordan', 'Bus 99 Survivor', 'Priya', 'Owen', 'Lena', 'Kai', 'Imogen', 'Dev', 'Aiyana'];
  const players = NAMES.map((name, i) => ({ code: 'CODE' + String(i).padStart(3, '0'), name, look: starterLook(name, rng), x: (i < 8 ? 6 : 140) + i * 9, z: 4, mode: ['walk', 'sit', 'ride', 'swim'][i % 4] }));
  const friendSet = new Set(resident ? players.slice(0, 3).map((p) => p.code) : []);
  const myName = staff ? 'Moe' : resident ? 'Andrew' : 'Sam', me = { ...starterLook(myName, rng), name: myName };
  if (rest[2]) me.fit = { outfit: [rest.slice(2).join('.')] };
  const myCode = staff ? 'MOE2K4Q' : 'ME7Q4KX';
  const now = Date.UTC(2026, 11, 7, 20, 0, 0);
  const passed = tsd.COURSES.filter((c, i) => i % 4 === 0).slice(0, 10).map((c, i) => [c.id, now - (20 - i) * 86400e3]);
  const xp = tsd.milestoneTotal(passed.map(([id]) => id)), got = new Set(passed.map(([id]) => id));
  const have = Object.fromEntries(tsd.COURSES.filter((c) => !got.has(c.id)).map((c, i) => [c.id, i % 3 ? Math.floor((c.need * (i % 5)) / 5) : 0]));
  const tbody = { revealed: resident, xp, level: tsd.levelOf(xp), done: passed, fresh: [], have };
  const real = window.fetch;
  window.fetch = async (url, o) => {
    const p = new URL(url, location.href).pathname;
    if (p.startsWith('/api/progress')) return new Response(JSON.stringify(tbody), { headers: { 'Content-Type': 'application/json' } });
    if (p.startsWith('/api/admin/')) return new Response(JSON.stringify({ players: [], page: 0, more: false }), { headers: { 'Content-Type': 'application/json' } });
    return real(url, o);
  };
  Object.assign(account, { online: true, id: myCode, role: staff ? 'mod' : null, roles: new Map(staff ? [[myCode, 'mod']] : []), staff: new Set(staff ? [myCode] : []) });
  const card = { code: myCode, level: resident ? tbody.level : null, races: [], fish: [], peak: 18425, worth: 17204, flip: 0, wallet: 9120, bio: resident ? 'Koerner at 3am, Wreck Beach by noon' : '', tint: resident ? 'thunderbird' : null, stats: null };
  const listeners = [];
  const incoming = busy ? [{ code: players[5].code, name: players[5].name, look: players[5].look }] : [];
  const social = {
    code: myCode, ready: true, friends: new Map(players.filter((p) => friendSet.has(p.code)).map((p) => [p.code, { ...p, since: Date.UTC(2026, 10, 3) }])),
    online: new Map(players.filter((p) => friendSet.has(p.code)).map((p) => [p.code, { room: 'ubc', x: p.x, z: p.z }])), incoming, outgoing: [], blocked: [],
    isFriend: (c) => friendSet.has(c), relation: (c) => (c === myCode ? 'self' : friendSet.has(c) ? 'friend' : null),
    name: (c) => players.find((p) => p.code === c)?.name || null, listen: (t, fn) => listeners.push(fn),
    player: async (c) => (c === myCode ? card : { code: c, races: [], fish: [], peak: 0 }),
  };
  const peers = new Map(players.slice(0, 8).map((p, i) => [i, { code: p.code, name: p.name, look: p.look, state: { x: p.x, z: p.z, mode: p.mode } }]));
  const rows = new Map(players.slice(8).map((p, i) => [i, { tid: i, code: p.code, name: p.name, look: p.look, x: p.x, z: p.z }]));
  const mp = { code: null, net: { peers, status: 'live', population: players.length + 1 } };
  const list = { rows, summary: null, live: true, fresh: true, listen() {}, watch() {} };
  const find = (c) => { const p = players.find((q) => q.code === c); return p && { ...p, d: Math.hypot(p.x, p.z), here: true, where: null }; };
  const people = { dist: (x, z) => Math.hypot(x, z), find, peer: () => null };
  const partyFns = [];
  const party = { id: null, ready: true, canInvite: true, leading: false, size: 0, members: [], call: new Set(), has: () => false, peerOf: () => null,
    invites: new Map(busy ? [[players[1].code, { name: players[1].name, n: 2 }]] : []), invite() {}, accept() {}, kick() {}, leave() {},
    decline(code) { this.invites.delete(code); for (const fn of partyFns) fn(); }, listen: (t, fn) => t === 'change' && partyFns.push(fn) };
  const day = 86400e3;
  const transfers = { loaded: true, verified: true, left: 50000, history: resident ? [{ id: 't1', kind: 'send', mine: false, state: 'done', c: 500, code: players[1].code, name: players[1].name, at: now - day, done: now - day }] : [],
    open: busy ? [{ id: 't2', kind: 'send', mine: false, state: 'pending', c: 1200, code: players[0].code, name: players[0].name, at: now - 3600e3, until: now + day }] : [],
    get waiting() { return this.open.filter((t) => !t.mine && t.state === 'pending'); }, listen() {}, refresh: async () => {} };
  const doc = new DOMParser().parseFromString(await (await fetch('index.html')).text(), 'text/html');
  const root = Object.assign(document.createElement('div'), { id: 'phone', className: 'held-in' });
  root.append(doc.querySelector('#phone > [data-app="settings"]'));
  document.body.append(root);
  const noop = () => {};
  const phone = new Phone({ root, place: 'UBC', name: () => me.name, look: () => me, rename: async () => true, setFun: noop, pov: () => false, setPov: noop, spawn: () => '', dressRandom: noop, play: noop, isOut: () => true, putAway: noop, buzz: noop });
  window.__phone = phone;
  Object.assign(window, { __transfers: transfers, __social: social });
  phone.setClock('2:40 PM', weatherAt(now), '17', 14);
  const stub = (id, name, glyph) => ({ id, name, icon: ICONS[id] || icon(glyph || 'circle') });
  const profileOf = (code, from) => { profile.show(code ? { code } : { self: true }, from); phone.openApp('profile'); };
  const profile = profileApp({ social, safety: { isMuted: () => false, reported: new Set() }, flip: { busy: false }, people, message: noop, call: noop, marks: { pinned: () => false }, ping: noop, toast: noop, done: noop,
    open: (id) => phone.openApp(id), me: () => me, transcript: () => (phone.shown('transcript') ? phone.apps.get('transcript').summary() : null) });
  if (resident) {
    for (const [i, where] of ['Bike rack', 'Main Mall', 'Wreck Beach'].entries()) {
      const c = Object.assign(document.createElement('canvas'), { width: 240, height: 160 }), g = c.getContext('2d');
      const grd = g.createLinearGradient(0, 0, 0, 160); grd.addColorStop(0, ['#7fb2e5', '#f2a65a', '#5a7fb0'][i]); grd.addColorStop(1, ['#2e6b3f', '#6b4a2e', '#1f3a5f'][i]);
      g.fillStyle = grd; g.fillRect(0, 0, 240, 160); g.fillStyle = 'rgba(255,255,255,0.8)'; g.beginPath(); g.arc(70 + i * 50, 60, 22, 0, 7); g.fill();
      await add({ blob: await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.8)), thumb: c.toDataURL('image/jpeg', 0.8), w: 240, h: 160, at: now - (3 - i) * 3600e3, where, x: 0, z: 0 });
    }
  }
  const transcript = transcriptApp({ phone, post: noop });
  const bank = bankApp({ transfers, social, mask: (t) => t, open: (id, topic) => phone.openApp(id, topic) });
  // main.js order
  phone.addApp(stub('look', 'Closet'));
  phone.addApp(settingsApp({ sync: noop }));
  phone.addApp(stub('camera', 'Camera'));
  phone.addApp(photosApp());
  phone.addApp(stub('map', 'Map'));
  phone.addApp(profile);
  phone.addApp({ id: 'me', name: 'My profile', icon: ICONS.me, onOpen: () => { profile.show({ self: true }); phone.openApp('profile'); } });
  const { boothApp } = await import('../src/ui/phone/booth.js');
  phone.addApp(boothApp({ look: () => me, toast: noop, open: (id) => phone.openApp(id) }));
  phone.addApp(modPanelApp({ toast: noop }));
  const invite = Object.assign(() => {}, { warm: noop });
  phone.addApp(nearApp({ invite, mp, social, list, people, profile: profileOf, message: noop, toast: noop, me: () => me }));
  phone.addApp(friendsApp({ invite, social, me: () => me, marks: { pinned: () => false }, message: noop, toast: noop, where: () => ({ room: 'ubc', x: 0, z: 0 }), ping: noop, call: noop, profile: profileOf }));
  phone.addApp(partyApp({ invite, party, call: { on: false, muted: false }, net: mp.net, social, player: { pos: { x: 0, z: 0 } }, me: () => myCode, look: (c) => players.find((p) => p.code === c)?.look }));
  party.listen('change', () => phone.badge('party', party.invites.size > 0 && !party.id));
  phone.addApp(stub('messages', 'Messages'));
  phone.addApp(bank);
  phone.moveApp('look');
  phone.addApp(stub('study', 'Study'));
  phone.addApp(stub('decor', 'Decor', 'armchair'));
  phone.addApp(stub('posters', 'Posters'));
  phone.addApp(stub('derby', 'Fish Derby'));
  phone.addApp(stub('news', 'Newsletter'));
  phone.addApp(stub('courier', 'Courier'));
  phone.addApp(transcript);
  phone.addApp(aboutApp({ version: () => '2026.12.07', toast: noop }));
  const earned = phoneUnlocks({ phone });
  const { mountGuide } = await import('../src/ui/phone/tipsguide.js');
  phone.addApp({ id: 'tips', name: 'Tips', icon: ICONS.tips, render: (el) => earned.watchGuide(el), onOpen: (topic) => mountGuide(phone.apps.get('tips').el, topic) });
  await transcript.load();
  for (const fn of listeners) fn();
  phone.badge('friends', incoming.length > 0);
  phone.badge('messages', busy);
  phone.badge('party', party.invites.size > 0);
  phone.badge('bank', transfers.waiting.length > 0);
  phone.balanceNote(bankLine(transfers));
  const { PhoneCamera } = await import('../src/ui/phone/camera.js');
  const cam = new PhoneCamera({ canvas: document.createElement('canvas'), camera: null, drone: { start: noop, stop: noop, reset: noop, portrait: noop, fov: 60, edge: 0, roll: 0, dist: 0 }, held: { close: noop }, sound: null, lock: noop, busy: () => false,
    where: () => ({ name: 'Main Mall', x: 0, z: 0 }), site: () => null, photos: () => { root.hidden = false; phone.openApp('photos'); } });
  window.__cam = cam;
  await cam.sync();
  if (view === 'input') {
    await (await import('./capture-phoneinput.js')).mountInput(phone, rest[0]);
  } else if (view === 'camera') {
    root.hidden = true;
    document.getElementById('stage').style.background = 'linear-gradient(#8fb6d9, #c9d8e4 58%, #6d7f5a 58%, #4f5f3f)';
    cam.open();
    cam.update(2);
  } else if (view === 'home') phone.home();
  else if (view === 'me' || view === 'transcript') {
    phone.openApp('me');
    if (view === 'transcript') phone.openApp('transcript');
  } else if (view === 'booth' || view === 'card') {
    const { stage: room } = await import('../src/render/dressroom.js');
    phone.openApp('me');
    for (let i = 0; i < 40 && root.querySelector('canvas[data-face]:not([data-thumb])'); i++) await frames(4);
    const warmed = room().renderer.info.programs.length;
    root.querySelector('[data-act="booth"]').click();
    const card = root.querySelector('.bo-card'), settle = async () => { for (let i = 0; i < 200 && card.classList.contains('wait'); i++) await frames(2); };
    await settle();
    if (rest[0]) { root.querySelector('[data-pose="' + rest[0] + '"]').click(); await settle(); }
    if (rest[1]) root.querySelector('[data-drop="' + rest[1] + '"]').click();
    if (view === 'card') {
      root.hidden = true;
      Object.assign(card.style, { width: 'auto', height: 'min(100vh, 900px)', maxWidth: 'none', borderRadius: '0' });
      document.getElementById('stage').append(card);
    }
    await frames(4);
    return { app: phone.app, up: phone.upLabel.textContent, card: card.width + 'x' + card.height, compiled: room().renderer.info.programs.length - warmed };
  } else if (view === 'online') {
    phone.openApp('settings');
    root.querySelector('[data-tab="online"]')?.click();
  } else phone.openApp(view);
  for (let i = 0; i < 40 && root.querySelector('canvas[data-face]:not([data-thumb]), canvas[data-cell]:not([data-thumb])'); i++) await frames(4);
  await new Promise((r) => setTimeout(r, 400));
  await frames(4);
}
