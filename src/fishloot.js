export const TIERS = ['Common', 'Uncommon', 'Rare', 'Legendary'];

const fish = (id, name, tier, kg, w, diff, look, mod = {}, note = '', extra = {}) => ({ id, name, kind: 'fish', tier, kg, w, diff, look, mod, note, water: 'sea', ...extra });
const crab = (id, name, tier, kg, w, diff, look, mod = {}, note = '') => ({ id, name, kind: 'crab', tier, kg, w, diff, look, mod, note, water: 'sea' });
const junk = (id, name, kg, w, note, mod = {}) => ({ id, name, kind: 'junk', tier: 0, kg, w, diff: 0.06, look: {}, mod: { rain: 1.3, fresh: 1.4, ...mod }, note, water: 'both' });

export const LOOT = [
  fish('herring', 'Pacific herring', 0, [0.08, 0.3], 10, 0.14, { back: '#4f6f8c', belly: '#e4ecf0', len: 3.4 }, { spring: 2.2, snow: 1.5, night: 1.2 }, 'Small, silver and the whole Salish Sea runs on them.'),
  fish('perch', 'Shiner surfperch', 0, [0.1, 0.45], 9, 0.22, { back: '#6f8a7a', belly: '#dfe6cf', len: 2.3, bars: '#c9a24a' }, { sand: 1.4, day: 1.3, night: 0.5 }, 'Surfperch give birth to live young. Respect.'),
  fish('flounder', 'Starry flounder', 1, [0.5, 3.2], 5, 0.36, { back: '#6b5a3d', belly: '#a89167', len: 1.7, spots: '#3b2f22', fins: '#e7b13a' }, { sand: 2, rock: 0.4 }, 'Both eyes on one side and orange-striped fins.'),
  fish('rockfish', 'Copper rockfish', 1, [0.4, 2.4], 4, 0.42, { back: '#a35a2e', belly: '#e9b07a', len: 2.2, spots: '#6b3417', spiny: true }, { rock: 2.6, sand: 0.4 }, 'Spiny. Hold it carefully.'),
  crab('redrock', 'Red rock crab', 0, [0.3, 0.9], 6, 0.26, { back: '#b23a2a', belly: '#e7a27a' }, { rock: 2, night: 1.4 }, 'Black-tipped claws and a short temper.'),
  crab('dungeness', 'Dungeness crab', 1, [0.6, 1.3], 4, 0.34, { back: '#9a5a4a', belly: '#e7c29a' }, { sand: 1.8, night: 1.5 }, 'Worth a Granville Island price tag.'),
  fish('cutthroat', 'Coastal cutthroat trout', 1, [0.3, 1.8], 3, 0.48, { back: '#5d6b45', belly: '#eadfc0', len: 3, spots: '#2a2a1e', throat: '#d8452f' }, { rain: 1.6, fresh: 3 }, 'Look for the red slash under the jaw.', { water: 'both' }),
  fish('pink', 'Pink salmon', 1, [1.2, 2.8], 2.5, 0.5, { back: '#5d7180', belly: '#eef0ee', len: 3.2, spots: '#22303a' }, { summer: 2.5, oddYear: 2.5, evenYear: 0.35 }, 'Pinks run in odd years, so an even-year one is a stray.'),
  fish('coho', 'Coho salmon', 2, [2, 6.5], 1.6, 0.62, { back: '#3f5f7a', belly: '#e8ecee', len: 3.3, spots: '#1d2a33' }, { fall: 2.2, rain: 1.6 }, 'Silvers come into the bays in autumn rain.'),
  fish('chum', 'Chum salmon', 2, [4, 10], 1.3, 0.64, { back: '#5f6a4a', belly: '#d9d2b4', len: 3.4, bars: '#7c4a7a' }, { fall: 2.6 }, 'Dog salmon, for the teeth. Calico bars for the season.'),
  fish('lingcod', 'Lingcod', 2, [2, 18], 1.2, 0.7, { back: '#6b6a4a', belly: '#d8d0a8', len: 3.8, spots: '#3c3a24', big: true }, { rock: 2.2, night: 1.4, rain: 1.2, sand: 0.5 }, 'Not a ling and not a cod. All teeth.'),
  fish('chinook', 'Chinook salmon', 2, [4, 22], 0.7, 0.78, { back: '#465e5a', belly: '#eef0ea', len: 3.6, spots: '#1b2622', big: true }, { twilight: 2, summer: 1.5 }, 'The king. A "spring" if you ask a local.'),
  fish('koi', 'Nitobe koi', 1, [1, 5], 8, 0.38, { back: '#f08a3a', belly: '#fff4e6', len: 2.7, spots: '#ffffff' }, {}, 'A garden resident. You gently let it go.', { water: 'fresh', release: true }),
  junk('ubccard', 'Lost UBCcard', [0.01, 0.01], 1.4, 'Somebody is locked out of their residence right now.'),
  junk('textbook', 'Soggy MATH 100 textbook', [1.1, 1.6], 1.2, '$189 new. Considerably less now.'),
  junk('cookie', 'Blue Chip cookie', [0.08, 0.1], 1.1, 'Still good? Debatable.'),
  junk('compass', 'Compass card', [0.01, 0.01], 1.2, 'There is $3.15 left on it. Score.'),
  junk('lock', 'Bike lock', [0.9, 1.4], 1.1, 'Still locked. To nothing.'),
  junk('boot', 'Old boot', [0.6, 1.1], 1.2, 'A classic of the genre.'),
  junk('cone', 'Traffic cone', [1.2, 2], 0.9, 'Engineering students were here.'),
  { id: 'thunderbird', name: 'Golden Thunderbird', kind: 'rare', tier: 3, kg: [1.5, 1.5], w: 0.12, diff: 0.9, look: {}, mod: { night: 2.2, fog: 2.5, rain: 1.3 }, note: 'Tuum est. It is yours.', water: 'both' },
];

