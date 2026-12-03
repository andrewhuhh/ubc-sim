// Fails when any text file in the repository holds a leftover merge conflict marker: a line starting with seven
// <, > or | followed by a space or the end of the line, or a bare ======= line inside such a block. A browser drops a
// stylesheet rule or a whole module around one silently, so it has to fail here. Binary files (any NUL byte) are skipped.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OPEN = '<'.repeat(7), MID = '='.repeat(7), BASE = '|'.repeat(7), CLOSE = '>'.repeat(7);

/** Line numbers (1-based) of conflict markers in text. */
export function markers(text) {
  const out = [];
  let open = false;
  text.split('\n').forEach((raw, i) => {
    const line = raw.replace(/\r$/, '');
    const head = line.slice(0, 7), rest = line.slice(7);
    const tagged = rest === '' || rest.startsWith(' ');
    if (tagged && (head === OPEN || head === BASE)) { open = true; out.push(i + 1); }
    else if (tagged && head === CLOSE) { open = false; out.push(i + 1); }
    else if (open && line === MID) out.push(i + 1);
  });
  return out;
}

const fixture = ['a {', OPEN + ' HEAD', '  --x: 1;', MID, '  --x: 2;', '}', CLOSE + ' origin/main', 'b'].join('\n');
assert.deepEqual(markers(fixture), [2, 4, 7], 'a two-way conflict block is caught');
assert.deepEqual(markers([OPEN + ' ours', 'x', BASE + ' base', 'y', MID, 'z', CLOSE + ' theirs'].join('\r\n')), [1, 3, 5, 7], 'diff3 blocks and CRLF files are caught');
assert.deepEqual(markers(['Title', MID, '', 'x '.repeat(4) + OPEN + 'y', '<'.repeat(8) + ' z'].join('\n')), [], 'setext underlines and markers that are not at the start of a line pass');

const files = execFileSync('git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard'], { cwd: ROOT }).toString().split('\0').filter(Boolean);
const bad = [];
for (const f of files) {
  let buf;
  try { buf = fs.readFileSync(path.join(ROOT, f)); } catch { continue; }
  if (buf.includes(0)) continue;
  const lines = markers(buf.toString('utf8'));
  if (lines.length) bad.push(f + ':' + lines.join(','));
}
if (bad.length) {
  console.error('conflict-check: merge conflict markers left in\n  ' + bad.join('\n  '));
  process.exit(1);
}
console.log('conflict-check: ' + files.length + ' files, no conflict markers');
