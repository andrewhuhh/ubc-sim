export const TRIALS = [
  {
    id: 'loop', name: 'Campus Loop', blurb: 'Main Mall, Agronomy Road, East Mall and University Boulevard', km: 1.7, loop: true, vehicle: 'bike', mode: 'any',
    gates: [[-544.9, -387.5, 29], [-538, -335.5, 28], [-465.1, -199.5, 29], [-391, -64.1, 28], [-266.6, -52.4, 118], [-197.2, -136.6, -154], [-269.4, -273, -151], [-342.4, -408.9, -151], [-407.9, -547.1, -175], [-540.2, -497.7, -62]],
  },
  {
    id: 'wreck', name: 'Wreck Beach Run', blurb: 'Rose Garden down Northwest Marine Drive to the Trail 6 stairs', km: 0.9, vehicle: 'bike', mode: 'normal',
    gates: [[-898.8, -1016.3, -52], [-996, -941.8, -50], [-1079.1, -852.9, -33], [-1131.5, -742.6, -18], [-1150.1, -622.2, -4], [-1165.7, -501, -12], [-1156.2, -385.5, 44], [-1057.2, -313.6, 55]],
  },
  {
    id: 'core', name: 'Core Scramble', blurb: 'Koerner, the Clock Tower lawn, the Buchanan courtyard and back to Main Mall', km: 0.8, vehicle: 'foot', mode: 'fun',
    gates: [[-728, -668, 116], [-652, -705, 153], [-668, -800, -132], [-742, -805, -112], [-795, -850, -162], [-770, -955, -127], [-822, -925, -27], [-803, -768, 30], [-760, -735, 52]],
  },
  {
    id: 'thunderbird', name: 'Thunderbird Circuit', blurb: 'Thunderbird Boulevard, Wesbrook Mall, Agronomy Road and East Mall', km: 1.1, loop: true, vehicle: 'car', mode: 'any',
    gates: [[-91.7, 42.4, 118], [15.6, -14.7, 117], [124.5, -68.6, 117], [210.8, -147.8, -149], [121.7, -257.4, -66], [34.7, -209.8, -61], [-71.8, -152, -62], [-169.1, -75, 26]],
  },
];

export const TRIAL = { gateWidth: 9, gateHeight: 3.6, hit: 6.5, startRadius: 9, countdown: 3, giveUp: 1, resultMs: 9000, show: 500 };

export const VEHICLES = {
  bike: { kind: 'Bike time trial', rule: 'Bike only', verb: 'rode' },
  foot: { kind: 'Foot race', rule: 'On foot only, no bikes', verb: 'ran' },
  car: { kind: 'Car time trial', rule: 'Cars only', verb: 'drove' },
  bus: { kind: 'Bus time trial', rule: 'Buses only', verb: 'drove' },
  hop: { kind: 'Fountain hop', rule: 'On foot or by bike', verb: 'hopped' },
  any: { kind: 'Time trial', rule: 'Any way you like', verb: 'did' },
};

export const MODES = { fun: 'Fun mode on', normal: 'Fun mode off', any: 'Your own mode' };

export const presets = (t) => VEHICLES[t.vehicle || 'bike'].rule + ' · ' + MODES[t.mode || 'any'];

export const TRIAL_PLACES = TRIALS.map((t) => ({ name: t.name + ' · ' + VEHICLES[t.vehicle || 'bike'].kind.toLowerCase() + ' start (' + presets(t).toLowerCase() + ')', x: t.gates[0][0], z: t.gates[0][1], kind: 'trial' }));

export const HOP_FOUNTAINS = [
  ['Martha Piper Fountain', 'Martha Piper Fountain'],
  ['UBC River', 'UBC River'],
  ['Frank E. Buck', 'Frank E. Buck Fountain'],
  ['Classical Toy Boat', 'Rose Garden Fountain'],
  ['Yosef Wosk Reflecting Pool', 'MOA Reflecting Pool'],
];
