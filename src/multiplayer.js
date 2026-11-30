import { createNet, roomFromUrl } from './net.js';
import { RemotePlayers } from './players.js';

const STATUS = {
  off: 'Off',
  connecting: 'Connecting…',
  online: 'Online, peer-to-peer',
  local: 'Only tabs in this browser',
  offline: 'Cannot reach other players, retrying',
};

const $ = (id) => document.getElementById(id);

export class Multiplayer {
  constructor({ scene, look, enabled, toast }) {
    this.code = roomFromUrl();
    this.net = createNet({ room: this.code ? 'room-' + this.code : 'world', look, enabled });
    this.players = new RemotePlayers(scene, this.net, $('labels'));
    this.count = -1;
    this.net.on('join', (p) => toast(p.name + ' joined', 2200));
    this.net.on('leave', (p, why) => { if (why !== 'disconnected') toast(p.name + ' left', 2200); });
    this.net.on('status', () => this.render());
    $('mp-room').textContent = this.code ? 'Private: ' + this.code : 'World';
    $('btn-invite').addEventListener('click', async () => {
      const url = location.origin + location.pathname + (this.code ? '?room=' + encodeURIComponent(this.code) : '');
      try {
        await navigator.clipboard.writeText(url);
        $('btn-invite').textContent = 'Link copied';
      } catch {
        $('btn-invite').textContent = url;
      }
      setTimeout(() => { $('btn-invite').textContent = 'Copy invite link'; }, 2500);
    });
    this.render();
  }

  setEnabled(on) {
    this.net.setEnabled(on);
    this.render();
  }

  setLook(look) {
    this.net.setProfile(look);
  }

  render() {
    const status = this.net.status;
    const n = this.net.peers.size + 1;
    $('mp-status').textContent = STATUS[status] || status;
    $('online').hidden = status === 'off';
    $('online').classList.toggle('alone', status !== 'online' && status !== 'local');
    $('online').title = STATUS[status] || status;
    $('online-count').textContent = n + ' online' + (this.code ? ' · ' + this.code : '');
    this.count = n;
  }

  update(dt, camera, P, bikeSpeed, state) {
    const hs = Math.hypot(P.vel.x, P.vel.z);
    const mode = P.riding ? 'ride' : P.climbing ? 'climb' : P.swimming ? 'swim' : !P.grounded ? 'air' : hs > 0.3 ? 'walk' : 'idle';
    this.net.update(dt, { x: P.pos.x, y: P.pos.y, z: P.pos.z, heading: P.heading, mode, speed: P.riding ? bikeSpeed : hs });
    this.players.update(dt, camera, P.pos, state !== 'intro' && state !== 'map');
    if (this.net.peers.size + 1 !== this.count) this.render();
  }
}
