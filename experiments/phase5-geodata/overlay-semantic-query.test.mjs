import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
execFileSync('python3',['-B',fileURLToPath(new URL('./overlay-semantic-query-test.py',import.meta.url))],{stdio:'inherit'});
