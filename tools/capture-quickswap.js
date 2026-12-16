// The touch quickswap routes on the real client (AGA-583): quickswap=car opens the vehicle strip from the real touch bike
// button (ui/touch.js, a hold) over a real Garage with every kind owned; quickswap=rod taps the real Fish pill over a real
// Fishing with every rod owned, unequipped; caroff is car away from any road (the No road here card); quickswap=rodon does the same with the rod in hand (the native picker).
// Calls stay inert: picks are recorded on window.__qs, nothing is sent.
export async function quickswapShot(arg = 'car') {
  localStorage.clear();
  const [{ TouchControls }, { store }, { fresh }, { RODS }, { VEHICLES }, { bindings: K }, html] = await Promise.all([
    import('../src/ui/touch.js'), import('../src/core/store.js'), import('../src/economy/actions.js'), import('../src/activities/fishing/roddata.js'),
    import('../src/economy/prices.js'), import('../src/core/bindings.js'), fetch('index.html').then((r) => r.text()),
  ]);
  const base = fresh();
  store.set('ledger.base', { ...base, wallet: { ...base.wallet, owned: RODS.map((r) => r.id) }, garage: { cars: Object.keys(VEHICLES).map((id) => ({ id, paint: 0, got: 1, keys: 1 })) } });
  const hud = new DOMParser().parseFromString(html, 'text/html').getElementById('hud');
  hud.hidden = false;
  document.body.append(hud);
  document.body.style.background = 'linear-gradient(#8fb6d9, #c9d8e4 52%, #6d7f5a 52%, #56663f)';
  const st = document.documentElement.style;
  st.setProperty(innerWidth < innerHeight ? '--ui-safe-t' : '--ui-safe-l', '40px');
  st.setProperty('--ui-safe-b', '24px');
  const picks = [], none = () => false;
  let fishing = { equipped: false };
  if (arg === 'car' || arg === 'caroff') {
    const { Garage } = await import('../src/activities/garage/garage.js');
    const g = new Garage({ hud, net: { on() {} }, indoors: none, callBike: () => picks.push('bike'), toast() {}, player: { pos: { x: 0, z: 5 } }, roads: () => (arg === 'caroff' ? [] : [{ t: 'road', w: 8, p: [-100, 0, 100, 0] }]), vehicles: { near() {}, own: new Map() } });
    g.call = (id) => picks.push(id);
    addEventListener('keydown', (e) => { if (K.is(e, 'bike')) g.down(); });
    addEventListener('keyup', (e) => { if (K.is(e, 'bike')) g.up(); });
    window.__qs = { picks, swap: g.swap, list: () => g.swap.list };
  } else {
    const [THREE, { Fishing }, { WATER_LEVEL }] = await Promise.all([import('three'), import('../src/activities/fishing/fishing.js'), import('../src/world/terrain.js')]);
    const ctx = {
      renderer: null, scene: new THREE.Scene(), camera: new THREE.PerspectiveCamera(), canvas: document.createElement('canvas'), cam: { yaw: 0, pitch: 0, fpView: false, view: 0 },
      player: { pos: new THREE.Vector3(0, WATER_LEVEL + 1.5, 0), vel: new THREE.Vector3(), driving: null }, deck: () => ({ speed: 0 }), avatar: null, areas: [], coast: null, sound: null,
      toast() {}, tips: { show() {}, hide() {} }, net: { on() {}, send() {} }, chat: null, players: { entries: new Map() }, state: () => 'play', look: () => ({}), weather: () => 'clear', resume() {},
    };
    const f = fishing = new Fishing(ctx), zone = { id: 'spanish', fresh: false };
    Object.assign(f, { findZone: () => zone, isWater: () => true, boat: () => null, sendRod() {}, updateRig() {}, rodIcon: () => '' });
    f.zone = zone;
    f.toggle = (on = !f.equipped) => { picks.push(on ? 'equip:' + (f.rod?.id ?? 'starter') : 'stow'); f.equipped = on; f.setState(on ? 'idle' : 'off'); };
    f.useRod = (id) => picks.push('use:' + id);
    if (arg === 'rodon') f.toggle(true), picks.length = 0;
    window.__qs = { picks, swap: f.swap, fishing: f, list: () => f.swap.list, picker: () => f.picker };
  }
  const touch = new TouchControls({
    state: () => 'play', fight: { active: false }, fishing, sports: { ready: none, release() {} }, fun: none, driving: none, bikeCallable: () => arg.startsWith('car'), chatty: () => true,
    clubGear: { active: false, ads: false, list: [], weapon: { name: '' }, releaseFire() {} }, look() {}, openMap() {}, phoneOut: none, putAway() {}, sound: { start() {} }, sling() {},
  });
  const prompt = document.getElementById('prompt');
  window.__qs.touch = touch;
  window.__qs.frame = () => {
    const p = arg.startsWith('car') ? '' : fishing.prompt;
    prompt.hidden = !p;
    prompt.innerHTML = p;
    prompt.classList.remove('hold');
    touch.update();
  };
  window.__qs.frame();
  return { slots: 0 };
}
