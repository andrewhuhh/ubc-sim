// One campus building's generic shell (buildings/buildings.js) alone on flat ground, with the real avatar standing in
// front of it for scale: shell=<key>[@before|after][&yaw=<deg>][&d=<m>]. The record is copied from data/campus.json;
// `was` (and `wl`, levels) is what the bake estimated before tools/data/heights.json measured it (`before` builds that,
// `after`, the default, at the measured one). The camera stands at a player's eye `d` m out from the middle of its
// longest wall (by default from the wall's length and the taller height, so before and after frame alike), `yaw`
// degrees round from that wall's outward normal, under a 60 degree vertical fov. Stats: the height built, the roof top
// drawn and the avatar's height.
import * as THREE from 'three';
import '../src/render/instancecolor.js';

// Use the generic building style even for a site whose landmark now replaces the whole shell.
export const GENERIC_SHELL = { style: () => null, skip: () => false };

export const SHELLS = {
  esb: {"p": [-556.2, -325.6, -610.3, -296.4, -600.3, -278.1, -573.2, -292.7, -539.7, -231.6, -512.8, -246.1], "H": 24.0, "id": 4656, "n": "Earth Sciences Building", "l": 6, "rl": 1.0, "ad": "2207 Main Mall", "was": 14.6, "wl": 4.0},
  lsc: {"p": [-104.6, -246.3, -108.9, -244.8, -111.2, -243.3, -115.0, -239.8, -113.9, -239.2, -116.1, -237.5, -117.1, -236.3, -115.9, -235.9, -117.4, -234.1, -118.3, -232.2, -116.9, -232.2, -117.8, -230.0, -118.1, -228.0, -116.8, -228.3, -117.1, -226.3, -116.8, -224.0, -115.6, -224.8, -113.7, -220.9, -111.5, -222.8, -107.9, -220.8, -103.9, -220.1, -101.8, -220.3, -101.0, -218.5, -106.9, -215.4, -103.8, -209.7, -106.3, -208.4, -79.8, -159.4, -78.9, -159.9, -79.1, -160.1, -77.2, -161.2, -77.1, -160.9, -71.7, -164.1, -71.5, -163.9, -70.6, -164.3, -70.8, -164.6, -67.9, -165.8, -68.0, -166.1, -66.1, -167.1, -66.0, -166.8, -63.3, -168.6, -63.2, -168.3, -60.6, -170.1, -60.4, -169.8, -57.8, -171.5, -57.7, -171.3, -56.8, -171.8, -56.9, -172.0, -55.0, -173.0, -54.9, -172.8, -54.0, -173.3, -56.2, -177.3, -47.4, -182.1, -40.5, -185.8, -38.3, -181.7, -37.4, -182.2, -37.5, -182.4, -29.1, -186.6, -29.2, -186.8, -23.6, -189.6, -23.7, -189.8, -21.8, -190.8, -21.7, -190.6, -19.0, -192.3, -18.9, -192.1, -18.0, -192.5, -18.1, -192.8, -16.3, -193.8, -16.1, -193.6, -15.2, -194.0, -15.4, -194.3, -12.5, -195.5, -14.7, -199.6, 1.1, -208.0, 3.3, -203.9, 4.1, -204.4, 4.0, -204.7, 12.5, -208.9, 12.3, -209.1, 14.2, -210.1, 14.3, -209.9, 17.0, -211.6, 17.1, -211.4, 22.5, -214.6, 22.6, -214.3, 25.3, -216.1, 25.4, -215.8, 26.3, -216.3, 26.2, -216.5, 28.1, -217.5, 28.2, -217.3, 29.1, -217.8, 2.6, -266.7, 2.0, -266.4, -0.8, -271.6, -0.2, -272.0, -11.6, -293.2, -22.8, -287.9, -38.0, -279.5, -30.5, -266.5, -45.6, -258.5, -47.5, -261.3, -46.2, -261.8, -47.9, -263.3, -49.8, -264.3, -48.8, -265.1, -50.4, -265.9, -53.0, -266.4, -52.3, -267.6, -54.3, -267.9, -56.6, -267.6, -56.3, -268.8, -58.6, -268.5, -60.5, -267.8, -60.4, -269.0, -63.6, -268.4, -66.8, -267.2, -70.1, -265.2, -73.4, -262.0, -72.3, -261.5, -74.5, -259.9, -75.5, -258.5, -74.3, -258.1, -75.6, -256.7, -76.7, -254.5, -75.4, -254.4, -76.3, -252.2, -76.6, -250.3, -75.3, -250.6, -75.5, -248.2, -75.2, -246.3, -74.1, -247.1, -72.8, -243.9, -87.1, -236.2, -89.1, -239.0, -87.8, -239.6, -89.3, -240.9, -91.4, -242.0, -90.3, -242.9, -92.3, -243.8, -94.5, -244.2, -93.8, -245.3, -96.1, -245.6, -98.2, -245.4, -97.9, -246.6, -100.1, -246.3, -102.1, -245.5, -101.9, -246.7], "H": 32.0, "id": 4866, "n": "Life Sciences Centre", "l": 8, "ad": "2350 Health Sciences Mall", "no": "529", "ih": 24.5, "was": 18.0, "wl": 5.0},
  buchanan: {"p": [-669.4, -889.8, -672.8, -888.0, -667.6, -878.2, -663.9, -880.2, -660.6, -874.1, -628.2, -891.2, -631.3, -897.0, -627.4, -899.1, -632.2, -908.1, -636.3, -905.9, -640.0, -912.8, -672.5, -895.7], "H": 47.4, "id": 4893, "n": "Buchanan Tower", "l": 12.0, "rs": "flat", "ad": "1873 East Mall", "ih": 41.8, "was": 41.8},
  gage: {"p": [-356.0, -1015.0, -354.3, -1012.0, -353.6, -1012.4, -350.6, -1006.8, -348.8, -1007.8, -346.5, -1003.5, -348.8, -1002.3, -345.9, -997.0, -347.6, -996.1, -344.6, -990.6, -344.2, -992.9, -341.2, -994.5, -341.7, -995.3, -336.2, -998.3, -337.3, -1000.4, -333.0, -1002.7, -331.8, -1000.6, -326.4, -1003.5, -325.7, -1002.1, -320.2, -1005.1, -322.6, -1005.6, -324.3, -1008.7, -324.9, -1008.3, -328.0, -1013.9, -329.8, -1012.9, -332.1, -1017.1, -329.8, -1018.4, -332.7, -1023.7, -331.1, -1024.6, -334.1, -1030.1, -334.5, -1027.8, -337.4, -1026.2, -336.9, -1025.3, -342.5, -1022.3, -341.3, -1020.2, -345.6, -1017.9, -346.8, -1020.0, -352.2, -1017.1, -352.9, -1018.4, -358.4, -1015.5], "H": 51.2, "id": 4910, "n": "East Tower", "l": 19.0, "mt": "concrete", "c": "#b3ac9f", "was": 65.6},
  cedar: {"p":[-888.3,-391.7,-822.3,-426.1,-829.5,-438.6,-894.8,-404.5],"H":57.9,"id":6898,"n":"Cedar House","l":19,"ad":"2068 Lower Mall","ih":28.2,"was":28.2,"wl":8},
  exchange: {"p":[-289.4,-904.6,-284.1,-907.2,-283.5,-906.2,-244.4,-928.5,-237.5,-905.9,-233.9,-906.2,-233.1,-902.7,-231.4,-902.9,-230,-898.8,-236.8,-896.4,-221.9,-860.5,-217.9,-862.6,-213.9,-853.6,-217.4,-851.8,-197.8,-815.4,-183.4,-821.9,-205.1,-861.6,-205.7,-861.2,-206.6,-863,-205.8,-863.3,-207,-866.3,-204.2,-867.4,-219,-903.3,-222.2,-902.8,-223,-904.8,-221.9,-905.3,-222.6,-908.3,-219.2,-909.2,-233,-953.4,-248.3,-948.9,-247.4,-944.6,-253.5,-941,-254.6,-943,-294.6,-921.7,-294,-920.5,-297.2,-919.1],"H":50.5,"id":8784,"n":"Exchange Residence","k":"residential","l":13,"rl":0,"ad":"5960 Student Union Boulevard","ih":45.2,"was":45.2},
  corus: {"p":[-373.9,-1117.8,-386.6,-1110.3,-379.2,-1096.5,-322.4,-1127.9,-329.8,-1140.8,-338,-1136.4,-339.9,-1138.2,-343.7,-1136.3,-342.5,-1134,-350.1,-1129.9,-351.5,-1132.7,-360.3,-1128.2,-363.1,-1133.5,-369.5,-1130.3,-366.8,-1124.9,-375.4,-1120.6],"H":49.6,"id":1624,"n":"Corus","ad":"5989 Walter Gage Road","ih":24.5,"was":13},
  shrum: {"p":[-246.9,-559.1,-250.2,-557.9,-246.2,-551.5,-246.6,-537.6,-198.2,-562.6,-186.1,-539.1,-168.4,-548.8,-171.9,-562,-177.1,-570.8,-177,-578.8,-181.1,-577.7,-188.6,-594.2,-246.7,-581.1],"H":32,"id":9822,"n":"Gordon B. Shrum Building","alt":"School of Biomedical Engineering Building","sd":"2025","ih":24.5,"was":17},
  braeburn: {"p": [-565.9, -23.7, -563.1, -18.4, -565.3, -17.2, -561.7, -10.5, -504.1, -40.7, -505.3, -43.1, -503, -44.4, -508.1, -53.9], "H": 53, "id": 6053, "n": "Braeburn House", "k": "dormitory", "l": 18, "rc": "grey", "ad": "2362 West Mall", "was": 53}, 
  bartlett: {"p": [-473.6, 48.1, -465.6, 43.9, -468, 39.5, -460.6, 35.6, -466.6, 24.2, -469.7, 25.8, -492.9, -18.1, -499.9, -14.5, -498.7, -12.3, -504.1, -9.4], "H": 61.4, "id": 6056, "n": "Bartlett House", "k": "dormitory", "l": 18, "ad": "2362 Agronomy Road", "ih": 53, "was": 53}, 
  mdr4: {"p": [-815.5, -137.5, -803.5, -115.7, -806.8, -113.7, -804.3, -109, -802.3, -110.1, -801.4, -108.4, -802.2, -107.9, -802, -107.5, -798.6, -109.3, -795.9, -104.3, -794.9, -104.8, -794.5, -103.9, -792.2, -105.2, -791.6, -104.1, -782.5, -109, -781, -106.3, -782, -105.8, -781.1, -104.2, -784.1, -102.6, -779.4, -93.9, -777.1, -95.1, -776.2, -93.4, -775.7, -93.7, -774.4, -91.4, -762.8, -97.6, -763.8, -99.3, -761.6, -100.5, -766.3, -109.2, -768.6, -108, -770.2, -111.1, -768, -112.3, -772.7, -121, -775.4, -119.6, -777, -122.5, -776.3, -123.2, -777.9, -122.3, -779.5, -125.3, -778.7, -125.7, -779.5, -125.6, -782.3, -130.7, -783.3, -130.2, -783.7, -131.1, -786, -129.9, -786.6, -130.9, -795.7, -126, -797.2, -128.7, -796.2, -129.2, -797.1, -130.8, -794.1, -132.4, -798.8, -141.1, -801.1, -139.9, -802, -141.6, -802.5, -141.3, -803.8, -143.6], "H": 49.9, "id": 5059, "n": "Marine Drive Residence - 4", "k": "dormitory", "l": 18, "ad": "2205 Lower Mall - stəywət", "no": "377-4", "was": 62.2}, 
};

