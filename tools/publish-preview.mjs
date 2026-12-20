// Pushes .preview/ (built by tools/preview.mjs) to the gh-pages branch. Node built-ins only: in CI this runs in the job that holds
// contents: write, which never installs or loads a dependency (test/ci-split.test.js).
import { execSync } from 'node:child_process';
import { cpSync, existsSync, readdirSync, rmSync } from 'node:fs';
import { basename, join } from 'node:path';

const ROOT = join(import.meta.dirname, '..');
const OUT = join(ROOT, '.preview');
const BASE = '/GLucak-Website-/';
if (!existsSync(join(OUT, 'index.html'))) throw new Error('.preview/ is missing: build it first (node tools/preview.mjs)');
const TOKEN = process.env.GITHUB_TOKEN;
const sh = (c, env = process.env) => execSync(c, { cwd: ROOT, stdio: 'inherit', env });

// A normal (fast-forward) push: the new snapshot is committed on top of the existing gh-pages history, never forced.
const msg = `Preview ${new Date().toISOString().slice(0, 16)}`;
// In CI (GITHUB_TOKEN set, contents: write) only the git commands get the token, as an auth header in their own environment: never in the
// URL, the command line or an error message (the checkout keeps no credentials, so this header is the only one). Locally git uses the stored credentials as before.
const REPO = 'https://github.com/Mishtuk/GLucak-Website-.git';
const gitEnv = TOKEN ? { ...process.env, GIT_CONFIG_COUNT: '1', GIT_CONFIG_KEY_0: 'http.https://github.com/.extraheader',
  GIT_CONFIG_VALUE_0: `AUTHORIZATION: basic ${Buffer.from(`x-access-token:${TOKEN}`).toString('base64')}` } : process.env;
const WT = join(ROOT, '.preview-git');
rmSync(WT, { recursive: true, force: true });
const exists = execSync(`git ls-remote --heads ${REPO} gh-pages`, { cwd: ROOT, env: gitEnv }).toString().trim() !== '';
if (exists) sh(`git clone -q --depth 1 --branch gh-pages ${REPO} .preview-git`, gitEnv);
else sh('git init -q -b gh-pages .preview-git');
for (const n of readdirSync(WT)) if (n !== '.git') rmSync(join(WT, n), { recursive: true, force: true });
// Never copy a .git from the artifact: the build job's output is untrusted, and a planted .git/config (filter, fsmonitor) would run commands with the token.
cpSync(OUT, WT, { recursive: true, filter: (src) => basename(src) !== '.git' });
sh(`git -C .preview-git add -A && git -C .preview-git -c user.name="Alex Mishtuk" -c user.email=113945444+Mishtuk@users.noreply.github.com commit -q --allow-empty -m "${msg}" && git -C .preview-git push -q ${REPO} gh-pages`, gitEnv);
console.log(`published: https://mishtuk.github.io${BASE}`);
