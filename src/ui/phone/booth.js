// The Photobooth, opened from your own profile: your avatar as a player card, in the look you are wearing, a pose and a
// flat backdrop with your name on a tag. Save puts the card in Photos and the button then opens Photos. The shot comes from render/boothshot.js; the
// backdrop and tag are painted here, so changing them redraws nothing in 3D.
import { icon } from '../kit/icons.js';
import { BACKDROPS, BOOTH_POSES, CARD_SHOT } from '../../player/boothdata.js';
import { boothShot } from '../../render/boothshot.js';
import { add, available } from './photos.js';
import { setPhoneShortcut } from './shortcuts.js';

const THUMB_W = 240;
const TAG_FONT = '"Barlow Condensed"';
const token = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

/** Paints the card into canvas: the backdrop, shot (the avatar on a clear canvas, or null) and name on the tag. */
export function paintCard(canvas, shot, drop, name) {
  const w = canvas.width, h = canvas.height, g = canvas.getContext('2d');
  g.fillStyle = token(drop.bg);
  g.fillRect(0, 0, w, h);
  const glow = g.createRadialGradient(w / 2, h * 0.42, 0, w / 2, h * 0.42, w * 0.75);
  glow.addColorStop(0, 'rgba(255, 255, 255, 0.22)');
  glow.addColorStop(1, 'rgba(255, 255, 255, 0)');
  g.fillStyle = glow;
  g.fillRect(0, 0, w, h);
  if (shot) g.drawImage(shot, 0, 0, w, h);
  const text = String(name || 'Player').toUpperCase();
  let size = Math.round(w * 0.105);
  const fits = () => {
    g.font = '800 ' + size + 'px ' + TAG_FONT;
    return g.measureText(text).width + size * 0.5 <= w * 0.86;
  };
  while (!fits() && size > 20) size -= 2;
  const tw = g.measureText(text).width + size * 0.5, th = size * 1.12, y = h * 0.8;
  g.fillStyle = token(drop.tag);
  g.beginPath();
  g.roundRect((w - tw) / 2, y, tw, th, size * 0.14);
  g.fill();
  g.lineWidth = Math.max(2, size * 0.05);
  g.strokeStyle = token(drop.ink);
  g.stroke();
  g.fillStyle = token(drop.ink);
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(text, w / 2, y + th * 0.54);
}

export function boothApp({ look, toast, open }) {
  let el = null, card = null, pose = BOOTH_POSES[0], drop = BACKDROPS[0], shot = null, run = 0, saveable = false, busy = false, kept = false;
  const { w, h, tile } = CARD_SHOT;
  const paint = () => paintCard(card, shot, drop, look()?.name);
  const selection = () => el.contains(document.activeElement) && document.activeElement.matches('button.on') ? document.activeElement : null;

  const shoot = async () => {
    const mine = ++run, L = look();
    if (!L) return;
    const next = Object.assign(document.createElement('canvas'), { width: w, height: h });
    await Promise.all([boothShot(next, L, pose, tile), document.fonts.load('800 40px ' + TAG_FONT).catch(() => {})]);
    if (mine !== run) return;
    shot = next;
    paint();
    card.classList.remove('wait');
    sync();
  };

  const sync = () => {
    for (const b of el.querySelectorAll('[data-pose]')) b.classList.toggle('on', b.dataset.pose === pose.id);
    const drops = el.querySelectorAll('[data-drop]'), i = BACKDROPS.indexOf(drop);
    for (const [n, b] of drops.entries()) {
      b.classList.toggle('on', b.dataset.drop === drop.id);
      b.setAttribute('aria-checked', String(b.dataset.drop === drop.id));
      if (run && !el.hidden) {
        const offset = (n - i + drops.length) % drops.length;
        setPhoneShortcut(b, offset === 1 ? 'BracketRight' : offset === drops.length - 1 ? 'BracketLeft' : null);
      }
    }
    const b = el.querySelector('.bo-save');
    b.disabled = busy || !saveable || !shot || card.classList.contains('wait');
    b.dataset.act = kept ? 'photos' : 'save';
    b.textContent = kept ? 'Open Photos' : 'Save to Photos';
    if (run && !el.hidden) setPhoneShortcut(b, b.disabled ? null : kept ? '9' : '8');
  };

  const save = async () => {
    if (busy || !shot || !saveable || card.classList.contains('wait')) return;
    busy = true;
    const current = run, backdrop = drop;
    sync();
    const thumb = Object.assign(document.createElement('canvas'), { width: THUMB_W, height: Math.round((h * THUMB_W) / w) });
    thumb.getContext('2d').drawImage(card, 0, 0, thumb.width, thumb.height);
    const blob = await new Promise((done) => card.toBlob(done, 'image/jpeg', 0.92));
    const saved = blob && (await add({ blob, thumb: thumb.toDataURL('image/jpeg', 0.8), w, h, at: Date.now(), where: 'Photobooth' }));
    busy = false;
    kept = !!saved && current === run && backdrop === drop;
    sync();
    toast(saved ? 'Saved to Photos' : 'Photos is full', 1400);
  };

  return {
    id: 'booth', name: 'Photobooth', icon: icon('camera'), hidden: true,
    shortcutRoot: () => el,
    shortcutSelection: selection,
    render(root) {
      el = root;
      el.classList.add('bo');
      el.innerHTML = '<canvas class="bo-card wait" width="' + w + '" height="' + h + '"></canvas>'
        + '<div class="ui-seg bo-poses" role="group" aria-label="Pose">' + BOOTH_POSES.map((p) => '<button type="button" data-pose="' + p.id + '">' + p.name + '</button>').join('') + '</div>'
        + '<div class="bo-drops" role="radiogroup" aria-label="Backdrop">' + BACKDROPS.map((d) => '<button type="button" role="radio" data-drop="' + d.id + '" aria-label="' + d.name + '" title="' + d.name + '" style="--c:var(' + d.bg + ')"></button>').join('') + '</div>'
        + '<button type="button" class="ui-btn primary bo-save" data-act="save">Save to Photos</button>';
      card = el.querySelector('.bo-card');
      el.addEventListener('click', (e) => {
        const b = e.target.closest('button');
        if (!b) return;
        if (!e.detail && selection()) b.focus({ preventScroll: true });
        if (b.dataset.pose) {
          pose = BOOTH_POSES.find((p) => p.id === b.dataset.pose) || pose;
          kept = false;
          card.classList.add('wait');
          sync();
          return shoot();
        }
        if (b.dataset.drop) {
          drop = BACKDROPS.find((d) => d.id === b.dataset.drop) || drop;
          kept = false;
          sync();
          return paint();
        }
        if (b.dataset.act === 'save') save();
        else if (b.dataset.act === 'photos') open('photos');
      });
      available().then((ok) => { saveable = ok; sync(); });
      sync();
    },
    onOpen() {
      kept = false;
      for (const [i, b] of el.querySelectorAll('[data-pose]').entries()) {
        setPhoneShortcut(b, i < 3 ? 'weapon' + (i + 1) : String(i + 1));
      }
      paint();
      const pending = shoot();
      sync();
      return pending;
    },
    onLeave() {
      run++;
      shot = null;
      card.classList.add('wait');
    },
  };
}
