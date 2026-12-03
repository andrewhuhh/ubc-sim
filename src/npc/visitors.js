import * as THREE from 'three';
import { makeDogs, DOG_COATS } from './dogs.js';
import { rigGeometry } from './npcbody.js';
import { heightAt } from '../world/terrain.js';
import { QUALITY } from '../core/quality.js';
import { ambient, REST } from './chatter.js';

const RADIUS = 130;
const BUDGET = QUALITY.visitors;
const DOG_MAX = Math.ceil(BUDGET / 3);
const STROLLER_MAX = Math.ceil(BUDGET / 8);
const PLAY_MAX = Math.max(1, Math.round(BUDGET / 28));
const TALK = 3;

const SKIN = ['#f1d0b5', '#e0b08f', '#c98e69', '#a8714f', '#7d4f35', '#5a3825'];
const HAIR = ['#1b1714', '#2e2119', '#4a3121', '#6b4a2b', '#a37b45', '#d8c08a', '#7a2f1d'];
const GREY = ['#d9d6d0', '#bdb8b0', '#9c968c', '#efece6'];
const UMBRELLAS = ['#1f2a44', '#b8323a', '#2f6b4f', '#e2b33c', '#3b3f46', '#4f86b8'];
const STROLLERS = ['#4f86b8', '#3b3f46', '#b8323a', '#6b8f71', '#c9a46b', '#8a5a9e'];
const BALLS = ['#e63946', '#f2a900', '#4d96ff', '#ffffff'];
const DOG_NAMES = ['Biscuit', 'Mochi', 'Pepper', 'Juno', 'Maple', 'Bear', 'Kona', 'Luna', 'Otis', 'Poppy', 'Rocket', 'Tofu', 'Hazel', 'Ziggy', 'Nala', 'Waffles'];

/** Per age: height scale range, head scale, width, stoop, preferred speed, stride, bob, palettes, tops (0 tee, 1 hoodie, 2 collared) and backpack odds. */
const AGES = {
  kid: { scale: [0.52, 0.66], head: 0.3, width: 1.08, stoop: [0, 0], speed: [1.25, 1.45], stride: 0.8, bob: 0.07, tops: [0, 0, 1], pack: 0.15,
    shirts: ['#ff6b6b', '#ffd93d', '#6bcb77', '#4d96ff', '#ff8fd8', '#ff9f43', '#7ee8fa', '#b983ff'], pants: ['#3c5a99', '#2d3340', '#e36414', '#5c8d89', '#8a5a9e', '#24334f'] },
  teen: { scale: [0.9, 0.97], head: 0.04, width: 0.9, stoop: [0, 0.04], speed: [1.35, 1.55], stride: 1, bob: 0.05, tops: [1, 1, 0], pack: 0.6,
    shirts: ['#3b3f46', '#1d1f23', '#5a6b7d', '#8a5a9e', '#2f6b4f', '#b83b5e', '#e8e4dc', '#c9663a'], pants: ['#1d1f23', '#24334f', '#3c4f6e', '#6f6a5c'] },
  adult: { scale: [0.97, 1.07], head: 0, width: 1.04, stoop: [0, 0], speed: [1.2, 1.4], stride: 1, bob: 0.045, tops: [0, 1, 2, 2], pack: 0.1,
    shirts: ['#2b4a7a', '#7a2b33', '#2f6b4f', '#d6b14a', '#e8e4dc', '#4f86b8', '#9fb0b8', '#6b8f71', '#a3423c', '#c2b59b'], pants: ['#2d3340', '#24334f', '#3c4f6e', '#1d1f23', '#6f6a5c', '#8a7b62'] },
  elder: { scale: [0.9, 0.97], head: 0, width: 1.06, stoop: [0.16, 0.3], speed: [0.75, 0.95], stride: 0.65, bob: 0.02, tops: [2, 2, 2, 1], pack: 0,
    shirts: ['#8c6d4f', '#5d4037', '#2e3a59', '#7b2d3b', '#c8b89a', '#56705c', '#9a8f86', '#b4a7c9'], pants: ['#6f6a5c', '#8a8577', '#3e3b36', '#5c6470', '#c2b59b'] },
};

const LINES = {
  walker: ['This is {dog}. Say hi!', '{dog} wants every stick on campus.', 'We do this loop twice a day.', 'Careful, {dog} licks.'],
  stroller: ['Shh, the baby just fell asleep.', 'Best nap route on campus.', 'Fresh air knocks them right out.'],
  parent: ['Off to the playground.', 'Somebody wanted to see the fountain.', 'Snack break soon, I promise.'],
  watcher: ['They could do this all day.', 'Ten more minutes, kids!', 'Wish I had their energy.'],
  elder: ['I used to teach here, you know.', 'Lovely day for a stroll.', 'This campus keeps growing.', 'Mind the steps, dear.'],
  teen: ['Touring campus with my parents.', 'Is the Nest food any good?', 'Thinking of applying here.'],
  adult: ['Nice day for it.', 'Just stretching my legs.', 'Have you seen the Rose Garden?'],
  kid: ['I\'m five and a half!', 'I can run super fast!', 'I lost a tooth!', 'Do you have a dog?'],
  dog: ['Woof!', '*happy wag*', 'Arf!'],
};
const PASSIVE = {
  walker: ['Easy, {dog}!', 'Leave it, {dog}.', 'Good dog, {dog}!'],
  parent: ['Hold my hand, sweetie.', 'Stay where I can see you.', 'Are we there yet? Nearly.'],
  elder: ['Slow and steady.', 'Ah, the rhododendrons are out.'],
  tag: ['Tag, you\'re it!', 'Can\'t catch me!', 'No tag-backs!'],
  ball: ['Over here!', 'My turn!', 'Nice kick!'],
};

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const angleDiff = (a, b) => Math.atan2(Math.sin(b - a), Math.cos(b - a));
const escape = (s) => String(s).replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[ch]);
const pick = (a) => a[Math.floor(Math.random() * a.length)];
const span = ([a, b]) => a + Math.random() * (b - a);
const col = (hex) => new THREE.Color(hex);

