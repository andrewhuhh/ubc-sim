// Changelog fragments. Every pull request adds one file, changes/<slug>.md, instead of editing CHANGELOG.md:
//   ---
//   type: added        (added, changed or fixed)
//   ---
//   One concise player- or developer-facing line.
// Feature pull requests target staging and hotfixes target main (docs/DEVELOPMENT.md, Branches); the promotion pull
// request (staging into main) carries the fragments its pull requests already added and needs none of its own.
// node tools/changelog.mjs --new <type> "<line>"   write changes/<branch>.md for the current branch
// node tools/changelog.mjs --check                 validate every fragment; on a pull request (or a local branch off main) also
//                                                   require one, unless the PR is labelled skip-changelog, and refuse direct
//                                                   CHANGELOG.md edits outside a fold. Run by tools/verify.mjs.
// node tools/changelog.mjs [--date YYYY-MM-DD]     fold every fragment into CHANGELOG.md under a dated heading (today, UTC,
//                                                   by default; merged into that heading if it exists) and delete them
// node tools/changelog.mjs --help | -h              print usage; any other argument prints usage and exits 2 without writing
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIR = path.join(ROOT, 'changes');
const LOG = path.join(ROOT, 'CHANGELOG.md');
const TYPES = ['added', 'changed', 'fixed'];
const HEADINGS = { added: 'Added', changed: 'Changed', fixed: 'Fixed' };
const SLUG = /^[a-z0-9][a-z0-9._-]*$/;
const SKIP_LABEL = 'skip-changelog';
const TRUNKS = ['main', 'staging'];

const args = process.argv.slice(2);
const arg = (name) => (args.includes(name) ? args[args.indexOf(name) + 1] : undefined);
const USAGE = [
  'usage: node tools/changelog.mjs --new added|changed|fixed "<line>" [--slug name]   write changes/<branch>.md',
  '       node tools/changelog.mjs --check                                            validate fragments (run by verify)',
  '       node tools/changelog.mjs [--date YYYY-MM-DD]                                fold every fragment into CHANGELOG.md',
  '       node tools/changelog.mjs --help                                             this message',
].join('\n');
if (args.includes('--help') || args.includes('-h')) {
  console.log(USAGE);
  process.exit(0);
}
const unknown = args.includes('--new')
  ? args.filter((a, i) => a.startsWith('--') && a !== '--new' && a !== '--slug' && args[i - 1] !== '--slug')
  : args.filter((a, i) => !(args.includes('--check') ? ['--check'] : ['--date']).includes(a) && args[i - 1] !== '--date');
