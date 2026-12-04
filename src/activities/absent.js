export const NO_CLUBS = { busy: false, indoors: false, table: null, target: null, focus: null, company: new Set(), prompt: '', materials: [], ctx: {}, update() {} };
export const NO_FARM = { prompt: '', materials: [], update() {} };
export const NO_SHOPS = { target: null, prompt: '', materials: [], places: [], ctx: {}, act: () => false, update() {} };
export const NO_TRAFFIC = { items: [], materials: [], update() {}, light() {}, moving: () => [], near() {}, next: () => null };
export const NO_MEETS = { prep: false, prompt: '', result: null, lobby: null, locked: false, materials: [], act: () => false, toggleReady: () => false, ghost: () => null, checkpoints: () => null, update() {} };
export const NO_LINES = { prep: false, prompt: '', result: null, lobby: null, materials: [], act: () => false, toggleReady: () => false, ghost: () => null, checkpoints: () => null, update() {} };
export const NO_STOPS = { open: false, prompt: '', materials: [], places: [], ctx: {}, act: () => false, snap: () => null, markers: () => [], update() {} };
export const NO_LOBBIES = { open: false, target: () => null, update() {} };
export const NO_UNITS = { atLocker: false, target: () => null, update() {} };
