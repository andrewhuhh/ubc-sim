// Architecture check for the browser game in src/.
// node tools/arch-check.mjs          verify imports, cycles, registries, multiplayer messages and key bindings in the live tree
// node tools/arch-check.mjs --write  also write the module map to docs/MODULES.md (gitignored, so it never conflicts; CI uploads it
//                                    as the module-map artifact)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SRC = path.join(ROOT, 'src');
const DOC = path.join(ROOT, 'docs', 'MODULES.md');

const errors = [];
const fail = (msg) => errors.push(msg);
const rel = (p) => path.relative(ROOT, p).split(path.sep).join('/');
const mod = (p) => path.relative(SRC, p).split(path.sep).join('/');
const bucket = (map, key, make) => map.get(key) ?? map.set(key, make()).get(key);

const files = [];
(function walk(dir) {
  for (const name of fs.readdirSync(dir).sort()) {
    const p = path.join(dir, name);
    if (fs.statSync(p).isDirectory()) walk(p);
    else if (name.endsWith('.js')) files.push(p);
  }
})(SRC);

const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const importMap = JSON.parse(/<script type="importmap">([\s\S]*?)<\/script>/.exec(html)?.[1] || '{"imports":{}}').imports;
const entries = [...html.matchAll(/<script type="module" src="([^"]+)"/g)].map((m) => path.join(ROOT, m[1]));

const strip = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

