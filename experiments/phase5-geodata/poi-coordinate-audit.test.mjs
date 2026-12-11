import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
execFileSync('python3',['-B',fileURLToPath(new URL('./poi-coordinate-audit-test.py',import.meta.url))],{stdio:'inherit',env:{...process.env,PYTHONDONTWRITEBYTECODE:'1'}});
