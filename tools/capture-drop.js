// The Deep-Sea drop's holds on the real client (AGA-516, AGA-544): fish=drop. A real Fishing runs its update each frame
// on a line cast and dropped through the real server rules (economy/actions.js apply with a meter, as the server runs
// it), while a stand-in thumb holds the spool: `clean` (three holds to past the band-4 mark), `held` (the same, the last
// held on through the drift and after), `nest` (one hold past its overrun, held on) and `mash` (a confused player
// pressing for 150 ms every 400 ms from the splash). Reports, per pattern over 24 seeds, the bands the server set, how
// many drops ended in a strike (a press read as striking a nibble or a bite) before the drop's stop + DEPTH.settle, any
// frame that reeled in while a hold begun in the drop was still down, and any error the update threw.
export async function dropShot(arg, frames, stage) {
  const [{ Fishing }, { serverNow }, { WATER_LEVEL }, { apply, fresh }, { seeded }, { ROD }, { offshoreZone }, { DEPTH, DROP_END, spoolOf }] = await Promise.all([
    import('../src/activities/fishing/fishing.js'), import('../src/net/account.js'), import('../src/world/terrain.js'), import('../src/economy/actions.js'),
    import('../src/activities/fishing/fishloot.js'), import('../src/activities/fishing/roddata.js'), import('../src/activities/fishing/offshore.js'), import('../src/activities/fishing/depth.js'),
  ]);
  const THREE = await import('three');
  const FROM = [-1620, -1180], errors = [];
  const P = { pos: new THREE.Vector3(FROM[0], WATER_LEVEL + 1.5, FROM[1]), vel: new THREE.Vector3(), driving: null };
  const ctx = {
    renderer: null, scene: new THREE.Scene(), camera: new THREE.PerspectiveCamera(), canvas: document.createElement('canvas'), cam: { yaw: 0, pitch: 0, fpView: false, view: 0 }, player: P,
    deck: () => ({ speed: 0 }), avatar: null, areas: [], coast: null, sound: null, toast() {}, tips: { show() {}, hide() {} }, net: { on() {}, send() {} }, chat: null,
    players: { entries: new Map() }, state: () => 'play', look: () => ({}), weather: () => 'clear', resume() {},
  };
  if (!document.getElementById('hud')) document.body.insertAdjacentHTML('beforeend', '<div id="hud" hidden></div>');
  const beat = (from, step, until, len) => { const out = []; for (let t = from; t < until; t += step) out.push([t, t + len]); return out; };
  const PATTERNS = {
    clean: [[700, 1540], [1720, 2360], [2540, 3070]],
    held: [[700, 1540], [1720, 2360], [2540, DROP_END + 3000]],
    nest: [[700, 2400]],
    mash: beat(DEPTH.splash, 400, DEPTH.splash + 6000, 150),
  };
  const out = { errors };
  for (const [name, holds] of Object.entries(PATTERNS)) {
    const res = { drops: 0, strikes: 0, early: 0, reeled: 0, bands: [] };
    for (let seed = 1; seed <= 24; seed++) {
      const s = fresh(), meter = {}, T0 = Date.UTC(2026, 0, 1, 12) + seed * 3600e3;
      s.wallet.owned = ['deep'];
      const sctx = (now) => ({ now, meter, rand: seeded(seed * 7 + 1), server: true, fix: { mode: 'sit', at: now, x: FROM[0], z: FROM[1] } });
      const c = apply(s, { t: 'cast', zone: offshoreZone(...FROM), perfect: true, d: 20, rod: 'deep', boat: 1, dr: 1, p: FROM, at: [FROM[0] + 20, FROM[1]] }, sctx(T0));
      if (!c.ok || !c.line.dp) { errors.push(name + ' cast ' + (c.err || 'no dp')); continue; }
      const f = new Fishing(ctx), zone = { id: c.line.zone, fresh: false };
      Object.assign(f, { findZone: () => zone, isWater: () => true, surface: () => WATER_LEVEL, shallow: () => '', watchDeep() {}, updateRig() {}, updateHud() {}, sendRod() {}, tone() {}, plop() {}, noise() {}, click() {}, ring() {}, splash() {}, spat() {}, strip() {} });
      f.zone = zone;
      f.equipped = true;
      f.castRod = ROD.deep;
      f.land.set(FROM[0] + 20, WATER_LEVEL, FROM[1]);
      f.wet = true;
      let sim = 0, stop = Infinity, struck = null;
      f.bait = { line: { ...c.line } };
      f.holds = [];
      f.dropSet = null;
      f.work = [];
      f.nibI = 0;
      f.nibAt = -Infinity;
      f.setState('wait');
      f.sendDrop = (line) => {
        const h = f.holds.filter(([, u]) => u != null), r = apply(s, { t: 'drop', h }, sctx(T0 + sim));
        stop = spoolOf(h).stop;
        if (r.ok) { f.bait.line = { ...r.line, b: { ...r.line.b, nib: r.line.b.nib.slice() } }; res.bands.push(r.line.dd); }
        else errors.push(name + ' drop ' + r.err);
      };
      f.missed = (nib) => { struck ??= { k: nib ? 'nibble' : 'missed', at: sim }; };
      f.hook = () => { struck ??= { k: 'hook', at: sim }; f.setState('idle'); };
      let down = false, reeled = false;
      for (sim = 0; sim < 9000; sim += 1000 / 60) {
        if (f.bait?.line) f.bait.line.at = serverNow() - sim;
        const on = holds.some(([d, u]) => sim >= d && sim < u);
        if (on && !down) f.pressed = true;
        f.mouseHeld = down = on;
        try { f.update(1 / 60); } catch (e) { if (errors.length < 4) errors.push(name + ' ' + seed + ': ' + String(e.stack || e).split('\n').slice(0, 2).join(' | ')); break; }
        if (f.winding && holds.some(([d, u]) => d < DROP_END && sim >= d && sim < u)) reeled = true;
        if (struck || !f.bait) break;
      }
      if (reeled) res.reeled++;
      res.drops++;
      if (struck && struck.at < stop + DEPTH.settle) res.early++;
      if (struck && struck.k !== 'hook') res.strikes++;
    }
    out[name] = res;
  }
  await frames(1);
  return out;
}
