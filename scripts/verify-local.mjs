#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TESTS_DIR = path.join(ROOT_DIR, 'tests');

function listTests(prefix, suffix = '.test.mjs') {
  if (!fs.existsSync(TESTS_DIR)) return [];
  return fs
    .readdirSync(TESTS_DIR)
    .filter((name) => name.startsWith(prefix) && name.endsWith(suffix))
    .sort()
    .map((name) => path.posix.join('tests', name));
}

function runNode(args, label) {
  console.log(`\n> node ${args.join(' ')}`);
  const res = spawnSync(process.execPath, args, {
    cwd: ROOT_DIR,
    stdio: 'inherit',
  });
  if (res.error) {
    throw new Error(`${label} failed to start: ${res.error.message}`);
  }
  return res.status ?? 1;
}

const SUITES = {
  graph: {
    description: '鉄道グラフ構造・距離来歴・阪急運行系統の検証',
    run() {
      const s1 = runNode(['scripts/validate-graph.mjs'], 'validate-graph');
      if (s1 !== 0) return s1;
      const tests = [
        'tests/graph-validation.test.mjs',
        'tests/distance-provenance.test.mjs',
        'tests/hankyu-service-patterns.test.mjs',
      ].filter((p) => fs.existsSync(path.join(ROOT_DIR, p)));
      return runNode(['--test', ...tests], 'graph tests');
    },
  },
  routing: {
    description: '経路探索・時刻依存・周期ダイヤの回帰テスト',
    run() {
      const tests = listTests('routing-');
      if (tests.length === 0) return 0;
      return runNode(['--test', ...tests], 'routing tests');
    },
  },
  'event-adjudication': {
    description: 'イベント裁定 E2〜E4e の構文チェックと回帰テスト',
    run() {
      const files = [
        'experiments/event-adjudication-e2/reducer.mjs',
        'experiments/event-adjudication-e3/lifecycle.mjs',
        'experiments/event-adjudication-e4a/adapter.mjs',
        'experiments/event-adjudication-e4b/sensitivity.mjs',
        'experiments/event-adjudication-e4c/incentives.mjs',
        'experiments/event-adjudication-e4d/budget.mjs',
        'experiments/event-adjudication-e4e/observer.mjs',
      ];
      for (const file of files) {
        const status = runNode(['--check', file], `syntax ${file}`);
        if (status !== 0) return status;
      }
      const tests = listTests('event-adjudication-');
      if (tests.length === 0) return 0;
      return runNode(['--test', ...tests], 'event-adjudication tests');
    },
  },
  scoring: {
    description: '2チーム得点体系（scoring-*）の回帰テスト',
    run() {
      const tests = listTests('scoring-');
      if (tests.length === 0) return 0;
      return runNode(['--test', ...tests], 'scoring tests');
    },
  },
  'three-team': {
    description: '3チーム制（three-team-*）の回帰テスト',
    run() {
      const tests = listTests('three-team-');
      if (tests.length === 0) return 0;
      return runNode(['--test', ...tests], 'three-team tests');
    },
  },
};

const SUITE_ORDER = ['graph', 'routing', 'event-adjudication', 'scoring', 'three-team'];

function gitOutput(args) {
  const res = spawnSync('git', args, {
    cwd: ROOT_DIR,
    encoding: 'utf8',
  });
  if (res.status !== 0) return '';
  return res.stdout.trim();
}

function getChangedFiles(baseRef) {
  const files = new Set();
  const diffOut = gitOutput(['diff', '--name-only', `${baseRef}...HEAD`]);
  if (diffOut) {
    for (const line of diffOut.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (trimmed) files.add(trimmed.replace(/\\/g, '/'));
    }
  }
  const statusOut = gitOutput(['status', '--porcelain']);
  if (statusOut) {
    for (const line of statusOut.split(/\r?\n/)) {
      if (!line.trim()) continue;
      let filePart = line.slice(3).trim();
      if (filePart.includes(' -> ')) {
        filePart = filePart.split(' -> ').pop().trim();
      }
      filePart = filePart.replace(/^"|"$/g, '').replace(/\\/g, '/');
      if (filePart) files.add(filePart);
    }
  }
  return [...files].sort();
}

