// 真实浏览器走一遍完整仪式。用法：npm run build && npm run smoke
import { createRequire } from 'node:module';
import { execSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { preview } from 'vite';
const req = createRequire(import.meta.url); let pw; try { pw = req('playwright'); } catch { pw = req(execSync('npm root -g').toString().trim() + '/playwright'); }
const out = process.env.SMOKE_OUT ?? '.smoke'; mkdirSync(out, { recursive: true });
const srv = await preview({ preview: { port: Number(process.env.PORT ?? 4199) } }), url = srv.resolvedUrls.local[0];
const b = await pw.chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] }), errs = [];
const page = await b.newPage({ viewport: { width: 760, height: 480 } }); page.on('pageerror', e => errs.push(e.message)); page.on('console', m => { if (m.type() === 'error' || /THREE|shader/i.test(m.text())) errs.push(m.text()); });
const shot = n => page.screenshot({ path: `${out}/${n}.png` }), ck = (c, m) => { if (!c) throw new Error('失败：' + m); console.log('✓', m); };
const st = f => page.evaluate(f), until = (f, t = 25000) => page.waitForFunction(f, null, { timeout: t, polling: 200 });
try {
  await page.goto(url + '?debug'); page.setDefaultTimeout(25000); await page.waitForSelector('.crate li'); await page.waitForTimeout(500); ck(await page.locator('.crate li').count() === 8, '示例目录 8 张');
  await page.fill('input[type=search]', '复刻室'); await page.waitForTimeout(300); ck(await page.locator('.crate li').count() === 2, '按厂牌搜索'); await page.fill('input[type=search]', '');
  await page.click('.crate li:nth-child(2) a'); await page.waitForSelector('.versions li'); await page.waitForTimeout(300); await page.selectOption('select[aria-label="胶色"]', '泼溅'); ck(await page.locator('.versions li').count() === 1, '按胶色筛选');
  await page.locator('button', { hasText: '收藏' }).click(); await page.click('text=放上唱机'); await until(() => !!window.stage?.sleeve); 
  await page.locator('button', { hasText: '拆开塑封' }).click(); await page.locator('button', { hasText: '抽出内袋' }).click(); await until(() => window.stage.T >= 1); await page.waitForTimeout(400);
  await page.locator('button', { hasText: '取出唱片' }).click(); await until(() => window.stage.T >= 2); 
  await page.locator('button', { hasText: '翻到 B 面' }).click(); await until(() => window.stage.flip === window.stage.flipGoal); ck(await st(() => window.stage.side) === 1, '翻到 B 面'); await page.locator('button', { hasText: '翻到 A 面' }).click(); await until(() => window.stage.flip === window.stage.flipGoal);
  await page.locator('button', { hasText: '放上唱盘' }).click(); await until(() => window.stage.T >= 3); 
  await page.locator('button', { hasText: '开始转动' }).click(); await page.locator('button', { hasText: '从头放针' }).click(); await until(() => window.stage.deck.down && window.stage.deck.spot.zone === 'track'); ck(true, '落针并进入第一曲'); 
  const rms = await page.evaluate(async () => { const n = window.stage.audio.analyser, d = new Float32Array(n.fftSize); let m = 0; for (let i = 0; i < 25; i++) { n.getFloatTimeDomainData(d); m = Math.max(m, Math.hypot(...d) / Math.sqrt(d.length)); await new Promise(r => setTimeout(r, 100)); } return m; }); if (rms <= 0.01) console.log(await page.evaluate(() => { const s = window.stage, a = s.audio; return JSON.stringify({ ctx: a.ctx.state, spot: s.deck.spot, down: s.deck.down, rate: s.deck.rate, v: [...a.voices].map(([i, v]) => [i, v.el.currentTime, v.el.paused, v.el.readyState, v.el.duration, v.gain.gain.value, v.el.error?.message]) }); })); ck(rms > 0.01, `有声音输出（RMS ${rms.toFixed(3)}）`);
  
  await page.locator('button', { hasText: '曲目与声音' }).click(); await page.waitForTimeout(300); await page.locator('button', { hasText: '曲目与声音' }).click();
  await page.locator('button', { hasText: '唱臂归位' }).click(); await until(() => window.stage.deck.atRest); await page.locator('button', { hasText: '收回包装' }).click(); await until(() => window.stage.T === 0); ck(true, '倒放收回包装');
  await page.goto(url + '?debug#/shelf'); await page.waitForSelector('.crate li'); ck(await page.locator('.crate li').count() === 2, '收藏和最近播放'); ck(!errs.length, '控制台没有错误 ' + errs.slice(0, 4).join(' | '));
} catch (e) { console.error(e.message, errs.slice(0, 5)); await shot('fail').catch(() => {}); process.exitCode = 1; } finally { await b.close(); await srv.close(); }
