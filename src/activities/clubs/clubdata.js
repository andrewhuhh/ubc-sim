export const CAIRN = {
  id: 'cairn', name: 'Engineering Cairn', at: [-448.9, -188.4], heading: 209.3,
  esc: [-349.0, -166.6, -329.3, -177.3, -346.5, -208.9, -366.3, -198.3], escH: 7.8, hangout: [-336.5, -167.5],
  time: 70, guardAt: 32, reach: 9, caught: 12, area: 60, paint: 60,
};

const place = (c, text) => {
  const h = (c.heading * Math.PI) / 180;
  return { name: c.name + ' · ' + text, x: c.at[0] - Math.cos(h) * 4, z: c.at[1] + Math.sin(h) * 4, kind: 'club' };
};

export const CLUB_PLACES = [place(CAIRN, 'overnight repaint with the Redjackets')];
