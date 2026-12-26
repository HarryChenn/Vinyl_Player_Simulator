// 各段互不相干，同时跑；软件渲染很吃 CPU，最多四段一起，免得互相拖到超时
import { spawn } from 'node:child_process';
import { availableParallelism } from 'node:os';
const todo = ['tube', 'video', 'set', 'old', 'own', 'views', 'play', 'window', 'away', 'stall', 'tap', 'hand', 'shape', 'holo', 'touch', 'jump', 'top', 'hifi', 'ritual', 'day', 'catalog', 'pages'], codes = [];
const work = async () => { for (let p; (p = todo.shift());) codes.push(await new Promise(ok => spawn(process.execPath, ['tests/smoke.mjs', p], { stdio: 'inherit' }).on('exit', c => ok(c ?? 1)))); };
await Promise.all(Array.from({ length: Math.min(4, availableParallelism()) }, work));
process.exit(codes.some(Boolean) ? 1 : 0);
