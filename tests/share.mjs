// 分享链接时的预览图：npm run build && node tests/share.mjs → public/share.jpg。用虚构的唱片，不放真封面
import { createRequire } from 'node:module'; import { execSync } from 'node:child_process'; import { writeFileSync } from 'node:fs'; import { preview } from 'vite';
import { fakeApple, play } from './fake-apple.mjs';
const pw = createRequire(import.meta.url)(execSync('npm root -g').toString().trim() + '/playwright');
const srv = await preview({ preview: { port: 4391 + process.pid % 300 } }), b = await pw.chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] }), page = await b.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 2 });
await fakeApple(page.context()); await page.goto(srv.resolvedUrls.local[0] + '?debug#' + play(5460)); await page.waitForFunction(() => window.stage?.held === 1 && window.stage?.sleeve && document.querySelector('.deck .go'), null, { timeout: 60000 });
await page.evaluate(async () => {
  const s = window.stage, side = n => ({ name: n, tracks: [240, 200, 260, 230].map((duration, i) => ({ id: n + i, title: ['Morning Light', 'Second Floor', 'Paper Sleeve', 'Run-out'][i], duration })) });
  const look = { style: 'marble', colors: ['#e8662f', '#f7c59a'], opacity: 0.92, text: 'Orange marble' }, p = { id: 'x', year: '2026', country: '', label: 'Static Line', catno: 'SL 001', size: 12, rpm: 33, weight: 180, look, packaging: 'single', inner: 'white', sides: [side('A'), side('B')] };
  await s.setTurntable('walnut'); await s.rig.ready; await s.load({ id: 'x', source: 'picks', title: 'Side A', artist: 'Static Line', year: '2026', genre: '', palette: ['#1f3a5f', '#e8662f', '#f3e9d8'], pressings: [p] }, p);
  s.warp(3); s.T = s.Tgoal = 3; s.warp(1); s.cueTrack(1); s.warp(9); s.warp = () => {}; s.camera = () => {}; s.cam.clearViewOffset(); s.cam.fov = 30; s.cam.position.set(-3.6, 5.4, 8.6); s.cam.lookAt(-0.1, 0.95, -0.1); s.cam.updateProjectionMatrix(); s.cam.updateMatrixWorld();
});
await page.addStyleTag({ content: '.player > *:not(.gl){display:none!important}' }); await page.waitForTimeout(3000);
const png = await page.screenshot({ type: 'jpeg', quality: 86, scale: 'css' }); writeFileSync('public/share.jpg', png); await b.close(); await srv.close();
