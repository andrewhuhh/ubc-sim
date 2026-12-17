// The phone's home screen and where every app lives (ui/phone/homeplan.js), on desktop and on a touch phone, through the
// isolated capture page (tools/capture.html?ui=phonehome, tools/capture-phonehome.js): the tiles each kind of account
// sees, People's tabs and the routes into them (the players button, deep links, a profile's back), the badges that move
// with them, the Bank behind the balance widget, About and Moderation behind Settings, Progress behind My profile
// and its notice, Photos from the camera (the thumbnail, or the photos key on desktop), and Decor and Posters appearing
// when the ledger earns them. node tools/phonehome-test.mjs [--shots dir]
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.png': 'image/png', '.woff2': 'font/woff2', '.bin': 'application/octet-stream' };
const server = http.createServer((req, res) => {
  const file = path.join(ROOT, decodeURIComponent(new URL(req.url, 'http://x').pathname));
  if (!file.startsWith(ROOT + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) return res.writeHead(404).end();
  res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream' }).end(fs.readFileSync(file));
}).listen(0, '127.0.0.1');
await new Promise((r) => server.once('listening', r));
const BASE = 'http://127.0.0.1:' + server.address().port + '/tools/capture.html?ui=phonehome&arg=';
const shots = process.argv.includes('--shots') ? process.argv[process.argv.indexOf('--shots') + 1] : null;
if (shots) fs.mkdirSync(shots, { recursive: true });

let failed = 0;
const check = (ok, what) => { if (!ok) failed++; console.log((ok ? 'ok   ' : 'FAIL ') + what); };
const same = (a, b, what) => check(JSON.stringify(a) === JSON.stringify(b), what + (JSON.stringify(a) === JSON.stringify(b) ? '' : ': ' + JSON.stringify(a) + ' != ' + JSON.stringify(b)));

const DOCK = ['camera', 'settings', 'map', 'people'];
const TILES = {
  new: ['me', 'messages', 'look', 'study', 'courier', 'news', 'tips', 'derby'],
  resident: ['me', 'messages', 'look', 'study', 'courier', 'news', 'tips', 'decor', 'posters', 'derby'],
  staff: ['me', 'messages', 'look', 'study', 'courier', 'news', 'tips', 'decor', 'derby'],
};

try {
  const browser = await chromium.launch();
  for (const touch of [false, true]) {
    const tag = touch ? 'touch' : 'desktop';
    const ctx = await browser.newContext(touch ? { viewport: { width: 412, height: 915 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true } : { viewport: { width: 1280, height: 800 } });
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    const load = async (arg) => {
      await page.goto(BASE + arg + (touch ? '&touch=1' : ''));
      await page.waitForFunction(() => window.capture, null, { timeout: 30000 });
      const c = await page.evaluate(() => window.capture);
      check(c.ok, tag + ' ' + arg + ' mounts' + (c.ok ? '' : ': ' + c.error));
    };
    const press = (sel) => (touch ? page.tap(sel) : page.click(sel));
    const state = () => page.evaluate(() => {
      const p = window.__phone, q = (s) => document.querySelector(s);
      const tabs = q('.ph-tabs');
      return {
        screen: p.screen, app: p.app, title: q('.ph-title').textContent, up: q('.ph-up span').textContent,
        tab: tabs.hidden ? null : tabs.querySelector('.on')?.dataset.tab || null, dots: tabs.hidden ? [] : [...tabs.querySelectorAll('[data-tab]')].filter((t) => t.querySelector('.ph-tab-dot')).map((t) => t.dataset.tab),
        tiles: [...document.querySelectorAll('.ph-pages .ph-tile')].filter((t) => !t.hidden).map((t) => t.dataset.open),
        dock: [...document.querySelectorAll('.ph-dock .ph-tile')].filter((t) => !t.hidden).map((t) => t.dataset.open),
        badges: [...document.querySelectorAll('.ph-tile.badge')].filter((t) => !t.hidden).map((t) => t.dataset.open).sort(),
        bal: { badge: q('.ph-bal').classList.contains('badge'), label: q('.ph-bal small').textContent, line: q('.ph-bal span').textContent },
      };
    });
    const home = async () => { await page.evaluate(() => window.__phone.home()); };

    for (const persona of ['new', 'resident', 'staff']) {
      await load(persona);
      const s = await state();
      same(s.dock, DOCK, tag + ' ' + persona + ' dock');
      same(s.tiles, TILES[persona], tag + ' ' + persona + ' home tiles');
      check(s.bal.label === 'Bank', tag + ' ' + persona + ' balance widget is labelled Bank');
      check(s.bal.line === (persona === 'resident' ? 'Transfer waiting' : persona === 'staff' ? 'Received +$5.00' : 'No transfers yet'), tag + ' ' + persona + ' widget line "' + s.bal.line + '"');
      if (shots) await page.screenshot({ path: path.join(shots, tag + '-' + persona + '-home.png') });

      await press('.ph-dock [data-open="settings"]');
      const mod = await page.evaluate(() => !document.querySelector('.ph-set-more [data-open="mod"]').hidden);
      check(mod === (persona === 'staff'), tag + ' ' + persona + ' Moderation in Settings only for staff');
      await press('.ph-set-more [data-open="about"]');
      let t = await state();
      check(t.app === 'about' && t.up === 'Settings', tag + ' ' + persona + ' Settings > About, back reads Settings');
      await press('.ph-up');
      t = await state();
      check(t.app === 'settings' && t.up === 'Home', tag + ' ' + persona + ' back from About returns to Settings');
      if (persona === 'staff') {
        await press('.ph-set-more [data-open="mod"]');
        t = await state();
        check(t.app === 'mod' && t.title === 'Moderation' && t.up === 'Settings', tag + ' staff Settings > Moderation');
        await press('.ph-up');
        check((await state()).app === 'settings', tag + ' staff back from Moderation returns to Settings');
      }
      await home();
      await press('.ph-bal');
      t = await state();
      check(t.app === 'bank' && t.up === 'Home', tag + ' ' + persona + ' the balance widget opens the real Bank');
      if (persona === 'resident') check(await page.evaluate(() => !!document.querySelector('.ph-view[data-app="bank"] [data-act="accept"]')), tag + ' resident Bank lists the waiting transfer');
      await home();
    }

    // resident: People, its tabs, badges, deep links, back stack
    await load('resident');
    let s = await state();
    same(s.badges, ['messages', 'people'], tag + ' resident badges: Messages and People (no Friends, Party or Bank tile)');
    check(s.bal.badge, tag + ' resident pending transfer badges the balance widget');
    await press('.ph-dock [data-open="people"]');
    s = await state();
    check(s.title === 'People' && s.tab === 'friends', tag + ' People opens on Friends');
    same(s.dots, ['friends', 'party'], tag + ' tab dots: friend request and party invite');
    if (shots) await page.screenshot({ path: path.join(shots, tag + '-people.png') });
    await press('.ph-tabs [data-tab="near"]');
    s = await state();
    check(s.app === 'near' && s.tab === 'near' && s.title === 'People', tag + ' Nearby tab');
    await press('.ph-view[data-app="near"] [data-act="profile"][data-code]');
    s = await state();
    check(s.app === 'profile' && s.up === 'Nearby', tag + ' a profile from Nearby, back reads Nearby');
    await press('.ph-up');
    s = await state();
    check(s.app === 'near' && s.tab === 'near' && s.title === 'People', tag + ' back from that profile returns to People > Nearby');
    await press('.ph-tabs [data-tab="friends"]');
    await press('.ph-view[data-app="friends"] [data-act="profile"][data-code]');
    s = await state();
    check(s.app === 'profile' && s.up === 'Friends', tag + ' a profile from Friends, back reads Friends');
    await press('.ph-up');
    s = await state();
    check(s.app === 'friends' && s.tab === 'friends', tag + ' back from that profile returns to People > Friends');
    await press('.ph-up');
    check((await state()).screen === 'home', tag + ' back from People goes home');
    await press('.ph-dock [data-open="people"]');
    check((await state()).tab === 'friends', tag + ' People reopens on the last tab');
    await home();
    await press('.ph-net');
    s = await state();
    check(s.app === 'near' && s.tab === 'near', tag + ' the status bar players button opens People > Nearby');
    for (const id of ['party', 'near', 'friends']) {
      await home();
      await page.evaluate((id) => window.__phone.openApp(id), id);
      s = await state();
      check(s.app === id && s.tab === id && s.title === 'People', tag + ' openApp(' + id + ') (notices, keys) opens People > ' + id);
    }
    await page.evaluate(() => window.__phone.openApp('people', 'party'));
    check((await state()).tab === 'party', tag + ' openApp(people, party) picks the tab');
    await press('.ph-view[data-app="party"] [data-act="no"]');
    s = await state();
    same(s.dots, ['friends'], tag + ' declining the invite clears the Party dot');
    check((await page.evaluate(() => document.querySelector('.ph-dock [data-open="people"]').classList.contains('badge'))), tag + ' People keeps its badge for the friend request');
    await page.evaluate(() => window.__phone.badge('friends', false));
    check(!(await page.evaluate(() => document.querySelector('.ph-dock [data-open="people"]').classList.contains('badge'))), tag + ' People badge clears with its last member');

    // Progress: the My profile row, and the level-up notice straight to it
    await home();
    await press('.ph-pages [data-open="me"]');
    s = await state();
    check(s.app === 'profile', tag + ' My profile opens');
    const row = await page.evaluate(() => document.querySelector('.ph-view[data-app="profile"] [data-act="transcript"]')?.textContent || '');
    check(/Level \d+/.test(row) && /\d+ XP total/.test(row) && /\/ 120 XP to Level \d+/.test(row), tag + ' My profile has the Progress meter (' + row + ')');
    await press('.ph-view[data-app="profile"] [data-act="transcript"]');
    s = await state();
    check(s.app === 'transcript' && s.up === 'My profile', tag + ' the row opens Progress, back reads My profile');
    await press('.ph-up');
    check((await state()).app === 'profile', tag + ' back from Progress returns to My profile');
    await press('.ph-view[data-app="profile"] [data-act="booth"]');
    s = await state();
    check(s.app === 'booth' && s.up === 'My profile', tag + ' the Photobooth button opens it, back reads My profile');
    await page.waitForFunction(() => !document.querySelector('.bo-card').classList.contains('wait'), null, { timeout: 30000 });
    const before = await page.evaluate(async () => (await import('/src/ui/phone/photos.js')).count());
    await press('.ph-view[data-app="booth"] [data-pose="cheer"]');
    await press('.ph-view[data-app="booth"] [data-drop="gold"]');
    await page.waitForFunction(() => !document.querySelector('.bo-card').classList.contains('wait'), null, { timeout: 30000 });
    await press('.ph-view[data-app="booth"] [data-act="save"]');
    await page.waitForFunction(async (n) => (await (await import('/src/ui/phone/photos.js')).count()) === n + 1, before, { timeout: 10000 }).catch(() => {});
    const saved = await page.evaluate(async () => (await (await import('/src/ui/phone/photos.js')).list())[0]);
    check(saved?.where === 'Photobooth' && saved.w === 720 && saved.h === 900, tag + ' Save puts a 720 x 900 card in Photos');
    const fit = await page.evaluate(() => { const seg = document.querySelector('.bo-poses'), last = seg.lastElementChild.getBoundingClientRect(), box = seg.getBoundingClientRect(); return last.right <= box.right + 0.5 || seg.scrollWidth > seg.clientWidth; });
    check(fit, tag + ' the last pose is inside the row or the row scrolls');
    await press('.ph-view[data-app="booth"] [data-act="photos"]');
    check((await state()).app === 'photos', tag + ' after a save the button opens Photos');
    await page.evaluate(() => window.__phone.openApp('booth'));
    await press('.ph-up');
    check((await state()).app === 'profile', tag + ' back from the Photobooth returns to My profile');
    await home();
    await page.evaluate(async () => { const { openNote } = await import('/src/ui/notices.js'); window.__phone.notify(openNote({ icon: 'sparkles', label: 'Level 3', open: ['transcript'] })); });
    await page.evaluate(() => window.__phone.openTray(true));
    await press('.ph-notes [data-note="0"]');
    s = await state();
    check(s.app === 'transcript' && s.up === 'My profile', tag + ' the level-up notice opens Progress directly');
    const moved = await page.evaluate(async () => {
      const { transcriptApp } = await import('/src/ui/phone/transcript.js');
      const { store } = await import('/src/core/store.js');
      const { account } = await import('/src/net/account.js');
      const notes = [], oldFetch = window.fetch;
      let xp = 240;
      window.fetch = async () => Response.json({ xp, level: 1 + Math.floor(xp / 120), revealed: true, done: [], have: {} });
      try {
        const app = transcriptApp({ phone: { showApp() {} }, hud: (n, shown) => { notes.push(n.label); shown(n); } });
        store.set('transcript', { year: 2, alum: false });
        await app.load();
        const migrated = store.get('transcript', null);
        xp += 4;
        await app.onOpen();
        const reopened = app.summary();
        xp = 360;
        await app.load();
        await app.load();
        return { migrated: migrated.by?.[account.id] === migrated.level && migrated.id === account.id && { level: migrated.level }, reopened, notes };
      } finally { window.fetch = oldFetch; }
    });
    same(moved, { migrated: { level: 3 }, reopened: { level: 3, xp: 244 }, notes: ['Level 4'] }, tag + ' old standing migrates silently; reopening reads new XP; one notice per level');

    // Photos from the camera
    await home();
    await page.evaluate(() => { window.__phone.root.hidden = true; window.__cam.open(); });
    if (touch) {
      check(await page.evaluate(() => !document.querySelector('.vf-roll').hidden), tag + ' the viewfinder shows the gallery thumbnail');
      await page.tap('.vf-roll');
    } else {
      check(await page.evaluate(() => /photos/.test(document.querySelector('.vf-keys').textContent)), tag + ' the key strip names the photos key');
      await page.keyboard.press('KeyG');
    }
    s = await state();
    check(s.app === 'photos' && !(await page.evaluate(() => window.__cam.active)), tag + ' ' + (touch ? 'the thumbnail' : 'G') + ' puts the camera away and opens Photos');

    // A guidebook article that introduces an earned tile earns it: a tip never points at a tile the player can't see
    await load('new');
    check(!(await state()).tiles.includes('posters'), tag + ' a new player has no Posters tile');
    const browse = async () => {
      await press('.ph-pages [data-open="tips"]');
      await page.evaluate(() => { for (const d of document.querySelectorAll('.ph-view[data-app="tips"] details')) d.open = true; });
    };
    await browse();
    await press('.ph-view[data-app="tips"] [data-topic="near"]');
    await home();
    check(!(await state()).tiles.includes('posters'), tag + ' another article earns nothing');
    await browse();
    await press('.ph-view[data-app="tips"] [data-topic="poster"]');
    check(/Pin a poster/.test(await page.evaluate(() => document.querySelector('.ph-view[data-app="tips"] h3').textContent)), tag + ' the Pin a poster article opens');
    await home();
    check((await state()).tiles.includes('posters'), tag + ' reading Pin a poster earns the Posters tile');
    await load('new');
    await page.evaluate(() => window.__phone.openApp('tips', 'poster'));
    await home();
    check((await state()).tiles.includes('posters'), tag + ' the poster tip opening its article (openGuide) earns it too');

    // Decor and Posters appear when the ledger earns them, and stay
    await load('new');
    await page.evaluate(async () => {
      const L = await import('/src/net/ledger.js'), { POSTER } = await import('/src/economy/prices.js');
      L.setPosters(true);
      L.act({ t: 'posterbuy', shop: POSTER.shop });
    });
    s = await state();
    check(s.tiles.includes('posters') && !s.tiles.includes('decor'), tag + ' buying a poster earns the Posters tile');
    await page.evaluate(async () => {
      const { absorb, economy } = await import('/src/net/ledger.js');
      absorb({ s: { keys: { ...economy(), home: { ...economy().home, unit: 'brock', since: Date.now(), until: Date.now() + 864e5 } } } });
    });
    s = await state();
    check(s.tiles.includes('decor'), tag + ' a residence earns the Decor tile');
    await page.evaluate(async () => {
      const { absorb, economy } = await import('/src/net/ledger.js');
      absorb({ s: { keys: { ...economy(), home: { ...economy().home, unit: null } } } });
    });
    check((await state()).tiles.includes('decor'), tag + ' Decor stays after the lease ends');
    check(await page.evaluate(() => JSON.stringify(JSON.parse(localStorage.getItem('ubcsim.phoneEarned')).sort()) === '["decor","posters"]'), tag + ' earned tiles are remembered');
    check(!errors.length, tag + ' no page errors' + (errors.length ? ': ' + errors.join(' | ') : ''));
    await ctx.close();
  }
  await browser.close();
} finally {
  server.close();
}
console.log(failed ? failed + ' failed' : 'phonehome-test: ok');
process.exit(failed ? 1 : 0);