if (unknown.length) {
  console.error('✗ unknown argument' + (unknown.length === 1 ? '' : 's') + ': ' + unknown.join(' ') + '\n' + USAGE);
  process.exit(2);
}
const git = (...a) => {
  try {
    return execFileSync('git', a, { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  } catch {
    return null;
  }
};
const die = (msgs) => {
  for (const m of [msgs].flat()) console.error('✗ ' + m);
  process.exit(1);
};

const fragmentFiles = () => (fs.existsSync(DIR) ? fs.readdirSync(DIR).filter((f) => f !== 'README.md').sort() : []);

const parse = (file) => {
  const text = fs.readFileSync(path.join(DIR, file), 'utf8');
  const where = 'changes/' + file;
  if (!file.endsWith('.md') || !SLUG.test(file.slice(0, -3))) return { error: where + ': name it changes/<slug>.md with lowercase letters, digits, ".", "_" or "-"' };
  const m = /^---\r?\n([\s\S]*?)\r?\n---\r?\n([\s\S]*)$/.exec(text);
  if (!m) return { error: where + ': needs front matter (---, type: added|changed|fixed, ---) and then one line' };
  const meta = Object.fromEntries(m[1].split(/\r?\n/).filter((l) => l.trim()).map((l) => l.split(':').map((s) => s.trim())));
  const keys = Object.keys(meta);
  if (keys.length !== 1 || keys[0] !== 'type') return { error: where + ': front matter takes only "type"' };
  if (!TYPES.includes(meta.type)) return { error: where + ': type must be one of ' + TYPES.join(', ') + ', not "' + meta.type + '"' };
  const lines = m[2].split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (lines.length !== 1) return { error: where + ': the text must be exactly one line (found ' + lines.length + ')' };
  const line = lines[0].replace(/^[-*]\s+/, '');
  if (line.startsWith('#')) return { error: where + ': the text is a changelog line, not a heading' };
  return { file, type: meta.type, line };
};

const branchSlug = () => (git('rev-parse', '--abbrev-ref', 'HEAD') || '').toLowerCase().replace(/[^a-z0-9._-]+/g, '-').replace(/^[-.]+|-+$/g, '');

if (args.includes('--new')) {
  const [type, ...words] = args.slice(args.indexOf('--new') + 1);
  const slug = arg('--slug') || branchSlug();
  if (!TYPES.includes(type) || !words.length || !slug || TRUNKS.includes(slug)) die('usage: node tools/changelog.mjs --new added|changed|fixed "<line>" [--slug name] (from a branch other than main or staging)');
  const file = path.join(DIR, slug + '.md');
  if (fs.existsSync(file)) die('changes/' + slug + '.md already exists; edit it');
  fs.mkdirSync(DIR, { recursive: true });
  fs.writeFileSync(file, '---\ntype: ' + type + '\n---\n' + words.filter((w) => !w.startsWith('--') && w !== arg('--slug')).join(' ') + '\n');
  const res = parse(slug + '.md');
  if (res.error) die(res.error);
  console.log('wrote changes/' + slug + '.md');
  process.exit(0);
}

const parsed = fragmentFiles().map(parse);
const errors = parsed.filter((p) => p.error).map((p) => p.error);
const fragments = parsed.filter((p) => !p.error);
const log = fs.readFileSync(LOG, 'utf8');
if (/^## Unreleased\b/im.test(log)) errors.push('CHANGELOG.md has an "## Unreleased" section; add a changes/<slug>.md fragment instead (see changes/README.md)');

if (args.includes('--check')) {
  // Which files this change touches, and whether it is a pull request that must carry a fragment.
  let changed = null;
  let base = null;
  let labels = [];
  let promotion = false;
  if (process.env.GITHUB_EVENT_NAME === 'pull_request') {
    const event = JSON.parse(fs.readFileSync(process.env.GITHUB_EVENT_PATH, 'utf8'));
    const pr = event.pull_request || {};
    labels = (pr.labels || []).map((l) => l.name);
    promotion = pr.head?.ref === 'staging' && pr.base?.ref === 'main' && pr.head?.repo?.full_name === pr.base?.repo?.full_name;
    base = 'HEAD^1';
    const out = git('diff', '--name-status', '--no-renames', base, 'HEAD');
    if (out === null) errors.push('cannot diff the pull request against its base (HEAD^1); check out with fetch-depth: 2');
    else changed = out;
  } else if (!process.env.GITHUB_ACTIONS) {
    const branch = git('rev-parse', '--abbrev-ref', 'HEAD');
    // The branch's base is whichever trunk it left last: staging for a feature, main for a hotfix.
    const bases = TRUNKS.map((t) => git('merge-base', 'origin/' + t, 'HEAD')).filter(Boolean);
    const ahead = (b) => Number(git('rev-list', '--count', b + '..HEAD')) || 0;
    base = bases.sort((a, b) => ahead(a) - ahead(b))[0] || null;
    if (branch && !TRUNKS.includes(branch) && branch !== 'HEAD' && base) {
      const untracked = (git('ls-files', '--others', '--exclude-standard') || '').split('\n').filter(Boolean).map((f) => 'A\t' + f);
      changed = [git('diff', '--name-status', '--no-renames', base) || '', ...untracked].join('\n');
    }
  }
  if (changed !== null) {
    const rows = changed.split('\n').filter(Boolean).map((l) => l.split('\t'));
    const isFragment = (f) => f.startsWith('changes/') && f !== 'changes/README.md';
    const added = rows.some(([s, f]) => s !== 'D' && isFragment(f));
    const migrated = /^## Unreleased\b/im.test(git('show', base + ':CHANGELOG.md') || '');
    const folded = migrated || rows.some(([s, f]) => s === 'D' && isFragment(f));
    const editsLog = rows.some(([, f]) => f === 'CHANGELOG.md');
    const skip = labels.includes(SKIP_LABEL) || promotion;
    if (!added && !folded && !skip && rows.length) errors.push('no changelog fragment: add one with node tools/changelog.mjs --new added|changed|fixed "<line>", or label the PR ' + SKIP_LABEL);
    if (editsLog && !folded && !skip) errors.push('CHANGELOG.md is edited directly; add a changes/<slug>.md fragment instead (only a fold, node tools/changelog.mjs, writes CHANGELOG.md)');
  }
  if (errors.length) die(errors);
  console.log('changelog: ' + fragments.length + ' fragment' + (fragments.length === 1 ? '' : 's') + ' OK');
  process.exit(0);
}

// Fold.
if (errors.length) die(errors);
if (!fragments.length) {
  console.log('no fragments to fold');
  process.exit(0);
}
const date = arg('--date') || new Date().toISOString().slice(0, 10);
if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) die('--date takes YYYY-MM-DD');
const addedAt = (f) => Number(git('log', '--format=%ct', '--diff-filter=A', '--', 'changes/' + f.file)?.split('\n').pop() || 0) || Infinity;
for (const f of fragments) f.at = addedAt(f);
fragments.sort((a, b) => b.at - a.at || a.file.localeCompare(b.file));

const lines = log.replace(/\n+$/, '').split('\n');
const sectionStart = (i) => /^## /.test(lines[i]);
let start = lines.findIndex((l) => l === '## ' + date);
if (start < 0) {
  const first = lines.findIndex((l, i) => sectionStart(i));
  start = first < 0 ? lines.length : first;
  lines.splice(start, 0, '## ' + date, '');
}
let end = lines.findIndex((l, i) => i > start && sectionStart(i));
if (end < 0) end = lines.length;
const section = lines.slice(start + 1, end);
const existing = Object.fromEntries(TYPES.map((t) => [t, []]));
let current = null;
for (const l of section) {
  const h = /^### (.+)$/.exec(l);
  if (h) current = TYPES.find((t) => HEADINGS[t] === h[1].trim()) || null;
  else if (current && l.trim()) existing[current].push(l);
}
const body = [''];
for (const t of TYPES) {
  const entries = [...fragments.filter((f) => f.type === t).map((f) => '- ' + f.line), ...existing[t]];
  if (entries.length) body.push('### ' + HEADINGS[t], '', ...entries, '');
}
lines.splice(start + 1, end - start - 1, ...body);
fs.writeFileSync(LOG, lines.join('\n').replace(/\n{3,}/g, '\n\n').replace(/\n+$/, '') + '\n');
for (const f of fragments) fs.unlinkSync(path.join(DIR, f.file));
console.log('folded ' + fragments.length + ' fragment' + (fragments.length === 1 ? '' : 's') + ' into CHANGELOG.md under ## ' + date);