export async function shellShot(spec, q, size, stage, frames) {
  const [name, when = 'after'] = spec.split('@'), rec = SHELLS[name];
  if (!rec || !['before', 'after'].includes(when)) throw new Error('shell=<' + Object.keys(SHELLS).join('|') + '>[@before|after]');
  const [{ addBuildings }, { addLandmarks }, { Avatar }, { DEFAULT_LOOK }] = await Promise.all([
    import('../src/buildings/buildings.js'), import('../src/landmarks/landmarks.js'), import('../src/player/avatar.js'), import('../src/player/look.js'),
  ]);
  const { was, wl, ...b } = rec;
  if (when === 'before') {
    b.H = was;
    delete b.ih;
    if (wl !== undefined) b.l = wl;
  }
  const data = { buildings: [b], pois: [], areas: [], roads: [], trees: [], shops: [], furniture: {}, entrances: {}, sites: [] };
  // Keep the Shrum height comparison on generic shells. The landmark comparison is shrm=street.
  const special = name === 'shrum' ? GENERIC_SHELL : addLandmarks.prepare(data);
  const scene = new THREE.Scene(), group = new THREE.Group();
  scene.add(group);
  const w = size, ht = Math.round((size * 9) / 16);
  const out = Object.assign(document.createElement('canvas'), { width: w, height: ht, className: 'shot wide' });
  stage.append(out);
  const renderer = new THREE.WebGLRenderer({ canvas: out, antialias: true, preserveDrawingBuffer: true });
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.setSize(w, ht, false);
  const shell = addBuildings({ data, group, renderer, special, lots: null });
  const ring = [];
  for (let i = 0; i < b.p.length; i += 2) ring.push([b.p[i], b.p[i + 1]]);
  const cx = ring.reduce((s, p) => s + p[0], 0) / ring.length, cz = ring.reduce((s, p) => s + p[1], 0) / ring.length;
  for (let i = 0; i < 400; i++) shell.update({ x: cx, z: cz });
  let best = null;
  for (let i = 0; i < ring.length; i++) {
    const [ax, az] = ring[i], [bx, bz] = ring[(i + 1) % ring.length], len = Math.hypot(bx - ax, bz - az);
    if (!best || len > best.len) best = { len, mx: (ax + bx) / 2, mz: (az + bz) / 2, nx: (bz - az) / len, nz: -(bx - ax) / len };
  }
  if ((best.mx - cx) * best.nx + (best.mz - cz) * best.nz < 0) Object.assign(best, { nx: -best.nx, nz: -best.nz });
  const yaw = ((+q.get('yaw') || 0) * Math.PI) / 180, d = +q.get('d') || Math.round(Math.max(45, best.len * 0.9, Math.max(rec.H, was) * 1.6));
  const dx = best.nx * Math.cos(yaw) - best.nz * Math.sin(yaw), dz = best.nx * Math.sin(yaw) + best.nz * Math.cos(yaw);
  const eye = new THREE.Vector3(best.mx + dx * d, 1.6, best.mz + dz * d);
  const avatar = new Avatar({ ...DEFAULT_LOOK, name: 'Me' });
  avatar.root.position.set(best.mx + dx * (d - 8) + dz * 1.2, 0, best.mz + dz * (d - 8) - dx * 1.2);
  avatar.root.rotation.y = Math.atan2(-dx, -dz);
  for (let t = 0; t < 1.5; t += 1 / 60) avatar.animate(1 / 60, 'ground', 0, { vel: new THREE.Vector3(), vy: 0 });
  avatar.tag.visible = false;
  scene.add(avatar.root);
  const cam = new THREE.PerspectiveCamera(60, w / ht, 0.3, 5000);
  cam.position.copy(eye);
  cam.lookAt(best.mx, Math.max(rec.H, was) * 0.4, best.mz);
  scene.background = new THREE.Color('#a9c3e3');
  scene.fog = new THREE.Fog('#c9d6e3', 600, 3000);
  const sun = new THREE.DirectionalLight('#fff1dc', 2.4);
  sun.position.set(cx + dx * 200 + dz * 150, 320, cz + dz * 200 - dx * 150);
  sun.target.position.set(cx, 0, cz);
  scene.add(new THREE.HemisphereLight('#c8d4ec', '#4a4a40', 1.2), sun, sun.target);
  scene.add(new THREE.Mesh(new THREE.PlaneGeometry(4000, 4000).rotateX(-Math.PI / 2).translate(cx, -0.02, cz), new THREE.MeshStandardMaterial({ color: '#6f8a52', roughness: 1 })));
  if (q.get('climb')) {
    scene.remove(avatar.root);
    return climbShot(rec, b, data, best, scene, renderer, cam0(w, ht), Avatar, DEFAULT_LOOK, frames, +q.get('climb'), name);
  }
  scene.updateMatrixWorld(true);
  renderer.render(scene, cam);
  await frames(2);
  renderer.render(scene, cam);
  const box = new THREE.Box3();
  group.traverseVisible((o) => {
    const g = o.isMesh && o.geometry;
    if (!g?.attributes.position?.count || !g.attributes.position.getY) return;
    g.computeBoundingBox();
    box.union(g.boundingBox.clone().applyMatrix4(o.matrixWorld));
  });
  const body = new THREE.Box3();
  avatar.root.traverseVisible((o) => { if (o.isMesh) body.expandByObject(o, true); });
  const r2 = (v) => Math.round(v * 100) / 100;
  return { shell: name, when, H: b.H, drawnTop: r2(box.max.y), avatar: r2(body.max.y - body.min.y), d, yaw: +q.get('yaw') || 0 };
}

