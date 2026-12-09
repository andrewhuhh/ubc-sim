import { pointInRing } from '../world/physics.js';
import { TEMPLATES } from '../buildings/storetypes.js';
import { deepSea } from '../activities/fishing/offshore.js';

const AREA_KIND = { park: 'Park', garden: 'Garden', pitch: 'Field', sand: 'Beach', wood: 'Forest', water: 'Water', farm: 'Farm', college: 'College', residence: 'Residence', construction: 'Construction site', research: 'Research', school: 'School', campus: 'Campus', sports: 'Sports', reserve: 'Reserve' };

export class Locator {
  constructor({ player, physics, interiors, surface, world, district, nameEl, subEl }) {
    Object.assign(this, { player, physics, interiors, surface, world, district, nameEl, subEl });
    this.last = 0;
    this.zone = 'campus';
  }

  zoneAt(x, z, name) {
    if (this.interiors.inside) return 'interior';
    const c = this.surface.at(x, z);
    if (this.player.swimming || c.kind === 'sand' || (c.kind === 'water' && !c.t)) return 'beach';
    if (c.kind === 'dirt' || /Pacific Spirit|Forest|Woods/.test(name || '')) return 'forest';
    if (c.t === 'plaza' || /Nest|Student Union/.test(this.physics.nearestNamed(x, z, 40)?.name || '')) return 'plaza';
    return 'campus';
  }

  update(now) {
    if (now - this.last < 300) return;
    this.last = now;
    const { player: P, physics, world } = this;
    const x = P.pos.x, z = P.pos.z;
    let name = null, sub = '';
    const room = this.interiors.locate(P.pos);
    if (room) ({ name, sub } = room);
    const under = physics.buildingAt(x, z);
    if (under && P.pos.y >= physics.surfaceAt(under, x, z) - 0.7 && under.name) {
      name = under.name;
      sub = 'Rooftop';
    }
    if (!name && P.swimming) { name = 'Salish Sea'; sub = 'Swimming'; }
    if (!name && deepSea(x, z)) { name = 'Salish Sea'; sub = 'Deep sea'; }
    if (!name) {
      const shop = world.storefronts.near(x, z, 7);
      if (shop) { name = shop.shop.n; sub = 'Nearby · ' + TEMPLATES[shop.kind.template].label; }
    }
    if (!name) {
      const nb = physics.nearestNamed(x, z, 22);
      if (nb) { name = nb.name; sub = 'Nearby'; }
    }
    if (!name) {
      const area = world.namedAreas.find((a) => x >= a.minx && x <= a.maxx && z >= a.minz && z <= a.maxz && a.rings.reduce((ins, r) => (pointInRing(r, x, z) ? !ins : ins), false));
      if (area) { name = area.name; sub = AREA_KIND[area.kind] || 'Area'; }
    }
    if (!name) {
      let best = 16, road = null;
      for (const r of world.namedRoads) {
        for (let i = 0; i + 3 < r.p.length; i += 2) {
          const ax = r.p[i], az = r.p[i + 1], dx = r.p[i + 2] - ax, dz = r.p[i + 3] - az;
          if (Math.abs(ax - x) > 400 && Math.abs(ax - x) > 400) continue;
          const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
          const d = Math.hypot(x - ax - t * dx, z - az - t * dz);
          if (d < best) { best = d; road = r; }
        }
      }
      if (road) { name = road.n; sub = 'Street'; }
    }
    this.zone = this.zoneAt(x, z, name);
    this.nameEl.textContent = name || this.district.name;
    this.subEl.textContent = name ? sub : this.district.sub;
  }
}
