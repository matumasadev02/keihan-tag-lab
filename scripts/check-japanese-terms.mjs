#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DEFAULT_FLAG_FILE = '.yomiyasu-words/flag.txt';

export function isExcludedMarkdownPath(filePath) {
  const normalized = filePath.replace(/\\/g, '/').replace(/^\.\//, '');
  return (
    !normalized.toLowerCase().endsWith('.md') ||
    normalized.startsWith('tmp/') ||
    normalized.startsWith('.agents/')
  );
}

function escapeRegExp(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function parseFlagFile(content) {
  const rules = [];
  const lines = content.split(/\r?\n/);
  for (let idx = 0; idx < lines.length; idx++) {
    const raw = lines[idx];
    const trimmed = raw.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const parts = raw.split('\t');
    if (parts.length !== 2 || !parts[0].trim() || !parts[1].trim()) {
      throw new Error(`flag.txt ${idx + 1}行目の形式が不正です（タブ区切り2列が必要）`);
    }
    const term = parts[0].trim();
    const replacement = parts[1].trim();
    const isAsciiOnly = /^[\x20-\x7E]+$/.test(term);
    const pattern = isAsciiOnly
      ? new RegExp(`(?<![A-Za-z0-9_-])${escapeRegExp(term)}(?![A-Za-z0-9_-])`, 'i')
      : new RegExp(escapeRegExp(term));
    rules.push({ term, replacement, pattern });
  }
  return rules;
}

export function stripIgnoredSpans(line) {
  return line
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/`[^`]*`/g, ' ')
    .replace(/\]\([^)]+\)/g, ']()')
    .replace(/https?:\/\/\S+/g, ' ');
}

export function stripQuotePrefix(line) {
  let rest = line;
  let quoteDepth = 0;
  while (true) {
    const m = rest.match(/^\s{0,3}> ?/);
    if (!m) break;
    quoteDepth++;
    rest = rest.slice(m[0].length);
  }
  return { quoteDepth, rest };
}

function stripNQuotes(line, n) {
  let rest = line;
  for (let i = 0; i < n; i++) {
    const m = rest.match(/^\s{0,3}> ?/);
    if (!m) break;
    rest = rest.slice(m[0].length);
  }
  return rest;
}

function matchOpenFence(text) {
  const m = text.match(/^\s{0,3}(`{3,}|~{3,})/);
  if (!m) return null;
  if (m[1][0] === '`' && text.slice(m[0].length).includes('`')) return null;
  return { char: m[1][0], len: m[1].length };
}

function isClosingFence(text, fence) {
  const m = text.match(/^\s{0,3}(`{3,}|~{3,})/);
  return Boolean(
    m &&
      m[1][0] === fence.char &&
      m[1].length >= fence.len &&
      /^\s*$/.test(text.slice(m[0].length)),
  );
}

export function findFenceLines(lines) {
  const fenced = new Set();
  let activeFence = null;
  for (let i = 0; i < lines.length; i++) {
    const { quoteDepth, rest } = stripQuotePrefix(lines[i]);
    if (activeFence) {
      if (quoteDepth < activeFence.quoteDepth) {
        activeFence = null;
      } else {
        fenced.add(i + 1);
        const inner = stripNQuotes(lines[i], activeFence.quoteDepth);
        if (isClosingFence(inner, activeFence)) {
          activeFence = null;
        }
        continue;
      }
    }
    const opened = matchOpenFence(rest);
    if (opened) {
      activeFence = { ...opened, quoteDepth };
      fenced.add(i + 1);
    }
  }
  return fenced;
}

export function extractVisibleProseLines(lines) {
  const visibleLines = [];
  let activeFence = null;
  let inHtmlComment = false;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const { quoteDepth, rest } = stripQuotePrefix(line);

    if (activeFence) {
      if (quoteDepth < activeFence.quoteDepth) {
        activeFence = null;
      } else {
        const inner = stripNQuotes(line, activeFence.quoteDepth);
        if (isClosingFence(inner, activeFence)) {
          activeFence = null;
        }
        visibleLines.push('');
        continue;
      }
    }

    if (!inHtmlComment) {
      const opened = matchOpenFence(rest);
      if (opened) {
        activeFence = { ...opened, quoteDepth };
        visibleLines.push('');
        continue;
      }
    }

    let pos = 0;
    let out = '';
    while (pos < line.length) {
      if (inHtmlComment) {
        const endIdx = line.indexOf('-->', pos);
        if (endIdx === -1) {
          pos = line.length;
        } else {
          inHtmlComment = false;
          pos = endIdx + 3;
          out += ' ';
        }
        continue;
      }

      if (line[pos] === '`') {
        let tickLen = 1;
        while (pos + tickLen < line.length && line[pos + tickLen] === '`') {
          tickLen++;
        }
        const closeMarker = '`'.repeat(tickLen);
        let searchFrom = pos + tickLen;
        let closeIdx = -1;
        while (searchFrom < line.length) {
          const found = line.indexOf(closeMarker, searchFrom);
          if (found === -1) break;
          const beforeOk = line[found - 1] !== '`';
          const afterOk = line[found + tickLen] !== '`';
          if (beforeOk && afterOk) {
            closeIdx = found;
            break;
          }
          searchFrom = found + 1;
        }
        if (closeIdx !== -1) {
          pos = closeIdx + tickLen;
          out += ' ';
          continue;
        }
      }

      if (line.startsWith('<!--', pos)) {
        const endIdx = line.indexOf('-->', pos + 4);
        if (endIdx === -1) {
          inHtmlComment = true;
          pos = line.length;
        } else {
          pos = endIdx + 3;
          out += ' ';
        }
        continue;
      }

      out += line[pos];
      pos++;
    }

    out = out.replace(/\]\([^)]+\)/g, ']()').replace(/https?:\/\/\S+/g, ' ');
    visibleLines.push(out);
  }

  return visibleLines;
}

