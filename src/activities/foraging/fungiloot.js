/** Mushrooms respawn in windows of this many ms (from the epoch); a window that saw rain grows the rain set. */
export const SPAWN_WINDOW = 6 * 60 * 60 * 1000;

/** A mushroom tier's rarity on the fish scale (fishloot.js TIERS): Common, Uncommon, Rare, and Legendary for the one tier-3 find. */
export const RARITY = [0, 1, 2, 4];

export const FUNGI = [
  { id: 'shaggy', name: 'Shaggy mane', tier: 0, habitat: 'lawn', kg: [0.15, 1.8], weight: 7, rain: 1.8, seasons: { fall: 2.2, spring: 1.3 }, family: 'cap', cap: '#ebe7d8', stem: '#ded9c8', note: 'A quick-lived ink cap of lawns and disturbed ground.' },
  { id: 'turkey', name: 'Turkey tail', tier: 0, habitat: 'tree', kg: [0.08, 1.2], weight: 6, rain: 1.3, seasons: { fall: 1.6, winter: 1.3 }, family: 'shelf', cap: '#8d5c43', accent: '#d8b87a', note: 'Layered fans recycle fallen and aging wood.' },
  { id: 'oyster', name: 'Oyster mushroom', tier: 0, habitat: 'hardwood', kg: [0.2, 2.4], weight: 5, rain: 1.7, seasons: { fall: 1.8, spring: 1.4 }, family: 'shelf', cap: '#c8c4b8', accent: '#f0eadc', note: 'Pale shelves fruit from hardwood after wet weather.' },
  { id: 'puffball', name: 'Gem-studded puffball', tier: 0, habitat: 'wood', kg: [0.05, 0.9], weight: 5, rain: 1.4, seasons: { fall: 2 }, family: 'puff', cap: '#e9dfbe', accent: '#b7a77f', note: 'A woodland puffball covered in tiny pearly spines.' },
  { id: 'amanita', name: 'Fly agaric', tier: 1, habitat: 'tree', kg: [0.15, 1.6], weight: 4, rain: 1.8, seasons: { fall: 2.5 }, family: 'cap', cap: '#c94735', stem: '#e9dfc7', spots: true, toxic: true, note: 'Iconic, beautiful and toxic. Do not eat it.' },
  { id: 'conk', name: "Artist's conk", tier: 1, habitat: 'tree', kg: [0.5, 5.5], weight: 3.5, rain: 1.1, seasons: { summer: 1.3, fall: 1.5 }, family: 'shelf', cap: '#72503d', accent: '#d8c7a4', note: 'Its pale underside bruises dark enough to draw on.' },
  { id: 'lion', name: "Lion's mane", tier: 1, habitat: 'hardwood', kg: [0.25, 2.8], weight: 2.4, rain: 1.7, seasons: { fall: 2.2 }, family: 'mane', cap: '#eee1bd', accent: '#d2bd91', note: 'A cascading tooth fungus associated with hardwood.' },
  { id: 'lobster', name: 'Lobster mushroom', tier: 1, habitat: 'wood', kg: [0.2, 2.2], weight: 2.8, rain: 1.6, seasons: { summer: 1.5, fall: 2 }, family: 'cap', cap: '#d96335', stem: '#e08a55', note: 'A parasitic fungus transforms its host into a red-orange form.' },
  { id: 'chanterelle', name: 'Pacific golden chanterelle', tier: 2, habitat: 'deep', kg: [0.2, 2.6], weight: 2.6, rain: 2.3, seasons: { fall: 3, winter: 1.2 }, family: 'cap', cap: '#e7a62f', stem: '#d98f24', note: 'British Columbia’s provincial mushroom, hidden in mature forest.' },
  { id: 'matsutake', name: 'Pine mushroom', tier: 2, habitat: 'conifer', kg: [0.15, 1.8], weight: 1.6, rain: 2, seasons: { fall: 3.2 }, family: 'cap', cap: '#b98b61', stem: '#eee0c6', note: 'A prized aromatic mushroom of older conifer forest.' },
  { id: 'cauliflower', name: 'Cauliflower mushroom', tier: 2, habitat: 'conifer', kg: [0.5, 6.5], weight: 1.3, rain: 1.8, seasons: { fall: 2.7 }, family: 'coral', cap: '#e4d2aa', accent: '#ba9d72', note: 'Ruffled folds rise beside the roots of a mature conifer.' },
  { id: 'thunderbird', name: "Thunderbird's Nest", tier: 3, habitat: 'cedar', kg: [2, 8], weight: 1, rainOnly: true, seasons: { fall: 2 }, family: 'nest', cap: '#172f55', accent: '#f2a900', note: 'One enormous, fictional bird’s-nest fungus. Not edible.' },
  { id: 'winecap', name: 'Wine cap', tier: 1, habitat: 'cultivated', kg: [0.18, 1.9], weight: 0, cultivated: true, family: 'cap', cap: '#7f2638', stem: '#e7ddc3', note: 'A burgundy-capped garden mushroom fruiting from tended soil.' },
];

export const BY_ID = Object.fromEntries(FUNGI.map((it) => [it.id, it]));
