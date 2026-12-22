import { LOOT, TIERS } from '../../activities/fishing/fishloot.js';
import { FABLED } from '../../activities/fishing/fableddata.js';
import { FUNGI } from '../../activities/foraging/fungiloot.js';
import { ARCHERY_DOOR, CAIRN } from '../../activities/clubs/clubdata.js';
import { TOTEM, WALL, TRAIL6 } from '../../activities/rec/recdata.js';
import { FEST, BLUECHIP, DABAO, DANCE, SPIN, CHOIR, BIGWAY, VENUE_PLACES } from '../../activities/venues/venuedata.js';
import { SHOPS } from '../../activities/shops/shopdata.js';
import { COURSES } from '../../activities/races/coursedata.js';
import { DEPTH } from '../../activities/fishing/depth.js';
import { money } from '../../economy/format.js';
import { clock as realClock, lapClock } from '../../core/realtime.js';

const isFind = (it) => it.kind === 'junk' || it.kind === 'treasure';
export const DEX = [
  ['Salt water', LOOT.filter((it) => !isFind(it) && it.water !== 'fresh')],
  ['Fresh water', LOOT.filter((it) => !isFind(it) && it.water === 'fresh')],
  ['Beach finds', LOOT.filter(isFind)],
].map(([name, list]) => [name, list.sort((a, b) => a.tier - b.tier)]);
export const DEX_NO = new Map([...DEX.flatMap(([, list]) => list).map((it, i) => [it.id, String(i + 1).padStart(3, '0')]), ...FABLED.map((it, i) => [it.id, 'F' + (i + 1)])]);
/** The specimen groups for a snapshot: DEX, then the Fabled the player has caught, which have no page until then. */
export const dexOf = (S) => {
  const fab = FABLED.filter((it) => S.fish.species?.[it.id]);
  return fab.length ? [...DEX, ['Fabled', fab]] : DEX;
};

const SPOTS = { spanish: 'Spanish Banks', acadia: 'Acadia Beach', tower: 'Tower Beach', tip: 'Point Grey', wreck: 'Wreck Beach', southwest: 'Southwest beaches', fraser: 'Fraser foreshore', nitobe: 'Nitobe Garden', garden: 'Botanical Garden' };
const WHEN = { night: 'after dark', day: 'by day', twilight: 'at dawn or dusk', dusk: 'at dusk', cloudy: 'under cloud', rain: 'in the rain', fog: 'in fog', snow: 'in snow', lowTide: 'at low tide', highTide: 'at high tide', spring: 'in spring', summer: 'in summer', fall: 'in the fall', winter: 'in winter', sand: 'over sand', rock: 'off the rocks', perfect: 'on a perfect cast', meteors: 'in a meteor shower', aurora: 'under the aurora', bioglow: 'in glowing water', snowfall: 'in a snowfall' };

export function dexHint(it) {
  if (it.sky) return 'Only ' + WHEN[it.sky];
  if (it.band) return 'Only on a deep-sea drop to ' + DEPTH.m[it.band] + ' m';
  if (it.where) return 'Only at ' + it.where.map((z) => SPOTS[z]).join(' or ');
  return it.water === 'fresh' ? 'Somewhere in a garden pond' : it.water === 'sea' ? 'Somewhere off the beaches' : 'Washes up in any water';
}

export function dexLearned(it, e) {
  const where = e.w?.length ? e.w : e.at ? [e.at] : [];
  const cares = new Set([...Object.entries(it.mod).filter(([, m]) => m >= 1.3).map(([t]) => t), ...(it.req || []), ...(it.deep ? ['perfect'] : [])]);
  const seen = e.c || [];
  let when = seen.filter((t) => cares.has(t));
  if (!when.length) when = seen.filter((t) => t === 'day' || t === 'night');
  return { where: where.join(', '), when: when.map((t) => WHEN[t]).join(', ') };
}