function detectTargets(changedFiles) {
  const selected = new Set();
  let checkSelf = false;

  for (const file of changedFiles) {
    if (
      file.startsWith('data/') ||
      file === 'scripts/validate-graph.mjs' ||
      file === 'scripts/distance-provenance.mjs' ||
      file === 'tests/graph-validation.test.mjs' ||
      file === 'tests/distance-provenance.test.mjs' ||
      file === 'tests/hankyu-service-patterns.test.mjs'
    ) {
      selected.add('graph');
    }
    if (file.startsWith('engine/routing/') || file.startsWith('tests/routing-')) {
      selected.add('routing');
    }
    if (file.startsWith('experiments/event-adjudication-') || file.startsWith('tests/event-adjudication-')) {
      selected.add('event-adjudication');
    }
    if (
      file.startsWith('experiments/scoring-') ||
      file.startsWith('experiments/strategic-scoring-game/') ||
      file.startsWith('tests/scoring-')
    ) {
      selected.add('scoring');
    }
    if (file.startsWith('experiments/three-team-') || file.startsWith('tests/three-team-')) {
      selected.add('three-team');
    }
    if (file === 'scripts/verify-local.mjs') {
      checkSelf = true;
    }
  }

  return {
    suites: SUITE_ORDER.filter((name) => selected.has(name)),
    checkSelf,
  };
}

function printUsage() {
  console.log(`使い方:
  node scripts/verify-local.mjs [--diff [ref]]
  node scripts/verify-local.mjs --suite <name[,name2]|all>
  node scripts/verify-local.mjs --list`);
}

function printList() {
  console.log('利用可能なスイート:');
  for (const name of SUITE_ORDER) {
    console.log(`  - ${name}: ${SUITES[name].description}`);
  }
  console.log('  - all: 上記全スイートを順番に実行');
}

function parseArgs(argv) {
  if (argv.length === 0) return { mode: 'diff', ref: 'main' };
  const arg0 = argv[0];
  if (arg0 === '--help' || arg0 === '-h') return { mode: 'help' };
  if (arg0 === '--list') return { mode: 'list' };
  if (arg0 === '--suite') {
    const raw = argv[1];
    if (!raw) {
      throw new Error('--suite にはスイート名を指定してください');
    }
    const items = raw.split(',').map((s) => s.trim()).filter(Boolean);
    if (items.includes('all')) {
      return { mode: 'suite', suites: [...SUITE_ORDER] };
    }
    for (const item of items) {
      if (!Object.hasOwn(SUITES, item)) {
        throw new Error(`未知のスイートです: ${item}`);
      }
    }
    return { mode: 'suite', suites: items };
  }
  if (arg0 === '--diff') {
    return { mode: 'diff', ref: argv[1] || 'main' };
  }
  throw new Error(`未知のオプションです: ${arg0}`);
}

function main() {
  let opts;
  try {
    opts = parseArgs(process.argv.slice(2));
  } catch (err) {
    console.error(`エラー: ${err.message}`);
    printUsage();
    process.exit(1);
  }

  if (opts.mode === 'help') {
    printUsage();
    return;
  }
  if (opts.mode === 'list') {
    printList();
    return;
  }

  const results = [];
  let suitesToRun = [];
  let checkSelf = false;

  if (opts.mode === 'diff') {
    const changed = getChangedFiles(opts.ref);
    const detected = detectTargets(changed);
    suitesToRun = detected.suites;
    checkSelf = detected.checkSelf;
    console.log(`変更ファイル数 (${opts.ref}...HEAD + working tree): ${changed.length}`);
    if (suitesToRun.length === 0 && !checkSelf) {
      console.log('対象コード変更なし（ドキュメントのみ等）のためスイート実行をスキップしました。');
      const head = gitOutput(['rev-parse', '--short', 'HEAD']) || 'unknown';
      console.log(`\n=== ローカル検証サマリー ===`);
      console.log(`- Node: ${process.version} / HEAD: ${head}`);
      console.log(`- 実行スイート: なし（対象コード変更なし）`);
      return;
    }
  } else {
    suitesToRun = opts.suites;
  }

  if (checkSelf) {
    const t0 = Date.now();
    const status = runNode(['--check', 'scripts/verify-local.mjs'], 'self-check');
    const sec = ((Date.now() - t0) / 1000).toFixed(2);
    results.push({ name: 'verify-local(syntax)', status, sec });
  }

  for (const name of suitesToRun) {
    const t0 = Date.now();
    const status = SUITES[name].run();
    const sec = ((Date.now() - t0) / 1000).toFixed(2);
    results.push({ name, status, sec });
  }

  const head = gitOutput(['rev-parse', '--short', 'HEAD']) || 'unknown';
  const failed = results.some((r) => r.status !== 0);

  console.log('\n=== ローカル検証サマリー ===');
  console.log(`- Node: ${process.version} / HEAD: ${head}`);
  for (const r of results) {
    console.log(`- ${r.name}: ${r.status === 0 ? 'PASS' : `FAIL (exit ${r.status})`} (${r.sec}s)`);
  }

  if (failed) {
    process.exit(1);
  }
}

main();
