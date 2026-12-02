<<<<<<< HEAD
export const NO_CLUBS = { busy: false, table: null, target: null, focus: null, prompt: '', materials: [], ctx: {}, update() {} };
=======
export const NO_CLUBS = { busy: false, table: null, focus: null, company: new Set(), prompt: '', materials: [], ctx: {}, update() {} };
>>>>>>> origin/main
export const NO_FARM = { prompt: '', materials: [], update() {} };
export const NO_SHOPS = { prompt: '', materials: [], places: [], ctx: {}, act: () => false, update() {} };
export const NO_STOPS = { open: false, prompt: '', materials: [], places: [], ctx: {}, act: () => false, snap: () => null, markers: () => [], update() {} };
export const NO_TRIALS = { prompt: '', result: null, materials: [], checkpoints: () => null, hopPoints: () => [], panel: () => false, press: () => false, release() {}, update() {} };
