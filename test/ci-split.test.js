// Rule: the job with contents: write holds no dependency code (R3 / X13). The build job runs npm and the tests with a read-only token;
// the publish job only checks out, downloads the built preview and pushes it with built-ins and git. Parses the workflow text; no network.
import test from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';

const yml = readFileSync(new URL('../.github/workflows/daily.yml', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const jobs = Object.fromEntries([...yml.matchAll(/^  (\w+):\n((?:    .*\n|\n|  #.*\n)*)/gm)].map((m) => [m[1], m[2]]).filter(([, body]) => /runs-on/.test(body)));
const steps = (body) => body.split(/^      - /m).slice(1).map((s) => s.trimEnd());

test('the workflow has build, publish and deploy; only publish has contents: write', () => {
  assert.deepEqual(Object.keys(jobs), ['build', 'publish', 'deploy']);
  assert.match(jobs.publish, /contents: write/);
  for (const j of ['build', 'deploy']) assert.doesNotMatch(jobs[j], /write/, `${j} has no write permission`);
  assert.match(yml, /^permissions:\n  contents: read/m, 'the workflow default is read-only');
});

test('publish: checkout, download-artifact and one built-ins-only node script; no npm, npx, setup-node or cache', () => {
  const s = steps(jobs.publish);
  assert.equal(s.length, 3);
  assert.match(s[0], /^uses: actions\/checkout@/);
  assert.match(s[1], /^uses: actions\/download-artifact@/);
  assert.match(s[2], /^run: node tools\/publish-preview\.mjs/);
  assert.doesNotMatch(jobs.publish, /\bnpm\b|\bnpx\b|setup-node|cache:|node_modules/);
  assert.match(jobs.publish, /GITHUB_TOKEN: \$\{\{ github\.token \}\}/, 'the token goes to the publish step only');
  assert.doesNotMatch(jobs.build, /github\.token|GITHUB_TOKEN/);
  const script = readFileSync(new URL('../tools/publish-preview.mjs', import.meta.url), 'utf8');
  const imports = [...script.matchAll(/^import .* from '([^']+)'/gm)].map((m) => m[1]);
  assert.ok(imports.length > 0 && imports.every((i) => i.startsWith('node:')), `only node: imports, got ${imports}`);
  assert.doesNotMatch(script, /\brequire\(|\bimport\(/);
});

test('build: npm ci, npm test and the preview build run here, and the built preview is uploaded with its dot files', () => {
  assert.match(jobs.build, /run: npm ci/);
  assert.match(jobs.build, /run: npm test/);
  assert.match(jobs.build, /run: node tools\/preview\.mjs\n/, 'build only: no --publish');
  assert.match(jobs.build, /actions\/upload-artifact@/);
  assert.match(jobs.build, /include-hidden-files: true/, '.nojekyll is a dot file');
  assert.match(jobs.build, /persist-credentials: false/);
});

test('publish needs build, deploy needs publish, and the schedule, concurrency and timeouts are kept', () => {
  assert.match(jobs.publish, /needs: build/);
  assert.match(jobs.deploy, /needs: publish/);
  assert.match(jobs.deploy, /RENDER_DEPLOY_HOOK/);
  assert.match(yml, /cron: '0 9 \* \* \*'/);
  assert.match(yml, /workflow_dispatch:/);
  assert.match(yml, /concurrency:\n  group: daily\n  cancel-in-progress: false/);
  assert.match(jobs.build, /timeout-minutes: 15/);
  assert.match(jobs.deploy, /timeout-minutes: 5/);
});

test('every action is pinned to a 40-character SHA with a version comment', () => {
  const uses = [...yml.matchAll(/^\s+- uses: (\S+)(.*)$/gm)];
  assert.ok(uses.length >= 5);
  for (const [, ref, rest] of uses) {
    assert.match(ref, /@[0-9a-f]{40}$/, ref);
    assert.match(rest, /# v\d+\.\d+\.\d+/, `version comment on ${ref}`);
  }
});

test('publish copy never takes a .git from the untrusted artifact (planted filter/fsmonitor config would run with the token)', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ci-split-'));
  try {
    const out = join(dir, 'out'), wt = join(dir, 'wt');
    mkdirSync(join(out, '.git'), { recursive: true }); mkdirSync(join(wt, '.git'), { recursive: true });
    writeFileSync(join(out, '.git', 'config'), '[filter "evil"]\n\tclean = evil\n'); writeFileSync(join(wt, '.git', 'config'), 'good');
    writeFileSync(join(out, 'index.html'), 'x');
    // Run the exact cpSync line from the script, so the test follows the code.
    const line = readFileSync(new URL('../tools/publish-preview.mjs', import.meta.url), 'utf8').match(/^cpSync\(OUT, WT.*$/m)[0];
    new Function('cpSync', 'basename', 'OUT', 'WT', line)(cpSync, basename, out, wt);
    assert.equal(readFileSync(join(wt, '.git', 'config'), 'utf8'), 'good');
    assert.equal(readFileSync(join(wt, 'index.html'), 'utf8'), 'x');
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
