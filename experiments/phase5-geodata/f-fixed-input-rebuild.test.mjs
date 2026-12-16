import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
execFileSync('python3',['-B',fileURLToPath(new URL('./f-fixed-input-rebuild-test.py',import.meta.url))],{stdio:'inherit'});
