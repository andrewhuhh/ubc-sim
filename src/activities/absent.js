export const NO_CLUBS = { busy: false, table: null, target: null, focus: null, company: new Set(), prompt: '', materials: [], ctx: {}, update() {} };
export const NO_FARM = { prompt: '', materials: [], update() {} };
export const NO_SHOPS = { prompt: '', materials: [], places: [], ctx: {}, act: () => false, update() {} };
export const NO_TRAFFIC = { items: [], materials: [], update() {}, light() {}, moving: () => [], near() {}, next: () => null };
export const NO_STOPS = { open: false, prompt: '', materials: [], places: [], ctx: {}, act: () => false, snap: () => null, markers: () => [], update() {} };
export const NO_TRIALS = { prompt: '', result: null, lobby: null, firstPerson: false, forcedMode: null, mode: null, toggleReady: () => false, materials: [], checkpoints: () => null, discoveredPlaces: () => [], panel: () => false, press: () => false, release() {}, update() {} };
