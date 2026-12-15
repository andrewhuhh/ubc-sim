// Quests (server/quests.js): a quest is data, a giver and an ordered list of steps the server alone settles. Pure, so
// the Worker, tools and the game read the same file. Places come from Mapper's stand points (spots.js); nothing else
// places a quest giver. The giver's name, look (an avatar look: player/collectiondata.js cast outfits) and lines are data, so renaming or swapping one is a data change.
//
// A step's `say` is the giver's one line while it is current (its bubble when the player walks up); `talk` is the
// conversation when talking moves the player onto it (activities/quests/talk.js: 1 to 3 lines, each the giver's text or
// [who, text], 'me' the player; the last names what to do) and `again` the one when talking while it is current
// (else `talk`, else `say`).
//
// Step kinds: 'talk' passes when the player talks to the giver and the region places them within the spot's r;
// 'fact' when the server-raised fact (server/quests.js factOf) has risen by n since the step began; 'reach' when the
// region places them within the spot's r, at or above `floor` (m) where the step has one; 'crew' is a talk that also needs company: a party member inside the same hub
// (server/region.js crew), or an account arriving on the player's invite link since the step began.
import { SPOTS } from './spots.js';
import { COURSES as RACES } from '../races/coursedata.js';

const SKYLINE = RACES.find((c) => c.id === 'skyline');
const ROOF = SPOTS['skyline-lobby'];

export const QUESTS = [
  {
    id: 'homecoming',
    name: 'Thunderbird Homecoming',
    giver: { name: 'Thunderbird', look: { hair: 'none', fit: { outfit: ['cast.bird', null, 0, 0], acc: ['homecoming.scarf', null, 0, 0] } }, home: 'nest-door' },
    steps: [
      { id: 'meet', kind: 'talk', at: 'nest-door', name: 'Meet the Thunderbird', say: 'Homecoming is tonight and nothing is ready. Got a minute?' },
      { id: 'fish', kind: 'fact', fact: 'fish', n: 1, name: 'Catch a fish for the grill', say: 'First, the grill. Bring back any fish.',
        talk: ['You came! Homecoming is tonight.', ['me', 'What still needs doing?'], 'The grill\u2019s cold and the banners are stuck at a shop. Start with the grill: bring back any fish.'], again: ['Any fish counts. The grill can\u2019t wait.'] },
      { id: 'deliver', kind: 'fact', fact: 'del', n: 1, name: 'Make a Courier delivery', say: 'The banners are stuck at a shop. Take a Courier job.',
        talk: ['Fish is on, thanks!', ['me', 'And the banners?'], 'Open Courier on your phone and take a Nearby job. Collect the bag from the sender at the pin, then hand it over before the clock runs out.'],
        again: ['Open Courier on your phone and take a Nearby job. Collect the bag from the sender at the pin, then hand it over before the clock runs out.'] },
      { id: 'bus', kind: 'fact', fact: 'bus', n: 1, name: 'Ride the bus', say: 'Guests come by bus. Ride it once and tell me how it went.', talk: ['Banners are up.', 'Guests come by bus. Ride it once.'] },
      { id: 'market', kind: 'fact', fact: 'listed', n: 1, name: 'List something on the Marketplace', say: 'We need raffle prizes. List something on the Marketplace.', talk: ['We need raffle prizes.', 'List something on the Marketplace.'] },
      { id: 'skyline', kind: 'reach', at: 'skyline-lobby', floor: SKYLINE.lobby[3], name: 'Find the Skyline crew', say: 'The banner goes up on the roofs. Find the Skyline crew.', talk: ['The big banner goes on the roofs.', 'Find the Skyline crew up there.'], track: { name: SKYLINE.crew, x: ROOF.x, z: ROOF.z } },
      { id: 'crew', kind: 'crew', at: 'nest-in', name: 'Bring someone to the Nest', say: 'Last thing: a party needs people. Bring someone in, or send your invite link.', talk: ['Last thing: a party needs people.', 'Bring someone into the Nest, or send your invite link.'] },
    ],
    done: 'Best Homecoming yet. Thank you.',
    reward: { award: { k: 'award', id: 'badge', ev: 'homecoming', t: 'Thunderbird Homecoming' }, piece: { key: 'homecoming-2026:scarf', id: 'homecoming.scarf' } },
  },
];

export const QUEST = Object.fromEntries(QUESTS.map((q) => [q.id, q]));

/** The spot a step names ({ x, z, r, y?, face, realm? }), or null. */
export const placeOf = (step) => (step.at && SPOTS[step.at]) || null;

/** The spot key the giver stands at while `step` (an index, or the step count once done) is current: a talk or crew step's own spot, the last step's once done, else its home. */
const stands = (s) => s && (s.kind === 'talk' || s.kind === 'crew') ? s.at : null;
export const giverAt = (q, step) => stands(q.steps[step]) || (step >= q.steps.length ? stands(q.steps[q.steps.length - 1]) : null) || q.giver.home;

/** player_stats rows the server keeps a quest's state in: steps done, the current step's fact at its start, and its start time. */
export const statKeys = (id) => ({ step: 'q:' + id, base: 'qb:' + id, at: 'qt:' + id });
