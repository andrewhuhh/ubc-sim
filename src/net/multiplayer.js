import { district } from '../core/district.js';
import { createNet, roomFromUrl } from './net.js';
import { RemotePlayers } from './players.js';
import { Chat } from './chat.js';

const STATUS = {
  off: 'Off',
  connecting: 'Connecting…',
  online: 'Online, peer-to-peer',
  local: 'Only tabs in this browser',
  offline: 'Cannot reach other players, retrying',
};

const $ = (id) => document.getElementById(id);

export class Multiplayer {
  constructor({ scene, look, enabled, chat, toast, onChatClose, build }) {
    this.code = roomFromUrl();
    this.net = createNet({ room: this.code ? 'room-' + this.code : 'world' + district.room, look, enabled, build });
    this.players = new RemotePlayers(scene, this.net, $('labels'));
    this.look = look;
    this.chat = new Chat({ net: this.net, players: this.players, enabled: chat, name: () => this.look.name, onClose: onChatClose });
    this.count = -1;
    const notice = (text) => (this.chat.enabled ? this.chat.system(text) : toast(text, 2200));
    this.net.on('join', (p) => notice(p.name + ' joined'));
    this.net.on('leave', (p, why) => { if (why !== 'disconnected') notice(p.name + ' left'); });
    this.net.on('status', () => this.render());
    $('mp-room').textContent = this.code ? 'Private: ' + this.code : 'World';
    $('btn-invite').addEventListener('click', async () => {
      const q = new URLSearchParams(this.code ? { room: this.code } : {});
      q.set('near', this.net.selfId);
      const url = location.origin + location.pathname + '?' + q;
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
    this.look = look;
    this.net.setProfile(look);
  }

  setChat(on) {
    this.chat.setEnabled(on);
  }

  openChat() {
    return this.chat.open();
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
    const mode = P.driving ? 'drive' : P.seat ? 'sit' : P.riding ? 'ride' : P.climbing ? 'climb' : P.swimming ? 'swim' : !P.grounded ? 'air' : hs > 0.3 ? 'walk' : 'idle';
    this.net.update(dt, { x: P.pos.x, y: P.pos.y, z: P.pos.z, heading: P.heading, mode, speed: P.driving ? Math.abs(P.driving.speed) : P.riding ? bikeSpeed : hs, drive: P.driving ? P.driving.net : null, pose: P.slide > 0.5 ? 2 : P.crouch > 0.5 ? 1 : 0 });
    if (state !== 'play') this.chat.close();
    this.players.update(dt, camera, P.pos, state !== 'intro', P);
    if (this.net.peers.size + 1 !== this.count) this.render();
  }
}
