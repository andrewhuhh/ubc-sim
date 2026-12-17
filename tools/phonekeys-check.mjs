// The in-game phone takes no contextual shortcuts (AGENTS.md, docs/ARCHITECTURE.md Contextual button shortcuts): no phone
// module, nor an overlay only the phone opens (the Map, the poster editor, Settings' Controls), may label or dispatch one
// through ui/kit/shortcut.js or keycap markup. ui/phone/call.js may label the HUD call chip, which sits outside the phone.
// node tools/phonekeys-check.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PHONE = path.join(ROOT, 'src/ui/phone');
const OVERLAYS = ['src/ui/map.js', 'src/ui/posters/editor.js', 'src/ui/controls.js'];
const CHIP = new Set(['src/ui/phone/call.js']);
const BANNED = /\b(setShortcut|shortcutAttr|pressShortcut|canShortcut|refreshShortcuts|shortcutRoot|shortcutSelection|onShortcut|syncShortcuts)\b|data-keycap|data-phone-key|data-shortcut/;

const files = [...fs.readdirSync(PHONE).filter((f) => /\.(js|css)$/.test(f)).map((f) => 'src/ui/phone/' + f), ...OVERLAYS];
const errors = [];
for (const file of files) {
  fs.readFileSync(path.join(ROOT, file), 'utf8').split('\n').forEach((line, i) => {
    if (!BANNED.test(line)) return;
    if (CHIP.has(file) && /setShortcut\(chip|setShortcut \} from|chip\.hasAttribute\('data-shortcut'\)/.test(line)) return;
    errors.push(`${file}:${i + 1}: ${line.trim().slice(0, 120)}`);
  });
}
if (errors.length) {
  console.error('phone shortcuts found (the phone takes none):\n' + errors.join('\n'));
  process.exit(1);
}
console.log(`phonekeys-check: ${files.length} phone files carry no shortcuts`);
