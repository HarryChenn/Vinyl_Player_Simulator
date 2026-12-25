// 把 Discogs 上出过黑胶的专辑名单整份取下来，给搜索用：DISCOGS_TOKEN=… node tools/fetch-all.mjs 缓存目录（云端由代理带 token）
// 可以随时停，再跑会接着取。取完用 tools/pack-find.mjs 收成名单和版本表。
// 名单按年份、收藏人数从多到少取；一次搜索最多翻 100 页，超出的年份再按国家细分。rows.ndjson 是专辑，versions.ndjson 是版本。
import { appendFileSync, createWriteStream, existsSync, mkdirSync, readFileSync } from 'node:fs';
const dir = process.argv[2]; mkdirSync(dir, { recursive: true }); const data = `${dir}/rows.ndjson`, log = `${dir}/done.txt`;
const FEW = Number(process.env.FEW ?? 3), sleep = ms => new Promise(r => setTimeout(r, ms)), auth = process.env.DISCOGS_TOKEN ? { Authorization: `Discogs token=${process.env.DISCOGS_TOKEN}` } : {};
const done = new Map((existsSync(log) ? readFileSync(log, 'utf8').trim().split('\n').filter(Boolean) : []).map(l => { const [k, n, have] = l.split('\t'); return [k, { n: +n, have: +have }]; }));
let next = 0, count = 0; const turn = async () => { const t = Math.max(Date.now(), next); next = t + 1060; await sleep(t - Date.now()); }, out = createWriteStream(data, { flags: 'a' }), vers = createWriteStream(`${dir}/versions.ndjson`, { flags: 'a' });
const FLAGS = { Cantopop: 'z', Mandopop: 'z', 'J-pop': 'j', 'City Pop': 'j', 'Kayōkyoku': 'j', 'J-Rock': 'j' };
/** 取一页；返回这页有几条、最后一条有多少人收藏 */
async function page(type, q, p) {
  const key = `${type}|${q}|${p}`; if (done.has(key)) return done.get(key);
  for (let i = 0; i < 20; i++) {
    await turn(); const r = await fetch(`https://api.discogs.com/database/search?type=${type}&format=Vinyl&sort=have&sort_order=desc&per_page=100&page=${p}&${q}`, { headers: { 'User-Agent': 'VinylPlayerSimulator/0.1', ...auth }, signal: AbortSignal.timeout(30000) }).catch(() => null);
    if (r?.status === 404) return { n: 0, have: 0 }; const j = r?.ok ? await r.json().catch(() => null) : null; if (!j) { await sleep(r?.status === 429 ? 10000 : 2000); continue; }
    const l = j.results; if (type === 'release') for (const x of l) vers.write(JSON.stringify([x.id, x.master_id || 0, /^\d{4}/.exec(x.year ?? '')?.[0] ?? '', x.country ?? '', x.label?.[0] ?? '', x.catno ?? '', x.community?.have ?? 0, (x.formats ?? []).map(f => [f.name, +f.qty || 1, f.text ?? '', f.descriptions ?? []])]) + '\n');
    for (const x of l) if (x.title?.includes(' - ')) { const f = x.format ?? [], kind = f.includes('Compilation') ? 'c' : /^(LP|Album|Mini-Album)$/m.test(f.join('\n')) ? 'a' : f.includes('EP') ? 'e' : f.some(t => /^(Single|7"|12"|Maxi-Single|45 RPM)$/.test(t)) ? 's' : ''; out.write(JSON.stringify([type === 'master' ? x.id : x.master_id || -x.id, x.title, +/^\d{4}/.exec(x.year ?? '')?.[0] || 0, x.genre ?? [], x.community?.have ?? 0, kind + [...new Set((x.style ?? []).map(s => FLAGS[s]).filter(Boolean))].join(''), x.country ?? '', type === 'master' ? 1 : 0]) + '\n'); }
    const v = { n: l.length, have: l.at(-1)?.community?.have ?? 0 }; await Promise.all([out, vers].map(o => new Promise(ok => o.write('', ok)))); appendFileSync(log, `${key}\t${v.n}\t${v.have}\n`); done.set(key, v); if (++count % 50 === 0) console.log(new Date().toISOString().slice(11, 19), key, v.have, `共取 ${done.size} 页`); return v;
  }
  throw new Error('取不到 ' + key);
}
/** 一组查询按页深齐头并进，收藏人数低于 few 或翻完就停；返回翻到头还没完的 */
async function sweep(type, qs, from, few, max = 100) {
  let live = qs.map(q => ({ q, p: from })); const full = [];
  while (live.length) { const now = live.splice(0), again = []; const work = async () => { for (let x; (x = now.shift());) for (let i = 0; i < 5; i++) { const v = await page(type, x.q, x.p); if (v.n < 100 || v.have < few) break; if (++x.p > max) { full.push(x.q); break; } if (i === 4) again.push(x); } }; await Promise.all([work(), work(), work(), work()]); live = again; }
  return full;
}
const YEAR = new Date().getFullYear(), years = Array.from({ length: YEAR - 1947 }, (_, i) => 'year=' + (YEAR - i));
const LANDS = ['US', 'UK', 'Germany', 'France', 'Italy', 'Japan', 'Netherlands', 'Spain', 'Canada', 'Australia', 'Europe', 'Belgium', 'Sweden', 'Brazil', 'Greece', 'Yugoslavia', 'Portugal', 'Jamaica', 'Denmark', 'USSR', 'Poland', 'Mexico', 'Argentina', 'Norway', 'Finland', 'Austria', 'Switzerland', 'New Zealand', 'Hungary', 'Czechoslovakia', 'Hong Kong', 'Taiwan', 'South Korea', 'India', 'South Africa', 'Turkey', 'Colombia', 'Peru', 'Venezuela', 'Chile', 'Ireland', 'Israel', 'Bulgaria', 'Romania', 'Philippines', 'Singapore', 'Malaysia', 'Thailand', 'Indonesia', 'Russia', 'Nigeria', 'Ghana', 'German Democratic Republic (GDR)', 'UK & Europe', 'USA & Canada', 'Worldwide'];
const split = l => l.flatMap(y => LANDS.map(c => `${y}&country=${encodeURIComponent(c)}`));
console.log('一、专辑，按年份，先取 600 人以上收藏的'); await sweep('master', years, 1, 600);
// 按发行取，一次请求带回 100 个版本，胶色说明也在里面；先出 CD 后出黑胶的专辑也从这里补上
console.log('二、版本，50 人以上收藏的'); const deep = await sweep('release', years, 1, 50); console.log('   装不下的年份按国家细分', deep.length); await sweep('release', split(deep), 1, 50);
console.log('三、冷门专辑'); const full = await sweep('master', years, 1, FEW); console.log('   装不下的年份按国家细分', full.length); await sweep('master', split(full), 1, FEW);
console.log('四、冷门版本'); await sweep('release', years, 1, 20); await sweep('release', split(deep), 1, 20);
await Promise.all([out, vers].map(o => new Promise(ok => o.end(ok)))); console.log('取完');
