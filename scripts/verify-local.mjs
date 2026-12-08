#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TESTS_DIR = path.join(ROOT_DIR, 'tests');
const WORKFLOWS_DIR = path.join(ROOT_DIR, '.github', 'workflows');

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

export function validateWorkflows(workflowsDir = WORKFLOWS_DIR) {
  const errors = [];
  if (!fs.existsSync(workflowsDir)) {
    errors.push(`workflows directory not found: ${workflowsDir}`);
    return errors;
  }
  const files = fs
    .readdirSync(workflowsDir)
    .filter((name) => name.endsWith('.yml') || name.endsWith('.yaml'))
    .sort();
  if (files.length === 0) {
    errors.push('no workflow YAML files found');
    return errors;
  }
  for (const name of files) {
    const filePath = path.join(workflowsDir, name);
    const content = fs.readFileSync(filePath, 'utf8');
    if (content.includes('\t')) {
      errors.push(`${name}: contains tab character`);
    }
    if (!/^on:/m.test(content)) {
      errors.push(`${name}: missing 'on:' key`);
    }
    if (!/^jobs:/m.test(content)) {
      errors.push(`${name}: missing 'jobs:' key`);
    }
    if (!/^\s+paths:/m.test(content)) {
      errors.push(`${name}: missing 'paths:' filter`);
    }
  }
  return errors;
}

