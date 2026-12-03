export const TIERS = ['Common', 'Uncommon', 'Rare', 'Legendary'];
export const STAGES = [2, 4, 6, 10];
/** Time between tends, and the most plants a player can have in the ground. */
export const TEND_MS = 5 * 60 * 1000;
export const MAX_PLANTS = 6;

export const CROPS = [
  { id: 'radish', name: 'French breakfast radish', icon: 'sprout', category: 'Vegetables', tier: 0, measure: 'kg', range: [0.08, 0.22], color: '#d54b58', note: 'A crisp, quick-growing red-and-white radish.' },
  { id: 'carrot', name: 'Nantes carrot', icon: 'carrot', category: 'Vegetables', tier: 0, measure: 'kg', range: [0.09, 0.28], color: '#e87824', note: 'A sweet, blunt-tipped market carrot.' },
  { id: 'lettuce', name: 'Butterhead lettuce', icon: 'leafy-green', category: 'Vegetables', tier: 0, measure: 'kg', range: [0.25, 0.75], color: '#78a94a', note: 'Soft green leaves form a loose, tender head.' },
  { id: 'bean', name: 'Bush bean', icon: 'bean', category: 'Vegetables', tier: 1, measure: 'kg', range: [0.18, 0.65], color: '#3f8e4d', note: 'A compact plant carrying crisp green pods.' },
  { id: 'tomato', name: 'Cherry tomato', icon: 'cherry', category: 'Vegetables', tier: 1, measure: 'kg', range: [0.25, 1.4], color: '#ce4134', note: 'A bright cluster of small, sweet tomatoes.' },
  { id: 'corn', name: 'Glass Gem corn', icon: 'wheat', category: 'Vegetables', tier: 2, measure: 'kg', range: [0.18, 0.48], color: '#7759a6', note: 'Translucent kernels shine in jewel-like colours.' },
  { id: 'pumpkin', name: 'Atlantic Giant pumpkin', icon: 'apple', category: 'Vegetables', tier: 3, measure: 'kg', range: [45, 310], color: '#d66b20', note: 'A famously enormous competition pumpkin.' },
  { id: 'aster', name: 'Douglas aster', icon: 'flower', category: 'Flowers', tier: 0, measure: 'bloom diameter', unit: 'cm', range: [2.5, 5.5], color: '#7564b5', note: 'Purple rays surround a sunny yellow centre.' },
  { id: 'camas', name: 'Common camas', icon: 'flower-2', category: 'Flowers', tier: 0, measure: 'spike height', unit: 'cm', range: [35, 75], color: '#6478c9', note: 'A blue flower spike native to coastal meadows.' },
  { id: 'strawberry', name: 'Coastal strawberry', icon: 'flower', category: 'Flowers', tier: 0, measure: 'crown width', unit: 'cm', range: [18, 42], color: '#f4e8e0', note: 'A low coastal groundcover with white blooms.' },
  { id: 'bleedingheart', name: 'Pacific bleeding heart', icon: 'flower-2', category: 'Flowers', tier: 1, measure: 'crown width', unit: 'cm', range: [28, 68], color: '#d9779f', note: 'Ferny foliage carries dangling pink hearts.' },
  { id: 'columbine', name: 'Western columbine', icon: 'rose', category: 'Flowers', tier: 1, measure: 'bloom diameter', unit: 'cm', range: [3.5, 7.5], color: '#d94b3f', note: 'Red spurs and yellow petals attract hummingbirds.' },
  { id: 'lily', name: 'Columbia tiger lily', icon: 'flower', category: 'Flowers', tier: 2, measure: 'bloom diameter', unit: 'cm', range: [8, 15], color: '#ed7a24', note: 'A nodding orange bloom freckled with dark spots.' },
  { id: 'dogwood', name: 'Pacific dogwood', icon: 'flower', category: 'Flowers', tier: 3, measure: 'crown width', unit: 'cm', range: [55, 115], color: '#f5f1df', note: 'A compact flowering sapling with broad white bracts.' },
  { id: 'watermelon', name: 'Moon and Stars watermelon', icon: 'citrus', category: 'Vegetables', tier: 2, measure: 'kg', range: [4.5, 13.5], color: '#315b36', note: 'Its dark rind is stippled like a night sky.' },
  { id: 'sunflower', name: 'Mammoth sunflower', icon: 'sun', category: 'Flowers', tier: 3, measure: 'bloom diameter', unit: 'cm', range: [28, 52], color: '#e6a91f', note: 'A towering sunflower crowned by a huge golden face.' },
];

export const BY_ID = Object.fromEntries(CROPS.map((crop) => [crop.id, crop]));
export const SOURCE_CROPS = {
  farm: ['radish', 'carrot', 'lettuce', 'bean', 'tomato', 'corn', 'pumpkin'],
  garden: ['aster', 'camas', 'strawberry', 'bleedingheart', 'columbine', 'lily', 'dogwood'],
  woodward: ['radish', 'carrot', 'lettuce', 'bean', 'tomato', 'aster', 'camas', 'strawberry', 'bleedingheart', 'columbine', 'watermelon', 'sunflower'],
};

export function hash(text) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h >>> 0;
}

export function random(seed) {
  let value = seed || 1;
  return () => {
    value += 0x6d2b79f5;
    let n = value;
    n = Math.imul(n ^ (n >>> 15), n | 1);
    n ^= n + Math.imul(n ^ (n >>> 7), n | 61);
    return ((n ^ (n >>> 14)) >>> 0) / 4294967296;
  };
}

export function stationOffers(source, windowId, pity, cycle = 0) {
  const rand = random(hash(source + ':' + windowId + ':' + cycle));
  const pool = SOURCE_CROPS[source].map((id) => BY_ID[id]);
  const chosen = [];
  const takeTier = (tier) => {
    const options = pool.filter((crop) => crop.tier === tier && !chosen.includes(crop));
    if (options.length) chosen.push(options[Math.floor(rand() * options.length)]);
  };
  if ((pity.legendary || 0) >= 25) takeTier(3);
  if ((pity.rare || 0) >= 10) takeTier(2);
  const weights = [60, 31, 8 * (1 + Math.min(10, pity.rare || 0) * 0.22), 1 * (1 + Math.min(25, pity.legendary || 0) * 0.14)];
  while (chosen.length < 3) {
    const options = pool.filter((crop) => !chosen.includes(crop));
    const tierCounts = options.reduce((counts, crop) => { counts[crop.tier]++; return counts; }, [0, 0, 0, 0]);
    const weight = (crop) => weights[crop.tier] / tierCounts[crop.tier];
    let total = options.reduce((sum, crop) => sum + weight(crop), 0);
    let roll = rand() * total;
    let crop = options[options.length - 1];
    for (const option of options) if ((roll -= weight(option)) <= 0) { crop = option; break; }
    chosen.push(crop);
  }
  return chosen;
}

export function displayName(crop, discovered) {
  return crop.tier >= 2 && !discovered?.[crop.id] ? 'Unknown ' + crop.category.slice(0, -1).toLowerCase() : crop.name;
}

export function formatMeasure(crop, value) {
  if (crop.unit === 'cm') return value.toFixed(1) + ' cm ' + crop.measure;
  return (value < 1 ? value.toFixed(2) : value.toFixed(1)) + ' kg';
}
