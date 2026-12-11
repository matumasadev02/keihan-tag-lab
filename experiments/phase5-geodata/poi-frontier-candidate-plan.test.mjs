import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
execFileSync('python3',['-B',fileURLToPath(new URL('./poi-frontier-candidate-plan-test.py',import.meta.url))],{stdio:'inherit',env:{...process.env,PYTHONDONTWRITEBYTECODE:'1'}});
