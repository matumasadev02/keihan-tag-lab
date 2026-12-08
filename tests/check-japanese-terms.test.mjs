import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  checkMarkdownLines,
  extractVisibleProseLines,
  isExcludedMarkdownPath,
  parseFlagFile,
  parseUnifiedDiffAddedLines,
  stripIgnoredSpans,
} from '../scripts/check-japanese-terms.mjs';

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SCRIPT_PATH = path.join(ROOT_DIR, 'scripts', 'check-japanese-terms.mjs');

function runGit(args, cwd) {
  const res = spawnSync('git', args, { cwd, encoding: 'utf8' });
  if (res.status !== 0) {
    throw new Error(`git ${args.join(' ')} failed: ${res.stderr || res.stdout}`);
  }
  return res.stdout;
}

test('parseFlagFile parses tab-separated rules and skips comments/blank lines', () => {
  const rules = parseFlagFile('# comment\n\n硬期限\t最終期限\nfail-closed\t安全側で保留する\n');
  assert.equal(rules.length, 2);
  assert.equal(rules[0].term, '硬期限');
  assert.equal(rules[1].replacement, '安全側で保留する');
});

test('checkMarkdownLines detects Japanese and case-insensitive ASCII terms with boundaries', () => {
  const rules = parseFlagFile('硬期限\t最終期限\nfail-closed\t安全側で保留する\n');
  const lines = [
    '通常の文に硬期限が含まれる。',
    'ここは Fail-Closed で処理する。',
    'これは安全側の文です。',
  ];
  const res = checkMarkdownLines({ filePath: 'docs/sample.md', lines, rules });
  assert.deepEqual(
    res.map((v) => ({ line: v.line, term: v.term })),
    [
      { line: 1, term: '硬期限' },
      { line: 2, term: 'fail-closed' },
    ],
  );
});

test('stripIgnoredSpans and fenced code blocks suppress inline code, URLs, HTML comments and code fences', () => {
  const rules = parseFlagFile('帰責区分\t責任の区分\n硬期限\t最終期限\n');
  const lines = [
    '| 責任の区分（旧称：`帰責区分`） | 説明 |',
    '参照: [リンク](https://example.com/硬期限/path) <!-- 硬期限 -->',
    '```markdown',
    'コードブロック内の硬期限は無視する',
    '```',
    '本文の硬期限は検出する',
  ];
  assert.equal(stripIgnoredSpans(lines[0]).includes('帰責区分'), false);
  const res = checkMarkdownLines({ filePath: 'GLOSSARY.md', lines, rules });
  assert.deepEqual(
    res.map((v) => ({ line: v.line, term: v.term })),
    [{ line: 6, term: '硬期限' }],
  );
});

test('P2-1: multiline HTML comments and fences inside HTML comments are handled accurately', () => {
  const rules = parseFlagFile('硬期限\t最終期限\n');
  const commentOnly = [
    '<!--',
    '複数行コメント内の硬期限は無視する',
    '```',
    '-->',
    '通常の本文です。',
  ];
  assert.deepEqual(checkMarkdownLines({ filePath: 'docs/a.md', lines: commentOnly, rules }), []);

  const fenceInsideComment = [
    '<!--',
    '```js',
    '-->',
    'コメント後の本文の硬期限は検出する',
  ];
  const visible = extractVisibleProseLines(fenceInsideComment);
  assert.match(visible[3], /硬期限/);
  const res = checkMarkdownLines({ filePath: 'docs/a.md', lines: fenceInsideComment, rules });
  assert.deepEqual(
    res.map((v) => ({ line: v.line, term: v.term })),
    [{ line: 4, term: '硬期限' }],
  );
});

test('P2: fenced code blocks inside blockquotes are ignored while quoted prose and post-quote prose are checked', () => {
  const rules = parseFlagFile('硬期限\t最終期限\n');
  const lines = [
    '> 引用本文の硬期限は検出する',
    '> ```md',
    '> 引用内コードブロックの硬期限は無視する',
    '> ```',
    '> > ~~~',
    '> > ネスト引用内コードブロックの硬期限も無視する',
    '> > ~~~',
    '> ```',
    '> 閉じない引用内コードブロックの硬期限',
    '引用終了後の外側本文の硬期限は検出する',
  ];
  const res = checkMarkdownLines({ filePath: 'docs/quote.md', lines, rules });
  assert.deepEqual(
    res.map((v) => ({ line: v.line, term: v.term })),
    [
      { line: 1, term: '硬期限' },
      { line: 10, term: '硬期限' },
    ],
  );
});

test('isExcludedMarkdownPath excludes tmp/, .agents/, and non-markdown files', () => {
  assert.equal(isExcludedMarkdownPath('tmp/draft.md'), true);
  assert.equal(isExcludedMarkdownPath('.agents/skills/yomiyasu/SKILL.md'), true);
  assert.equal(isExcludedMarkdownPath('scripts/check.mjs'), true);
  assert.equal(isExcludedMarkdownPath('docs/rules.md'), false);
});

