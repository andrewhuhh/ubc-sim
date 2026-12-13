(() => {
  if (sessionStorage.getItem('bench.start') !== 'yes') return location.replace('/');
  sessionStorage.removeItem('bench.start');
  history.replaceState(null, '', '/run.html?ios=1&touch=1&net=local');
  const get = fetch.bind(window);
  window.fetch = (input, init) => {
    const url = new URL(input.url || input, document.baseURI);
    if ((init?.method || input.method || 'GET') !== 'GET' || (url.protocol !== 'data:' && (url.origin !== location.origin || url.pathname.startsWith('/api/')))) return Promise.resolve(new Response(null, { status: 404 }));
    return get(input, init);
  };
  let beacons = 0;
  navigator.sendBeacon = (url) => {
    if (url === '/api/boot') beacons++;
    return true;
  };
  let seed = 0x5eed;
  Math.random = () => ((seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296);
  const run = { outcome: 'interrupted', last: 'page', previousFinish: !!localStorage.getItem('ubcsim.bootTimes') };
  const save = () => localStorage.setItem('bench.result', JSON.stringify({ ...run, bootBeacons: beacons }));
  const stop = (outcome) => {
    if (run.outcome !== 'interrupted') return;
    run.outcome = outcome;
    save();
    location.replace('/');
  };
  save();
  document.addEventListener('visibilitychange', () => { if (document.hidden) stop('hidden'); });
  document.addEventListener('webglcontextlost', () => stop('context lost'), true);
  addEventListener('error', () => stop('error'));
  addEventListener('unhandledrejection', () => stop('rejection'));
  setTimeout(() => stop('timeout'), 360000);
  sessionStorage.setItem('ubcsim.here', '1');
  localStorage.removeItem('ubcsim.boot');
  localStorage.removeItem('ubcsim.spot');
  localStorage.removeItem('ubcsim.backdrop');
  addEventListener('DOMContentLoaded', () => {
    const form = document.getElementById('shell');
    form.querySelector('input').value = 'Benchmark';
    form.dataset.early = '1';
  });
  window.benchStop = stop;
  window.benchSave = save;
  window.benchRun = run;
})();
