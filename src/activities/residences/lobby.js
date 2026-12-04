import * as THREE from 'three';
import { UNITS } from './homedata.js';
import { LeaseSheet } from './lease.js';
import { box, cyl, propMaterial } from '../kit/socialkit.js';
import { merge } from '../kit/clubkit.js';
import { heightAt } from '../../world/terrain.js';
import { colliders, POST, ARCH } from '../../world/colliders.js';

// The leasing kit outside each residence's front door (homedata.js `door`): a noticeboard that lists the unit and
// signs the lease, and a bank of mailboxes that holds yours. E on either opens its printed sheet (lease.js).

/** How close (m) the player stands to use the board or the mailboxes. */
const REACH = 2.2;
/** The board and mailboxes sit this far (m) either side of the door point. */
const SIDE = 1.3;

/** One kit's parts in its own frame: +z faces out from the building, the board on +x, the mailboxes on -x. */
function parts() {
  const p = [];
  for (const dx of [-0.62, 0.62]) p.push([cyl(0.045, 0.045, 2.05, SIDE + dx, 0, 0, 6), '#3b3f44']);
  p.push([box(1.36, 0.98, 0.06, SIDE, 0.98, 0), '#4a3b2c'], [box(1.24, 0.86, 0.02, SIDE, 1.04, 0.035), '#b98a55'], [box(1.5, 0.06, 0.26, SIDE, 2.02, 0), '#002145']);
  const notes = [[-0.38, 1.5, 0.26, 0.34, '#f4efe2'], [-0.05, 1.56, 0.22, 0.28, '#fbf7ee'], [0.33, 1.44, 0.28, 0.36, '#f4efe2'], [-0.3, 1.12, 0.3, 0.22, '#e6edf5'], [0.2, 1.1, 0.24, 0.3, '#fbf7ee']];
  for (const [s, y, w, h, c] of notes) p.push([box(w, h, 0.008, SIDE + s, y, 0.05), c]);
  p.push([box(0.3, 0.07, 0.009, SIDE + 0.33, 1.73, 0.051), '#002145'], [box(0.3, 0.02, 0.009, SIDE + 0.33, 1.69, 0.051), '#f2a900']);
  p.push([box(1.2, 0.16, 0.5, -SIDE, 0, 0), '#5b6168'], [box(1.14, 1.34, 0.44, -SIDE, 0.16, 0), '#9aa1a8']);
  for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) p.push([box(0.25, 0.27, 0.012, -SIDE - 0.42 + c * 0.28, 0.24 + r * 0.31, 0.226), (r + c) % 3 ? '#b6bcc2' : '#adb3ba'], [box(0.06, 0.02, 0.01, -SIDE - 0.42 + c * 0.28 + 0.07, 0.42 + r * 0.31, 0.236), '#3b3f44']);
  p.push([box(1.2, 0.04, 0.5, -SIDE, 1.5, 0), '#5b6168']);
  return p;
}

export class Lobbies {
  /** ctx: { scene, player, toast, sound, resume() } */
  constructor(ctx) {
    this.ctx = ctx;
    this.sheet = new LeaseSheet(ctx);
    this.material = propMaterial();
    this.geometry = merge(parts());
    this.spots = [];
    this.group = new THREE.Group();
    this.group.name = 'residence-lobbies';
    for (const unit of UNITS) {
      const [x, z, yaw] = unit.door, y = heightAt(x, z), ux = Math.cos(yaw), uz = -Math.sin(yaw);
      const mesh = new THREE.Mesh(this.geometry, this.material);
      mesh.position.set(x, y, z);
      mesh.rotation.y = yaw;
      mesh.castShadow = mesh.receiveShadow = true;
      this.group.add(mesh);
      const at = (s) => ({ x: x + ux * s, z: z + uz * s });
      const board = at(SIDE), mail = at(-SIDE);
      colliders.obb(board.x, board.z, ux, uz, 0.75, 0.15, y, y + 2.1, POST, 'residences');
      colliders.obb(mail.x, mail.z, ux, uz, 0.6, 0.25, y, y + 1.55, ARCH, 'residences');
      const out = { x: Math.sin(yaw) * 0.5, z: Math.cos(yaw) * 0.5 };
      this.spots.push({ unit, kind: 'board', x: board.x + out.x, z: board.z + out.z, mesh }, { unit, kind: 'mail', x: mail.x + out.x, z: mail.z + out.z, mesh });
    }
    ctx.scene.add(this.group);
  }

  get open() {
    return this.sheet.open;
  }

  /** The board or mailbox in reach, as a faced-pick candidate. */
  target(hint) {
    if (this.sheet.open) return null;
    const P = this.ctx.player;
    if (P.riding || P.driving || P.swimming) return null;
    let best = null, bd = REACH;
    for (const s of this.spots) {
      const d = Math.hypot(s.x - P.pos.x, s.z - P.pos.z);
      if (d < bd && Math.abs(P.pos.y - s.mesh.position.y) < 2) { bd = d; best = s; }
    }
    if (!best) return null;
    return { key: best, x: best.x, z: best.z, prompt: hint + (best.kind === 'board' ? ' Read notice' : ' Check mail'), act: () => this.sheet.show(best) };
  }

  update() {
    this.sheet.update();
  }
}