export const FUNGI_HABITAT = { lawn: 'Campus lawns', wood: 'Woodland', deep: 'Deep in old forest', hardwood: 'On hardwood trees', conifer: 'Under conifers', cedar: 'Among old cedars', tree: 'On mature trees', cultivated: 'Tended garden soil' };
const TOP = TIERS.indexOf('Legendary');
const clock = (s) => Math.floor(s / 60) + ':' + (s % 60).toFixed(1).padStart(4, '0');
const kmh = (v) => Math.round(v * 3.6) + ' km/h';
const km = (m) => (m / 1000).toFixed(1) + ' km';
const n = (S, k) => S.st[k] || 0;
const spot = (V) => { const p = VENUE_PLACES.find((q) => q.name.startsWith(V.name)); return p && [p.x, p.z]; };
const shift = (V, sketch, rumour) => ({
  id: V.id, venues: true, name: V.name, sketch, at: spot(V), r: 25, where: V.where + '. Work a counter shift.',
  rumour, did: (S) => S[V.id].tips != null,
  bests: (S) => [S[V.id].tips != null && ['Best shift', money(S[V.id].tips) + ' in tips, ' + S[V.id].served + ' served']],
  stamps: [{ id: V.id + '1', label: 'Work a shift', got: (S) => S[V.id].tips != null }],
});
const beat = (V, sketch, rumour, first) => ({
  id: V.id, venues: true, name: V.name, sketch, at: spot(V), r: 25, where: V.where + '.',
  rumour, did: (S) => S[V.id].score != null,
  bests: (S) => [S[V.id].score != null && ['Best set', S[V.id].score + (S[V.id].grade ? ', grade ' + S[V.id].grade : '')]],
  stamps: [{ id: V.id + '1', label: first, got: (S) => S[V.id].score != null }, { id: V.id + 'S', label: 'An S grade', got: (S) => S[V.id].grade === 'S' }],
});
const found = (S) => Object.keys(S.fish.species || {});
const biggest = (S) => {
  let b = null;
  for (const [id, e] of Object.entries(S.fish.species || {})) if (!b || e.kg > b.kg) b = { kg: e.kg, it: LOOT.find((x) => x.id === id) };
  return b?.it && b.kg ? b.it.name + ', ' + b.kg.toFixed(1) + ' kg' : null;
};
const timed = (S, c) => S.trials[c.id]?.t;
const SPORT = (S) => n(S, 'sports.goal') + n(S, 'sports.basket');
const RUNS = {
  grandloop: ['Two laps of Marine Drive in a club coupe.', 'A car club meets in a lot off Marine Drive.'],
  hillclimb: ['Up and down Spanish Banks hill, three runs.', 'Club coupes gather above Spanish Banks.'],
  crit: ['Two laps of South Campus on your own bike.', 'Cyclists line up at the Nest bike racks.'],
  gravel: ['A forest loop from the Salish trailhead.', 'Gravel riders meet at a Pacific Spirit trailhead.'],
  stairs: ['Down Trail 4, along the sand, up Trail 6.', 'Runners stretch by the Rose Garden lookout.'],
  skyline: ['Rooftops and cranes across campus.'],
  traverse: ['Cliffs and sand from Trail 6 into the forest.'],
};
/** A notebook page for a club meetup or a found parkour line: best time, a finish and a finish under par. */
const race = (c) => {
  const line = c.kind === 'parkour';
  return {
    id: 'race.' + c.id, name: c.name, sketch: line ? 'line' : c.kind === 'car' ? 'car' : c.kind === 'bike' ? 'bike' : 'stairs',
    at: c.meet, r: c.lot?.[2], where: (c.club || c.crew) + '. ' + RUNS[c.id][0], rumour: RUNS[c.id][1] || '',
    shown: line ? (S) => S.lines.includes(c.id) : undefined,
    did: (S) => line || timed(S, c) != null || n(S, 'race.' + c.id) > 0,
    bests: (S) => [timed(S, c) != null && ['Best time', lapClock(timed(S, c))], n(S, 'race.' + c.id) > 1 && ['Finished', String(n(S, 'race.' + c.id))]],
    stamps: [
      { id: 'run-' + c.id, label: 'Finish', got: (S) => timed(S, c) != null },
      { id: 'par-' + c.id, label: 'Under ' + realClock(c.par), got: (S) => timed(S, c) < c.par },
    ],
  };
};
const sites = (S) => Object.keys(S.st).filter((k) => k.startsWith('photo.site.')).length;

