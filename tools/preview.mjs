// Static preview for GitHub Pages (https://mishtuk.github.io/GLucak-Website-/), for the owner to look at.
// Builds the site, runs the real server, saves each page as served (shows / Now line / shop filled in at that moment),
// rewrites root paths to the Pages base, turns the edit screen into a read-only look-around copy (snapshot JSON, no saving), and writes it all to .preview/.
// Publish: node tools/publish-preview.mjs (or --publish here) pushes .preview/ to the gh-pages branch. CI builds in a read-only job and publishes in another, so no dependency code ever runs next to a write token.
// ponytail: a snapshot. Past shows drop off only when it's re-run; sign-up doesn't work on Pages, and the edit screen is a look-around copy of the data as shipped.
import { execSync, spawn } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { KINDS as HISTORY_KINDS } from '../src/lib/history.js';

const ROOT = join(import.meta.dirname, '..');
const OUT = join(ROOT, '.preview');
const BASE = '/GLucak-Website-/';
const PORT = 8899;
// Every built page (a hand list missed /videos/, so its Shop link stayed an empty marker). /edit/ is saved separately below.
const PAGES = () => ['/', ...readdirSync(join(ROOT, 'dist'), { withFileTypes: true }).filter((d) => d.isDirectory() && d.name !== 'edit' && statSync(join(ROOT, 'dist', d.name, 'index.html'), { throwIfNoEntry: false })).map((d) => `/${d.name}/`)];
const sh = (c, env = process.env) => execSync(c, { cwd: ROOT, stdio: 'inherit', env });

sh('npm run build');
rmSync(OUT, { recursive: true, force: true });
cpSync(join(ROOT, 'dist'), OUT, { recursive: true });

// A fresh DATA_DIR: the edit screen shows the shipped data (as the daily CI run does), never this machine's .data. DEV_EDITOR signs in on localhost; EDIT_READONLY refuses every write.
const DATA_DIR = mkdtempSync(join(tmpdir(), 'gl-preview-'));
const server = spawn(process.execPath, ['server.js'], { cwd: ROOT, env: { ...process.env, PORT: String(PORT), SHOP_ENABLED: '1', DATA_DIR, DEV_EDITOR: '1', EDIT_READONLY: '1' }, stdio: 'ignore' });
try {
  for (let i = 0; i < 50; i++) { try { await fetch(`http://localhost:${PORT}/`); break; } catch { await new Promise((r) => setTimeout(r, 100)); } }
  for (const p of PAGES()) {
    const r = await fetch(`http://localhost:${PORT}${p}`);
    if (!r.ok) { console.log('skip', p, r.status); continue; }
    mkdirSync(join(OUT, p), { recursive: true });
    writeFileSync(join(OUT, p, 'index.html'), await r.text());
  }
  // The edit screen as served, plus what it reads: every tab's data and every tab's History list, as static files (edit.js reads these in preview mode).
  const save = async (path, file) => {
    const r = await fetch(`http://localhost:${PORT}${path}`);
    if (!r.ok) throw new Error(`${path} answered ${r.status}`);
    mkdirSync(dirname(join(OUT, file)), { recursive: true });
    writeFileSync(join(OUT, file), await r.text());
  };
  await save('/edit/', 'edit/index.html');
  for (const k of ['shows', 'site', 'products', 'releases', 'videos']) await save(`/edit/api/${k}`, `edit/api/${k}.json`);
  for (const k of HISTORY_KINDS) await save(`/edit/api/history/${k}`, `edit/api/history/${k}.json`);
} finally { server.kill(); rmSync(DATA_DIR, { recursive: true, force: true }); }

// Root-absolute paths -> the Pages base. Only our own paths ("/x", not "//host").
const fix = (s) => s.replace(/((?:href|src|action|srcset|content|data-[\w-]+)=["'])\/(?!\/)/g, `$1${BASE}`) // data-* too: data-cover feeds the release dialog
  .replace(/(,\s*)\/(?!\/)(?=[\w-]+\/)/g, `$1${BASE}`)
  .replace(/url\((["']?)\/(?!\/)/g, `url($1${BASE}`);
const walk = (d) => readdirSync(d).flatMap((n) => { const f = join(d, n); return statSync(f).isDirectory() ? walk(f) : [f]; });
for (const f of walk(OUT)) if (/\.(html|css|js|webmanifest)$/.test(f)) {
  let s = readFileSync(f, 'utf8');
  // The preview is the owner's: the Colors button always shows there (the real site still needs ?palettes).
  if (f.endsWith('app.js')) s = s.replace("new URLSearchParams(location.search).has('palettes')", 'true');
  if (/[\\/]edit\.js$/.test(f)) { /* edit.js puts its own paths under the base (the marker below), so they are left as they are */ } else if (f.endsWith('.js')) s = s.replace(/(['"`]|,\s*)\/(media|edit|shows|shop|api)\//g, `$1${BASE}$2/`); // and the 2nd+ entries of a srcset list (the 1280 stills broke on the preview)
  else s = fix(s);
  if (f.endsWith('.html')) s = s.replace('<head>', `<head><meta name="robots" content="noindex">`);
  writeFileSync(f, s);
}
// The look-around marker: edit.js switches to the snapshot files and blocks every write only when it finds this. Written after the path rewrite (its data-base is already the base).
const editPage = join(OUT, 'edit', 'index.html');
writeFileSync(editPage, readFileSync(editPage, 'utf8').replace('<head>', `<head><meta name="gl-preview" content="readonly" data-base="${BASE}">`));
writeFileSync(join(OUT, '.nojekyll'), '');
console.log('preview written to .preview/');

if (process.argv.includes('--publish')) execSync(`"${process.execPath}" tools/publish-preview.mjs`, { cwd: ROOT, stdio: 'inherit' }); // local only: CI runs the publish step in its own job
