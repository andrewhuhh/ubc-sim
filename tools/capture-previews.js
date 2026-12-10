// The parcel reveal and the item previews after unlock (?previews=1, AGA-525): a reveal's piece for every slot and a
// Legendary outfit (player/garments.js pieceModel, as Parcels and a nearby player's reveal show them) and the backpack
// items a player shows in their hands, on a shop counter or in a locker (ui/inventory/itemmodel.js: a catch, a photo
// card, a trophy, a parcel, a Compass card). The photo card's studio shot is taken first, as the catch that made it did. The scene, the fishing models' materials and the preview materials the
// boot warm-up takes (core/perf.js warmUp) are warmed first, as main.js does before Play, and the capture fails if
// showing them then compiles a program. stats: programs compiled after the warm-up (0), the pieces and items shown.
import * as THREE from 'three';

export async function previewsShot(frames, stage, SIZE) {
  const [{ warmUp }, { pieceModel, displayMaterial }, { fitPiece }, { PIECE, BANDS }, { cardWarmMaterials }, { bagItemModel }, { LootModels }, { BY_ID }, { makeParcel }] = await Promise.all([
    import('../src/core/perf.js'), import('../src/player/garments.js'), import('../src/ui/parcels/pieceshot.js'), import('../src/player/cosmeticdata.js'),
    import('../src/activities/carry/carrymodels.js'), import('../src/ui/inventory/itemmodel.js'), import('../src/activities/fishing/fishmodels.js'),
    import('../src/activities/fishing/fishloot.js'), import('../src/ui/parcels/parcelmodels.js'),
  ]);
  const w = SIZE, h = Math.round((SIZE * 10) / 16);
  const out = Object.assign(document.createElement('canvas'), { width: w, height: h, className: 'shot' });
  Object.assign(out.style, { width: w / devicePixelRatio + 'px', height: h / devicePixelRatio + 'px' });
  const renderer = new THREE.WebGLRenderer({ canvas: out, antialias: true, preserveDrawingBuffer: true });
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.setSize(w, h, false);
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#9fbcd8');
  const sun = new THREE.DirectionalLight('#fff4e2', 1.6);
  sun.position.set(-6, 12, 8);
  scene.add(new THREE.HemisphereLight('#cfdcec', '#4a5a3a', 1.1), sun, sun.target);
  scene.add(new THREE.Mesh(new THREE.BoxGeometry(20, 0.1, 20).translate(0, -0.05, 0), new THREE.MeshStandardMaterial({ color: '#4f6b3a', roughness: 1 })));
  const held = makeParcel('tidewater').group;
  held.position.set(-2.2, 0.9, 0.6);
  scene.add(held);
  const cam = new THREE.PerspectiveCamera(40, w / h, 0.05, 100);
  cam.position.set(0, 1.5, 8.6);
  cam.lookAt(0, 1, 0);
  const fish = new LootModels(renderer, BY_ID);
  fish.photo(BY_ID.coho, { canvas: true });
  await warmUp(renderer, scene, cam, { shadows: false, materials: [...fish.materials, ...cardWarmMaterials(), displayMaterial()] });
  renderer.render(scene, cam);
  const warmed = renderer.info.programs.length;
  const all = Object.values(PIECE), slots = [...new Set(all.map((p) => p.slot))];
  const pieces = [...slots.map((s) => all.find((p) => p.slot === s && p.band < BANDS.length - 1)), all.find((p) => p.band === BANDS.length - 1)].filter(Boolean);
  const items = [{ k: 'catch', id: 'coho', kg: 3.4 }, { k: 'photo', id: 'coho' }, { k: 'trophy', id: 'chinook', kg: 11.2 }, { k: 'box', id: 'tidewater' }, { k: 'catch', id: 'compass', bal: 315 }];
  const place = (o, i, n, y) => {
    o.position.set((i - (n - 1) / 2) * 1.05, y, 0);
    scene.add(o);
  };
  pieces.forEach((p, i) => place(fitPiece(pieceModel(p)), i, pieces.length, 1.75));
  items.forEach((e, i) => place(bagItemModel(e, fish), i, items.length, 0.45));
  scene.updateMatrixWorld(true);
  renderer.render(scene, cam);
  const compiled = renderer.info.programs.length - warmed;
  if (compiled) {
    const { programName, keyDiff } = await import('../src/core/diag.js'), list = renderer.info.programs;
    throw new Error('the parcel reveal and item previews compiled ' + compiled + ' programs the warm-up missed: ' + list.slice(warmed).map((p) => programName(p) + keyDiff(p, list)).join(', '));
  }
  stage.classList.add('model');
  stage.append(out);
  await frames(2);
  return { compiled, pieces: pieces.map((p) => p.id), items: items.map((e) => e.k + ':' + e.id) };
}