export const BY_ID = Object.fromEntries(LOOT.map((it) => [it.id, it]));

const vanFmt = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Vancouver', year: 'numeric', month: 'numeric', hour: 'numeric', minute: 'numeric', hourCycle: 'h23' });

export function conditions(zone, hourOverride, weather) {
  const p = Object.fromEntries(vanFmt.formatToParts(new Date()).map((x) => [x.type, x.value]));
  const hour = hourOverride ?? Number(p.hour) + Number(p.minute) / 60;
  const month = Number(p.month), year = Number(p.year);
  const tags = new Set([zone.kind, weather]);
  tags.add(zone.fresh ? 'fresh' : 'sea');
  if (hour < 5.5 || hour >= 21) tags.add('night');
  else tags.add('day');
  if ((hour >= 5 && hour < 8) || (hour >= 17 && hour < 20.5)) tags.add('twilight');
  if (month >= 2 && month <= 4) tags.add('spring');
  if (month >= 6 && month <= 9) tags.add('summer');
  if (month >= 9 && month <= 11) tags.add('fall');
  tags.add(year % 2 ? 'oddYear' : 'evenYear');
  return tags;
}

export function biteDelay(tags) {
  const k = (tags.has('rain') ? 0.85 : 1) * (tags.has('twilight') ? 0.8 : 1);
  return (2.5 + Math.random() * 6.5) * k;
}

export function roll(tags, rand = Math.random) {
  const water = tags.has('fresh') ? 'fresh' : 'sea';
  const pool = LOOT.filter((it) => it.water === 'both' || it.water === water).map((it) => {
    let w = it.w;
    for (const [tag, m] of Object.entries(it.mod)) if (tags.has(tag)) w *= m;
    return [it, w];
  });
  let r = rand() * pool.reduce((s, [, w]) => s + w, 0);
  let item = pool[pool.length - 1][0];
  for (const [it, w] of pool) {
    if ((r -= w) <= 0) { item = it; break; }
  }
  const [lo, hi] = item.kg;
  const size = Math.pow(rand(), 1.7);
  const kg = lo + (hi - lo) * size;
  return { item, kg: kg < 0.1 ? Math.round(kg * 1000) / 1000 : Math.round(kg * 10) / 10, size, diff: Math.min(1, item.diff + (item.kind === 'fish' ? size * 0.12 : 0)) };
}