export function checkMarkdownLines({ filePath, lines, targetLineNumbers = null, rules }) {
  if (isExcludedMarkdownPath(filePath)) return [];
  const visibleLines = extractVisibleProseLines(lines);
  const violations = [];
  const lineSet = targetLineNumbers ? new Set(targetLineNumbers) : null;

  for (let i = 0; i < visibleLines.length; i++) {
    const lineNumber = i + 1;
    if (lineSet && !lineSet.has(lineNumber)) continue;
    const cleaned = visibleLines[i];
    if (!cleaned.trim()) continue;
    for (const rule of rules) {
      if (rule.pattern.test(cleaned)) {
        violations.push({
          filePath,
          line: lineNumber,
          term: rule.term,
          replacement: rule.replacement,
        });
      }
    }
  }
  return violations;
}

export function parseUnifiedDiffAddedLines(diffText) {
  const result = new Map();
  let currentFile = null;
  let nextNewLine = 0;
  let remainingOld = 0;
  let remainingNew = 0;

  for (const rawLine of diffText.split(/\r?\n/)) {
    const inHunk = remainingOld > 0 || remainingNew > 0;
    if (!inHunk) {
      if (rawLine.startsWith('+++ ')) {
        const target = rawLine.slice(4).trim();
        if (target === '/dev/null') {
          currentFile = null;
        } else {
          currentFile = target.startsWith('b/') ? target.slice(2) : target;
          if (!result.has(currentFile)) result.set(currentFile, []);
        }
        continue;
      }
      if (rawLine.startsWith('diff --git ') || rawLine.startsWith('--- ')) {
        continue;
      }
      if (rawLine.startsWith('@@ ')) {
        const m = rawLine.match(/^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/);
        if (m) {
          remainingOld = m[2] === undefined ? 1 : Number(m[2]);
          nextNewLine = Number(m[3]);
          remainingNew = m[4] === undefined ? 1 : Number(m[4]);
        }
        continue;
      }
      continue;
    }

    if (rawLine.startsWith('+')) {
      if (currentFile && nextNewLine > 0) {
        result.get(currentFile).push(nextNewLine);
      }
      nextNewLine++;
      if (remainingNew > 0) remainingNew--;
    } else if (rawLine.startsWith('-')) {
      if (remainingOld > 0) remainingOld--;
    } else if (rawLine.startsWith(' ')) {
      nextNewLine++;
      if (remainingOld > 0) remainingOld--;
      if (remainingNew > 0) remainingNew--;
    }
  }
  return result;
}

function runGit(args, cwd) {
  const res = spawnSync('git', ['-c', 'core.quotePath=false', ...args], {
    cwd,
    encoding: 'utf8',
  });
  if (res.error) throw res.error;
  if (res.status !== 0) {
    throw new Error(`git ${args.join(' ')} failed: ${(res.stderr || res.stdout || '').trim()}`);
  }
  return res.stdout ?? '';
}

function splitNulPaths(output) {
  return output
    .split('\0')
    .map((s) => s.trim())
    .filter(Boolean);
}

