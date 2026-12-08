import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  checkMarkdownLines,
  isExcludedMarkdownPath,
  parseFlagFile,
  parseUnifiedDiffAddedLines,
  stripIgnoredSpans,
} from '../scripts/check-japanese-terms.mjs';

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SCRIPT_PATH = path.join(ROOT_DIR, 'scripts', 'check-japanese-terms.mjs');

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

test('isExcludedMarkdownPath excludes tmp/, .agents/, and non-markdown files', () => {
  assert.equal(isExcludedMarkdownPath('tmp/draft.md'), true);
  assert.equal(isExcludedMarkdownPath('.agents/skills/yomiyasu/SKILL.md'), true);
  assert.equal(isExcludedMarkdownPath('scripts/check.mjs'), true);
  assert.equal(isExcludedMarkdownPath('docs/rules.md'), false);
});

test('parseUnifiedDiffAddedLines extracts only added line numbers per file', () => {
  const diff = [
    'diff --git a/docs/a.md b/docs/a.md',
    '--- a/docs/a.md',
    '+++ b/docs/a.md',
    '@@ -10,0 +11,2 @@',
    '+追加1',
    '+追加2',
    '@@ -20 +22 @@',
    '-削除',
    '+置換',
  ].join('\n');
  const map = parseUnifiedDiffAddedLines(diff);
  assert.deepEqual(map.get('docs/a.md'), [11, 12, 22]);
});

test('CLI exits 1 on violation, 0 on clean file, 0 when default flag file is absent, and 2 on missing explicit flag file', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'jp-terms-'));
  try {
    const flagPath = path.join(tmpDir, 'flag.txt');
    const badMd = path.join(tmpDir, 'bad.md');
    const goodMd = path.join(tmpDir, 'good.md');
    fs.writeFileSync(flagPath, '硬期限\t最終期限\n', 'utf8');
    fs.writeFileSync(badMd, 'ここに硬期限がある。\n', 'utf8');
    fs.writeFileSync(goodMd, 'ここは最終期限です。\n', 'utf8');

    const failRes = spawnSync(
      process.execPath,
      [SCRIPT_PATH, '--files', badMd, '--flag-file', flagPath],
      { cwd: ROOT_DIR, encoding: 'utf8' },
    );
    assert.equal(failRes.status, 1);
    assert.match(failRes.stderr, /禁止語「硬期限」/);

    const passRes = spawnSync(
      process.execPath,
      [SCRIPT_PATH, '--files', goodMd, '--flag-file', flagPath],
      { cwd: ROOT_DIR, encoding: 'utf8' },
    );
    assert.equal(passRes.status, 0);

    const missingDefaultRes = spawnSync(process.execPath, [SCRIPT_PATH, '--files', goodMd], {
      cwd: ROOT_DIR,
      encoding: 'utf8',
    });
    assert.equal(missingDefaultRes.status, 0);
    assert.match(missingDefaultRes.stdout, /スキップ/);

    const missingExplicitRes = spawnSync(
      process.execPath,
      [SCRIPT_PATH, '--files', goodMd, '--flag-file', path.join(tmpDir, 'nope.txt')],
      { cwd: ROOT_DIR, encoding: 'utf8' },
    );
    assert.equal(missingExplicitRes.status, 2);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
