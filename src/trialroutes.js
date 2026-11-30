export const TRIALS = [
  {
    id: 'mainmall', name: 'Main Mall Sprint', blurb: 'Ladner Clock Tower to the Engineering Cairn', km: 0.7,
    gates: [[-764.1, -776.5, 26], [-709.9, -673.4, 28], [-667.9, -574.9, 29], [-597.4, -444.4, 30], [-556.8, -370.3, 29], [-501.4, -267.9, 28], [-446, -165.5, 29]],
  },
  {
    id: 'loop', name: 'Campus Loop', blurb: 'Main Mall, Agronomy Road, East Mall and University Boulevard', km: 1.7, loop: true,
    gates: [[-544.9, -387.5, 29], [-538, -335.5, 28], [-465.1, -199.5, 29], [-391, -64.1, 28], [-266.6, -52.4, 118], [-197.2, -136.6, -154], [-269.4, -273, -151], [-342.4, -408.9, -151], [-407.9, -547.1, -175], [-540.2, -497.7, -62]],
  },
  {
    id: 'wreck', name: 'Wreck Beach Run', blurb: 'Rose Garden down Northwest Marine Drive to the Trail 6 stairs', km: 0.9,
    gates: [[-898.8, -1016.3, -52], [-996, -941.8, -50], [-1079.1, -852.9, -33], [-1131.5, -742.6, -18], [-1150.1, -622.2, -4], [-1165.7, -501, -12], [-1156.2, -385.5, 44], [-1057.2, -313.6, 55]],
  },
];

export const TRIAL = { gateWidth: 9, gateHeight: 3.6, hit: 6.5, startRadius: 9, countdown: 3, giveUp: 1, resultMs: 9000, show: 500 };
