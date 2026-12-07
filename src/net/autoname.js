// Generated player names: what an account that hasn't picked one yet is called (server/names.js ensureName stores
// it on world entry), and what any place showing a nameless player falls back to. Pure data, shared with the Worker.
import { NAME_MAX } from './protocol.js';

export const ADJECTIVES = ['Mossy', 'Misty', 'Rainy', 'Sunny', 'Foggy', 'Swift', 'Quiet', 'Brave', 'Lucky', 'Cosy', 'Clever', 'Jolly', 'Calm', 'Bright', 'Gentle',
  'Wild', 'Bold', 'Merry', 'Sleepy', 'Silver', 'Golden', 'Amber', 'Coral', 'Frosty', 'Breezy', 'Snowy', 'Tidal', 'Lively', 'Cheery', 'Nimble'];
export const NOUNS = ['Heron', 'Otter', 'Raven', 'Orca', 'Salmon', 'Eagle', 'Seal', 'Crow', 'Fern', 'Cedar', 'Maple', 'Owl', 'Bear', 'Fox', 'Lynx', 'Moose',
  'Puffin', 'Loon', 'Finch', 'Wren', 'Sparrow', 'Hare', 'Marmot', 'Elk', 'Clam', 'Crab', 'Kelp', 'Spruce', 'Alder', 'Osprey'];

function hash(s) {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193) >>> 0;
  return h;
}

/**
 * The generated name for a seed (an account id or friend code): an adjective and a West Coast animal or plant, like
 * 'Mossy Heron'. attempt > 0 gives the next candidate when one is taken; from try 2 on it carries a number (10 to 99).
 * Never 'Player', always at most NAME_MAX characters.
 */
export function generatedName(seed, attempt = 0) {
  const h = hash(String(seed || '') + (attempt ? ':' + attempt : ''));
  const name = ADJECTIVES[h % ADJECTIVES.length] + ' ' + NOUNS[Math.floor(h / ADJECTIVES.length) % NOUNS.length] + (attempt >= 2 ? ' ' + (10 + (h >>> 24) % 90) : '');
  return name.slice(0, NAME_MAX);
}
