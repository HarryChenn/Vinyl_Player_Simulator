// 真实浏览器走一遍，全部用鼠标在 3D 里拖。用法：npm run build && npm run smoke（分 pages / catalog / old / ritual / play / set / touch / views / hifi / day / shape 十一段，同时跑）
import { createRequire } from 'node:module';
import { execSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { preview } from 'vite';
import { fakeApple, PICKS, play, ROWS } from './fake-apple.mjs';
const req = createRequire(import.meta.url); let pw; try { pw = req('playwright'); } catch { pw = req(execSync('npm root -g').toString().trim() + '/playwright'); }
const out = process.env.SMOKE_OUT ?? '.smoke'; mkdirSync(out, { recursive: true });
const srv = await preview({ preview: { port: 4200 + process.pid % 700 } }), url = srv.resolvedUrls.local[0];
const b = await pw.chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] }), errs = [];
const ctx = await b.newContext({ viewport: { width: 760, height: 480 }, locale: 'zh-CN' }), page = await ctx.newPage(); await fakeApple(ctx); page.on('pageerror', e => errs.push(e.message)); page.on('console', m => { if (m.type() === 'error' || /THREE|shader/i.test(m.text())) errs.push(m.text()); });
const shot = n => page.screenshot({ path: `${out}/${part ?? ''}-${n}.png` }), ck = (c, m) => { if (!c) throw new Error('失败：' + m); console.log('✓', part, m); };
/** 只看手势和状态的几段用低分辨率画，快得多；看颜色和画面的几段照常画 */
const DBG = ['ritual', 'play', 'set', 'touch', 'pages', 'catalog', 'old'].includes(process.argv[2]) ? '?debug=fast' : '?debug';
const st = (f, a) => page.evaluate(f, a), until = (f, t = 25000) => page.waitForFunction(f, null, { timeout: t, polling: 150 });
const at = n => st(n => window.stage.spotOf(n), n), drag = async ([x, y], dx, dy) => { await page.mouse.move(x, y); await page.mouse.down(); for (let i = 1; i <= 6; i++) await page.mouse.move(x + dx * i / 6, y + dy * i / 6); await page.waitForTimeout(150); await page.mouse.up(); };
/** 一段时间里最响的一刻；back 表示一直听到收回包装为止 */
const loud = (ms, back = false) => page.evaluate(async ([ms, back]) => { const n = window.stage.audio.analyser; if (!n) return 0; const d = new Float32Array(n.fftSize); let m = 0; for (const end = performance.now() + ms; performance.now() < end && !(back && window.stage.T === 0);) { n.getFloatTimeDomainData(d); m = Math.max(m, Math.hypot(...d) / Math.sqrt(d.length)); await new Promise(r => setTimeout(r, 25)); } return m; }, [ms, back]);
const settle = async () => { await st(() => window.stage.warp(6)); await until(() => window.stage.T === window.stage.Tgoal && window.stage.flip === window.stage.flipGoal); await st(() => window.stage.warp(2)); };
const open = async h => { await page.goto(url + DBG + '#' + h); page.setDefaultTimeout(25000); await page.waitForFunction(id => window.stage?.pressing?.id === id && window.stage.held === 1 && !!window.stage.sleeve && !!document.querySelector('.deck .go'), h.split('/').pop(), { timeout: 40000, polling: 150 }); await settle(); };
// 一张 12 寸单碟彩胶
const DISC = play(4805, p => p.q === 1 && /\bred\b/i.test(p.t));
const PARTS = {
 async pages() {
  await page.goto(url + DBG); page.setDefaultTimeout(25000); await page.waitForSelector('.crate li'); await page.click('.tabs button:nth-child(2)'); await page.waitForTimeout(500); ck(await page.locator('.crate li').count() === PICKS.length, `精选 ${PICKS.length} 张`);
  await page.waitForFunction(n => { const l = [...document.querySelectorAll('.crate img.cover')]; l.forEach(i => { i.loading = 'eager'; }); return l.length === n && l.every(i => i.naturalWidth > 0); }, PICKS.length); ck(true, '精选每一张都有封面图，单曲也有');
  await page.fill('input[type=search]', '张国荣'); await page.waitForTimeout(300); ck((await page.locator('.crate li').first().innerText()).includes('張國榮'), '用简体别名搜到'); await page.fill('input[type=search]', 'Factory'); await page.waitForTimeout(300); ck((await page.locator('.crate li').allInnerTexts()).join().includes('Unknown Pleasures'), '按厂牌搜索'); await page.fill('input[type=search]', ''); await page.click('.tabs button:nth-child(2)');
  await page.click('.lang'); ck(await page.getAttribute('input[type=search]', 'placeholder') === 'What shall we play?' && await page.title() === 'Vinyl Simulator', '切到英文');
  await page.click('.crate li:nth-child(2) a'); await page.waitForSelector('.versions li'); await page.click('.versions li:nth-child(3) button'); ck(!/[\u4e00-\u9fff]/.test((await page.locator('.spec, .bar, .meta').allInnerTexts()).join('')), '英文界面的版本说明没有漏翻'); await page.click('.lang');
  await page.click('.pick .ic'); await page.click('.pick .go'); await until(() => !!window.stage?.sleeve && !!document.querySelector('.deck .go'));
  await page.goto(url + DBG + '#/shelf'); await page.waitForSelector('.crate li'); ck(await page.locator('.crate li').count() === 2, '收藏和最近播放');
  await ctx.route(/apple\.com|mzstatic/, r => r.abort()); await page.evaluate(() => { location.hash = '#/'; location.reload(); }); await page.click('.tabs button:nth-child(2)'); await page.waitForFunction(n => document.querySelectorAll('.crate canvas.cover').length === n, PICKS.filter(a => !a.mb).length); ck(true, '连不上 Apple 时用占位封面'); for (let i = errs.length; i--;) if (/ERR_FAILED/.test(errs[i])) errs.splice(i, 1);
 },
 async catalog() {
  await page.setViewportSize({ width: 1100, height: 760 }); await page.goto(url + DBG); page.setDefaultTimeout(25000); const li = page.locator('.crate li'), n = () => li.count(), h2 = () => page.locator('.search + .bar h2').innerText(), tab = t => page.locator('.tabs button', { hasText: t }).click();
  const num = async () => { await page.waitForTimeout(80); await until(() => /^[\d,.]+ ?万?张$/.test(document.querySelector('.search + .bar h2')?.textContent.replace(' 张', '张'))); const t = await h2(); return parseFloat(t.replace(/,/g, '')) * (/万/.test(t) ? 1e4 : 1); }, total = await num(); ck(total > 15000, `首页列出全部唱片（${total} 张）`); await shot('all');
  const a = await n(); for (let i = 0; i < 6; i++) { await page.mouse.wheel(0, 2500); await page.waitForTimeout(80); } await page.waitForFunction(x => document.querySelectorAll('.crate li').length > x, a); ck(await n() < 1000, `往下滚接着出（${a} → ${await n()} 张），不会一次全铺开`);
  const y = await page.evaluate(() => scrollY), one = li.nth(60); await one.scrollIntoViewIfNeeded(); const at0 = await page.evaluate(() => scrollY), href = await one.locator('a').getAttribute('href'), name = await one.locator('strong').innerText(); ck(y > 1000 && href.startsWith('#/album/discogs/'), '点目录里的唱片先到专辑页'); await one.locator('a').click();
  ck((await page.locator('h1').innerText()).length > 0, `专辑页马上有名字（${name}）`); await page.waitForSelector('.versions li'); ck(await page.locator('.versions li').count() === 3, '没有 token 也读到黑胶版本，CD 不算'); await page.waitForSelector('.songs li'); ck((await page.locator('.songs').innerText()).includes('First Song'), '列出这一版的曲目');
  await page.click('.versions li:nth-child(2) button'); ck((await page.locator('.spec h2').innerText()).includes('红胶'), '版本带胶色'); await shot('album');
  await page.goBack(); await page.waitForSelector('.crate li'); ck(Math.abs(await page.evaluate(() => scrollY) - at0) < 60, '退回来还在原来的位置');
  await tab('爵士'); const jazz = await num(); ck(jazz > 1000 && jazz < total && /kind of blue/i.test(await li.first().innerText()), `按流派看（爵士 ${jazz} 张）`); await page.selectOption('.search + .bar select', '1960'); ck(await num() < jazz && !/kind of blue/i.test((await li.allInnerTexts()).join()), '按年代筛'); await page.selectOption('.search + .bar select', ''); await tab('华语'); await num(); ck(/[\u4e00-\u9fff]/.test((await li.allInnerTexts()).join('')), '华语唱片');
  await page.fill('input[type=search]', 'beatles help'); await page.waitForTimeout(250); ck((await li.first().innerText()).includes('Help!'), '搜索马上出目录里的'); await page.waitForFunction(() => document.querySelector('.crate')?.textContent.includes('Found Online')); ck(true, '目录以外的接着从数据库里找来'); await page.fill('input[type=search]', '邓丽君'); await page.waitForTimeout(250); ck((await li.allInnerTexts()).some(t => /鄧麗君/.test(t)), '用简体搜到繁体');
  // 按歌手找：罗马字、简体都认得出；没登记黑胶的专辑也列出来，能打开
  for (const q of ['geshou ceshi', '测试歌手']) { await page.fill('input[type=search]', q); await page.waitForFunction(() => /黑膠專輯[^]*只有 CD/.test(document.querySelector('.crate')?.textContent)); } ck(!(await li.allInnerTexts()).join().includes('數位單曲'), '用别名和简体搜到歌手的全部专辑，没出过黑胶的单曲不列'); await shot('singer');
  await li.filter({ hasText: '只有 CD' }).locator('a').click(); await page.waitForSelector('.songs li'); ck(/CD Song 1/.test(await page.locator('.songs').innerText()) && await page.locator('.songs ol').count() === 2 && (await page.locator('.spec').innerText()).includes('曲目来自 MusicBrainz'), '没登记黑胶的专辑按普通黑胶打开，写明是估的');
  // 收藏 → 专辑页 → 唱机 → 退回同一版
  await page.goto(url + DBG + href); await page.waitForSelector('.songs li'); await page.click('.versions li:nth-child(3) button'); await page.click('.pick .ic'); await page.click('.nav a[href="#/shelf"]'); await li.first().locator('a').click(); await page.waitForSelector('.versions li'); ck(page.url().includes('#/album/') && await page.locator('.versions li:nth-child(3) button').getAttribute('aria-pressed') === 'true', '收藏里点开是专辑页，停在收藏的那一版'); await shot('kept');
  await page.waitForSelector('.songs li'); await page.click('.pick .go'); await until(() => !!window.stage?.sleeve && !!document.querySelector('.deck .go')); ck(await st(() => !!window.stage.cover && window.stage.pressing.look.style === 'translucent'), '选好才上唱机，封面贴在 3D 封套上'); await page.click('.top > .ic'); await page.waitForSelector('.versions li'); ck(await page.locator('.versions li:nth-child(3) button').getAttribute('aria-pressed') === 'true', '从唱机退回同一版');
  // 名单里带版本表的：不用 token、不等接口就列出来，曲目借 MusicBrainz 上最接近的一版
  const key = href.split('/')[3], find = { 'meta.json': '{"rows":0,"total":9,"per":512,"bins":1,"ids":1,"press":1}', 'p/0.txt': `>${key}\n901\t1977\tUK\tWarner\tK1\t1||LP,Album\n902\t2022\tUS\tWarner (2)\tR1\t2|Sea Blue Translucent|LP,Album,Reissue` };
  await ctx.route('**/find/**', r => { const f = find[r.request().url().split('/find/')[1]]; return r.fulfill(f ? { body: f, contentType: 'text/plain' } : { contentType: 'text/html', body: '' }); }); await page.goto('about:blank'); await page.goto(url + DBG + href); await page.waitForSelector('.versions li'); ck(await page.locator('.versions li').count() === 2, '没有 token 也能列出名单里的版本'); await page.click('.versions li:nth-child(2) button'); await page.waitForFunction(() => /First Song/.test(document.querySelector('.songs')?.textContent)); const spec = await page.locator('.spec').innerText(); ck(/半透明海蓝胶/.test(spec) && /Warner R1/.test(spec) && /曲目来自 MusicBrainz/.test(spec) && await page.locator('.songs ol').count() <= 4, '胶色、厂牌读得出来，曲目写明借自哪里'); await ctx.unroute('**/find/**'); await ctx.route('**/find/**', r => r.fulfill({ contentType: 'text/html', body: '' }));
  // 两边都没有编号的：曲目取 Apple 的同名专辑，并写明是估的
  await page.goto(url + DBG + '#/album/discogs/' + ROWS.find(x => !x[5] && x[4] >> 15 & 1)[0]); await page.waitForSelector('.songs li'); ck(await page.locator('.songs ol').count() === 4 && (await page.locator('.spec').innerText()).includes('先按普通黑胶显示'), '查不到黑胶资料时用同名专辑的曲目，写明分面是估的'); await shot('guess');
  await page.goto(url + DBG + href); await page.waitForSelector('.all .fine'); await page.click('.all .fine .text'); await page.fill('#tok', 'abc'); await page.click('.token .primary'); await page.waitForFunction(() => document.querySelector('h1')?.textContent === 'Discogs Album' && document.querySelectorAll('.versions li').length === 4); ck(true, '填了 token 改从 Discogs 取版本'); await page.waitForFunction(() => document.querySelector('.songs')?.textContent.includes('Discogs Song')); ck(true, 'Discogs 的曲目');
  await page.goto(url + DBG + '#/'); await page.fill('input[type=search]', 'loose release'); await page.waitForFunction(() => /Found on Discogs[^]*Loose Release|Loose Release[^]*Found on Discogs/.test(document.querySelector('.crate')?.textContent)); await li.filter({ hasText: 'Loose Release' }).locator('a').click(); await page.waitForFunction(() => document.querySelector('.songs')?.textContent.includes('Discogs Song')); ck((await page.locator('.spec').innerText()).includes('日本'), 'Discogs 上没归到专辑的单独发行也能打开');
 },
 async ritual() {
  await open(DISC);
  // 三步都是手到哪、东西到哪：拖的途中，东西在屏幕上走的距离和鼠标一样
  const px = k => st(k => { const s = window.stage, v = s[k].position.clone().project(s.cam); return [(v.x + 1) / 2 * innerWidth, (1 - v.y) / 2 * innerHeight]; }, k), hold = async ([x, y], dx, dy, k) => { await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x + dx / 4, y + dy / 4); await page.waitForTimeout(80); const a = await px(k); await page.mouse.move(x + dx, y + dy, { steps: 4 }); await page.waitForTimeout(80); const b = await px(k); return [b[0] - a[0], b[1] - a[1], dx * 0.75]; };
  let m = await hold(await at('pull'), 160, 0, 'inner'); ck(Math.abs(m[0] - m[2]) < 14, `往右拖内袋，跟着手走（鼠标 ${m[2]}，内袋 ${m[0].toFixed()}）`); await page.mouse.up(); await settle(); ck(await st(() => window.stage.T) === 1 && await st(() => window.stage.sleeve.position.z) < 0, '松手后封套靠到墙边，内袋留在手里');
  m = await hold(await at('take'), 160, 0, 'record'); ck(Math.abs(m[0] - m[2]) < 14, `再往右抽唱片，跟着手走（鼠标 ${m[2]}，唱片 ${m[0].toFixed()}）`); await page.mouse.up(); await settle(); ck(await st(() => window.stage.T) === 2, '唱片拿在手里');
  m = await hold(await at('seat'), 140, 0, 'record'); ck(Math.abs(m[0] - m[2]) < 14 && await st(() => window.stage.side) === 0, `拿出来后往右拖，唱片还是跟着手往右（鼠标 ${m[2]}，唱片 ${m[0].toFixed()}），不会翻面`); await shot('hand'); await page.mouse.up(); await settle(); ck(await st(() => window.stage.T) === 2, '没拖到唱机上，松手回到手里');
  await page.mouse.click(...await at('seat')); await settle(); ck(await st(() => window.stage.side) === 1, '点一下翻到 B 面'); await page.mouse.click(...await at('seat')); await settle(); ck(await st(() => window.stage.side) === 0, '再点一下翻回 A 面');
  await drag(await at('seat'), 60, 110); await until(() => window.stage.T >= 3); await settle(); ck(true, '拖到唱机上，松手放上唱盘');
  // 一口气往右：抽出来不松手，接着就能走到唱盘上
  await st(() => { const s = window.stage; s.goto(1); s.warp(8); }); { const [x, y] = await at('take'); await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x + 230, y, { steps: 8 }); await until(() => window.stage.T >= 2); await page.mouse.move(x + 80, y + 170, { steps: 8 }); await page.waitForTimeout(150); await page.mouse.up(); } await until(() => window.stage.T >= 3); await settle(); ck(true, '抽出来不松手，直接放上唱盘');
  await page.waitForTimeout(600); const quiet = await loud(500); await st(() => void window.stage.goto(2)); await until(() => window.stage.T === 2); await st(() => void window.stage.goto(0)); const slide = await loud(20000, true); await until(() => window.stage.T === 0); ck(slide > 0.002 && slide > quiet * 3, `装回时有纸的摩擦声，静止时没有（${slide.toFixed(4)} / ${quiet.toFixed(4)}）`);
  await st(() => void window.stage.putAway()); await until(() => window.stage.T === 0); ck(true, '收回封套');
 },
 async play() {
  await open(DISC); await st(() => { const s = window.stage; s.T = s.Tgoal = 3; s.warp(3); });
  await page.mouse.click(...await at('start')); await until(() => window.stage.deck.rpm > 33); ck(true, '点唱机上的启动键'); await until(() => window.stage.pressing.sides[0].tracks.every(t => t.audioDuration === 30)); ck(true, '试听自动配好');
  const a = await at('arm'); await page.mouse.move(...a); await page.mouse.down(); await until(() => window.stage.deck.lift > 0.9); let n = 0; while (await st(() => window.stage.deck.armR) > 1.35 && n++ < 60) { await page.mouse.move(a[0] - n * 4, a[1]); await page.waitForTimeout(40); }
  await until(() => document.querySelector('.tag.show')?.textContent.includes('A1')); await shot('arm'); await page.mouse.up(); await until(() => window.stage.deck.down && window.stage.deck.spot.zone === 'track'); ck(true, '拖唱针到唱片上，松手落针');
  const rides = await st(() => { const s = window.stage, v = []; for (let i = 0; i < 60; i++) { s.warp(1 / 30); v.push(s.ride()); } return [Math.min(...v), Math.max(...v)]; }); ck(rides[1] - rides[0] > 0.0005 && rides[1] - rides[0] < 0.03, `唱臂随盘面起伏（${((rides[1] - rides[0]) * 100).toFixed(2)} mm）`);
  const rms = await page.evaluate(async () => { const n = window.stage.audio.analyser, d = new Float32Array(n.fftSize); let m = 0, vu = 0; for (let i = 0; i < 25; i++) { n.getFloatTimeDomainData(d); m = Math.max(m, Math.hypot(...d) / Math.sqrt(d.length)); vu = Math.max(vu, window.stage.audio.meter().l); await new Promise(r => setTimeout(r, 100)); } window.VU = vu; return m; }); ck(rms > 0.01, `有声音输出（RMS ${rms.toFixed(3)}）`); ck(await st(() => window.VU) > 0.01, '功放表头跟着音乐走');
  await page.mouse.move(300, 200); await st(() => { const s = window.stage; const v = s.record.position.clone(); v.x -= 0.9; v.project(s.cam); window.P = [(v.x + 1) / 2 * innerWidth, (1 - v.y) / 2 * innerHeight]; }); const q = await st(() => window.P); await page.mouse.move(...q); await page.mouse.down(); await until(() => window.stage.deck.rpm < 1); await page.mouse.up(); await until(() => window.stage.deck.rpm > 33); ck(true, '手按住唱片停转，松开继续');
  await page.mouse.click(...await at('lever')); await until(() => window.stage.deck.lift > 0.9); ck(true, '点抬臂杆抬针');
 },
 /** 整首：名单、搜索、专辑页、真标芯、从头放到尾；取不到时说清楚，能再取 */
 async old() {
  await page.goto(url + DBG); page.setDefaultTimeout(25000); await page.waitForSelector('.crate li'); await page.click('.tabs button:nth-child(3)'); await page.waitForSelector('.crate .bag img'); const all = await page.locator('.search + .bar h2').innerText(); ck(/^\d,\d{3} 张$/.test(all), `“整首”一类 ${all}`);
  ck((await page.locator('.lead').innerText()).includes('Internet Archive'), '写明录音从哪里来'); await page.selectOption('.bar select', '爵士'); ck(await page.locator('.search + .bar h2').innerText() !== all, '能按流派挑'); await shot('list');
  await page.fill('input[type=search]', 'caruso'); await page.waitForFunction(() => [...document.querySelectorAll('.crate a')].some(a => a.hash.startsWith('#/album/archive/') && /Caruso/.test(a.textContent))); ck(true, '搜人名也能搜到老唱片');
  const id = await page.evaluate(() => [...document.querySelectorAll('.crate a')].find(a => a.hash.startsWith('#/album/archive/')).hash.split('/').pop()); await page.click(`.crate a[href="#/album/archive/${id}"]`); await page.waitForSelector('.songs li:nth-child(1)'); await page.waitForFunction(() => document.querySelectorAll('.songs li').length === 2);
  ck((await page.locator('.spec').innerText()).startsWith('虫胶') && (await page.locator('.meta').innerText()).includes('Internet Archive') && !await page.locator('.versions').count(), '专辑页写虫胶、78 转，连到原条目'); await page.click('.lang'); ck(!/[\u4e00-\u9fff]/.test((await page.locator('.spec, .meta').allInnerTexts()).join('')), '英文界面没有漏翻'); await page.click('.lang');
  // 录音先断着：转起来、落针后说明没取到；再取一次就有声音
  await page.route('**/download/**.mp3', r => r.abort()); await page.click('.pick .go'); await until(() => !!window.stage?.sleeve && !!document.querySelector('.deck .go')); await until(() => window.stage.photos.filter(Boolean).length === 2); ck(true, '两面都贴上了真标芯');
  await settle(); await st(() => { const s = window.stage; s.T = s.Tgoal = 3; s.warp(1); s.setSpeed(78); s.toggleMotor(); s.warp(2); s.cueTrack(0); s.warp(3); }); await until(() => /录音没有取到/.test(document.querySelector('.toast').textContent)); ck(true, '取不到录音时说明原因');
  await page.unroute('**/download/**.mp3'); errs.length = 0; await page.click('.cluster .ic:last-child'); await page.click('.own button'); await until(() => window.stage.T === 0 && window.stage.pressing?.sides.every(s => s.tracks[0].audioUrl?.startsWith('blob:'))); ck(true, '点“再取一次”，两面的整首都取下来了'); await page.keyboard.press('Escape');
  await until(() => !!document.querySelector('.deck .go')); await settle(); await st(() => { window.stage.setTurntable('horn'); return window.stage.rig.ready; }); await page.click('.deck .go'); ck(await st(async () => { const s = window.stage; for (let i = 0; i < 600 && !s.deck.down; i++) { s.warp(0.3); await new Promise(r => setTimeout(r, 25)); } return s.deck.down && s.deck.speed === 78; }), '留声机上自动放，78 转'); ck(await loud(2500) > 0.01, '整首有声音'); ck((await page.locator('.deck .info').innerText()).includes('A1'), '写着放到哪里'); await shot('horn');
  ck(await st(async () => { const s = window.stage, g = s.deck.groove; s.deck.armR = g.dims.locked + 0.004; for (let i = 0; i < 900 && !(s.side === 1 && s.deck.down); i++) { s.warp(0.3); await new Promise(r => setTimeout(r, 25)); } return s.side === 1 && s.deck.down; }), 'A 面放完接着放 B 面');
 },
 /** 双碟：翻面、换碟、点歌、整套放下去 */
 async set() {
  await open(play(556257, p => p.q === 2)); const run = f => st(async f => { const ok = new Function('s', 'return ' + f); for (let i = 0; i < 600 && !ok(window.stage); i++) { window.stage.warp(0.4); await new Promise(r => setTimeout(r, 25)); } return ok(window.stage); }, f), end = () => st(() => { const s = window.stage, g = s.deck.groove; s.deck.armR = g.dims.locked + 0.004; s.warp(1); }), side = () => st(() => window.stage.side);
  ck(await st(() => window.stage.bags.length === 2 && window.stage.bags[1].position.x > window.stage.bags[0].position.x), '双碟封套里露出两张内袋');
  const mate = () => st(() => { const s = window.stage, i = s.bags.findIndex(b => b !== s.inner), v = s.record.position.clone().set(s.inner.userData.w / 2 - 0.03, 0.2, 0); s.bags[i].updateMatrixWorld(); s.bags[i].localToWorld(v).project(s.cam); return [(v.x + 1) / 2 * innerWidth, (1 - v.y) / 2 * innerHeight]; });
  await drag(await mate(), 200, 0); await settle(); ck(await st(() => window.stage.T === 1 && window.stage.discIndex === 1), '抓着后面那张往右抽，出来的就是第二张');
  await page.mouse.move(...await mate()); await page.waitForTimeout(200); ck((await page.locator('.tip.show').innerText()).includes('A/B'), '封套靠墙时，指着露出来的那张会写明是 A/B'); await page.mouse.click(...await mate()); ck(await run('s.T === 2 && !s.auto && s.discIndex === 0'), '点一下就换成那一张，拿在手里');
  // 自动放：四面一路放下去，放完停下
  await page.click('.deck .go'); ck(await run('s.deck.down && s.deck.spot.track === 0') && await side() === 0, '自动播放，A 面落针');
  await end(); ck(await run('s.side === 1 && s.deck.down') && await st(() => window.stage.T) === 3, 'A 面放完，自己翻到 B 面接着放'); await end(); ck(await run('s.side === 2 && s.deck.down'), 'B 面放完，自己换第二张'); await shot('c');
  await page.click('.cluster .ic:last-child'); ck(await page.locator('.sides section').count() === 4 && await page.locator('.sides .now').count() === 1, '面板里四面的曲目都在'); await page.click('.sides section:nth-child(2) li:nth-child(2) button'); ck(await run('s.side === 1 && s.deck.down && s.deck.spot.track === 1'), '点 B 面第二首：换碟、翻面，落针到那首'); await page.keyboard.press('Escape');
  await st(() => void window.stage.playAt(3)); ck(await run('s.side === 3 && s.deck.down'), '到 D 面'); await end(); ck(await run('!s.cont && s.deck.atRest && s.deck.rpm < 1'), '整套放完，唱臂归位、停转'); ck(await run('s.next() === "store"'), '接下来提示收回封套');
  // 自己动手放：放完一面提示翻面，点唱片就翻
  await st(() => void window.stage.swap(0)); await run('s.T === 2 && !s.auto'); await st(() => { const s = window.stage; s.goto(3); s.warp(4); s.cueTrack(0); }); await run('s.deck.down'); await end(); ck(await st(() => window.stage.next()) === 'lift', '自己放时，放完停在尾槽，等你抬唱臂'); await st(() => window.stage.doNext()); ck(await run('s.next() === "flip"'), '唱臂放回去，提示翻面');
  await page.mouse.click(...await at('flip')); ck(await run('s.side === 1 && s.flip === s.flipGoal && !s.auto') && await st(() => window.stage.T) === 3, '点一下盘上的唱片，翻到 B 面'); await st(() => window.stage.cueTrack(0)); await run('s.deck.down'); await end(); await st(() => window.stage.doNext()); ck(await run('s.next() === "swap"'), 'B 面放完，提示换下一张');
 },
 async views() {
  await open(DISC); await st(() => { const s = window.stage; s.T = s.Tgoal = 3; s.cueTrack(0); s.warp(3); }); await until(() => window.stage.deck.down && window.stage.deck.rpm > 33);
  { const off = await st(() => !window.stage.focus.shot); await st(() => { window.stage.setView('needle'); window.stage.warp(3); }); await page.waitForFunction(() => !!window.stage.focus.shot); ck(off && await st(() => window.stage.r.getContext().getError()) === 0, '针尖视角才有景深，没有图形错误'); await st(() => { window.stage.setView('auto'); window.stage.warp(3); }); }
  await drag([30, 200], 120, 20); ck(await st(() => window.stage.view) === 'free', '拖空白处转视角'); await page.click('.cluster .ic:nth-last-child(3)');
  await page.click('.deck .go'); await until(() => window.stage.deck.atRest && window.stage.deck.rpm < 1); ck(true, '停下，唱臂归位'); await settle();
  await page.click('.cluster .ic:nth-last-child(2)'); await page.click('.decks li:nth-child(2) button'); ck(await st(() => window.stage.state().table.id) === 'walnut', '看图换唱机'); await page.keyboard.press('Escape'); await page.waitForTimeout(100);
 },
 async touch() {
  await open(DISC); await st(() => { const s = window.stage; s.T = s.Tgoal = 3; s.warp(3); }); const px = (x, y, z) => page.evaluate(v => { const s = window.stage, p = s.record.position.clone().set(...v).project(s.cam); return [(p.x + 1) / 2 * innerWidth, (1 - p.y) / 2 * innerHeight]; }, [x, y, z]);
  // 按住键：键帽沉下去，松手弹回并开机
  await page.mouse.move(...await at('start')); await page.mouse.down(); await page.waitForTimeout(300); const dip = await st(() => { const s = window.stage; let y = 0; s.rig.root.traverse(o => { if (o.userData.name === 'start') y = o.parent.position.y; }); return y; }); await page.mouse.up(); await until(() => window.stage.deck.motor); ck(dip < -0.015, `按住启动键，键帽下沉（${(dip * 100).toFixed(1)} mm）`);
  await page.mouse.click(...await at('start')); await until(() => window.stage.deck.rpm === 0);
  // 不开电机，用手拨唱盘边
  const a0 = await st(() => window.stage.deck.angle), P = [1.58, 1.28, 0], path = await Promise.all([0, 0.12, 0.24, 0.36, 0.48, 0.6].map(k => px(Math.cos(0.5 + k) * P[0], P[1], Math.sin(0.5 + k) * P[0]))); await page.mouse.move(...path[0]); await page.mouse.down(); for (const q of path.slice(1)) { await page.mouse.move(...q); await page.waitForTimeout(40); } const a1 = await st(() => window.stage.deck.angle); await page.mouse.up(); const da = (a1 - a0 + Math.PI * 4) % (Math.PI * 2); ck(Math.abs(da - 0.6) < 0.08, `手拨唱盘，转过的角度跟手一致（${da.toFixed(2)} / 0.60）`);
  // 推杆经过中点会卡住
  ck(await st(() => { const s = window.stage; s.setPitch(0.03); s.setPitch(0.0045); return s.deck.pitch; }) === 0, '音高推杆在中点有卡位'); await st(() => window.stage.setPitch(0));
  // 转到房间里：点落地灯开灯，点柜子里的唱片换一张
  await st(() => { const s = window.stage; s.setView('free'); s.ctl.enabled = false; s.camera = () => {}; s.cam.position.set(-4, 7, 9); s.cam.lookAt(14.6, 6, 22.6); s.cam.updateMatrixWorld(); }); await page.mouse.click(...await px(14.6, 6.8, 22.6)); await until(() => window.stage.bulb > 0.8); ck(true, '点落地灯，灯亮'); await shot('lamp');
  await st(() => { const s = window.stage; s.cam.position.set(0, 3, 14); s.cam.lookAt(-1, -1.5, 2); s.cam.updateMatrixWorld(); }); await page.mouse.click(...await px(-5, -2.4, 2.8)); await page.waitForSelector('.crates li'); ck(true, '点柜子里的唱片，打开自己的唱片');
  await st(() => { window.same = window.stage; window.was = window.stage.album.title; }); await page.click('.crates li:nth-child(3) a'); await until(() => window.stage.album.title !== window.was && window.stage.held === 1 && document.querySelector('.deck .go')); ck(await st(() => window.same === window.stage && window.stage.T === 0 && document.querySelector('.info strong').textContent === window.stage.album.title), '挑一张：旧的收好，新的拿上来，唱机和房间不重搭');
 },
 async hifi() {
  await page.setViewportSize({ width: 1000, height: 540 }); await open(play(2815, p => /green translucent/i.test(p.t)));
  // 手持半透明绿胶，看它在桌面上的影子：比旁边的桌面更绿，换算时把唱片本身和唱机藏起来
  const hue = await st(() => { const s = window.stage, V = s.record.position.constructor, gl = s.r.getContext(), px = new Uint8Array(4); s.T = s.Tgoal = 2; s.warp(2); const hide = [s.rig.root, s.hifi.root, s.sleeve, s.inner]; hide.forEach(o => { o.visible = false; });
    const key = s.scene.children.find(o => o.isDirectionalLight && o.castShadow), L = key.position.clone().sub(key.target.position).normalize(), p = s.record.localToWorld(new V(0, 0, 1.1)); p.addScaledVector(L, -p.y / L.y); s.record.updateMatrixWorld(); const cam = s.cam.clone(); cam.position.set(p.x + 1, 6, p.z + 5); cam.lookAt(p); cam.updateMatrixWorld();
    const look = q => { const v = q.clone().project(cam), c = s.r.domElement; s.stain.follow(s.record, s.light); s.r.shadowMap.needsUpdate = true; s.r.render(s.scene, cam); gl.readPixels((v.x + 1) / 2 * c.width, (v.y + 1) / 2 * c.height, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); return [...px]; }; const a = look(p), b = look(p.clone().add(new V(2.4, 0, 0.6))); hide.forEach(o => { o.visible = true; }); return { a, b }; });
  ck(hue.a[1] / hue.a[0] > hue.b[1] / hue.b[0] * 1.15, `半透明绿胶的影子是绿的（影子 ${hue.a.slice(0, 3)}，桌面 ${hue.b.slice(0, 3)}）`);
  const b = await st(() => window.stage.state().volume); await drag(await at('vol'), -60, 40); const c = await st(() => window.stage.state().volume); ck(c < b - 0.05, `拖功放旋钮调小音量（${b} → ${c.toFixed(2)}）`); await shot('hifi');
  ck(await st(() => ['case', 'horn'].map(id => { window.stage.setTurntable(id); return window.stage.hifi; }).every(h => !h)), '手提箱和留声机自己出声，不配音箱'); await st(() => window.stage.setTurntable('direct')); ck(await st(() => window.stage.r.getContext().getError()) === 0, '没有图形错误');
 },
 async day() {
  await page.setViewportSize({ width: 900, height: 520 }); await open(DISC); await st(() => { const s = window.stage; s.T = s.Tgoal = 3; s.warp(3); }); const hour = () => st(() => window.stage.state().hour), near = (a, b, d = 0.2) => Math.abs(a - b) < d;
  // 整幅画面的平均颜色
  const mean = () => st(() => { const s = window.stage; s.warp(4); s.reflect(true); s.stain.follow(s.record, s.light); s.r.shadowMap.needsUpdate = true; s.r.render(s.scene, s.cam); const gl = s.r.getContext(), w = gl.drawingBufferWidth, h = gl.drawingBufferHeight, p = new Uint8Array(w * h * 4), m = [0, 0, 0]; gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, p); for (let i = 0; i < p.length; i += 4) for (const k of [0, 1, 2]) m[k] += p[i + k]; return m.map(v => Math.round(v / w / h)); });
  ck(near(await hour(), 10.5), '默认是现在的时间'); const noon = await mean();
  await ctx.clock.setFixedTime(new Date(2026, 5, 1, 17, 30)); await until(() => Math.abs(window.stage.hour - 17.5) < 0.1); const dusk = await mean(); await shot('dusk');
  ck(dusk[0] / dusk[2] > noon[0] / noon[2] * 1.2, `傍晚的光更暖（${noon} → ${dusk}）`);
  await ctx.clock.setFixedTime(new Date(2026, 5, 1, 22, 0)); await until(() => window.stage.light.lamp === 1); const night = await mean(); ck(night[1] < noon[1] * 0.7, `到了晚上自己变暗、开灯（${night}）`); await shot('night');
  await page.click('.cluster .ic:last-child'); ck(await page.locator('.panel input[type=range]').count() === 1 && !/品相|时间/.test(await page.locator('.panel').innerText()), '面板里只有音量，没有品相和时间'); ck(await st(() => window.stage.r.getContext().getError()) === 0, '没有图形错误');
 },
 async shape() {
  await page.goto(url + DBG + '#/album/picks/105024'); page.setDefaultTimeout(25000); await page.waitForSelector('.versions li'); ck((await page.locator('.spec').innerText()).includes('心形'), '版本页写明外形，先展示心形那版'); await shot('album');
  await page.setViewportSize({ width: 900, height: 520 }); await open(play(105024, p => /heart/i.test(p.t))); await st(() => { const s = window.stage; s.T = s.Tgoal = 2; s.warp(2); });
  // 心形影子：瓣里染红，同样远的凹口上方不染
  const c = await st(() => { const s = window.stage, V = s.record.position.constructor, gl = s.r.getContext(), px = new Uint8Array(4), hide = [s.rig.root, s.hifi.root, s.sleeve, s.inner]; hide.forEach(o => { o.visible = false; });
    const key = s.scene.children.find(o => o.isDirectionalLight && o.castShadow), L = key.position.clone().sub(key.target.position).normalize(); s.record.updateMatrixWorld();
    const look = (x, z) => { const p = s.record.localToWorld(new V(x, 0, z)); p.addScaledVector(L, -p.y / L.y); const cam = s.cam.clone(); cam.position.set(p.x + 1, 6, p.z + 5); cam.lookAt(p); cam.updateMatrixWorld(); s.stain.follow(s.record, s.light); s.r.shadowMap.needsUpdate = true; s.r.render(s.scene, cam); const v = p.project(cam), e = s.r.domElement; gl.readPixels((v.x + 1) / 2 * e.width, (v.y + 1) / 2 * e.height, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); return px[0] / px[2]; };
    const o = { lobe: look(0.66, -0.75), notch: look(0, -1.0) }; hide.forEach(x => { x.visible = true; }); return o; });
  ck(c.lobe > c.notch * 1.15, `影子是心形的（瓣里红/蓝 ${c.lobe.toFixed(2)}，凹口 ${c.notch.toFixed(2)}）`);
  await st(() => { const s = window.stage; s.T = s.Tgoal = 3; s.warp(1); s.cueTrack(0); s.warp(8); }); await until(() => window.stage.deck.down); const r = await st(() => window.stage.deck.armR); ck(r < 0.8, `针落在心形里面的圆形声槽上（半径 ${(r * 10).toFixed(1)} 厘米）`); await shot('heart');
  await open(play(7315, p => /hologram/i.test(p.t))); await st(() => { const s = window.stage; s.T = s.Tgoal = 3; s.warp(1); });
  // 引带空白环上的最亮、最艳的颜色；换面、转动唱片时要变
  const ring = () => st(() => { const s = window.stage, V = s.record.position.constructor, gl = s.r.getContext(), px = new Uint8Array(4), e = s.r.domElement; s.record.updateMatrixWorld(); s.stain.follow(s.record, s.light); s.r.shadowMap.needsUpdate = true; s.r.render(s.scene, s.cam); const o = [];
    for (let i = 0; i < 240; i++) { const a = i / 240 * Math.PI * 2, v = new V(Math.cos(a) * 0.62, s.record.userData.half, Math.sin(a) * 0.62); s.record.localToWorld(v.setY(v.y * (s.side % 2 ? -1 : 1))).project(s.cam); gl.readPixels((v.x + 1) / 2 * e.width, (v.y + 1) / 2 * e.height, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); o.push(Math.max(px[0], px[1], px[2]) - Math.min(px[0], px[1], px[2])); } return o; });
  const vivid = l => l.filter(x => x > 40).length, A = vivid(await ring()); await st(() => { const s = window.stage; s.flip = s.flipGoal = Math.PI; s.faceUp(); s.warp(1); }); const B = await ring(); await shot('holo'); await st(() => { window.stage.deck.angle += 0.5; window.stage.warp(0.02); }); const C = await ring();
  ck(vivid(B) > A + 8, `全息只在 B 面（鲜艳的点 A 面 ${A}、B 面 ${vivid(B)}）`); ck(B.filter((x, i) => Math.abs(x - C[i]) > 25).length > 8, '转动唱片，全息跟着变');
  await open(play(115927, p => /laser/i.test(p.t))); await st(() => { const s = window.stage; s.T = s.Tgoal = 3; s.flip = s.flipGoal = Math.PI; s.faceUp(); s.warp(1); }); await page.waitForTimeout(600); await shot('laser'); ck(await st(() => window.stage.r.getContext().getError()) === 0, '激光刻纹，没有图形错误');
 },
};
const part = process.argv[2];
try {
  await PARTS[part](); ck(!errs.length, '控制台没有错误 ' + errs.slice(0, 4).join(' | '));
} catch (e) { console.error(e.message, errs.slice(0, 5), await st(() => { const s = window.stage; return s && JSON.stringify({ T: s.T, G: s.Tgoal, flip: s.flip, side: s.side, armR: s.deck.armR, lift: s.deck.lift, m: s.deck.motor, v: s.view }); }).catch(() => '')); await shot('fail').catch(() => {}); process.exitCode = 1; } finally { await b.close(); await srv.close(); }
