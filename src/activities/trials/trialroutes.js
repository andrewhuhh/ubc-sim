export const TRIALS = [
  {
    id: 'marine', version: 1, name: 'Marine Drive Meet', blurb: 'Rose Garden turnout to South Marine Drive', km: 4.4, vehicle: 'car', mode: 'normal', radius: 10,
    meetup: [-859, -1070],
    gates: [[-845.2, -1057.4, -52.4], [-932.5, -990.1, -51.7], [-1033.8, -910, -36.9], [-1092.9, -831.2, -22.4], [-1139.7, -717.4, -5.3], [-1155.3, -549.3, -12.1], [-1176.5, -450.8, 25.1], [-1139, -370.9, 55], [-1057.2, -313.6, 24.2], [-1019.8, -230.4, 5.2], [-1011.5, -139.7, 33.3], [-950.5, -47, 41.7], [-885.5, 26, 60.9], [-795, 76.4, 30.1], [-738.2, 174.4, 13.8], [-702.5, 320.1, 36.8], [-642, 401, 61.2], [-581.2, 434.4, 39.8], [-516.9, 511.6, 36.9], [-455.1, 593.9, 36], [-396.8, 674.2, 36.6], [-298, 807.4, 38.6], [-241.5, 878.1, 44.3], [-178.6, 942.6, 48.1], [-87.7, 1024.2, 50], [421.4, 1451.1, 50.9], [510.2, 1523.2, 54.9], [682.3, 1644, 49.1], [776.1, 1725.3, 48.7], [844.8, 1785.6, 49.8], [967, 1888.8, 50.9], [1084.9, 1984.6, 55], [1211, 2072.8, 59.3], [1250.9, 2096.5, 59.3]],
  },
  {
    id: 'coastal', version: 1, name: 'Coastal Cycling Club', blurb: 'Spanish Banks to the campus along Northwest Marine Drive', km: 2.5, vehicle: 'bike', mode: 'normal', firstPerson: true, radius: 7,
    gates: [[1253.5, -1906.8, -107.4], [1151.9, -1938.6, -99.2], [1026.3, -1959, -89.8], [930.9, -1958.7, -84.9], [830.4, -1949.7, -93.6], [729.1, -1956.1, -111], [600.8, -2005.3, -110.5], [511.1, -2038.9, -103.8], [409.8, -2063.8, -92.4], [147.1, -2074.6, -84.8], [56.4, -2066.4, -57.1], [-19.5, -2017.3, -55.4], [-178.5, -1907.6, -60.2], [-290.3, -1843.5, -54.3], [-364.5, -1790.1, -29.3], [-431.8, -1670.2, -63.7], [-517.7, -1627.7, -26.1], [-561.7, -1537.7, -55], [-643.3, -1480.6, -35.4], [-704.2, -1394.9, 2.7], [-697.6, -1254.3, 10.8], [-683.6, -1180.6, -39], [-688.3, -1174.8, -39]],
  },
  {
    id: 'mall', version: 1, name: 'Main Mall Run Club', blurb: 'Flagpole plaza to the south end of Main Mall', km: 1.2, vehicle: 'foot', mode: 'normal', firstPerson: true, radius: 4,
    gates: [[-839.5, -955.2, 153], [-867.8, -941.5, 28], [-843.6, -900.8, 28], [-788.5, -798.1, 28], [-764.1, -776.5, 28], [-753.1, -754.3, 28], [-701.2, -657.1, 28], [-689.8, -633.6, 28], [-663.1, -566.3, 28], [-621.4, -486.6, 28], [-554, -365.1, 28], [-476.3, -221.4, 28], [-446, -165.5, 28], [-376.1, -36.6, 28], [-355.3, 4.4, 28], [-320.9, 66.7, 28]],
  },
  {
    id: 'canopy', version: 1, name: 'Cedar Line', blurb: 'A timber practice line off Sherry Sakamoto Trail', km: 0.1, vehicle: 'foot', mode: 'fun', firstPerson: true, hidden: true, parkour: true, radius: 2.2,
    gates: [[1112, 345, 90, 85.4], [1122, 345, 63, 88.2], [1127, 347.5, 63, 89.6], [1132, 350, 63, 89.2], [1142, 355, 59, 89.8], [1147, 358, 59, 91], [1152, 361, 79, 90.5], [1162, 363, 117, 91.2], [1167, 360.5, 117, 92], [1172, 358, 121, 89.7], [1182, 352, 112, 87.7], [1192, 348, 112, 85]],
  },
  {
    id: 'rooftops', version: 1, name: 'Buchanan After Hours', blurb: 'Climb, swing and cross the Buchanan roofs', km: 0.3, vehicle: 'foot', mode: 'fun', firstPerson: true, hidden: true, parkour: true, radius: 3,
    gates: [[-748, -824, -160, 86.7], [-749, -838, -153, 100.8], [-763, -869, -168, 96.9], [-770, -895, 145, 96.9], [-754, -922, 145, 99], [-736, -952, 112, 93.6], [-690, -977, 17, 93.6], [-680, -960, -40, 98.4], [-704, -929, -17, 100], [-716, -910, 28, 99.2], [-704, -865, 29, 99.7]],
  },
];

export const MEET_CARS = Array.from({ length: 8 }, (_, i) => ({ kind: 'coupe', x: -866 + i * 2.65, z: -1073 - i * 2.2, a: 40 }));

export const CEDAR_DECKS = [
  [1122, 345, 87], [1132, 350, 88], [1142, 355, 88.6], [1152, 361, 89.3], [1162, 363, 90], [1172, 358, 88.5], [1182, 352, 86.5],
];

export const TRIAL = { gateWidth: 9, gateHeight: 3.6, hit: 6.5, startRadius: 12, countdown: 3, giveUp: 1, resultMs: 15000, show: 220 };

export const VEHICLES = {
  bike: { kind: 'Cycling club', rule: 'Bike only', verb: 'rode' },
  foot: { kind: 'Run club', rule: 'On foot only', verb: 'ran' },
  car: { kind: 'Car meet', rule: 'Cars only', verb: 'drove' },
};

export const MODES = { fun: 'Parkour · Fun mode', normal: 'Standard mode' };
export const presets = (t) => VEHICLES[t.vehicle].rule + ' · ' + MODES[t.mode] + (t.firstPerson ? ' · first person' : '');
export const TRIAL_PLACES = TRIALS.filter((t) => !t.hidden).map((t) => ({ name: t.name + ' · ' + VEHICLES[t.vehicle].kind.toLowerCase(), x: t.gates[0][0], z: t.gates[0][1], kind: 'trial' }));