export function fmtKg(kg) {
  return kg < 0.1 ? Math.round(kg * 1000) + ' g' : kg.toFixed(1) + ' kg';
}

const INK = '#1d1f23';

function fishShape(g, L, sil) {
  const len = L.len || 3, h = 26 / Math.sqrt(len / 2.2), w = 74;
  g.save();
  g.translate(64, 48);
  if (L.big) g.scale(1.06, 1.06);
  const body = new Path2D();
  body.moveTo(-w / 2, 0);
  body.bezierCurveTo(-w / 2 + 10, -h, w / 2 - 18, -h * 0.9, w / 2 - 6, -2);
  body.lineTo(w / 2 + 14, -h * 0.55);
  body.lineTo(w / 2 + 10, 0);
  body.lineTo(w / 2 + 14, h * 0.55);
  body.lineTo(w / 2 - 6, 2);
  body.bezierCurveTo(w / 2 - 18, h * 0.9, -w / 2 + 10, h, -w / 2, 0);
  g.scale(-1, 1);
  const fin = new Path2D();
  fin.moveTo(-6, -h * 0.72);
  fin.lineTo(L.spiny ? 4 : 8, -h * (L.spiny ? 1.35 : 1.15));
  if (L.spiny) for (let i = 0; i < 4; i++) { fin.lineTo(8 + i * 5, -h * 0.95); fin.lineTo(12 + i * 5, -h * 1.3); }
  fin.lineTo(L.spiny ? 30 : 18, -h * 0.75);
  fin.closePath();
  g.fillStyle = sil ? '#4a5560' : L.fins || L.back;
  g.fill(fin);
  if (sil) {
    g.fillStyle = '#4a5560';
    g.fill(body);
  } else {
    const grad = g.createLinearGradient(0, -h, 0, h);
    grad.addColorStop(0, L.back);
    grad.addColorStop(0.5, L.back);
    grad.addColorStop(0.62, L.belly);
    grad.addColorStop(1, L.belly);
    g.fillStyle = grad;
    g.fill(body);
    g.save();
    g.clip(body);
    if (L.bars) {
      g.fillStyle = L.bars;
      g.globalAlpha = 0.55;
      for (let i = -2; i <= 2; i++) g.fillRect(i * 11 - 3, -h, 5, h * 2);
      g.globalAlpha = 1;
    }
    if (L.spots) {
      g.fillStyle = L.spots;
      let s = 7;
      for (let i = 0; i < 16; i++) {
        s = (s * 9301 + 49297) % 233280;
        const x = -w / 2 + 14 + (s / 233280) * (w - 6), y = -h * 0.75 + ((s * 7) % 100) / 100 * h * 0.9;
        g.beginPath();
        g.arc(x, y, 1.6, 0, Math.PI * 2);
        g.fill();
      }
    }
    if (L.throat) {
      g.fillStyle = L.throat;
      g.fillRect(-w / 2 + 6, h * 0.2, 12, 3);
    }
    g.restore();
  }
  g.lineWidth = 2.2;
  g.strokeStyle = INK;
  g.stroke(fin);
  g.stroke(body);
  g.beginPath();
  g.moveTo(-w / 2 + 16, -h * 0.55);
  g.quadraticCurveTo(-w / 2 + 21, 0, -w / 2 + 16, h * 0.55);
  g.lineWidth = 1.5;
  g.stroke();
  if (!sil) {
    g.fillStyle = '#fff';
    g.beginPath();
    g.arc(-w / 2 + 9, -h * 0.18, 3.4, 0, Math.PI * 2);
    g.fill();
    g.stroke();
    g.fillStyle = INK;
    g.beginPath();
    g.arc(-w / 2 + 9, -h * 0.18, 1.6, 0, Math.PI * 2);
    g.fill();
  }
  g.restore();
}