function farPeople(paint, max) {
  const box = (w, h, d, y) => new THREE.BoxGeometry(w, h, d).translate(0, y, 0);
  const geo = rigGeometry([[box(0.28, 0.86, 0.17, 0.43), 1, 0], [box(0.4, 0.6, 0.24, 1.17), 0, 0], [box(0.22, 0.24, 0.22, 1.62), 2, 0], [box(0.24, 0.08, 0.24, 1.77), 3, 0]]);
  const attrs = {};
  for (const name of ['aPants', 'aSkin', 'aHair']) {
    attrs[name] = new THREE.InstancedBufferAttribute(new Float32Array(max * 3), 3);
    attrs[name].setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute(name, attrs[name]);
  }
  const mat = paint(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 }));
  const paintCompile = mat.onBeforeCompile;
  mat.onBeforeCompile = (shader, renderer) => {
    paintCompile(shader, renderer);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 aRig;\nattribute vec3 aPants;\nattribute vec3 aSkin;\nattribute vec3 aHair;')
      .replace('#include <color_vertex>', '#include <color_vertex>\nvColor.rgb = aRig.x < 0.5 ? instanceColor.rgb : aRig.x < 1.5 ? aPants : aRig.x < 2.5 ? aSkin : aHair;');
  };
  mat.customProgramCacheKey = () => 'paint-npc-far';
  const mesh = new THREE.InstancedMesh(geo, mat, max);
  const white = col('#ffffff');
  for (let i = 0; i < max; i++) mesh.setColorAt(i, white);
  mesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
  mesh.frustumCulled = false;
  mesh.count = 0;
  let n = 0;
  return {
    mesh,
    begin() { n = 0; },
    add(matrix, look) {
      if (n >= max) return;
      mesh.setMatrixAt(n, matrix);
      mesh.instanceColor.setXYZ(n, look.shirt.r, look.shirt.g, look.shirt.b);
      attrs.aPants.setXYZ(n, look.pants.r, look.pants.g, look.pants.b);
      attrs.aSkin.setXYZ(n, look.skin.r, look.skin.g, look.skin.b);
      attrs.aHair.setXYZ(n, look.hair.r, look.hair.g, look.hair.b);
      n++;
    },
    end() {
      mesh.count = n;
      mesh.instanceMatrix.needsUpdate = true;
      mesh.instanceColor.needsUpdate = true;
      for (const a of Object.values(attrs)) a.needsUpdate = true;
    },
  };
}

function strollerGeometry() {
  const dark = '#2a2b30';
  const cyl = (r, h, seg) => new THREE.CylinderGeometry(r, r, h, seg);
  const parts = [
    [new THREE.BoxGeometry(0.38, 0.22, 0.55).translate(0, 0.55, 0.05), 4, 0, '#ffffff'],
    [new THREE.SphereGeometry(0.3, 8, 4, 0, Math.PI * 2, 0, Math.PI / 2).scale(0.64, 0.75, 0.7).translate(0, 0.65, -0.1), 4, 0, '#ffffff'],
    [new THREE.BoxGeometry(0.3, 0.035, 0.5).translate(0, 0.3, 0), 4, 0, dark],
    [cyl(0.018, 0.42, 5).rotateZ(Math.PI / 2).translate(0, 1.0, -0.43), 4, 0, dark],
  ];
  for (const s of [1, -1]) {
    parts.push([cyl(0.015, 0.52, 4).rotateX(-0.45).translate(0.18 * s, 0.77, -0.31), 4, 0, dark]);
    parts.push([new THREE.BoxGeometry(0.025, 0.3, 0.025).translate(0.14 * s, 0.3, 0.2), 4, 0, dark], [new THREE.BoxGeometry(0.025, 0.3, 0.025).translate(0.14 * s, 0.3, -0.2), 4, 0, dark]);
    for (const z of [0.22, -0.22]) parts.push([cyl(0.09, 0.04, 8).rotateZ(Math.PI / 2).translate(0.17 * s, 0.09, z), 4, 0, '#1b1b1d']);
  }
  return rigGeometry(parts);
}

/**
 * Townsfolk who visit campus: dog walkers, parents with kids, families (some with a stroller), elders, teens and kids
 * playing on the lawns. Groups spawn around the player on footpaths and parks and walk one shared path in formation.
 * They are purely local (nothing is sent over the network) and nothing collides with them except the player's soft push.
 */