const SUITES = {
  graph: {
    description: '鉄道グラフ構造・距離来歴・阪急運行系統の通常回帰テスト',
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
    description: '経路探索・時刻依存・周期ダイヤ・routing実験の通常回帰テスト',
    run() {
      const tests = listTests('routing-');
      if (tests.length === 0) return 0;
      return runNode(['--test', ...tests], 'routing tests');
    },
  },
  'event-adjudication': {
    description: 'イベント裁定 E2〜E4e および D020 の構文チェックと通常回帰テスト',
    run() {
      const files = [
        'engine/adjudication/adjudicate.mjs',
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
    description: '2チーム得点体系（scoring-*）の通常回帰テスト',
    run() {
      const tests = listTests('scoring-');
      if (tests.length === 0) return 0;
      return runNode(['--test', ...tests], 'scoring tests');
    },
  },
  'three-team': {
    description: '3チーム制（three-team-*）の通常回帰テスト',
    run() {
      const tests = listTests('three-team-');
      if (tests.length === 0) return 0;
      return runNode(['--test', ...tests], 'three-team tests');
    },
  },
  'verify-local': {
    description: 'ローカル検証スクリプト自身の構文チェックと回帰テスト',
    run() {
      const s1 = runNode(['--check', 'scripts/verify-local.mjs'], 'verify-local syntax');
      if (s1 !== 0) return s1;
      const testFile = 'tests/verify-local.test.mjs';
      if (!fs.existsSync(path.join(ROOT_DIR, testFile))) return 0;
      return runNode(['--test', testFile], 'verify-local tests');
    },
  },
  workflows: {
    description: '.github/workflows/*.yml 全件の構造チェック（タブ禁止・on/jobs/paths確認）',
    run() {
      const errors = validateWorkflows(WORKFLOWS_DIR);
      if (errors.length > 0) {
        for (const err of errors) {
          console.error(`workflow error: ${err}`);
        }
        return 1;
      }
      console.log('workflows: all YAML files passed structural check');
      return 0;
    },
  },
  'japanese-terms': {
    description: 'Markdown差分行の日本語禁止語チェック（.yomiyasu-words/flag.txt）と単体テスト',
    run({ baseRef = 'main' } = {}) {
      const s1 = runNode(['--check', 'scripts/check-japanese-terms.mjs'], 'japanese-terms syntax');
      if (s1 !== 0) return s1;
      const testFile = 'tests/check-japanese-terms.test.mjs';
      if (fs.existsSync(path.join(ROOT_DIR, testFile))) {
        const s2 = runNode(['--test', testFile], 'japanese-terms tests');
        if (s2 !== 0) return s2;
      }
      return runNode(['scripts/check-japanese-terms.mjs', '--base', baseRef], 'japanese-terms diff check');
    },
  },
};

export const SUITE_ORDER = [
  'graph',
  'routing',
  'event-adjudication',
  'scoring',
  'three-team',
  'verify-local',
  'workflows',
  'japanese-terms',
];

function runGit(args, { trim = true } = {}) {
  const res = spawnSync('git', args, {
    cwd: ROOT_DIR,
    encoding: 'utf8',
  });
  if (res.error) {
    throw new Error(`git ${args.join(' ')} failed to start: ${res.error.message}`);
  }
  if (res.status !== 0) {
    const detail = (res.stderr || res.stdout || '').trim();
    throw new Error(`git ${args.join(' ')} exited with ${res.status}${detail ? `: ${detail}` : ''}`);
  }
  const out = res.stdout ?? '';
  return trim ? out.trim() : out;
}

function getChangedFiles(baseRef) {
  runGit(['rev-parse', '--verify', `${baseRef}^{commit}`]);
  runGit(['merge-base', baseRef, 'HEAD']);

  const files = new Set();
  const diffOut = runGit(['diff', '--name-only', `${baseRef}...HEAD`]);
  if (diffOut) {
    for (const line of diffOut.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (trimmed) files.add(trimmed.replace(/\\/g, '/'));
    }
  }
  const statusOut = runGit(['status', '--porcelain'], { trim: false }).trimEnd();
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

function isNonCodeFile(file) {
  const lower = file.toLowerCase();
  if (lower.endsWith('.md') || lower.endsWith('.txt')) return true;
  if (file === '.gitignore' || file === 'LICENSE' || file === 'skills-lock.json') return true;
  if (file.startsWith('.agents/') || file.startsWith('.vscode/') || file.startsWith('tmp/')) return true;
  return false;
}

export function detectTargets(changedFiles) {
  const selected = new Set();
  const unclassified = [];

  for (const rawFile of changedFiles) {
    const file = rawFile.replace(/\\/g, '/');
    let matched = false;

    if (
      file.startsWith('data/') ||
      file === 'scripts/validate-graph.mjs' ||
      file === 'scripts/distance-provenance.mjs'
    ) {
      selected.add('graph');
      selected.add('routing');
      matched = true;
    }
    if (
      file === 'tests/graph-validation.test.mjs' ||
      file === 'tests/distance-provenance.test.mjs' ||
      file === 'tests/hankyu-service-patterns.test.mjs'
    ) {
      selected.add('graph');
      matched = true;
    }
    if (
      file.startsWith('engine/routing/') ||
      file.startsWith('experiments/routing-') ||
      file === 'experiments/base-mobility-candidates.json' ||
      file.startsWith('tests/routing-')
    ) {
      selected.add('routing');
      matched = true;
    }
    if (
      file.startsWith('engine/adjudication/') ||
      file.startsWith('experiments/event-adjudication-') ||
      file.startsWith('tests/event-adjudication-')
    ) {
      selected.add('event-adjudication');
      matched = true;
    }
    if (
      file.startsWith('experiments/scoring-') ||
      file.startsWith('experiments/strategic-scoring-game/') ||
      file.startsWith('tests/scoring-')
    ) {
      selected.add('scoring');
      matched = true;
    }
    if (file.startsWith('experiments/three-team-') || file.startsWith('tests/three-team-')) {
      selected.add('three-team');
      matched = true;
    }
    if (file === 'scripts/verify-local.mjs' || file === 'tests/verify-local.test.mjs') {
      selected.add('verify-local');
      matched = true;
    }
    if (file.startsWith('.github/workflows/')) {
      selected.add('workflows');
      matched = true;
    }
    if (
      file.startsWith('.yomiyasu-words/') ||
      file === 'scripts/check-japanese-terms.mjs' ||
      file === 'tests/check-japanese-terms.test.mjs' ||
      (file.toLowerCase().endsWith('.md') && !file.startsWith('tmp/') && !file.startsWith('.agents/'))
    ) {
      selected.add('japanese-terms');
      matched = true;
    }

    if (!matched && !isNonCodeFile(file)) {
      unclassified.push(file);
    }
  }

  if (unclassified.length > 0) {
    for (const name of SUITE_ORDER) {
      selected.add(name);
    }
  }

  return {
    suites: SUITE_ORDER.filter((name) => selected.has(name)),
    unclassified,
  };
}

function printUsage() {
  console.log(`使い方:
  node scripts/verify-local.mjs [--diff [ref]] [--dry-run]
  node scripts/verify-local.mjs --suite <name[,name2]|all> [--dry-run]
  node scripts/verify-local.mjs --list`);
}

function printList() {
  console.log('利用可能なスイート:');
  for (const name of SUITE_ORDER) {
    console.log(`  - ${name}: ${SUITES[name].description}`);
  }
  console.log('  - all: 上記全スイートを順番に実行');
  console.log('\n注意: 本スクリプトは通常回帰テスト（node --test）を実行するものであり、CI の workflow_dispatch や各実験の run.mjs/verify.mjs による完全再現検証の完全代替ではありません。');
}

export function parseArgs(argv) {
  let dryRun = false;
  const positional = [];

  for (const arg of argv) {
    if (arg === '--dry-run') {
      dryRun = true;
    } else {
      positional.push(arg);
    }
  }

  if (positional.length === 0) return { mode: 'diff', ref: 'main', dryRun };
  const arg0 = positional[0];
  if (arg0 === '--help' || arg0 === '-h') return { mode: 'help', dryRun };
  if (arg0 === '--list') return { mode: 'list', dryRun };
  if (arg0 === '--suite') {
    const raw = positional[1];
    if (!raw) {
      throw new Error('--suite にはスイート名を指定してください');
    }
    const items = raw.split(',').map((s) => s.trim()).filter(Boolean);
    if (items.length === 0) {
      throw new Error('--suite にはスイート名を指定してください');
    }
    if (items.includes('all')) {
      return { mode: 'suite', suites: [...SUITE_ORDER], dryRun };
    }
    for (const item of items) {
      if (!Object.hasOwn(SUITES, item)) {
        throw new Error(`未知のスイートです: ${item}`);
      }
    }
    return { mode: 'suite', suites: items, dryRun };
  }
  if (arg0 === '--diff') {
    return { mode: 'diff', ref: positional[1] || 'main', dryRun };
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
  let unclassified = [];

  if (opts.mode === 'diff') {
    let changed;
    try {
      changed = getChangedFiles(opts.ref);
    } catch (err) {
      console.error(`エラー: ${err.message}`);
      process.exit(1);
    }
    const detected = detectTargets(changed);
    suitesToRun = detected.suites;
    unclassified = detected.unclassified;
    console.log(`変更ファイル数 (${opts.ref}...HEAD + working tree): ${changed.length}`);
    if (unclassified.length > 0) {
      console.log(`未分類ファイル検出のため安全側で全スイートを選択: ${unclassified.join(', ')}`);
    }
    if (suitesToRun.length === 0) {
      console.log('対象コード変更なし（ドキュメントのみ等）のためスイート実行をスキップしました。');
      const head = runGit(['rev-parse', '--short', 'HEAD']);
      console.log('\n=== ローカル検証サマリー ===');
      console.log(`- Node: ${process.version} / HEAD: ${head}`);
      console.log('- 実行スイート: なし（対象コード変更なし）');
      console.log('- 位置づけ: 通常回帰テストのみ（CI の workflow_dispatch や run.mjs/verify.mjs による完全再現検証の完全代替ではない）');
      return;
    }
  } else {
    suitesToRun = opts.suites;
  }

  if (opts.dryRun) {
    console.log(`選択スイート (dry-run): ${suitesToRun.join(', ')}`);
    if (unclassified.length > 0) {
      console.log(`未分類ファイル: ${unclassified.join(', ')}`);
    }
    return;
  }

  const suiteContext = { baseRef: opts.mode === 'diff' ? opts.ref : 'main' };

  for (const name of suitesToRun) {
    const t0 = Date.now();
    const status = SUITES[name].run(suiteContext);
    const sec = ((Date.now() - t0) / 1000).toFixed(2);
    results.push({ name, status, sec });
  }

  let head = 'unknown';
  try {
    head = runGit(['rev-parse', '--short', 'HEAD']);
  } catch {
    // ignore if HEAD cannot be resolved after suite run
  }
  const failed = results.some((r) => r.status !== 0);

  console.log('\n=== ローカル検証サマリー ===');
  console.log(`- Node: ${process.version} / HEAD: ${head}`);
  for (const r of results) {
    console.log(`- ${r.name}: ${r.status === 0 ? 'PASS' : `FAIL (exit ${r.status})`} (${r.sec}s)`);
  }
  console.log('- 位置づけ: 通常回帰テストのみ（CI の workflow_dispatch や run.mjs/verify.mjs による完全再現検証の完全代替ではない）');

  if (failed) {
    process.exit(1);
  }
}

const isEntrypoint =
  process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isEntrypoint) {
  main();
}