function crabShape(g, L, sil) {
  g.save();
  g.translate(64, 52);
  g.strokeStyle = INK;
  g.lineWidth = 2.2;
  g.lineCap = 'round';
  const fill = sil ? '#4a5560' : L.back;
  for (const s of [-1, 1]) {
    for (let i = 0; i < 4; i++) {
      g.beginPath();
      g.moveTo(s * 18, 4 + i * 4);
      g.lineTo(s * (34 + i * 2), 6 + i * 6);
      g.lineTo(s * (40 + i * 2), 18 + i * 5);
      g.lineWidth = 4.5;
      g.strokeStyle = INK;
      g.stroke();
      g.lineWidth = 2.2;
      g.strokeStyle = fill;
      g.stroke();
    }
    g.strokeStyle = INK;
    g.beginPath();
    g.moveTo(s * 20, -4);
    g.quadraticCurveTo(s * 34, -16, s * 30, -26);
    g.lineWidth = 5;
    g.stroke();
    g.beginPath();
    g.ellipse(s * 30, -30, 9, 6, s * 0.5, 0, Math.PI * 2);
    g.fillStyle = fill;
    g.fill();
    g.lineWidth = 2.2;
    g.stroke();
    if (!sil && L.back === '#b23a2a') {
      g.fillStyle = INK;
      g.beginPath();
      g.arc(s * 35, -34, 2.6, 0, Math.PI * 2);
      g.fill();
    }
  }
  g.beginPath();
  g.ellipse(0, 4, 27, 17, 0, 0, Math.PI * 2);
  g.fillStyle = fill;
  g.fill();
  g.stroke();
  if (!sil) {
    g.fillStyle = L.belly;
    g.globalAlpha = 0.5;
    g.beginPath();
    g.ellipse(0, 10, 18, 7, 0, 0, Math.PI * 2);
    g.fill();
    g.globalAlpha = 1;
    for (const s of [-1, 1]) {
      g.fillStyle = INK;
      g.beginPath();
      g.arc(s * 6, -14, 2.4, 0, Math.PI * 2);
      g.fill();
    }
  }
  g.restore();
}

function outlined(g, path, fill) {
  g.fillStyle = fill;
  g.fill(path);
  g.lineWidth = 2.2;
  g.strokeStyle = INK;
  g.stroke(path);
}

function rect(x, y, w, h, r = 4) {
  const p = new Path2D();
  p.roundRect(x, y, w, h, r);
  return p;
}

const JUNK = {
  ubccard(g) {
    outlined(g, rect(30, 22, 68, 46, 5), '#f7f7f4');
    g.fillStyle = '#002145';
    g.fillRect(31, 23, 66, 13);
    g.fillStyle = '#fff';
    g.font = '700 10px system-ui, sans-serif';
    g.fillText('UBCcard', 36, 33);
    outlined(g, rect(36, 41, 18, 22, 2), '#c9d3dc');
    g.fillStyle = '#9aa4b0';
    for (let i = 0; i < 3; i++) g.fillRect(60, 44 + i * 7, 30 - i * 6, 3);
  },
  textbook(g) {
    outlined(g, rect(30, 30, 66, 44, 3), '#f1ead8');
    outlined(g, rect(26, 22, 66, 44, 3), '#2e6fa8');
    g.fillStyle = '#f2a900';
    g.fillRect(34, 32, 50, 8);
    g.fillStyle = '#fff';
    g.font = '800 13px system-ui, sans-serif';
    g.fillText('MATH 100', 34, 58);
    g.fillStyle = 'rgba(90, 150, 200, 0.45)';
    g.beginPath();
    g.ellipse(70, 52, 14, 8, 0.4, 0, Math.PI * 2);
    g.fill();
  },
  cookie(g) {
    const p = new Path2D();
    p.arc(64, 48, 28, 0, Math.PI * 2);
    outlined(g, p, '#d8a35c');
    g.fillStyle = '#4a2a17';
    for (const [x, y] of [[52, 38], [72, 36], [62, 52], [78, 56], [48, 60], [66, 66], [80, 44]]) {
      g.beginPath();
      g.arc(x, y, 3.6, 0, Math.PI * 2);
      g.fill();
    }
  },
  compass(g) {
    outlined(g, rect(30, 24, 68, 44, 5), '#1a6fb5');
    g.fillStyle = '#fff';
    g.font = '700 12px system-ui, sans-serif';
    g.fillText('Compass', 38, 42);
    g.beginPath();
    g.arc(84, 56, 7, 0, Math.PI * 2);
    g.fillStyle = '#f2a900';
    g.fill();
  },
  lock(g) {
    const sh = new Path2D();
    sh.moveTo(48, 50);
    sh.lineTo(48, 32);
    sh.arc(64, 32, 16, Math.PI, 0);
    sh.lineTo(80, 50);
    g.lineWidth = 9;
    g.strokeStyle = INK;
    g.stroke(sh);
    g.lineWidth = 5;
    g.strokeStyle = '#9aa3ad';
    g.stroke(sh);
    outlined(g, rect(40, 46, 48, 34, 6), '#2f3a4a');
    g.fillStyle = '#f2a900';
    g.beginPath();
    g.arc(64, 62, 4, 0, Math.PI * 2);
    g.fill();
  },
  boot(g) {
    const p = new Path2D();
    p.moveTo(46, 18);
    p.lineTo(70, 18);
    p.lineTo(72, 54);
    p.lineTo(98, 62);
    p.quadraticCurveTo(104, 76, 92, 78);
    p.lineTo(40, 78);
    p.lineTo(42, 50);
    p.closePath();
    outlined(g, p, '#6b4a2f');
    g.fillStyle = '#3b2a1a';
    g.fillRect(40, 72, 54, 6);
    g.strokeStyle = '#e8e1d4';
    g.lineWidth = 1.5;
    for (let i = 0; i < 4; i++) {
      g.beginPath();
      g.moveTo(50, 26 + i * 7);
      g.lineTo(66, 30 + i * 7);
      g.stroke();
    }
  },
  cone(g) {
    const p = new Path2D();
    p.moveTo(64, 12);
    p.lineTo(86, 72);
    p.lineTo(42, 72);
    p.closePath();
    outlined(g, p, '#f26a1b');
    g.save();
    g.clip(p);
    g.fillStyle = '#f7f7f4';
    g.fillRect(30, 32, 70, 8);
    g.fillRect(30, 52, 70, 8);
    g.restore();
    g.stroke(p);
    outlined(g, rect(32, 72, 64, 8, 2), '#f26a1b');
  },
};

