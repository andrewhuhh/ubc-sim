import { allowLeave } from './keyguard.js';
const KEY = 'ubcsim.district';
const ARRIVE = 'ubcsim.arrive';

export const DISTRICTS = {
  ubc: { name: 'UBC Point Grey', sub: 'Campus', data: 'data/campus.json', lots: 'data/lots.json', world: 'data/world/ubc/', map: 'data/map/ubc/', terrain: 'data/terrain.bin', spot: 'spot', room: '' },
  downtown: { name: 'Downtown Vancouver', sub: 'Downtown', data: 'data/downtown.json', terrain: 'data/downtown-terrain.bin', spot: 'spot.downtown', room: '-downtown' },
};

export const DOWNTOWN_OPEN = false;

export const districtOpen = (key) => !!DISTRICTS[key] && (key !== 'downtown' || DOWNTOWN_OPEN);

function pick() {
  const q = new URLSearchParams(location.search).get('district');
  if (districtOpen(q)) return q;
  try {
    const v = localStorage.getItem(KEY);
    if (districtOpen(v)) return v;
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
  allowLeave();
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