export function parseArgs(argv) {
  const opts = {
    base: 'main',
    head: null,
    files: null,
    root: ROOT_DIR,
    flagFile: DEFAULT_FLAG_FILE,
    explicitFlagFile: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--base') {
      opts.base = argv[++i];
      if (!opts.base) throw new Error('--base には参照名が必要です');
    } else if (arg === '--head') {
      opts.head = argv[++i];
      if (!opts.head) throw new Error('--head には参照名が必要です');
    } else if (arg === '--files') {
      const raw = argv[++i];
      if (!raw) throw new Error('--files にはファイルパスが必要です');
      opts.files = raw.split(',').map((s) => s.trim()).filter(Boolean);
    } else if (arg === '--root') {
      const raw = argv[++i];
      if (!raw) throw new Error('--root にはディレクトリパスが必要です');
      opts.root = path.resolve(raw);
    } else if (arg === '--flag-file') {
      opts.flagFile = argv[++i];
      opts.explicitFlagFile = true;
      if (!opts.flagFile) throw new Error('--flag-file にはパスが必要です');
    } else if (arg === '-h' || arg === '--help') {
      opts.help = true;
    } else {
      throw new Error(`未知のオプションです: ${arg}`);
    }
  }
  return opts;
}

function readTargetLines(filePath, headRef, cwd) {
  if (headRef) {
    const content = runGit(['show', `${headRef}:${filePath}`], cwd);
    return content.split(/\r?\n/);
  }
  const fullPath = path.resolve(cwd, filePath);
  if (!fs.existsSync(fullPath)) return null;
  return fs.readFileSync(fullPath, 'utf8').split(/\r?\n/);
}

function main() {
  let opts;
  try {
    opts = parseArgs(process.argv.slice(2));
  } catch (err) {
    console.error(`エラー: ${err.message}`);
    process.exit(2);
  }
  if (opts.help) {
    console.log(
      '使い方: node scripts/check-japanese-terms.mjs [--root <dir>] [--base <ref>] [--head <ref>] [--files <p1,p2>] [--flag-file <path>]',
    );
    process.exit(0);
  }

  const flagPath = path.resolve(opts.root, opts.flagFile);
  if (!fs.existsSync(flagPath)) {
    if (opts.explicitFlagFile) {
      console.error(`エラー: flag ファイルが見つかりません: ${opts.flagFile}`);
      process.exit(2);
    }
    console.log(`スキップ: ${opts.flagFile} が存在しないため検査をスキップしました。`);
    process.exit(0);
  }

  let rules;
  try {
    rules = parseFlagFile(fs.readFileSync(flagPath, 'utf8'));
  } catch (err) {
    console.error(`エラー: ${err.message}`);
    process.exit(2);
  }

  const allViolations = [];
  if (opts.files) {
    for (const filePath of opts.files) {
      if (isExcludedMarkdownPath(filePath)) continue;
      const lines = readTargetLines(filePath, opts.head, opts.root);
      if (!lines) continue;
      allViolations.push(...checkMarkdownLines({ filePath, lines, rules }));
    }
  } else {
    const rangeArg = opts.head
      ? `${opts.base}...${opts.head}`
      : runGit(['merge-base', opts.base, 'HEAD'], opts.root).trim();
    const changedFiles = splitNulPaths(
      runGit(['diff', '-z', '--name-only', '--diff-filter=ACMR', rangeArg, '--', '*.md'], opts.root),
    );
    const untrackedFiles = opts.head
      ? []
      : splitNulPaths(
          runGit(['ls-files', '-z', '--others', '--exclude-standard', '--', '*.md'], opts.root),
        );

    const targetFiles = new Set([...changedFiles, ...untrackedFiles]);
    for (const filePath of targetFiles) {
      if (isExcludedMarkdownPath(filePath)) continue;
      let targetLineNumbers = null;
      if (changedFiles.includes(filePath)) {
        const diffText = runGit(
          ['diff', '--unified=0', '--no-color', rangeArg, '--', filePath],
          opts.root,
        );
        const addedMap = parseUnifiedDiffAddedLines(diffText);
        targetLineNumbers = addedMap.get(filePath) ?? [];
      }
      const lines = readTargetLines(filePath, opts.head, opts.root);
      if (!lines) continue;
      allViolations.push(
        ...checkMarkdownLines({ filePath, lines, targetLineNumbers, rules }),
      );
    }
  }

  if (allViolations.length > 0) {
    for (const v of allViolations) {
      console.error(`${v.filePath}:${v.line}: 禁止語「${v.term}」 -> 推奨: 「${v.replacement}」`);
    }
    console.error(`合計 ${allViolations.length} 件の禁止語が見つかりました。`);
    process.exit(1);
  }

  console.log('japanese-terms: 禁止語は見つかりませんでした。');
}

const isEntrypoint =
  process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isEntrypoint) {
  main();
}
