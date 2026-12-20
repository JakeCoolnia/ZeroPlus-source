// Code coverage: `npm run coverage` (about 20 minutes).
// Runs the unit tests, the end-to-end tests and the fake eero tests with coverage switched on,
// then writes one report of which lines of src/ and electron/ ran at least once in any test:
//   coverage/index.html   (open in a browser; red lines never ran)
//   coverage/summary.txt  (the table)
// The page code is built with Istanbul counters for this (vite.config.mts), then rebuilt normally
// at the end so the packaged app never has them. The background process is measured by V8
// (NODE_V8_COVERAGE) and turned into the same format by c8. electron/preload.cjs runs inside each
// window's sandbox, where coverage can't reach it, so it's left out.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import libCoverage from 'istanbul-lib-coverage';
import libReport from 'istanbul-lib-report';
import reports from 'istanbul-reports';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const tmp = mkdtempSync(path.join(os.tmpdir(), 'zeroplus-coverage-'));
const v8Dir = path.join(tmp, 'v8');
const pagesDir = path.join(tmp, 'pages');
mkdirSync(v8Dir); mkdirSync(pagesDir);
const env = { ...process.env, NODE_V8_COVERAGE: v8Dir, ZEROPLUS_COVERAGE_DIR: pagesDir };
const sh = (cmd, args, e = process.env) => spawnSync(cmd, args, { cwd: root, env: e, stdio: 'inherit', shell: process.platform === 'win32' }).status ?? 1;

const steps = [];
let summary = '';
try {
  if (sh('npx', ['vite', 'build'], { ...process.env, ZEROPLUS_COVERAGE_BUILD: '1' })) throw new Error('The coverage build failed.');
  steps.push(['unit tests', sh('node', ['--test', 'test/*.test.cjs'], env)]);
  steps.push(['end-to-end tests', sh('node', ['test/e2e/run.mjs'], env)]);
  steps.push(['fake eero tests', sh('node', ['--no-warnings', 'test/e2e/run-mock.mjs'], env)]);

  // The background process: V8 coverage → Istanbul format.
  sh('npx', ['c8', 'report', '--temp-directory', v8Dir, '--reports-dir', path.join(tmp, 'c8'), '--reporter', 'json',
    '--src', '.', '--include', 'electron/**', '--exclude', 'electron/preload.cjs', '--all', '--extension', '.cjs']);
  const map = libCoverage.createCoverageMap({});
  const electronJson = path.join(tmp, 'c8', 'coverage-final.json');
  if (existsSync(electronJson)) map.merge(JSON.parse(readFileSync(electronJson, 'utf8')));
  // The pages: one counter file per page load.
  const pageFiles = readdirSync(pagesDir).filter((f) => f.endsWith('.json'));
  for (const f of pageFiles) map.merge(JSON.parse(readFileSync(path.join(pagesDir, f), 'utf8')));
  map.filter((file) => !/node_modules|[\\/]test[\\/]/.test(file));

  rmSync(path.join(root, 'coverage'), { recursive: true, force: true });
  const context = libReport.createContext({ dir: path.join(root, 'coverage'), coverageMap: map, defaultSummarizer: 'nested' });
  reports.create('html').execute(context);
  reports.create('text', { file: 'summary.txt', skipFull: false }).execute(context);
  const s = map.getCoverageSummary();
  summary = `lines ${s.lines.pct}% · branches ${s.branches.pct}% · functions ${s.functions.pct}% (${pageFiles.length} page loads)`;
} finally {
  // Rebuild normally so the counters never get packaged.
  sh('npx', ['vite', 'build']);
  rmSync(tmp, { recursive: true, force: true });
}
for (const [name, status] of steps) console.log(`${status ? 'FAILED' : 'passed'}  ${name}`);
console.log(`\nCoverage: ${summary || '?'}\nReport: coverage/index.html (table: coverage/summary.txt)`);
process.exit(steps.some(([, st]) => st) ? 1 : 0);
