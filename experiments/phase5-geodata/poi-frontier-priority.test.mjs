import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
execFileSync('python3',['-B',fileURLToPath(new URL('./poi-frontier-priority-test.py',import.meta.url))],{stdio:'inherit',env:{...process.env,PYTHONDONTWRITEBYTECODE:'1'}});
