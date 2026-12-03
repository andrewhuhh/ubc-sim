// Passive tips: short toasts that show once per player when their condition is met. `when` lists
// thresholds that must all hold: `since` (seconds played since spawning), `played` (seconds played in
// total), `walked` (metres on foot in total) and `used` (an action from core/bindings.js pressed at least
// once). `skip` marks the tip seen without showing it once any of its facts hold: `used` (that action
// was pressed) or `setting` (that settings key is on). `key` is the action the copy names; the copy
// gets its live key cap, or null when unbound or on touch. `topic` is the Tips guidebook page a click
// opens, and `preview` names an entry of PREVIEWS.

export const PASSIVE = [
  {
    id: 'pov', when: { since: 5 }, skip: { used: 'view' }, key: 'view', topic: 'views', preview: 'views',
    text: (key, touch) => (touch ? 'Tap the eye button to cycle between POVs' : key ? 'Press ' + key + ' to cycle between POVs' : null),
  },
  {
    id: 'funmode', when: { since: 25 }, skip: { used: 'fun', setting: 'fun' }, key: 'fun', topic: 'funmode', preview: 'sling',
    text: (key, touch) => (touch || !key ? 'Turn on fun movement mode in Settings' : 'Press ' + key + ' to turn on fun movement mode'),
  },
];

// Each preview is a loop of 24-unit SVG frames, one every `ms`.
export const PREVIEWS = {
  views: {
    ms: 700,
    frames: [
      '<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4.4 3.6-8 8-8s8 3.6 8 8"/>',
      '<circle cx="12" cy="9" r="2.2"/><path d="M8.5 17c0-2 1.6-3.6 3.5-3.6s3.5 1.6 3.5 3.6M3 20h18"/>',
      '<rect x="3" y="3" width="18" height="18" rx="3"/><circle cx="12" cy="12" r="2"/><path d="M12 7v1M12 16v1M7 12h1M16 12h1"/>',
      '<path d="M2 12s3.6-6.5 10-6.5S22 12 22 12s-3.6 6.5-10 6.5S2 12 2 12z"/><circle cx="12" cy="12" r="2.8"/>',
    ],
  },
  sling: {
    ms: 260,
    frames: [7, 9.5, 12, 14.5, 17, 14.5, 12, 9.5].map((x) => '<path d="M3 2h18M12 2L' + x + ' 15.4"/><circle cx="' + x + '" cy="18" r="2.6"/>'),
  },
};
