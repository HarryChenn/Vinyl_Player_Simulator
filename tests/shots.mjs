// 截图：node tests/shots.mjs 名称=@/hash（普通页面）或 名称=专辑/版本序号:T[:视角[:秒]] …   例 deck=static-garden/2:3:top:8（秒>0 时开机放针并快进）
import { createRequire } from 'node:module';
import { execSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { preview } from 'vite';
const req = createRequire(import.meta.url); let pw; try { pw = req('playwright'); } catch { pw = req(execSync('npm root -g').toString().trim() + '/playwright'); }
const out = process.env.SMOKE_OUT ?? '.smoke'; mkdirSync(out, { recursive: true }); const [W, H] = (process.env.SIZE ?? '1200x750').split('x').map(Number);
const srv = await preview({ preview: { port: 4300 + process.pid % 500 } }), url = srv.resolvedUrls.local[0], b = await pw.chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
await Promise.all(process.argv.slice(2).map(async a => {
  const [n, r] = a.split('='); if (r[0] === '@') { const page = await b.newPage({ viewport: { width: W, height: H } }); await page.goto(url + '#' + r.slice(1)); await page.waitForTimeout(2500); await page.screenshot({ path: `${out}/${n}.png` }); await page.close(); return; }
  const [ap, T, view = 'auto', sec = '0'] = r.split(':'), [al, i] = ap.split('/'), page = await b.newPage({ viewport: { width: W, height: H } }); page.setDefaultTimeout(50000); page.on('pageerror', e => console.log(n, e.message));
  await page.goto(`${url}?debug#/play/demo/${al}/${al}-${i}`); await page.waitForFunction(() => !!window.stage?.record);
  await page.evaluate(([T, view, sec]) => { const s = window.stage; s.T = s.Tgoal = T; if (view === 'gate') s.toggleGate(); else if (view === 'back') s.turnSleeve(); else s.setView(view); s.warp(0.1); if (sec > 0) { s.cueTrack(0); s.warp(sec); } s.camInit = false; s.warp(2); }, [+T, view, +sec]);
  await page.waitForTimeout(900); await page.screenshot({ path: `${out}/${n}.png` }); await page.close();
})); await b.close(); await srv.close();
