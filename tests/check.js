// Static checks: syntax of every JS file, import paths + named imports, HTML asset references, loop/listener hygiene.
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { resolve, dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
let failed = 0;
const ok = (m) => console.log(`  ok   ${m}`);
const bad = (m) => { failed++; console.log(`  FAIL ${m}`); };

const files = readdirSync(join(root, 'src')).filter((f) => f.endsWith('.js')).map((f) => join(root, 'src', f));
const required = ['main', 'game', 'levels', 'input', 'renderer', 'arrow', 'wind', 'targets'];
for (const r of required) (existsSync(join(root, 'src', `${r}.js`)) ? ok : bad)(`src/${r}.js exists`);

for (const f of files) {
  try { execFileSync(process.execPath, ['--check', f], { stdio: 'pipe' }); ok(`syntax ${f.slice(root.length + 1)}`); }
  catch (e) { bad(`syntax ${f}: ${e.stderr}`); }
}

const exportsCache = new Map();
async function exportsOf(file) {
  if (file.endsWith('main.js')) return null; // touches the DOM at import time
  if (!exportsCache.has(file)) exportsCache.set(file, Object.keys(await import(pathToFileURL(file).href)));
  return exportsCache.get(file);
}
for (const f of files) {
  const src = readFileSync(f, 'utf8');
  for (const m of src.matchAll(/import\s*\{([^}]+)\}\s*from\s*'([^']+)'/g)) {
    const target = resolve(dirname(f), m[2]);
    if (!existsSync(target)) { bad(`${f.slice(root.length + 1)} imports missing ${m[2]}`); continue; }
    const names = m[1].split(',').map((s) => s.trim().split(/\s+as\s+/)[0]).filter(Boolean);
    const ex = await exportsOf(target);
    const missing = ex ? names.filter((n) => !ex.includes(n)) : [];
    (missing.length ? bad : ok)(`${f.slice(root.length + 1)} -> ${m[2]} [${names.join(', ')}]${missing.length ? ' missing: ' + missing : ''}`);
  }
}

const html = readFileSync(join(root, 'index.html'), 'utf8');
for (const m of html.matchAll(/(?:src|href)="([^"#]+)"/g)) (existsSync(join(root, m[1])) ? ok : bad)(`index.html references ${m[1]}`);
for (const id of ['game', 'hudLevel', 'hudScore', 'hudArrows', 'hudWind', 'pauseBtn', 'menu', 'pause', 'levelComplete', 'gameOver', 'victory', 'startBtn', 'resumeBtn', 'lcStats', 'lcCountdown', 'goReason', 'vicScore'])
  (html.includes(`id="${id}"`) ? ok : bad)(`index.html has #${id}`);
for (const a of [...html.matchAll(/data-action="(\w+)"/g)].map((m) => m[1])) {
  const mainSrc = readFileSync(join(root, 'src/main.js'), 'utf8');
  if (!new RegExp(`\\b${a}:`).test(mainSrc)) bad(`data-action "${a}" has no handler`);
}
ok('all data-action values have handlers');

const all = files.map((f) => readFileSync(f, 'utf8')).join('\n');
const rafCalls = [...all.matchAll(/requestAnimationFrame\(/g)].length;
(rafCalls === 1 ? ok : bad)(`exactly one requestAnimationFrame call site (found ${rafCalls})`);
const mainSrc = readFileSync(join(root, 'src/main.js'), 'utf8');
const levels = (await import(pathToFileURL(join(root, 'src/levels.js')).href));
(levels.LEVEL_COUNT === 6 && levels.LEVELS.length === 6 ? ok : bad)(`levels.js defines exactly 6 levels`);
console.log(failed ? `\n${failed} check(s) FAILED` : '\nAll static checks passed');
process.exit(failed ? 1 : 0);
