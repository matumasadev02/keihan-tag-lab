import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  detectTargets,
  parseArgs,
  SUITE_ORDER,
  validateWorkflows,
} from '../scripts/verify-local.mjs';

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SCRIPT_PATH = path.join(ROOT_DIR, 'scripts', 'verify-local.mjs');

test('docs-only changes select japanese-terms suite and zero unclassified files', () => {
  const res = detectTargets(['README.md', 'research/foo.md', 'docs/rules.md']);
  assert.deepEqual(res.suites, ['japanese-terms']);
  assert.deepEqual(res.unclassified, []);
});

test('yomiyasu-words changes select japanese-terms suite', () => {
  const res = detectTargets(['.yomiyasu-words/flag.txt']);
  assert.deepEqual(res.suites, ['japanese-terms']);
  assert.deepEqual(res.unclassified, []);
});

test('routing experiment files select routing suite', () => {
  const res = detectTargets([
    'experiments/routing-e3b/compare.mjs',
    'experiments/routing-time-dependent-baseline/compare.mjs',
  ]);
  assert.deepEqual(res.suites, ['routing']);
  assert.deepEqual(res.unclassified, []);
});

test('data and graph validator changes select both graph and routing suites', () => {
  const res = detectTargets(['data/keihan-3way/stations.json', 'scripts/validate-graph.mjs']);
  assert.deepEqual(res.suites, ['graph', 'routing']);
  assert.deepEqual(res.unclassified, []);
});

test('workflow changes select workflows suite', () => {
  const res = detectTargets(['.github/workflows/graph-validation.yml']);
  assert.deepEqual(res.suites, ['workflows']);
  assert.deepEqual(res.unclassified, []);
});

test('multi-domain changes select all corresponding suites in order', () => {
  const res = detectTargets([
    'experiments/event-adjudication-e2/reducer.mjs',
    'experiments/three-team-continuation/solve.mjs',
  ]);
  assert.deepEqual(res.suites, ['event-adjudication', 'three-team']);
  assert.deepEqual(res.unclassified, []);
});

test('unclassified code file falls back safely to all suites', () => {
  const res = detectTargets(['engine/unknown/foo.mjs']);
  assert.deepEqual(res.unclassified, ['engine/unknown/foo.mjs']);
  assert.deepEqual(res.suites, SUITE_ORDER);
});

test('parseArgs supports --dry-run and rejects unknown options', () => {
  const opts = parseArgs(['--suite', 'graph,routing', '--dry-run']);
  assert.deepEqual(opts, { mode: 'suite', suites: ['graph', 'routing'], dryRun: true });
  assert.throws(() => parseArgs(['--unknown-flag']));
});

test('CLI fails with non-zero exit on nonexistent git ref', () => {
  const res = spawnSync(
    process.execPath,
    [SCRIPT_PATH, '--diff', 'nonexistent-ref-for-test-99999'],
    { cwd: ROOT_DIR, encoding: 'utf8' },
  );
  assert.notEqual(res.status, 0);
  assert.match(res.stderr, /エラー:/);
});

test('CLI fails with non-zero exit on unknown suite name', () => {
  const res = spawnSync(
    process.execPath,
    [SCRIPT_PATH, '--suite', 'unknown-suite'],
    { cwd: ROOT_DIR, encoding: 'utf8' },
  );
  assert.notEqual(res.status, 0);
  assert.match(res.stderr, /未知のスイート/);
});

test('validateWorkflows passes with zero errors across repository workflows', () => {
  const errors = validateWorkflows(path.join(ROOT_DIR, '.github', 'workflows'));
  assert.deepEqual(errors, []);
});

test('P1: verify-local --diff forwards base ref to japanese-terms instead of hardcoding main', () => {
  const repoDir = fs.mkdtempSync(path.join(os.tmpdir(), 'verify-local-diff-'));
  const git = (args) => {
    const res = spawnSync('git', args, { cwd: repoDir, encoding: 'utf8' });
    if (res.status !== 0) {
      throw new Error(`git ${args.join(' ')} failed: ${res.stderr || res.stdout}`);
    }
    return res.stdout;
  };
  try {
    git(['init', '-b', 'main']);
    git(['config', 'user.email', 'test@example.com']);
    git(['config', 'user.name', 'Test User']);

    fs.mkdirSync(path.join(repoDir, 'scripts'), { recursive: true });
    fs.mkdirSync(path.join(repoDir, '.yomiyasu-words'), { recursive: true });
    fs.copyFileSync(SCRIPT_PATH, path.join(repoDir, 'scripts', 'verify-local.mjs'));
    fs.copyFileSync(
      path.join(ROOT_DIR, 'scripts', 'check-japanese-terms.mjs'),
      path.join(repoDir, 'scripts', 'check-japanese-terms.mjs'),
    );
    fs.writeFileSync(path.join(repoDir, '.yomiyasu-words', 'flag.txt'), '硬期限\t最終期限\n', 'utf8');
    fs.writeFileSync(path.join(repoDir, 'README.md'), '初期文です。\n', 'utf8');
    git(['add', '.']);
    git(['commit', '-m', 'init main']);

    // upstream moves ahead of local main with an existing violation in old.md
    git(['checkout', '-b', 'upstream']);
    fs.writeFileSync(path.join(repoDir, 'old.md'), '既存の硬期限。\n', 'utf8');
    git(['add', 'old.md']);
    git(['commit', '-m', 'upstream old violation']);

    // feature branch from upstream adds clean new.md
    git(['checkout', '-b', 'feat']);
    fs.writeFileSync(path.join(repoDir, 'new.md'), '新しい最終期限です。\n', 'utf8');
    git(['add', 'new.md']);
    git(['commit', '-m', 'add clean new.md']);

    const localScript = path.join(repoDir, 'scripts', 'verify-local.mjs');
    const cleanRes = spawnSync(process.execPath, [localScript, '--diff', 'upstream'], {
      cwd: repoDir,
      encoding: 'utf8',
    });
    assert.equal(cleanRes.status, 0, cleanRes.stderr || cleanRes.stdout);

    // Adding a violation in new.md should fail and report new.md, not old.md
    fs.writeFileSync(path.join(repoDir, 'new.md'), '新しい硬期限です。\n', 'utf8');
    const failRes = spawnSync(process.execPath, [localScript, '--diff', 'upstream'], {
      cwd: repoDir,
      encoding: 'utf8',
    });
    assert.equal(failRes.status, 1);
    assert.match(failRes.stderr, /new\.md:1: 禁止語「硬期限」/);
    assert.doesNotMatch(failRes.stderr, /old\.md/);
  } finally {
    fs.rmSync(repoDir, { recursive: true, force: true });
  }
});
