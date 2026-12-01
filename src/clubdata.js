export const ARCHERY = {
  id: 'archery', name: 'UBC Archery Club', at: [127.2, 337.3], heading: 28.2,
  lanes: [
    { d: 18, x: -6, face: 0.8 },
    { d: 30, x: 0, face: 1.22 },
    { d: 50, x: 6, face: 1.22 },
  ],
  ends: 3, arrows: 6, line: { half: 9, depth: 1.6 }, shed: [-15, -4], area: 90,
  wind: [0.4, 3.2], drift: 0.2, gravity: 9.81,
};

export const inArcheryLanes = (x, z) => {
  const h = (ARCHERY.heading * Math.PI) / 180, dx = x - ARCHERY.at[0], dz = z - ARCHERY.at[1];
  const across = dx * Math.cos(h) - dz * Math.sin(h), along = dx * Math.sin(h) + dz * Math.cos(h);
  return Math.abs(across) <= 12 && along >= -2 && along <= ARCHERY.lanes[ARCHERY.lanes.length - 1].d + 10;
};

export const GUNCLUB = {
  id: 'gun', name: 'UBC Sport Shooting Club', stage: 'Three Box Drill', at: [460, 860], heading: 240,
  boxes: [[-6, 0], [0, 8], [6, 15]],
  targets: [
    { kind: 'plate', x: -10, d: 15, y: 1.1 }, { kind: 'plate', x: -8.6, d: 15, y: 1.1 }, { kind: 'plate', x: -7.2, d: 15, y: 1.1 }, { kind: 'plate', x: -5.8, d: 15, y: 1.1 },
    { kind: 'popup', x: -1.6, d: 21, box: 1 }, { kind: 'popup', x: 2.1, d: 21, box: 1 }, { kind: 'noshoot', x: 0.25, d: 21 },
    { kind: 'swinger', x: 8, d: 27, box: 2 }, { kind: 'noshoot', x: 8, d: 26.4 },
    { kind: 'plate', x: 11.4, d: 22, y: 1.2 }, { kind: 'plate', x: 12.8, d: 22, y: 1.2 },
  ],
  popupTime: 3, penalty: { miss: 5, noshoot: 10, fault: 3 }, standby: [1.2, 2.6], area: 45,
};

export const CAIRN = {
  id: 'cairn', name: 'Engineering Cairn', at: [-448.9, -188.4], heading: 209.3,
  esc: [-349.0, -166.6, -329.3, -177.3, -346.5, -208.9, -366.3, -198.3], escH: 7.8, hangout: [-336.5, -167.5],
  time: 70, guardAt: 32, reach: 9, caught: 12, area: 60, paint: 60,
};

export const HACKATHON = {
  id: 'hack', name: 'ICICS Hack Night', at: [-359, -99.5], heading: 0,
  time: 75, ttl: 18, gap: [3.5, 6], area: 40,
};

const place = (c, text) => {
  const h = (c.heading * Math.PI) / 180;
  return { name: c.name + ' · ' + text, x: c.at[0] - Math.cos(h) * 4, z: c.at[1] + Math.sin(h) * 4, kind: 'club' };
};

export const CLUB_PLACES = [place(ARCHERY, 'archery range, 18 to 50 m'), place(GUNCLUB, 'practical pistol range'), place(CAIRN, 'overnight repaint with the Redjackets'), place(HACKATHON, 'fix the build before judging')];