function thunderbird(g, sil) {
  const gold = sil ? '#4a5560' : '#f2b822';
  const p = new Path2D();
  p.moveTo(64, 20);
  p.lineTo(72, 30);
  p.lineTo(104, 22);
  p.lineTo(96, 34);
  p.lineTo(110, 36);
  p.lineTo(90, 46);
  p.lineTo(74, 46);
  p.lineTo(78, 70);
  p.lineTo(64, 82);
  p.lineTo(50, 70);
  p.lineTo(54, 46);
  p.lineTo(38, 46);
  p.lineTo(18, 36);
  p.lineTo(32, 34);
  p.lineTo(24, 22);
  p.lineTo(56, 30);
  p.closePath();
  outlined(g, p, gold);
  if (sil) return;
  g.fillStyle = '#002145';
  g.beginPath();
  g.arc(64, 34, 5, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = '#fff6c8';
  g.beginPath();
  g.moveTo(64, 50);
  g.lineTo(70, 60);
  g.lineTo(64, 70);
  g.lineTo(58, 60);
  g.closePath();
  g.fill();
  g.strokeStyle = 'rgba(255, 246, 200, 0.9)';
  g.lineWidth = 1.5;
  for (const [x, y] of [[20, 16], [108, 70], [30, 74]]) {
    g.beginPath();
    g.moveTo(x - 5, y);
    g.lineTo(x + 5, y);
    g.moveTo(x, y - 5);
    g.lineTo(x, y + 5);
    g.stroke();
  }
}

export function drawIcon(canvas, item, sil = false) {
  const g = canvas.getContext('2d');
  canvas.width = 128;
  canvas.height = 96;
  g.clearRect(0, 0, 128, 96);
  g.lineJoin = 'round';
  if (item.kind === 'fish') fishShape(g, item.look, sil);
  else if (item.kind === 'crab') crabShape(g, item.look, sil);
  else if (item.kind === 'rare') thunderbird(g, sil);
  else if (sil) {
    g.fillStyle = '#4a5560';
    g.font = '800 48px system-ui, sans-serif';
    g.textAlign = 'center';
    g.fillText('?', 64, 66);
  } else JUNK[item.id]?.(g);
}
