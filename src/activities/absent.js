export const NO_LOBBIES = { open: false, target: () => null, update() {} };
export const NO_UNITS = { inside: false, keyed: false, materials: [], target: () => null, markers: () => ({}), resume() {}, update() {} };
export const NO_PAINTER = { busy: false, start: () => false, update() {} };
export const NO_DECOR = { editing: false, start: () => false, tryOn: () => false, target: () => null, update() {} };
export const NO_REALM = { inside: null, fading: null, pending: null, leave() {}, update() {} };
export const NO_POSTERS = { busy: false, materials: [], placing: null, viewing: null, focus: null, mine: null, target: () => null, refresh: async () => {}, make: async () => null, place() {}, blocked: () => 'offline', update() {} };
export const NO_CABIN = { seated: false, warm() {}, on: null, prompt: null, target: () => null, hold: () => false, act() {}, swap: () => false, frame() {}, sync() {}, attach() {}, view: () => null, seatOf: () => null, heardCraft() {}, heardCrew() {}, heardBack() {}, reset() {} };
