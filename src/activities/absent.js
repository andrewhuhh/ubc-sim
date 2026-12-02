export const NO_CLUBS = { busy: false, table: null, focus: null, prompt: '', materials: [], ctx: {}, releasedPointer: () => false, update() {} };
export const NO_FARM = { prompt: '', materials: [], update() {} };
export const NO_SHOPS = { open: false, prompt: '', materials: [], places: [], act: () => false, update() {} };
export const NO_STOPS = { open: false, prompt: '', materials: [], places: [], ctx: {}, act: () => false, snap: () => null, markers: () => [], update() {} };
export const NO_TRIALS = { prompt: '', result: null, materials: [], checkpoints: () => null, hopPoints: () => [], panel: () => false, press: () => false, release() {}, update() {} };