export const ACTIVITIES = [
  {
    id: 'fishing', name: 'Fishing', sketch: 'fishing', where: 'Docks, beaches and ponds. Anywhere there is water.',
    rumour: 'Someone left a rod by the water. Bet you could cast it.',
    did: (S) => S.fish.total > 0,
    bests: (S) => [biggest(S) && ['Best catch', biggest(S)]],
    stamps: [
      { id: 'fish1', label: 'First catch', got: (S) => S.fish.total >= 1 },
      { id: 'fish25', label: '25 fish', got: (S) => S.fish.total >= 25 },
      { id: 'fishleg', label: 'A legendary', got: (S) => found(S).some((id) => LOOT.find((x) => x.id === id)?.tier >= TOP) },
      { id: 'fishshiny', label: 'A shiny', got: (S) => Object.values(S.fish.species || {}).some((e) => e.s > 0) },
    ],
  },
  {
    id: 'foraging', name: 'Foraging', sketch: 'foraging', where: 'Pacific Spirit and the woods around campus, best after rain.',
    rumour: 'Mushrooms come up in the forest after a wet night.',
    did: (S) => S.fungi.count > 0,
    bests: (S) => {
      const [id, kg] = Object.entries(S.fungi.best || {}).sort((a, b) => b[1] - a[1])[0] || [];
      return [id && ['Best find', (FUNGI.find((f) => f.id === id)?.name || id) + ', ' + kg.toFixed(1) + ' kg']];
    },
    stamps: [
      { id: 'fungi1', label: 'First find', got: (S) => S.fungi.count >= 1 },
      { id: 'fungi25', label: '25 picked', got: (S) => S.fungi.count >= 25 },
      { id: 'fungirare', label: 'A rare one', got: (S) => Object.keys(S.fungi.best || {}).some((id) => (FUNGI.find((f) => f.id === id)?.tier ?? 0) >= 2) },
    ],
  },
  {
    id: 'farm', name: 'UBC Farm', sketch: 'farm', at: SHOPS.find((s) => s.id === 'farm')?.at, r: 60, where: 'South Campus. Plant, harvest and pack a basket.',
    rumour: 'There is a working farm somewhere past South Campus.',
    did: (S) => (S.farming.harvests || 0) > 0 || (S.farm.best || 0) > 0 || n(S, 'farm.baskets') > 0 || n(S, 'farm.orders') > 0,
    bests: (S) => [n(S, 'farm.baskets') && ['Baskets packed', String(n(S, 'farm.baskets'))], S.farming.harvests && ['Harvests', String(S.farming.harvests)]],
    stamps: [
      { id: 'farm1', label: 'First harvest', got: (S) => (S.farming.harvests || 0) >= 1 },
      { id: 'farm25', label: '25 harvests', got: (S) => (S.farming.harvests || 0) >= 25 },
      { id: 'farmbasket', label: 'Pack a basket', got: (S) => (S.farm.best || 0) > 0 || n(S, 'farm.baskets') >= 1 },
      { id: 'farmorder', label: 'Fill an order', got: (S) => n(S, 'farm.orders') >= 1 },
    ],
  },
  {
    id: 'ballfight', ballfight: true, name: 'Ball fight', sketch: 'paintball', where: 'The fight zones: Spanish Trail and the stadium.',
    rumour: 'Someone got hit in the back of the head on Main Mall again.',
    did: (S) => n(S, 'ballfight.join') > 0,
    bests: (S) => [n(S, 'ballfight.out') && ['Knockouts', String(n(S, 'ballfight.out'))]],
    stamps: [
      { id: 'bf1', label: 'First KO', got: (S) => n(S, 'ballfight.out') >= 1 },
      { id: 'bf25', label: '25 KOs', got: (S) => n(S, 'ballfight.out') >= 25 },
    ],
  },
  {
    id: 'archery', name: 'UBC Archers', sketch: 'archery', at: ARCHERY_DOOR, where: 'Osborne Centre, Gym F. Five ends of three at 18 m.',
    rumour: 'Somebody in the Osborne Centre blows a whistle every couple of minutes.',
    did: (S) => S.archers.total != null,
    bests: (S) => [S.archers.total != null && ['Best round', S.archers.total + ' points']],
    stamps: [
      { id: 'arch1', label: 'Shoot a round', got: (S) => S.archers.total != null },
      { id: 'arch120', label: '120 points', got: (S) => S.archers.total >= 120 },
      { id: 'archx', label: 'An X', got: (S) => S.archers.xs > 0 },
    ],
  },
  {
    id: 'cairn', name: 'Engineering Cairn', sketch: 'cairn', at: CAIRN.at, where: 'By the Engineering buildings. Repaint it before security shows.',
    rumour: 'The engineers repaint their cairn overnight. They might need a hand.',
    did: (S) => S.cairn.score != null,
    bests: (S) => [S.cairn.score != null && ['Best repaint', S.cairn.score + ' points, ' + Math.round((S.cairn.cov || 0) * 100) + '% red']],
    stamps: [
      { id: 'cairn1', label: 'First repaint', got: (S) => S.cairn.score != null },
      { id: 'cairnred', label: 'All red', got: (S) => S.cairn.cov >= 0.95 },
    ],
  },
  {
    id: 'totem', name: 'Totem Park ping-pong', sketch: 'pong', at: TOTEM.at, where: 'The Totem Park commons lawn.',
    rumour: 'The Totem Park kids play ping-pong on the lawn all day.',
    did: (S) => S.totem.played > 0,
    bests: (S) => [S.totem.played && ['Record', (S.totem.wins || 0) + ' won of ' + S.totem.played]],
    stamps: [
      { id: 'pong1', label: 'Win a game', got: (S) => S.totem.wins >= 1 },
      { id: 'pong10', label: '10 wins', got: (S) => S.totem.wins >= 10 },
    ],
  },
  {
    id: 'stormwall', name: 'Storm the Wall', sketch: 'wall', at: WALL.at, where: 'Aquatic Centre, MacInnes Field and the wall outside the Nest.',
    rumour: 'Every spring teams of five swim, sprint, bike and run, then climb a twelve-foot wall outside the Nest.',
    did: (S) => S.wall.t != null || S.iron.t != null || S.team.t != null,
    bests: (S) => [S.team.t != null && ['Best team', clock(S.team.t)], S.iron.t != null && ['Best Iron Person', clock(S.iron.t)]],
    stamps: [
      { id: 'wall1', label: 'Over the wall', got: (S) => S.wall.t != null || S.iron.t != null || S.team.t != null },
      { id: 'wallteam', label: 'Finish with a team', got: (S) => S.team.t != null },
      { id: 'walliron', label: 'Iron Person', got: (S) => S.iron.t != null },
      { id: 'wall600', label: 'Iron Person under 10:00', got: (S) => S.iron.t != null && S.iron.t < 600 },
    ],
  },
  ...COURSES.filter((c) => c.meet || c.kind === 'parkour').map(race),
  {
    id: 'sports', name: 'Pickup games', sketch: 'ball', where: 'Balls on the MacInnes and South Turf pitches, hoops by the Nest.',
    rumour: 'There is always a ball lying on MacInnes Field.',
    did: (S) => SPORT(S) > 0,
    bests: (S) => [n(S, 'sports.goal') && ['Goals', String(n(S, 'sports.goal'))], n(S, 'sports.basket') && ['Baskets', String(n(S, 'sports.basket'))]],
    stamps: [
      { id: 'goal1', label: 'Score a goal', got: (S) => n(S, 'sports.goal') >= 1 },
      { id: 'hoop1', label: 'Sink a basket', got: (S) => n(S, 'sports.basket') >= 1 },
      { id: 'goal10', label: '10 goals', got: (S) => n(S, 'sports.goal') >= 10 },
    ],
  },
  {
    id: 'trail6', name: 'Wreck Beach Trail 6', sketch: 'stairs', at: TRAIL6.path[0], where: TRAIL6.steps + ' steps from the beach to SW Marine Drive.',
    rumour: 'The stairs down to Wreck Beach are brutal on the way back up.',
    did: (S) => !!S.trail6.times?.length,
    bests: (S) => [S.trail6.times?.length && ['Best climb', clock(S.trail6.times[0].t)]],
    stamps: [
      { id: 'trail1', label: 'Top of the stairs', got: (S) => !!S.trail6.times?.length },
      { id: 'trailsun', label: 'Sunset climb', got: (S) => !!S.trail6.times?.some((x) => x.sunset) },
      { id: 'trailfast', label: 'Beat the locals', got: (S) => S.trail6.times?.[0]?.t < Math.min(...TRAIL6.locals.map((l) => l[1])) },
    ],
  },
  {
    id: 'market', name: 'Night market', sketch: 'cards', at: FEST.at, r: 40, where: 'Wreck Beach after dark: blackjack, roulette, chuck-a-luck, Big Six, hold\'em and liar\'s dice.',
    rumour: 'Heard there are card tables down at Wreck Beach after dark.',
    did: (S) => ['blackjack', 'roulette', 'dice', 'bigsix', 'holdem'].some((g) => n(S, g + '.hand') > 0) || n(S, 'liars.game') > 0,
    bests: (S) => [n(S, 'blackjack.win') && ['Blackjack wins', String(n(S, 'blackjack.win'))], n(S, 'holdem.win') && ['Hold\'em pots', String(n(S, 'holdem.win'))]],
    stamps: [
      { id: 'bj', label: 'Beat the dealer', got: (S) => n(S, 'blackjack.win') >= 1 },
      { id: 'rl', label: 'Hit at roulette', got: (S) => n(S, 'roulette.win') >= 1 },
      { id: 'dc', label: 'Triple dice', got: (S) => n(S, 'dice.triple') >= 1 },
      { id: 'b6', label: 'Hit 40:1 on Big Six', got: (S) => n(S, 'bigsix.top') >= 1 },
      { id: 'he', label: 'Take a pot', got: (S) => n(S, 'holdem.win') >= 1 },
      { id: 'ld', label: "Last die standing", got: (S) => n(S, 'liars.win') >= 1 },
    ],
  },
  {
    id: 'selling', name: 'Selling', sketch: 'stall', where: SHOPS.map((s) => s.title).join(', ') + '.',
    rumour: 'Shopkeepers around campus buy what you find.',
    did: (S) => n(S, 'shop.sold') > 0,
    bests: (S) => [S.st['shop.sale'] && ['Best sale', money(S.st['shop.sale'])]],
    stamps: [
      { id: 'sell1', label: 'First sale', got: (S) => n(S, 'shop.sold') >= 1 },
      { id: 'sell50', label: '50 sold', got: (S) => n(S, 'shop.sold') >= 50 },
      { id: 'sellall', label: 'Every stall', got: (S) => SHOPS.every((s) => n(S, 'shop.at.' + s.id) > 0) },
    ],
  },
  {
    id: 'bike', name: 'Biking', sketch: 'bike', where: 'Your bike follows you. Call it with B.',
    rumour: 'Your bike is around here somewhere.', did: (S) => n(S, 'bike.m') > 20, any: true,
    bests: (S) => [S.st['bike.top'] && ['Top speed', kmh(S.st['bike.top'])]],
    stamps: [
      { id: 'bike10', label: 'Ride 10 km', got: (S) => n(S, 'bike.m') >= 10000 },
      { id: 'bike40', label: '40 km/h', got: (S) => S.st['bike.top'] * 3.6 >= 40 },
      { id: 'air3', label: '3 s of air', got: (S) => S.st['air.top'] >= 3 },
    ],
  },
  {
    id: 'drive', name: 'Driving', sketch: 'car', where: 'Parked cars all over campus. Some are unlocked.',
    rumour: 'Not every parked car on campus is locked.', did: (S) => n(S, 'drive.m') > 20,
    bests: (S) => [S.st['drive.top'] && ['Top speed', kmh(S.st['drive.top'])], n(S, 'drive.m') >= 1000 && ['Driven', km(n(S, 'drive.m'))]],
    stamps: [
      { id: 'drive80', label: '80 km/h', got: (S) => S.st['drive.top'] * 3.6 >= 80 },
      { id: 'drive25', label: 'Drive 25 km', got: (S) => n(S, 'drive.m') >= 25000 },
    ],
  },
  {
    id: 'swim', name: 'Swimming', sketch: 'swim', where: 'English Bay, Spanish Banks, Wreck Beach. It is cold.',
    rumour: 'The ocean is right there. It is probably freezing.', did: (S) => n(S, 'swim.m') > 10,
    bests: (S) => [n(S, 'swim.m') >= 100 && ['Swum', km(n(S, 'swim.m'))]],
    stamps: [{ id: 'swim1', label: 'Polar dip', got: (S) => n(S, 'swim.m') > 10 }, { id: 'swim1k', label: 'Swim 1 km', got: (S) => n(S, 'swim.m') >= 1000 }],
  },
  shift(BLUECHIP, 'cookie', 'Blue Chip is always short-staffed at lunch.'),
  shift(DABAO, 'cookie', 'DaBao in IKB is looking for counter help.'),
  beat(DANCE, 'dance', 'Music thumping somewhere upstairs in the Nest.', 'Hit the floor'),
  beat(SPIN, 'bike', 'The ARC spin instructor lost her voice and needs someone to lead.', 'Lead a class'),
  beat(CHOIR, 'choir', 'UBC Choirs rehearse at the Chan Centre and the podium is empty.', 'Conduct a rehearsal'),
  {
    id: BIGWAY.id, venues: true, name: BIGWAY.name, sketch: 'hotpot', at: spot(BIGWAY), r: 25, where: BIGWAY.where + '. Fill a bowl and guess its price.',
    rumour: 'Someone in University Village guessed their hot pot\u2019s price and ate free.', did: (S) => S.bigway.bowls > 0,
    bests: (S) => [S.bigway.off != null && ['Closest call', S.bigway.off ? 'off by ' + money(S.bigway.off) : 'to the cent'], S.bigway.free > 0 && ['Free bowls', S.bigway.free]],
    stamps: [{ id: 'bigway1', label: 'Weigh a bowl', got: (S) => S.bigway.bowls > 0 }, { id: 'bigwayfree', label: 'Guess the pot', got: (S) => S.bigway.free > 0 }],
  },
  {
    id: 'camera', name: 'Photography', sketch: 'camera', where: 'Anywhere. Your phone has a camera.',
    rumour: 'Your phone has a decent camera.', did: (S) => n(S, 'photo.n') > 0,
    bests: (S) => [sites(S) > 0 && ['Activity sites photographed', sites(S) + ' of 10']],
    stamps: [{ id: 'photo10', label: 'Photograph 10 sites', got: (S) => sites(S) >= 10 }],
  },
];

export const SECTIONS = [['todo', 'Things to do', '#f2c94c'], ['feats', 'Feats', '#f29c9c'], ['specimens', 'Specimens', '#9fd3a8'], ['photos', 'Photos', '#9fc3ec'], ['quests', 'Quests', 'var(--ui-paper-2)']];