test('P1-2: parseUnifiedDiffAddedLines distinguishes +++ added lines inside hunks from file headers', () => {
  const diff = [
    'diff --git a/docs/a.md b/docs/a.md',
    '--- a/docs/a.md',
    '+++ b/docs/a.md',
    '@@ -10,0 +11,3 @@',
    '+追加1',
    '+++ ライフサイクル',
    '+硬期限',
    '@@ -20 +23 @@',
    '-削除',
    '+置換',
  ].join('\n');
  const map = parseUnifiedDiffAddedLines(diff);
  assert.deepEqual(map.get('docs/a.md'), [11, 12, 13, 23]);
});

test('P1-1: CLI honors isolated --root for default flag.txt presence/absence and explicit --flag-file', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'jp-terms-root-'));
  try {
    const badMd = path.join(tmpDir, 'bad.md');
    const goodMd = path.join(tmpDir, 'good.md');
    fs.writeFileSync(badMd, 'ここに硬期限がある。\n', 'utf8');
    fs.writeFileSync(goodMd, 'ここは最終期限です。\n', 'utf8');

    // Default flag.txt absent in isolated root -> skip (exit 0)
    const missingDefaultRes = spawnSync(
      process.execPath,
      [SCRIPT_PATH, '--root', tmpDir, '--files', 'bad.md'],
      { cwd: ROOT_DIR, encoding: 'utf8' },
    );
    assert.equal(missingDefaultRes.status, 0);
    assert.match(missingDefaultRes.stdout, /スキップ/);

    // Explicit missing flag file -> exit 2
    const missingExplicitRes = spawnSync(
      process.execPath,
      [SCRIPT_PATH, '--root', tmpDir, '--files', 'good.md', '--flag-file', 'nope.txt'],
      { cwd: ROOT_DIR, encoding: 'utf8' },
    );
    assert.equal(missingExplicitRes.status, 2);

    // Create default .yomiyasu-words/flag.txt in isolated root
    const wordsDir = path.join(tmpDir, '.yomiyasu-words');
    fs.mkdirSync(wordsDir, { recursive: true });
    fs.writeFileSync(path.join(wordsDir, 'flag.txt'), '硬期限\t最終期限\n', 'utf8');

    const failRes = spawnSync(
      process.execPath,
      [SCRIPT_PATH, '--root', tmpDir, '--files', 'bad.md'],
      { cwd: ROOT_DIR, encoding: 'utf8' },
    );
    assert.equal(failRes.status, 1);
    assert.match(failRes.stderr, /禁止語「硬期限」/);

    const passRes = spawnSync(
      process.execPath,
      [SCRIPT_PATH, '--root', tmpDir, '--files', 'good.md'],
      { cwd: ROOT_DIR, encoding: 'utf8' },
    );
    assert.equal(passRes.status, 0);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('P1-2: real git diff detects Japanese filenames, untracked Japanese files, and +++ added lines under core.quotePath=true', () => {
  const repoDir = fs.mkdtempSync(path.join(os.tmpdir(), 'jp-terms-git-'));
  try {
    runGit(['init', '-b', 'main'], repoDir);
    runGit(['config', 'user.email', 'test@example.com'], repoDir);
    runGit(['config', 'user.name', 'Test User'], repoDir);
    runGit(['config', 'core.quotePath', 'true'], repoDir);

    fs.mkdirSync(path.join(repoDir, '.yomiyasu-words'), { recursive: true });
    fs.writeFileSync(
      path.join(repoDir, '.yomiyasu-words', 'flag.txt'),
      '硬期限\t最終期限\nライフサイクル\t状態の流れ\n',
      'utf8',
    );
    fs.writeFileSync(path.join(repoDir, 'ascii.md'), '初期行\n', 'utf8');
    runGit(['add', '.'], repoDir);
    runGit(['commit', '-m', 'init'], repoDir);

    // 1. Committed Japanese filename + ASCII file with ++ added line
    runGit(['checkout', '-b', 'feat'], repoDir);
    fs.writeFileSync(path.join(repoDir, '日本語.md'), 'ここに硬期限がある。\n', 'utf8');
    fs.writeFileSync(path.join(repoDir, 'ascii.md'), '初期行\n++ ライフサイクル\n硬期限\n', 'utf8');
    runGit(['add', '.'], repoDir);
    runGit(['commit', '-m', 'add violations'], repoDir);

    const commitRes = spawnSync(
      process.execPath,
      [SCRIPT_PATH, '--root', repoDir, '--base', 'main', '--head', 'feat'],
      { cwd: ROOT_DIR, encoding: 'utf8' },
    );
    assert.equal(commitRes.status, 1);
    assert.match(commitRes.stderr, /日本語\.md:1: 禁止語「硬期限」/);
    assert.match(commitRes.stderr, /ascii\.md:2: 禁止語「ライフサイクル」/);
    assert.match(commitRes.stderr, /ascii\.md:3: 禁止語「硬期限」/);

    // 2. Untracked Japanese filename
    runGit(['checkout', 'main'], repoDir);
    fs.writeFileSync(path.join(repoDir, '日本語未追跡.md'), '未追跡の硬期限。\n', 'utf8');
    const untrackedRes = spawnSync(
      process.execPath,
      [SCRIPT_PATH, '--root', repoDir, '--base', 'main'],
      { cwd: ROOT_DIR, encoding: 'utf8' },
    );
    assert.equal(untrackedRes.status, 1);
    assert.match(untrackedRes.stderr, /日本語未追跡\.md:1: 禁止語「硬期限」/);
  } finally {
    fs.rmSync(repoDir, { recursive: true, force: true });
  }
});
