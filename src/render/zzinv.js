import * as THREE from 'three';
const born = new WeakMap(), user = new WeakMap(), noop = THREE.Material.prototype.onBeforeCompile, types = new WeakMap();
Object.defineProperty(THREE.Material.prototype, 'type', {
  configurable: true,
  get() { return types.get(this); },
  set(v) { if (!born.has(this)) born.set(this, new Error().stack); types.set(this, v); },
});
Object.defineProperty(THREE.Material.prototype, 'onBeforeCompile', {
  configurable: true,
  get() {
    const self = this, fn = user.get(this) || noop;
    return function (shader, r) {
      window.__compiling = { type: self.type, name: self.name, key: self.customProgramCacheKey?.(), stack: born.get(self) || '', custom: user.has(self) };
      return fn.call(this, shader, r);
    };
  },
  set(fn) { user.set(this, fn); },
});