function declared(src, i) {
  const names = [];
  let depth = 0, quote = null, start = true;
  for (; i < src.length; i++) {
    const c = src[i];
    if (quote) {
      if (c === '\\') i++;
      else if (c === quote) quote = null;
      continue;
    }
    if (start && depth === 0) {
      const id = /^\s*([A-Za-z_$][\w$]*)/.exec(src.slice(i, i + 80));
      if (id) names.push(id[1]);
      start = false;
    }
    if (c === '"' || c === "'" || c === '`') quote = c;
    else if ('([{'.includes(c)) depth++;
    else if (')]}'.includes(c)) depth--;
    else if (depth === 0 && c === ',') start = true;
    else if (depth === 0 && (c === ';' || (c === '\n' && !/^\s*[,.?:+\-*/|&=]/.test(src.slice(i + 1, i + 40)) && !/[,=(\[{+\-*/|&?:]\s*$/.test(src.slice(Math.max(0, i - 40), i))))) break;
  }
  return names;
}

function parse(file) {
  const text = fs.readFileSync(file, 'utf8');
  const src = strip(text);
  const exports = new Set();
  let star = false;
  for (const m of src.matchAll(/^export\s+(?:async\s+)?(?:function\*?|class)\s+([A-Za-z_$][\w$]*)/gm)) exports.add(m[1]);
  for (const m of src.matchAll(/^export\s+(?:const|let|var)\s+(?=[A-Za-z_$])/gm)) for (const n of declared(src, m.index + m[0].length)) exports.add(n);
  for (const m of src.matchAll(/^export\s+(?:const|let|var)\s+\{([^}]*)\}/gm)) {
    for (const n of m[1].split(',')) { const k = n.split(':').pop().split('=')[0].trim(); if (k) exports.add(k); }
  }
  for (const m of src.matchAll(/^export\s*\{([^}]*)\}/gm)) {
    for (const n of m[1].split(',')) { const k = n.trim().split(/\s+as\s+/).pop().trim(); if (k) exports.add(k); }
  }
  if (/^export\s+default\b/m.test(src)) exports.add('default');
  if (/^export\s+\*\s+from/m.test(src)) star = true;
  const imports = [];
  for (const m of src.matchAll(/^(import|export)\s+([^'";]*?)\s*from\s*['"]([^'"]+)['"]/gm)) {
    const clause = m[2];
    const names = [];
    const braces = /\{([^}]*)\}/.exec(clause);
    if (braces) for (const n of braces[1].split(',')) { const k = n.trim().split(/\s+as\s+/)[0].trim(); if (k) names.push(k); }
    const head = clause.replace(/\{[^}]*\}/, '').split(',')[0].trim();
    if (m[1] === 'import' && /^[A-Za-z_$]/.test(head)) names.push('default');
    imports.push({ spec: m[3], names, dynamic: false });
  }
  for (const m of src.matchAll(/^import\s*['"]([^'"]+)['"]/gm)) imports.push({ spec: m[1], names: [], dynamic: false });
  for (const m of src.matchAll(/\bimport\(\s*['"]([^'"]+)['"]\s*\)/g)) imports.push({ spec: m[1], names: [], dynamic: true });
  return { file, text, src, exports, star, imports };
}

const mods = new Map(files.map((f) => [f, parse(f)]));
const deps = new Map();
const users = new Map(files.map((f) => [f, new Set()]));
for (const m of mods.values()) {
  const out = new Set();
  for (const imp of m.imports) {
    if (!imp.spec.startsWith('.')) {
      if (!(imp.spec in importMap)) fail(`${rel(m.file)}: bare import '${imp.spec}' is not in the index.html import map`);
      continue;
    }
    const target = path.resolve(path.dirname(m.file), imp.spec);
    const dep = mods.get(target);
    if (!dep) { fail(`${rel(m.file)}: '${imp.spec}' does not resolve to a module in src/`); continue; }
    if (!dep.star) for (const n of imp.names) if (!dep.exports.has(n)) fail(`${rel(m.file)}: '${n}' is not exported by ${rel(target)}`);
    if (!imp.dynamic) out.add(target);
    users.get(target).add(m.file);
  }
  deps.set(m.file, [...out]);
}
for (const e of entries) if (!mods.has(e)) fail(`index.html: entry ${rel(e)} does not exist`);

const reachable = new Set();
const visit = (f) => { if (reachable.has(f)) return; reachable.add(f); for (const d of deps.get(f) || []) visit(d); };
for (const e of entries) visit(e);
for (const m of mods.values()) for (const imp of m.imports) if (imp.dynamic && imp.spec.startsWith('.')) visit(path.resolve(path.dirname(m.file), imp.spec));
const orphans = files.filter((f) => !reachable.has(f)).map(mod);

const cycles = [];
{
  const index = new Map(), low = new Map(), stack = [], on = new Set();
  let i = 0;
  const strong = (v) => {
    index.set(v, i); low.set(v, i); i++; stack.push(v); on.add(v);
    for (const w of deps.get(v)) {
      if (!index.has(w)) { strong(w); low.set(v, Math.min(low.get(v), low.get(w))); }
      else if (on.has(w)) low.set(v, Math.min(low.get(v), index.get(w)));
    }
    if (low.get(v) === index.get(v)) {
      const comp = [];
      let w;
      do { w = stack.pop(); on.delete(w); comp.push(mod(w)); } while (w !== v);
      if (comp.length > 1) cycles.push(comp.sort());
    }
  };
  for (const f of files) if (!index.has(f)) strong(f);
}

for (const c of cycles) fail(`import cycle: ${c.join(', ')}; move the shared constant or helper into a module that none of them import`);

const storage = new Map();
const net = new Map();
for (const m of mods.values()) {
  for (const k of m.src.matchAll(/['"](ubcsim\.[\w.-]+)['"]/g)) bucket(storage, k[1], () => new Set()).add(mod(m.file));
  for (const k of m.src.matchAll(/\b(?:store|saves)\.(?:get|set|onReplace)\(\s*['"]([\w.-]+)['"]/g)) bucket(storage, 'ubcsim.' + k[1], () => new Set()).add(mod(m.file));
  for (const k of m.src.matchAll(/\.(send|on)\(\s*['"]([\w-]+)['"]/g)) bucket(net, k[2], () => ({ send: new Set(), on: new Set() }))[k[1]].add(mod(m.file));
}
for (const name of ['region.js', 'fight.js', 'hulls.js', 'crafts.js', 'cars.js', 'sharedroom.js', 'hubzone.js']) {
  const file = path.join(SRC, '..', 'server', name);
  if (!fs.existsSync(file)) continue;
  const src = fs.readFileSync(file, 'utf8');
  for (const k of src.matchAll(/\['e', '([\w-]+)'/g)) bucket(net, k[1], () => ({ send: new Set(), on: new Set() })).send.add('server/' + name);
  for (const route of src.matchAll(/kind === 'e' && \(([^{]*)\) \{\s*if \(!to\) this\.shared\.message/g)) for (const k of route[1].matchAll(/msg\[1\] === '([\w-]+)'/g)) bucket(net, k[1], () => ({ send: new Set(), on: new Set() })).on.add('server/sharedroom.js');
  for (const route of src.matchAll(/kind === 'e' && \(([^{]*)\) \{\s*if \(!to[^)]*\) this\.hubs\.message/g)) for (const k of route[1].matchAll(/msg\[1\] === '([\w-]+)'/g)) bucket(net, k[1], () => ({ send: new Set(), on: new Set() })).on.add('server/hubzone.js');
  for (const k of src.matchAll(/\btype === '([\w-]+)'/g)) bucket(net, k[1], () => ({ send: new Set(), on: new Set() })).on.add('server/' + name);
}
const system = /const SYSTEM = new Set\((\[[^\]]*\])\)/.exec(mods.get(path.join(SRC, 'net', 'net.js'))?.src || '');
if (!system) fail('net/net.js: could not find the SYSTEM message set');
const NET_BUILTINS = new Set(system ? JSON.parse(system[1].replace(/'/g, '"')) : []);
for (const [type, e] of net) {
  if (NET_BUILTINS.has(type)) continue;
  if (!e.send.size) fail(`net message '${type}' is handled in ${[...e.on].join(', ')} but never sent`);
  if (!e.on.size) fail(`net message '${type}' is sent from ${[...e.send].join(', ')} but nothing handles it`);
}

globalThis.localStorage ??= { getItem: () => null, setItem() {}, removeItem() {} };
const { ALL_ACTIONS: ACTIONS, LAYERS, clash } = await import(pathToFileURL(path.join(SRC, 'core', 'bindings.js')));
const handlers = new Map();
for (const m of mods.values()) {
  for (const k of m.src.matchAll(/\bK\.(?:is|held)\(\s*[\w.]+\s*,\s*['"](\w+)['"]\s*(\+)?/g)) {
    const ids = k[2] ? ACTIONS.map((a) => a.id).filter((id) => id.startsWith(k[1]) && id !== k[1]) : [k[1]];
    if (!ids.length) ids.push(k[1] + '…');
    for (const id of ids) bucket(handlers, id, () => new Set()).add(mod(m.file));
  }
}
for (const id of handlers.keys()) if (!ACTIONS.some((a) => a.id === id)) fail(`'${id}' is checked with K.is/K.held in ${[...handlers.get(id)].join(', ')} but is not an action in core/bindings.js`);
const byKey = new Map();
for (const a of ACTIONS) for (const k of a.keys) bucket(byKey, k, () => []).push(a);
for (const a of ACTIONS) if (!LAYERS.some((l) => l.id === a.layer)) fail(`action '${a.id}' has no layer in core/bindings.js LAYERS`);
for (const [k, list] of byKey) {
  for (const a of list) for (const b of list) {
    if (a.id >= b.id || (!clash(a.id, b.id) && !clash(b.id, a.id))) continue;
    if (!(a.shares || []).includes(b.id) || !(b.shares || []).includes(a.id)) fail(`key ${k} is the default for both '${a.id}' and '${b.id}' in overlapping layers; move one to a layer that never runs with the other, or list each in the other's shares if that is deliberate`);
  }
}

const folderOf = (f) => path.dirname(mod(f));
const linesOf = (m) => m.text.split('\n').length;
const short = (list, max) => (list.length > max ? `${list.slice(0, max).join(', ')}, … (${list.length})` : list.join(', '));
const doc = [];
const out = (s = '') => doc.push(s);
out('# Module map');
out();
out('Generated by `node tools/arch-check.mjs --write` and not committed: rerun the command for a current copy. `docs/ARCHITECTURE.md` explains what each folder owns and how the systems fit together.');
out();
const folders = [...new Set(files.map(folderOf))].sort((a, b) => (a === '.' ? -1 : b === '.' ? 1 : a.localeCompare(b)));
for (const folder of folders) {
  const inFolder = files.filter((f) => folderOf(f) === folder);
  const loc = inFolder.reduce((n, f) => n + linesOf(mods.get(f)), 0);
  out(`## src/${folder === '.' ? '' : folder + '/'} (${inFolder.length} modules, ${loc} lines)`);
  out();
  out('| Module | Lines | Exports | Used by | Imports |');
  out('| --- | ---: | --- | --- | --- |');
  for (const f of inFolder) {
    const m = mods.get(f);
    const by = [...users.get(f)].map(mod).sort();
    const dp = deps.get(f).map(mod).sort();
    out(`| ${path.basename(f)} | ${linesOf(m)} | ${short([...m.exports], 8) || '—'} | ${by.length > 6 ? by.length + ' modules' : by.join(', ') || '—'} | ${short(dp, 10) || '—'} |`);
  }
  out();
}
const area = (f) => { const parts = mod(f).split('/'); return parts.length === 1 ? 'main.js' : parts[0] === 'activities' && parts.length > 2 ? 'activities/' + parts[1] : parts[0]; };
const areaDeps = new Map();
for (const [f, list] of deps) for (const d of list) if (area(f) !== area(d)) bucket(areaDeps, area(f), () => new Set()).add(area(d));
out('## Folder dependencies');
out();
out('Which folders each folder imports from, one level down for `activities/`. Read it with the layering in `docs/ARCHITECTURE.md`: an arrow from a lower layer up into a feature folder is a coupling worth questioning before adding another.');
out();
out('| Folder | Imports from |');
out('| --- | --- |');
for (const [a, set] of [...areaDeps].sort()) out(`| ${a} | ${[...set].sort().join(', ')} |`);
out();
out('## Import cycles');
out();
out('None. The check fails on any new cycle: a module whose imports lead back to itself can read another module\'s exports before they are initialised.');
out();
out('## Unreachable modules');
out();
out(orphans.length ? orphans.map((o) => `- ${o}`).join('\n') : 'None: every module is reachable from `src/main.js`.');
out();
out('## Saved state (localStorage)');
out();
out('Every literal key the game reads or writes, with the modules that name it. A key named by more than one module is shared state, so a change to its shape has to land in every module listed. Keys built at runtime are not listed: the resume spot `ubcsim.spot` (written by main.js from `district.spot` in `core/district.js`) and the keys under the `ubcsim.net.` prefix in `net/net.js`.');
out();
out('| Key | Modules |');
out('| --- | --- |');
for (const [k, set] of [...storage].sort()) out(`| \`${k}\` | ${[...set].sort().join(', ')} |`);
out();
out('## Multiplayer messages');
out();
out('Message types sent with `net.send` and handled with `net.on`. Types in `SYSTEM` in `net/net.js` (' + [...NET_BUILTINS].map((t) => '`' + t + '`').join(', ') + ') are raised by the transport itself. The check fails on a type that is sent but never handled, or handled but never sent.');
out();
out('| Type | Sent by | Handled by |');
out('| --- | --- | --- |');
for (const [t, e] of [...net].sort()) out(`| \`${t}\` | ${[...e.send].sort().join(', ') || '—'} | ${[...e.on].sort().join(', ') || '—'} |`);
out();
out('## Key bindings');
out();
out('From `ACTIONS` in `src/core/bindings.js`; players can rebind every action in Settings. "Handled in" lists the modules that react to the action through `K.is` or `K.held`, so an action handled in several modules is one where their contexts must not overlap (ids built at runtime, like the dance club lanes reading forward/back/left/right, are not detected). Each action belongs to a layer (`LAYERS`), and two actions may share a default key when their layers never run together (one is not the other or its ancestor), like the world and a casino table. Within overlapping layers a shared default is only allowed when each lists the others in `shares` (H honks while driving, starts a race at a start line and otherwise closes popups); the check fails on any other overlap.');
out();
out('| Action | Layer | Default keys | Handled in |');
out('| --- | --- | --- | --- |');
for (const a of ACTIONS) out(`| ${a.id} | ${a.layer} | ${a.keys.join(', ') || '—'}${a.shares ? ' (shared with ' + a.shares.join(', ') + ')' : ''} | ${[...(handlers.get(a.id) || [])].sort().join(', ') || '—'} |`);
out();
const text = doc.join('\n');

if (process.argv.includes('--write')) {
  fs.writeFileSync(DOC, text);
  console.log(`wrote ${rel(DOC)}`);
}

if (errors.length) {
  for (const e of errors) console.error(`✗ ${e}`);
  process.exit(1);
}
console.log(`arch-check: ${files.length} modules, ${cycles.length} import cycles, ${storage.size} storage keys, ${net.size} net messages, ${ACTIONS.length} actions: OK`);
