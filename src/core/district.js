const KEY = 'ubcsim.district';
const ARRIVE = 'ubcsim.arrive';

export const DISTRICTS = {
  ubc: { name: 'UBC Point Grey', sub: 'Campus', data: 'data/campus.json', terrain: 'data/terrain.bin', spot: 'spot', room: '' },
  downtown: { name: 'Downtown Vancouver', sub: 'Downtown', data: 'data/downtown.json', terrain: 'data/downtown-terrain.bin', spot: 'spot.downtown', room: '-downtown' },
};

function pick() {
  const q = new URLSearchParams(location.search).get('district');
  if (DISTRICTS[q]) return q;
  try {
    const v = localStorage.getItem(KEY);
    if (DISTRICTS[v]) return v;
  } catch {}
  return 'ubc';
}

export const DISTRICT = pick();
export const district = DISTRICTS[DISTRICT];

export function travel(to, stop) {
  try {
    localStorage.setItem(KEY, to);
    sessionStorage.setItem(ARRIVE, stop);
  } catch {}
  const url = new URL(location.href);
  url.searchParams.delete('district');
  url.searchParams.delete('arrive');
  location.replace(url);
}

export function takeArrival() {
  try {
    const v = sessionStorage.getItem(ARRIVE) || new URLSearchParams(location.search).get('arrive');
    sessionStorage.removeItem(ARRIVE);
    return v;
  } catch {
    return null;
  }
}
