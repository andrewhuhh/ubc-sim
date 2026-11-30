export const RANGES = [
  { id: 'macinnes', name: 'MacInnes Field', at: [-306, -641], heading: -151, depth: 82, style: 'field' },
  { id: 'wolfson', name: 'Wolfson Field', at: [184, 266], heading: -152, depth: 100, style: 'field' },
  { id: 'wreck', name: 'Wreck Beach', at: [-1288, -126], heading: 'sea', depth: 85, style: 'beach' },
];

export const LAYOUT = [
  { kind: 'pop', x: -8, d: 13 },
  { kind: 'pop', x: -2.5, d: 17 },
  { kind: 'pop', x: 4, d: 14 },
  { kind: 'pop', x: 9, d: 20 },
  { kind: 'pop', x: -6, d: 25 },
  { kind: 'pop', x: 2.5, d: 29 },
  { kind: 'rail', x0: -9, x1: 9, d: 22, speed: 3.2 },
  { kind: 'rail', x0: -13, x1: 13, d: 36, speed: 4.6 },
  { kind: 'sway', x: -11, d: 31, amp: 0.5 },
  { kind: 'sway', x: 12, d: 27, amp: 0.6 },
  { kind: 'long', x: -10, d: 0.72 },
  { kind: 'long', x: 7, d: 0.86 },
  { kind: 'long', x: 0, d: 1 },
];

export const KINDS = {
  pop: { r: 0.42, pivot: 0.32, off: 1, points: 100, quick: 60 },
  rail: { r: 0.4, pivot: 0.5, off: 1, points: 150, quick: 0 },
  sway: { r: 0.38, pivot: 2.5, off: -1, chain: 0.55, points: 120, quick: 0 },
  long: { r: 0.75, pivot: 2.9, off: -1, chain: 0.15, points: 250, quick: 80 },
};

export const ROUND = { time: 50, countdown: 3, area: 18, pops: 3, popLife: [2.4, 3.6], popGap: [0.7, 1.4], reraise: { rail: 1.4, sway: 2, long: 1.2 }, longLife: 9 };
