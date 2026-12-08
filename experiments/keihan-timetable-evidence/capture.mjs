import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

const reference = JSON.parse(readFileSync(new URL('../service-boundary-audit/keihan-candidate-stops.json', import.meta.url), 'utf8')).timetableVersionEvidence;
export const digest = bytes => createHash('sha256').update(bytes).digest('hex');

function run(command, args) {
  const r = spawnSync(command, args, { encoding: 'utf8', windowsHide: true });
  if (r.error || r.status !== 0) throw new Error(`${command}: ${r.error?.message ?? r.stderr ?? r.status}`);
}

export function capture({ input, out, expected, source, direction }) {
  const bytes = readFileSync(input);
  const sha256 = digest(bytes);
  if (sha256 !== expected) throw new Error(`SHA-256 mismatch: expected ${expected}; received ${sha256}`);
  mkdirSync(out); // refuse existing output, including a partially generated one
  const pdf = join(out, 'source.pdf');
  writeFileSync(pdf, bytes, { flag: 'wx' });
  run('pdftotext', ['-f', '6', '-l', '6', '-layout', '-enc', 'UTF-8', pdf, join(out, 'page6.txt')]);
  run('pdftoppm', ['-f', '6', '-l', '6', '-r', '180', '-png', '-singlefile', pdf, join(out, 'page6')]);
  const manifest = { direction, source, sha256, page: 6, byteLength: bytes.length,
    artifacts: { 'source.pdf': sha256, 'page6.txt': digest(readFileSync(join(out, 'page6.txt'))),
      'page6.png': digest(readFileSync(join(out, 'page6.png'))) },
    visualVersionVerified: false, individualTripsVerified: false };
  writeFileSync(join(out, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n', { flag: 'wx' });
  return manifest;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const [direction, input, out, ...extra] = process.argv.slice(2);
    if (!['up', 'down'].includes(direction) || !input || !out || extra.length) throw new Error('Usage: node capture.mjs <up|down> <local.pdf> <new-output-dir>');
    const { sha256, url } = reference[direction];
    console.log(JSON.stringify(capture({ input, out, expected: sha256, source: url, direction }), null, 2));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