const cam0 = (w, ht) => new THREE.PerspectiveCamera(60, w / ht, 0.1, 5000);

// &climb=<m>: a climber walked into the longest wall <m> m up until the building's collider (world/physics.js) holds it,
// seen from the side along the wall, with the collider's outline in red. Stats: how far the body is held off the face
// the shell draws there (0 when the climber holds the brick).
async function climbShot(rec, b, data, best, scene, renderer, cam, Avatar, DEFAULT_LOOK, frames, up, name) {
  const [{ Physics }, { insetRing, toRing }] = await Promise.all([import('../src/world/physics.js'), import('../src/buildings/buildkit.js')]);
  const physics = new Physics(data), P = physics.list[0], R = 0.36, y = P.m + up;
  const pos = new THREE.Vector3(best.mx + best.nx * 3, y, best.mz + best.nz * 3);
  for (let i = 0; i < 120; i++) {
    const was = pos.clone();
    pos.x -= best.nx * 0.05;
    pos.z -= best.nz * 0.05;
    physics.resolve(pos, R, 1.7);
    if (pos.distanceTo(was) < 1e-4) break;
  }
  const pod = b.fac?.pod, drawn = pod && up > pod ? insetRing(toRing(b.p, true), 1.6).flat() : b.p;
  const face = physics.closest({ rings: [drawn] }, pos.x, pos.z), air = Math.max(0, Math.sqrt(face[2]) - R);
  const avatar = new Avatar({ ...DEFAULT_LOOK, name: 'Me' });
  avatar.root.position.set(pos.x, pos.y, pos.z);
  avatar.root.rotation.y = Math.atan2(-best.nx, -best.nz);
  for (let t = 0; t < 0.6; t += 1 / 60) avatar.animate(1 / 60, 'climb', 0, { vel: new THREE.Vector3(), vy: 0.6 });
  avatar.tag.visible = false;
  scene.add(avatar.root);
  const red = new THREE.LineBasicMaterial({ color: '#ff2a2a', depthTest: false, transparent: true, opacity: 0.9 }), pts = [];
  const outline = (ring, y0, y1) => {
    for (let i = 0; i < ring.length; i += 2) {
      const j = (i + 2) % ring.length;
      for (const yy of [y0, y1]) pts.push(ring[i], yy, ring[i + 1], ring[j], yy, ring[j + 1]);
      pts.push(ring[i], y0, ring[i + 1], ring[i], y1, ring[i + 1]);
    }
  };
  if (P.tower) { outline(P.rings[0], P.m, P.ledge); outline(P.tower.rings[0], P.ledge, P.top); } else outline(P.rings[0], P.m, P.top);
  const lines = new THREE.LineSegments(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(pts, 3)), red);
  lines.renderOrder = 10;
  scene.add(lines);
  const tx = -best.nz, tz = best.nx;
  scene.traverse((o) => {
    if (o.isDirectionalLight) { o.position.set(pos.x + best.nx * 150 + tx * 60, pos.y + 160, pos.z + best.nz * 150 + tz * 60); o.target.position.copy(pos); }
  });
  cam.position.set(pos.x + tx * 6 + best.nx * 2.5, pos.y + 5.5, pos.z + tz * 6 + best.nz * 2.5);
  cam.lookAt(pos.x - best.nx * 0.6, pos.y - 0.6, pos.z - best.nz * 0.6);
  scene.updateMatrixWorld(true);
  renderer.render(scene, cam);
  await frames(2);
  renderer.render(scene, cam);
  const r2 = (v) => Math.round(v * 100) / 100;
  return { shell: name, climb: up, H: b.H, podium: pod ? r2(pod) : 0, towerCollider: !!P.tower, air: r2(air) };
}
