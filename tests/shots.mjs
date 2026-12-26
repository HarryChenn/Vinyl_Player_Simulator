// 截图：node tests/shots.mjs 名称=@/hash（普通页面）或 名称=Discogs 专辑号/第几个版本:T[:视角[:秒]] …   例 deck=4805/2:3:top:8。APPLE=off 看连不上 Apple 时的样子（秒>0 时开机放针并快进）
import { createRequire } from 'node:module';
import { execSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { preview } from 'vite';
import { fakeApple, PICKS } from './fake-apple.mjs';
const req = createRequire(import.meta.url); let pw; try { pw = req('playwright'); } catch { pw = req(execSync('npm root -g').toString().trim() + '/playwright'); }
const out = process.env.SMOKE_OUT ?? '.smoke'; mkdirSync(out, { recursive: true }); const [W, H] = (process.env.SIZE ?? '1200x750').split('x').map(Number);
const srv = await preview({ preview: { port: 4300 + process.pid % 500 } }), url = srv.resolvedUrls.local[0], b = await pw.chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const fresh = async () => { const c = await b.newContext({ viewport: { width: W, height: H }, locale: process.env.LOC ?? 'zh-CN' }); if (process.env.APPLE === 'off') await c.route(/apple\.com|mzstatic/, r => r.abort()); else await fakeApple(c); return c.newPage(); };
await Promise.all(process.argv.slice(2).map(async a => {
  const [n, r] = a.split('='); if (r[0] === '@') { const page = await fresh(); await page.goto(url + '#' + r.slice(1)); await page.waitForTimeout(2500); await page.screenshot({ path: `${out}/${n}.png` }); await page.close(); return; }
  const [ap, T, view = 'auto', sec = '0'] = r.split(':'), [al, i] = ap.split('/'), page = await fresh(); page.setDefaultTimeout(50000); page.on('pageerror', e => console.log(n, e.message));
  await page.goto(`${url}?debug#/play/picks/${al}/${PICKS.find(a => a.id === al).ps[i - 1].id}`); await page.waitForFunction(() => !!window.stage?.record);
  await page.evaluate(async ([T, view, sec, process_tt]) => { const s = window.stage; s.T = s.Tgoal = T; if (process_tt) await s.setTurntable(process_tt); if (view === 'gate') s.toggleGate(); else if (view === 'dark') { s.toggleDark(); } else if (view === 'back') s.turnSleeve(); else if (['auto', 'top', 'needle', 'free'].includes(view)) s.setView(view); s.warp(0.1); if (sec > 0) { s.cueTrack(0); s.warp(sec); } s.camInit = false; s.warp(2); }, [+T, view, +sec, process.env.TT ?? '']);
  if (process.env.EVAL) console.log(n, await page.evaluate(process.env.EVAL));
  await page.waitForTimeout(+(process.env.WAIT ?? 900)); await page.screenshot({ path: `${out}/${n}.png` }); await page.close();
})); await b.close(); await srv.close();
