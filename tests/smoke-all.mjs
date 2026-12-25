import { spawn } from 'node:child_process';
const codes = await Promise.all(['pages', 'ritual', 'play', 'views', 'hifi', 'day'].map(p => new Promise(ok => spawn(process.execPath, ['tests/smoke.mjs', p], { stdio: 'inherit' }).on('exit', c => ok(c ?? 1)))));
process.exit(codes.some(Boolean) ? 1 : 0);
