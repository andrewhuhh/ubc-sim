export const ARCHERY = {
  id: 'archery', name: 'UBC Archers', room: 'Gym F', building: 'Robert F. Osborne Centre - Unit 2',
  at: [14, 52], heading: 208.3,
  hall: { half: 9, back: -4, front: 22, h: 7 }, lobby: { x: 14.8, d0: -4, d1: 0.5, h: 3.2 }, door: { d: -2.4, w: 1.8, h: 2.4 },
  bosses: 6, gap: 3, range: 18, face: 0.4, spot: 0.75, wait: -3, max: 12, npcs: 7,
  ends: 5, arrows: 3, lobbyTime: 15, call: 8, shoot: 120, collect: 45, npcCollect: 30, done: 8,
  gravity: 9.81, area: 40,
};

const archPoint = (x, d) => {
  const h = (ARCHERY.heading * Math.PI) / 180;
  return [ARCHERY.at[0] + Math.cos(h) * x + Math.sin(h) * d, ARCHERY.at[1] - Math.sin(h) * x + Math.cos(h) * d];
};

/** The club's door in world x, z: the recessed entrance on Unit 2's east side. */
export const ARCHERY_DOOR = archPoint(ARCHERY.lobby.x + 3, ARCHERY.door.d);

/** Hands Unit 2 to the club: the generic building pass skips it and the range builds its own shell around Gym F. */
export function prepareArchery(data) {
  const b = data.buildings.find((o) => o.n === ARCHERY.building);
  if (b) b.skip = true;
  return b || null;
}

export const CAIRN = {
  id: 'cairn', name: 'Engineering Cairn', at: [-448.9, -188.4], heading: 209.3,
  shape: { h: 2.0, top: 0.62, base: 1.15 },
  esc: [-349.0, -166.6, -329.3, -177.3, -346.5, -208.9, -366.3, -198.3], escH: 7.8, hangout: [-336.5, -167.5],
  time: 70, guardAt: 32, reach: 9, caught: 12, area: 60, paint: 60,
};

const place = (c, text) => {
  const h = (c.heading * Math.PI) / 180;
  return { name: c.name + ' · ' + text, x: c.at[0] - Math.cos(h) * 4, z: c.at[1] + Math.sin(h) * 4, kind: 'club' };
};

export const CLUB_PLACES = [
  { name: ARCHERY.name + ' · ' + ARCHERY.room + ', Osborne Centre', x: ARCHERY_DOOR[0], z: ARCHERY_DOOR[1], kind: 'club' },
  place(CAIRN, 'overnight repaint with the Redjackets'),
];
