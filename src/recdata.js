export const TOTEM = {
  id: 'totem', name: 'Totem Park Residence', at: [-588, 226], heading: 128,
  table: [0, -6], to: 7, area: 70,
};

export const WALL = {
  id: 'wall', name: 'Storm the Wall', at: [-337.6, -888.4], heading: 299.3, height: 3.66, width: 6, deck: 2.2, area: 260,
  start: [-304.6, -719.2],
  gates: [
    { at: [-328.5, -763.3], leg: 'sprint', label: 'Swim handoff', w: 8.4 },
    { at: [-359.6, -821.6], leg: 'swim', label: 'Bike rack', w: 8.4 },
    { at: [-371, -851], leg: 'bike', label: 'Bike gate 1', w: 8.4 },
    { at: [-381.5, -876.2], leg: 'bike', label: 'Bike gate 2', w: 8.4 },
    { at: [-345, -900.1], leg: 'bike', label: 'Bike gate 3', w: 4.6 },
    { at: [-313.4, -917.4], leg: 'bike', label: 'Dismount', w: 4.6 },
  ],
  lane: [[-331.6, -769.1], [-359.6, -821.6]],
  rack: [-366.5, -820.5],
  rivals: [['Kin Krushers', 31.4], ['Totem Park Pyros', 36.8], ['Sauder Stormers', 42.5], ['EUS Wall-E', 49.9]],
};

export const TRAIL6 = {
  id: 'trail6', name: 'Wreck Beach Trail 6', steps: 473,
  path: [
    [-1237.4, -191.2], [-1224.8, -196.4], [-1218.4, -200.3], [-1214.3, -200.8], [-1208.8, -204.3], [-1195.9, -210.5], [-1183.5, -214.2], [-1160.4, -225.3],
    [-1144.5, -235.2], [-1137.4, -243.3], [-1127.9, -248.5], [-1110, -254.3], [-1086.3, -259.1], [-1083.4, -261], [-1082, -264.7], [-1082.7, -270.6],
    [-1091.8, -289], [-1092.8, -291.4], [-1092.8, -293.4], [-1091, -296.2], [-1089.7, -295.8], [-1085.2, -304.6], [-1074, -320.3],
  ],
  fire: [-1255, -180], area: 320,
  locals: [['Maya, Kin 4th year', 24.8], ['Coach Dev', 29.5], ['Jonah, Forestry', 36.2], ['Wren, Arts', 47.9]],
};

const place = (name, x, z) => ({ name, x, z, kind: 'club' });

export const REC_PLACES = [
  place(TOTEM.name + ' · commons lawn and ping-pong', -594, 220),
  place(WALL.name + ' · relay start, Athletes Walk', WALL.start[0] + 2, WALL.start[1] - 3),
  place(WALL.name + ' · the wall at the SRC', -322, -899),
  place(TRAIL6.name + ' · beach bottom', -1243, -186),
  place(TRAIL6.name + ' · trailhead on SW Marine Drive', -1070, -326),
];