export function makeVisitors({ nav, campus, group, paint, ground }) {
  const dogs = makeDogs(paint, DOG_MAX);
  const far = farPeople(paint, BUDGET);
  const strollers = new THREE.InstancedMesh(strollerGeometry(), paint(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7 })), STROLLER_MAX);
  const balls = new THREE.InstancedMesh(new THREE.SphereGeometry(0.11, 8, 6), paint(new THREE.MeshStandardMaterial({ roughness: 0.5 })), PLAY_MAX);
  const white = col('#ffffff');
  for (const m of [strollers, balls]) {
    for (let i = 0; i < m.count; i++) m.setColorAt(i, white);
    m.instanceColor.setUsage(THREE.DynamicDrawUsage);
    m.frustumCulled = false;
    m.castShadow = true;
    m.count = 0;
  }
  const leashPos = new Float32Array(DOG_MAX * 18);
  const leashGeo = new THREE.BufferGeometry();
  leashGeo.setAttribute('position', new THREE.BufferAttribute(leashPos, 3).setUsage(THREE.DynamicDrawUsage));
  const leashes = new THREE.LineSegments(leashGeo, new THREE.LineBasicMaterial({ color: '#2a2522' }));
  leashes.frustumCulled = false;
  group.add(dogs.near, dogs.far, far.mesh, strollers, balls, leashes);

  const groups = [];
  const focus = new THREE.Vector3(1e9, 0, 0);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), sc = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
  const pose = [0, 0, 0, 0, 0, 0, 1], dogPose = [0, 0, 0, 0, 0, 1, 0];
  const at = { x: 0, z: 0, dx: 0, dz: 1 };
  let nextId = 0, spawnT = 0, time = 0, people = 0, dogCount = 0, hourNow = 12, wetNow = false;

  const yAt = (x, z) => heightAt(x, z) + ground;

  const person = (age, role) => {
    const A = AGES[age];
    const bald = age === 'elder' && Math.random() < 0.3;
    const skin = col(pick(SKIN));
    const hairStyle = bald ? 0 : age === 'elder' ? pick([0, 0, 2]) : Math.floor(Math.random() * 4);
    const look = {
      shirt: col(pick(A.shirts)), pants: col(pick(A.pants)), skin, hair: bald ? skin.clone() : col(pick(age === 'elder' ? GREY : HAIR)),
      umbrella: col(pick(UMBRELLAS)), hasUmbrella: age !== 'kid' && Math.random() < 0.75,
      style: hairStyle | (pick(A.tops) << 2) | (Math.random() < A.pack ? 16 : 0) | (Math.random() < 0.5 ? 64 : 0),
    };
    const scale = span(A.scale);
    return {
      id: nextId++, visitor: true, age, role, A, look, scale, width: A.width * (0.96 + Math.random() * 0.08), pref: span(A.speed),
      build: [A.head, span(A.stoop), 0], x: 0, z: 0, y: 0, heading: 0, speed: 0, phase: Math.random() * 6.28, headYaw: 0, wave: 0,
      along: 0, lat: 0, px: 0, pz: 0, fresh: true, far: true, r: 0.3 * scale * A.width, line: Math.floor(Math.random() * 4),
      bubble: '', until: 0, rest: 0, near: false, faceT: 0,
    };
  };

  const dog = (owner, lat) => {
    const [coat, accent] = pick(DOG_COATS);
    return {
      id: nextId++, visitor: true, dog: true, owner, name: pick(DOG_NAMES), coat: col(coat), accent: col(accent), size: pick([0.6, 0.75, 0.85, 0.95, 1.05]),
      x: 0, z: 0, y: 0, heading: 0, speed: 0, phase: Math.random() * 6.28, sniff: 0, sit: 0, wag: 0.2, nod: 0, lat, along: 1.3, seed: Math.random() * 6.28,
      px: 0, pz: 0, fresh: true, far: true, r: 0.22, bubble: '', until: 0, rest: 0, petT: 0, line: 0,
    };
  };

  const edgeOf = (a, b) => {
    for (let e = nav.start[a]; e < nav.start[a + 1]; e++) if (nav.adj[e] === b) return e;
    return -1;
  };

  const extend = (g) => {
    const a = g.node, prev = g.prev;
    let total = 0;
    const cands = [];
    const hx = prev >= 0 ? nav.x[a] - nav.x[prev] : 0, hz = prev >= 0 ? nav.z[a] - nav.z[prev] : 0, hl = Math.hypot(hx, hz) || 1;
    for (let e = nav.start[a]; e < nav.start[a + 1]; e++) {
      const m = nav.adj[e], t = nav.type[e];
      if (m === prev || (t === 1 && g.wheels) || nav.carriageway(e)) continue;
      const dx = nav.x[m] - nav.x[a], dz = nav.z[m] - nav.z[a], l = Math.hypot(dx, dz) || 1;
      const straight = prev >= 0 ? (dx * hx + dz * hz) / (l * hl) : 0;
      const w = (t === 0 ? 3 : t === 1 ? 1 : 0.3) * (0.35 + Math.max(0, straight) + (straight > -0.3 ? 0.4 : 0));
      cands.push([m, e, w]);
      total += w;
    }
    let m = prev, e = prev >= 0 ? edgeOf(a, prev) : -1;
    let roll = Math.random() * total;
    for (const c of cands) if ((roll -= c[2]) <= 0) { [m, e] = c; break; }
    if (m < 0) return false;
    const P = g.path, t = nav.type[e], w = nav.width[e];
    const off = g.side * (t === 2 ? Math.max(0.8, w / 2 - 0.8) : Math.min(0.6, Math.max(0, w / 2 - 0.8)));
    P.off[P.x.length - 1] = off;
    P.x.push(nav.x[m]); P.z.push(nav.z[m]); P.off.push(off);
    P.cum.push(P.cum[P.cum.length - 1] + Math.hypot(nav.x[m] - nav.x[a], nav.z[m] - nav.z[a]));
    g.prev = a;
    g.node = m;
    return true;
  };

  const sample = (g, d, out) => {
    const { x, z, cum, off } = g.path;
    let i = 0;
    while (i < cum.length - 2 && cum[i + 1] < d) i++;
    const l = cum[i + 1] - cum[i] || 1, f = (d - cum[i]) / l;
    const dx = (x[i + 1] - x[i]) / l, dz = (z[i + 1] - z[i]) / l;
    out.dx = dx; out.dz = dz;
    out.x = x[i] + (x[i + 1] - x[i]) * f + dz * off[i];
    out.z = z[i] + (z[i + 1] - z[i]) * f - dx * off[i];
    return out;
  };

  const kinds = () => {
    const day = hourNow >= 8 && hourNow < 20, dusk = hourNow >= 6 && hourNow < 22;
    if (!dusk) return [['dog', 4], ['solo', 3], ['elders', 0.3]];
    const kidW = day && !wetNow ? 1 : 0.2;
    return [['dog', 3], ['solo', 3], ['parentKid', 2 * kidW], ['family', 2 * kidW], ['stroller', 1 * kidW], ['elders', 1], ['teens', 1.2]];
  };

  const soloAge = () => { const r = Math.random(); return r < 0.25 ? 'teen' : r < 0.75 ? 'adult' : 'elder'; };

  const makeWalkers = (kind) => {
    const members = [], dogsOf = [], prams = [];
    if (kind === 'dog') {
      const w = person(soloAge(), 'walker');
      members.push(w);
      dogsOf.push(dog(w, 0.75));
      if (Math.random() < 0.2) dogsOf.push(dog(w, -0.75));
      w.build[2] = 4;
    } else if (kind === 'solo') {
      const m = person(soloAge(), 'solo');
      m.lat = (Math.random() - 0.5) * 0.6;
      members.push(m);
    } else if (kind === 'parentKid') {
      const a = person(Math.random() < 0.15 ? 'elder' : 'adult', 'parent'), k = person('kid', 'kid');
      a.lat = -0.22; k.lat = 0.28; a.build[2] = 1; k.build[2] = 2;
      members.push(a, k);
    } else if (kind === 'family' || kind === 'stroller') {
      const a = person('adult', kind === 'stroller' ? 'stroller' : 'parent');
      members.push(a);
      if (kind === 'stroller' || Math.random() < 0.4) {
        a.build[2] = 3;
        a.role = 'stroller';
        prams.push({ pusher: a, color: col(pick(STROLLERS)), x: 0, z: 0, heading: 0 });
      }
      if (kind === 'family') {
        const b = person('adult', 'parent'), k = person('kid', 'kid');
        a.lat = -0.4; b.lat = 0.35; k.lat = 0.82; b.build[2] = 1; k.build[2] = 2;
        members.push(b, k);
        if (Math.random() < 0.6) {
          const k2 = person('kid', 'kid');
          k2.along = -1.1; k2.lat = 0; k2.trail = true;
          members.push(k2);
        }
      }
    } else if (kind === 'elders') {
      const a = person('elder', 'elder'), b = person('elder', 'elder');
      a.lat = -0.33; b.lat = 0.33;
      members.push(a, b);
    } else {
      const n = 2 + (Math.random() < 0.4 ? 1 : 0);
      for (let i = 0; i < n; i++) {
        const m = person('teen', 'teen');
        m.lat = (i - (n - 1) / 2) * 0.62;
        m.along = (Math.random() - 0.5) * 0.5;
        members.push(m);
      }
    }
    return { members, dogsOf, prams };
  };

  const spawnWalkers = (first) => {
    const list = kinds();
    let total = 0;
    for (const [, w] of list) total += w;
    let roll = Math.random() * total, kind = list[0][0];
    for (const [k, w] of list) if ((roll -= w) <= 0) { kind = k; break; }
    for (let tries = 0; tries < 6; tries++) {
      const ang = Math.random() * Math.PI * 2, dist = first ? 12 + Math.random() ** 2 * (RADIUS - 25) : RADIUS * (0.5 + Math.random() * 0.42);
      const node = nav.nearest(focus.x + Math.cos(ang) * dist, focus.z + Math.sin(ang) * dist, 25);
      if (node < 0 || Math.hypot(nav.x[node] - focus.x, nav.z[node] - focus.z) > RADIUS - 10) continue;
      let foot = false;
      for (let e = nav.start[node]; e < nav.start[node + 1]; e++) if (nav.type[e] === 0) foot = true;
      if (!foot) continue;
      if (groups.some((g) => g.members[0] && Math.hypot(g.members[0].x - nav.x[node], g.members[0].z - nav.z[node]) < 8)) continue;
      const { members, dogsOf, prams } = makeWalkers(kind);
      if (people + members.length > budget() || dogCount + dogsOf.length > DOG_MAX || prams.length + groups.reduce((s, g) => s + g.prams.length, 0) > STROLLER_MAX) return;
      const g = {
        kind, members, dogs: dogsOf, prams, wheels: prams.length > 0, side: Math.random() < 0.5 ? 1 : -1,
        path: { x: [nav.x[node]], z: [nav.z[node]], off: [0], cum: [0] }, node, prev: -1, s: 3, v: 0,
        speed: Math.min(...members.map((m) => m.pref)) * (prams.length ? 0.9 : 1), pause: 0, nextPause: kind === 'dog' ? 6 + Math.random() * 10 : kind === 'solo' || kind === 'teens' ? Infinity : 20 + Math.random() * 30,
        talk: 0, fade: 0, play: null,
      };
      if (!extend(g)) return;
      for (const o of [...members, ...dogsOf]) { o.x = nav.x[node]; o.z = nav.z[node]; }
      while (g.path.cum[g.path.cum.length - 1] < g.s + 20 && extend(g));
      groups.push(g);
      people += members.length;
      dogCount += dogsOf.length;
      return;
    }
  };

  const spawnPlay = () => {
    if (!campus.lawns.length || wetNow || hourNow < 8 || hourNow >= 20) return;
    const used = groups.filter((g) => g.play);
    if (used.length >= PLAY_MAX) return;
    const spots = [];
    for (const lawn of campus.lawns) for (const s of lawn.seats) {
      const d = Math.hypot(s.x - focus.x, s.z - focus.z);
      if (d > 15 && d < RADIUS - 20 && !used.some((g) => Math.hypot(g.play.cx - s.x, g.play.cz - s.z) < 20)) spots.push(s);
    }
    if (!spots.length) return;
    const s = pick(spots), n = 2 + Math.floor(Math.random() * 3);
    if (people + n + 1 > budget()) return;
    const members = [];
    const play = { cx: s.x, cz: s.z, R: 5, game: Math.random() < 0.5 ? 'tag' : 'ball', chaser: 0, freeze: 0, holder: 0, hold: 0, ball: null, color: col(pick(BALLS)) };
    for (let i = 0; i < n; i++) {
      const k = person('kid', 'kid');
      const a = (i / n) * Math.PI * 2;
      k.x = s.x + Math.cos(a) * 3; k.z = s.z + Math.sin(a) * 3; k.gx = k.x; k.gz = k.z; k.vx = 0; k.vz = 0;
      members.push(k);
    }
    const w = person(Math.random() < 0.3 ? 'elder' : 'adult', 'watcher');
    const wa = Math.random() * Math.PI * 2;
    w.x = s.x + Math.cos(wa) * (play.R + 2); w.z = s.z + Math.sin(wa) * (play.R + 2);
    members.push(w);
    play.ball = { fx: members[0].x, fz: members[0].z, tx: members[0].x, tz: members[0].z, t: 1, dur: 1, to: 0 };
    groups.push({ kind: 'play', members, dogs: [], prams: [], play, fade: 0, pause: 0, talk: 0 });
    people += members.length;
  };

  const budget = () => {
    const h = hourNow, f = h >= 8 && h < 19 ? 1 : h >= 6 && h < 22 ? 0.6 : 0.15;
    return Math.round(Math.min(BUDGET, QUALITY.visitors) * f * (wetNow ? 0.5 : 1));
  };

  const say = (o, text, ms = 3200) => {
    o.bubble = text;
    o.until = performance.now() + ms;
  };
  const fill = (text, g) => text.replace(/\{dog\}/g, g.dogs[0]?.name || 'buddy');

  const stepPlay = (g, dt) => {
    const P = g.play, kids = g.members.slice(0, -1), w = g.members[g.members.length - 1];
    P.freeze = Math.max(0, P.freeze - dt);
    const B = P.ball;
    if (P.game === 'ball') {
      B.t += dt;
      if (B.t >= B.dur) {
        const recv = kids[B.to];
        if (Math.hypot(recv.x - B.tx, recv.z - B.tz) < 0.9) {
          P.holder = B.to;
          P.hold += dt;
          if (P.hold > 0.7) {
            P.hold = 0;
            let to = Math.floor(Math.random() * (kids.length - 1));
            if (to >= P.holder) to++;
            const a = Math.random() * Math.PI * 2, r = Math.random() * P.R * 0.8;
            Object.assign(B, { fx: kids[P.holder].x, fz: kids[P.holder].z, tx: P.cx + Math.cos(a) * r, tz: P.cz + Math.sin(a) * r, t: 0, to });
            B.dur = Math.hypot(B.tx - B.fx, B.tz - B.fz) / 6 + 0.45;
          }
        }
      }
      for (let i = 0; i < kids.length; i++) {
        const k = kids[i];
        if (i === B.to && B.t < B.dur + 3) { k.gx = B.tx; k.gz = B.tz; k.want = 2.6; }
        else if (i === P.holder && B.t >= B.dur) { k.gx = B.tx; k.gz = B.tz; k.want = 1; }
        else if (Math.hypot(k.gx - k.x, k.gz - k.z) < 0.5 || k.want > 2) {
          const a = Math.random() * Math.PI * 2, r = Math.random() * P.R;
          k.gx = P.cx + Math.cos(a) * r; k.gz = P.cz + Math.sin(a) * r; k.want = 0.6 + Math.random() * 0.8;
        }
      }
    } else {
      const ch = kids[P.chaser];
      let best = Infinity, tgt = null;
      for (const k of kids) {
        if (k === ch) continue;
        const d = Math.hypot(k.x - ch.x, k.z - ch.z);
        if (d < best) { best = d; tgt = k; }
      }
      if (tgt && best < 0.6 && P.freeze <= 0) {
        P.chaser = kids.indexOf(tgt);
        P.freeze = 1.3;
        if (Math.hypot(tgt.x - focus.x, tgt.z - focus.z) < 25 && ambient(2200)) say(ch, pick(PASSIVE.tag), 2200);
      }
      for (const k of kids) {
        if (k === kids[P.chaser]) {
          const t = tgt === k ? null : tgt;
          if (t) { k.gx = t.x; k.gz = t.z; }
          k.want = P.freeze > 0 ? 0 : 2.6;
        } else {
          const c = kids[P.chaser], dx = k.x - c.x, dz = k.z - c.z, d = Math.hypot(dx, dz) || 1;
          if (d < 4) { k.gx = k.x + (dx / d) * 2 + (-dz / d) * 0.8; k.gz = k.z + (dz / d) * 2 + (dx / d) * 0.8; k.want = 2.3; }
          else if (Math.hypot(k.gx - k.x, k.gz - k.z) < 0.5 || k.want > 1.5) {
            const a = Math.random() * Math.PI * 2, r = Math.random() * P.R;
            k.gx = P.cx + Math.cos(a) * r; k.gz = P.cz + Math.sin(a) * r; k.want = 0.8;
          }
        }
      }
    }
    for (const k of kids) {
      const off = Math.hypot(k.gx - P.cx, k.gz - P.cz);
      if (off > P.R + 1) { k.gx = P.cx + (k.gx - P.cx) * (P.R / off); k.gz = P.cz + (k.gz - P.cz) * (P.R / off); }
      const dx = k.gx - k.x, dz = k.gz - k.z, d = Math.hypot(dx, dz);
      const v = d > 0.1 ? Math.min(k.want, d * 3) : 0;
      const kk = 1 - Math.exp(-6 * dt);
      k.vx += ((d > 0.01 ? (dx / d) * v : 0) - k.vx) * kk;
      k.vz += ((d > 0.01 ? (dz / d) * v : 0) - k.vz) * kk;
      k.tx = k.x + k.vx * dt + k.px;
      k.tz = k.z + k.vz * dt + k.pz;
      k.px = 0; k.pz = 0;
    }
    const tx = B.t < B.dur ? B.fx + (B.tx - B.fx) * (B.t / B.dur) : B.tx, tz = B.t < B.dur ? B.fz + (B.tz - B.fz) * (B.t / B.dur) : B.tz;
    w.tx = w.x; w.tz = w.z;
    w.lookX = P.game === 'ball' ? tx : kids[P.chaser].x;
    w.lookZ = P.game === 'ball' ? tz : kids[P.chaser].z;
  };

  const stepWalkers = (g, dt) => {
    g.pause -= dt;
    g.talk -= dt;
    g.nextPause -= dt;
    if (g.nextPause <= 0) {
      g.pause = 2.5 + Math.random() * 4;
      g.nextPause = g.kind === 'dog' ? 8 + Math.random() * 12 : 25 + Math.random() * 30;
      g.sitter = g.dogs.length && Math.random() < 0.45 ? g.dogs[0] : null;
    }
    const stopped = g.pause > 0 || g.talk > 0;
    g.v += ((stopped ? 0 : g.speed) - g.v) * (1 - Math.exp(-2.5 * dt));
    g.s += g.v * dt;
    const P = g.path;
    while (P.cum[P.cum.length - 1] < g.s + 20 && extend(g));
    while (P.x.length > 3 && P.cum[1] < g.s - 25) {
      const cut = P.cum[1];
      P.x.shift(); P.z.shift(); P.off.shift(); P.cum.shift();
      for (let i = 0; i < P.cum.length; i++) P.cum[i] -= cut;
      g.s -= cut;
    }
    for (const m of g.members) {
      let along = m.along, lat = m.lat;
      if (m.trail) { along += Math.sin(time * 1.3 + m.id) * 0.4; lat += Math.sin(time * 0.9 + m.id * 2) * 0.35; }
      sample(g, g.s + along, at);
      m.tx = at.x + at.dz * lat + m.px;
      m.tz = at.z - at.dx * lat + m.pz;
      m.pathDx = at.dx; m.pathDz = at.dz;
    }
    for (const p of g.prams) {
      sample(g, g.s + 0.8, at);
      const lat = p.pusher.lat;
      p.tx = at.x + at.dz * lat + p.pusher.px;
      p.tz = at.z - at.dx * lat + p.pusher.pz;
      p.th = Math.atan2(at.dx, at.dz);
    }
    for (const d of g.dogs) {
      const sniffing = g.pause > 0 && g.sitter !== d;
      const sitting = (g.pause > 0 && g.sitter === d && g.pause < 4) || d.petT > 0;
      d.sniff += ((sniffing ? 1 : 0) - d.sniff) * (1 - Math.exp(-4 * dt));
      d.sit += ((sitting ? 1 : 0) - d.sit) * (1 - Math.exp(-5 * dt));
      const along = d.along + (sniffing ? -0.2 : Math.sin(time * 0.5 + d.seed) * 0.35);
      const lat = d.lat * (sniffing ? 1.8 : 1) + (sniffing ? 0 : Math.sin(time * 0.37 + d.seed * 2) * 0.3);
      sample(g, g.s + along, at);
      d.tx = at.x + at.dz * lat + d.px;
      d.tz = at.z - at.dx * lat + d.pz;
    }
  };

  const moveTo = (o, dt, sharp) => {
    if (o.fresh) { o.x = o.tx; o.z = o.tz; o.fresh = false; }
    const k = sharp ? 1 : 1 - Math.exp(-8 * dt), ox = o.x, oz = o.z;
    o.x += (o.tx - o.x) * k;
    o.z += (o.tz - o.z) * k;
    const vx = (o.x - ox) / Math.max(dt, 1e-4), vz = (o.z - oz) / Math.max(dt, 1e-4), s = Math.hypot(vx, vz);
    o.speed += (s - o.speed) * (1 - Math.exp(-8 * dt));
    if (o.speed > 0.2 && s > 0.1) o.heading += angleDiff(o.heading, Math.atan2(vx, vz)) * (1 - Math.exp(-8 * dt));
    o.px *= Math.exp(-1.5 * dt);
    o.pz *= Math.exp(-1.5 * dt);
    o.y = yAt(o.x, o.z);
  };

  const drawPerson = (m, dt, fade, bodies, rain) => {
    const d = Math.hypot(m.x - focus.x, m.z - focus.z);
    if (m.faceT > 0) {
      m.faceT -= dt;
      m.heading += angleDiff(m.heading, Math.atan2(focus.x - m.x, focus.z - m.z)) * (1 - Math.exp(-6 * dt));
    } else if (m.lookX != null && m.speed < 0.2) m.heading += angleDiff(m.heading, Math.atan2(m.lookX - m.x, m.lookZ - m.z)) * (1 - Math.exp(-2 * dt));
    const A = m.A, stride = A.stride * m.scale;
    m.phase += m.speed * dt * 4.2 / Math.max(0.5, stride);
    const run = m.speed > 2.1;
    const legAmp = Math.min(1, m.speed / 1.4) * (run ? 0.85 : 0.55 * (0.6 + 0.4 * A.stride));
    m.wave = Math.max(0, m.wave - dt);
    let yaw = 0;
    if (d < 7 && m.faceT <= 0) {
      const a = angleDiff(m.heading, Math.atan2(focus.x - m.x, focus.z - m.z));
      if (Math.abs(a) < 1.9) yaw = clamp(a, -1.1, 1.1);
    }
    m.headYaw += (yaw - m.headYaw) * (1 - Math.exp(-5 * dt));
    m.far = m.far ? d > QUALITY.npcNear - 4 : d > QUALITY.npcNear;
    const bob = Math.abs(Math.sin(m.phase)) * Math.min(A.bob, m.speed * 0.035);
    q.setFromAxisAngle(up, m.heading);
    if (m.far) {
      p.set(m.x, m.y, m.z);
      m4.compose(p, q, sc.set(m.scale * m.width, m.scale * fade, m.scale * m.width));
      far.add(m4, m.look);
      return;
    }
    p.set(m.x, m.y + bob, m.z);
    m4.compose(p, q, sc.set(m.scale * m.width, m.scale, m.scale * m.width));
    pose[0] = m.phase; pose[1] = legAmp; pose[2] = legAmp * 0.8; pose[3] = 0; pose[4] = m.wave > 0 ? Math.min(1, m.wave * 2) : 0; pose[5] = m.headYaw; pose[6] = fade;
    bodies.add(m4, m.look, pose, rain && m.look.hasUmbrella && m.build[2] === 0, null, m.build);
  };

  const drawDog = (dg, dt, fade) => {
    const d = Math.hypot(dg.x - focus.x, dg.z - focus.z);
    dg.petT = Math.max(0, dg.petT - dt);
    dg.wag += ((dg.petT > 0 ? 1 : d < 6 ? 0.6 : 0.2) - dg.wag) * (1 - Math.exp(-3 * dt));
    if (dg.speed < 0.2 && d < 6) dg.heading += angleDiff(dg.heading, Math.atan2(focus.x - dg.x, focus.z - dg.z)) * (1 - Math.exp(-1.5 * dt));
    dg.phase += dg.speed * dt * 7 / dg.size;
    dg.far = dg.far ? d > QUALITY.npcNear - 4 : d > QUALITY.npcNear;
    q.setFromAxisAngle(up, dg.heading);
    p.set(dg.x, dg.y + Math.abs(Math.sin(dg.phase)) * Math.min(0.03, dg.speed * 0.02) * dg.size, dg.z);
    m4.compose(p, q, sc.setScalar(dg.size * (dg.far ? fade : 1)));
    if (dg.far) return dogs.addFar(m4, dg.coat);
    dogPose[0] = dg.phase; dogPose[1] = Math.min(1, dg.speed / 1.2) * (dg.speed > 1.8 ? 0.7 : 0.5); dogPose[2] = dg.sniff; dogPose[3] = dg.sit;
    dogPose[4] = dg.wag; dogPose[5] = fade; dogPose[6] = dg.petT > 0 ? Math.sin(dg.petT * 9) * 0.15 : 0;
    dogs.add(m4, dg.coat, dg.accent, dogPose);
  };

  const local = (o, s, lx, ly, lz, out, i) => {
    const c = Math.cos(o.heading), sn = Math.sin(o.heading);
    out[i] = o.x + (c * lx + sn * lz) * s;
    out[i + 1] = o.y + ly * s;
    out[i + 2] = o.z + (-sn * lx + c * lz) * s;
  };

  const chatter = (m, g, now) => {
    const d = Math.hypot(m.x - focus.x, m.z - focus.z), near = d < 5;
    if (near && !m.near && now > m.rest && now > m.until + 3000) {
      const set = m.role === 'walker' ? PASSIVE.walker : m.role === 'parent' || m.role === 'stroller' ? PASSIVE.parent : m.age === 'elder' ? PASSIVE.elder : g.play && m.role === 'kid' ? PASSIVE[g.play.game] : null;
      if (set && ambient(3000, now)) {
        say(m, fill(pick(set), g));
        m.rest = now + REST;
      }
    }
    m.near = near;
  };

  return {
    get count() {
      return people;
    },
    get dogs() {
      return dogCount;
    },
    update(dt, focusPos, hour, wet, bodies, rain) {
      time += dt;
      hourNow = hour;
      wetNow = wet;
      const jump = Math.abs(focusPos.x - focus.x) + Math.abs(focusPos.z - focus.z) > 60;
      focus.copy(focusPos);
      if (jump) {
        groups.length = 0;
        people = 0;
        dogCount = 0;
      }
      spawnT -= dt;
      if (jump || spawnT <= 0) {
        spawnT = 0.35;
        const first = jump;
        for (let i = 0; i < (first ? 40 : 1) && people < budget(); i++) {
          if (Math.random() < 0.15) spawnPlay();
          else spawnWalkers(first);
        }
      }
      const now = performance.now();
      far.begin();
      dogs.begin(time);
      let pr = 0, bl = 0, ln = 0;
      for (let gi = groups.length - 1; gi >= 0; gi--) {
        const g = groups[gi];
        const lead = g.play ? { x: g.play.cx, z: g.play.cz } : g.members[0];
        const d = Math.hypot(lead.x - focus.x, lead.z - focus.z);
        const target = clamp((RADIUS - d) / 20, 0, 1);
        g.fade += (target - g.fade) * (1 - Math.exp(-2 * dt));
        if (d > RADIUS + 5 && g.fade < 0.03) {
          groups.splice(gi, 1);
          people -= g.members.length;
          dogCount -= g.dogs.length;
          continue;
        }
        if (g.play) stepPlay(g, dt);
        else stepWalkers(g, dt);
        for (const m of g.members) {
          moveTo(m, dt, false);
          if (g.fade > 0.02) drawPerson(m, dt, g.fade, bodies, rain);
          chatter(m, g, now);
        }
        for (const dg of g.dogs) {
          moveTo(dg, dt, false);
          if (g.fade > 0.02) drawDog(dg, dt, g.fade);
          if (!dg.far && g.fade > 0.5 && ln < DOG_MAX) {
            const o = dg.owner, side = dg.lat > 0 ? 1 : -1, i = ln * 18;
            local(o, o.scale, 0.25 * side, 0.92, 0.32, leashPos, i);
            local(dg, dg.size, 0, 0.5, 0.3, leashPos, i + 15);
            const sag = 0.25 * clamp(1.6 - Math.hypot(leashPos[i] - leashPos[i + 15], leashPos[i + 2] - leashPos[i + 17]), 0, 1);
            for (const [j, f] of [[3, 0.33], [9, 0.66]]) {
              for (let k = 0; k < 3; k++) leashPos[i + j + k] = leashPos[i + k] + (leashPos[i + 15 + k] - leashPos[i + k]) * f;
              leashPos[i + j + 1] -= sag * 0.8;
              for (let k = 0; k < 3; k++) leashPos[i + j + 3 + k] = leashPos[i + j + k];
            }
            ln++;
          }
        }
        for (const pm of g.prams) {
          if (pm.x === 0 && pm.z === 0) { pm.x = pm.tx; pm.z = pm.tz; pm.heading = pm.th; }
          const k = 1 - Math.exp(-8 * dt);
          pm.x += (pm.tx - pm.x) * k;
          pm.z += (pm.tz - pm.z) * k;
          pm.heading += angleDiff(pm.heading, pm.th) * k;
          if (g.fade < 0.02 || pr >= STROLLER_MAX) continue;
          q.setFromAxisAngle(up, pm.heading);
          m4.compose(p.set(pm.x, yAt(pm.x, pm.z), pm.z), q, sc.setScalar(g.fade));
          strollers.setMatrixAt(pr, m4);
          strollers.instanceColor.setXYZ(pr, pm.color.r, pm.color.g, pm.color.b);
          pr++;
        }
        if (g.play?.game === 'ball' && g.fade > 0.02 && bl < PLAY_MAX) {
          const B = g.play.ball, f = clamp(B.t / B.dur, 0, 1);
          const h = B.t < B.dur ? 4 * (0.5 + B.dur * 0.6) * f * (1 - f) : 0;
          const x = B.fx + (B.tx - B.fx) * f, z = B.fz + (B.tz - B.fz) * f;
          m4.compose(p.set(x, yAt(x, z) + 0.19 + h, z), q.identity(), sc.setScalar(g.fade));
          balls.setMatrixAt(bl, m4);
          balls.instanceColor.setXYZ(bl, g.play.color.r, g.play.color.g, g.play.color.b);
          bl++;
        }
      }
      far.end();
      dogs.end();
      strollers.count = pr;
      balls.count = bl;
      for (const m of [strollers, balls]) {
        m.instanceMatrix.needsUpdate = true;
        if (m.instanceColor) m.instanceColor.needsUpdate = true;
      }
      leashGeo.setDrawRange(0, ln * 6);
      leashGeo.attributes.position.needsUpdate = true;
    },
    /** fn(x, y, z, o, 0, 0, r) for every visible visitor and dog near the player, for the player's soft push. */
    each(fn) {
      for (const g of groups) {
        if (g.fade < 0.5) continue;
        for (const m of g.members) if (Math.abs(m.x - focus.x) < 4 && Math.abs(m.z - focus.z) < 4) fn(m.x, m.y, m.z, m, 0, 0, m.r);
        for (const dg of g.dogs) if (Math.abs(dg.x - focus.x) < 4 && Math.abs(dg.z - focus.z) < 4) fn(dg.x, dg.y, dg.z, dg, 0, 0, dg.r * dg.size);
      }
    },
    shove(o, dx, dz) {
      o.px = clamp(o.px + dx, -1.5, 1.5);
      o.pz = clamp(o.pz + dz, -1.5, 1.5);
    },
    /** E candidates within reach of pos: adults talk, kids say one line, dogs get petted. */
    targets(pos) {
      const out = [];
      for (const g of groups) {
        if (g.fade < 0.9) continue;
        for (const m of g.members) {
          if (Math.hypot(m.x - pos.x, m.z - pos.z) > TALK || Math.abs(m.y - pos.y) > 2) continue;
          out.push({ key: 'v:' + m.id, x: m.x, z: m.z, label: m.age === 'kid' ? 'Say hi' : 'Talk', act: () => this.talk(m, g), hl: { person: { x: m.x, y: m.y, z: m.z, scale: m.scale } } });
        }
        for (const dg of g.dogs) {
          if (Math.hypot(dg.x - pos.x, dg.z - pos.z) > TALK || Math.abs(dg.y - pos.y) > 2) continue;
          out.push({ key: 'v:' + dg.id, x: dg.x, z: dg.z, label: 'Pet ' + escape(dg.name), act: () => this.talk(dg, g), hl: { person: { x: dg.x, y: dg.y, z: dg.z, scale: 0.55 * dg.size, height: 1.4 } } });
        }
      }
      return out;
    },
    talk(o, g) {
      if (!g.play) g.talk = 4;
      if (o.dog) {
        o.petT = 3;
        return say(o, pick(LINES.dog), 2200);
      }
      o.faceT = 4;
      if (o.age === 'kid') {
        o.wave = 1.4;
        return say(o, LINES.kid[o.line++ % LINES.kid.length]);
      }
      const set = LINES[o.role] || LINES[o.age] || LINES.adult;
      say(o, fill(set[o.line++ % set.length], g), 3800);
    },
    hud(items) {
      const now = performance.now();
      for (const g of groups) {
        for (const o of [...g.members, ...g.dogs]) {
          if (!o.bubble || now > o.until || Math.hypot(o.x - focus.x, o.z - focus.z) > 30) continue;
          const h = o.dog ? 0.85 * o.size : 1.95 * o.scale;
          items.push({ x: o.x, y: o.y + h + 0.3, z: o.z, html: escape(o.bubble), kind: 'say' });
        }
      }
    },
  };
}
