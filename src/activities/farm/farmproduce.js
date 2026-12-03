export const PRODUCE = {
  brassica: [['kale', '#2f5d3a', 10, 0.32], ['cabbage', '#8fb36b', 12, 0.36]],
  allium: [['leek', '#d9e3c0', 10, 0.26], ['garlic', '#efe6d6', 12, 0.2]],
  nightshade: [['tomato', '#d8392b', 15, 0.18], ['pepper', '#e0592a', 15, 0.18]],
  squash: [['pumpkin', '#e2782a', 20, 0.42], ['squash', '#d9a33a', 18, 0.34]],
  strawberry: [['strawberries', '#d4243a', 15, 0.16]],
  goosefoot: [['beets', '#8c1f3c', 12, 0.2], ['quinoa', '#c98a3a', 12, 0.2]],
  beans: [['beans', '#6a9a3a', 12, 0.16], ['corn', '#e8c64a', 15, 0.22]],
  flowers: [['flowers', '#e2577a', 12, 0.24], ['sunflower', '#f2c230', 14, 0.26]],
  mixed: [['carrots', '#e8742a', 10, 0.18], ['lettuce', '#8cc05a', 10, 0.24]],
};

/** The months (1 to 12) each kind of bed has ripe produce to pick; hoop houses ('mixed' under glass) pick all year. */
export const RIPE = {
  brassica: [1, 2, 6, 7, 8, 9, 10, 11, 12],
  allium: [7, 8, 9, 10, 11, 12],
  nightshade: [7, 8, 9, 10],
  squash: [8, 9, 10, 11],
  strawberry: [6, 7, 8, 9],
  goosefoot: [7, 8, 9, 10, 11],
  beans: [7, 8, 9],
  flowers: [6, 7, 8, 9],
  mixed: [5, 6, 7, 8, 9, 10, 11],
};

/** The produce that can be picked in a month (1 to 12): every bed in season, plus the hoop houses' carrots and lettuce. */
export const pickable = (month) => [...new Set([...PRODUCE.mixed, ...Object.entries(RIPE).filter(([, months]) => months.includes(month)).flatMap(([kind]) => PRODUCE[kind])].map(([id]) => id))];
