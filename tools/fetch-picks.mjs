// 生成首页精选的版本资料：node tools/fetch-picks.mjs [缓存目录]
// 只取 Discogs 的公开目录字段（年份、国家、厂牌、编号、格式、曲目），封面只用来取四个主色，不保存图片。
// 需要 ImageMagick（convert），以及 环境变量 DISCOGS_TOKEN，或由网络代理注入。
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { createServer } from 'vite';
import { LIST } from './picks-list.mjs';
const dir = process.argv[2] ?? '.picks-cache'; mkdirSync(dir, { recursive: true });
const sleep = ms => new Promise(r => setTimeout(r, ms)), H = { 'User-Agent': 'VinylPlayerSimulator/0.1', ...(process.env.DISCOGS_TOKEN ? { Authorization: `Discogs token=${process.env.DISCOGS_TOKEN}` } : {}) };
const get = async (key, url, gap = 1030) => { const f = `${dir}/${key}.json`; if (existsSync(f)) return JSON.parse(readFileSync(f, 'utf8')); for (let n = 0; n < 5; n++) { const r = await fetch(url, { headers: H }); await sleep(gap * (r.ok ? 1 : 4 * (n + 1))); if (r.ok) { const j = await r.json(); writeFileSync(f, JSON.stringify(j)); return j; } } throw new Error('取不到 ' + url); };
const vite = await createServer({ server: { middlewareMode: true }, appType: 'custom', logLevel: 'error' }); globalThis.localStorage ??= { getItem: () => null, setItem() {}, removeItem() {} };
const { fromFormat, discogsSides, readFormats, findHolo, seeNotes } = await vite.ssrLoadModule('/src/catalog/discogs.ts'), { pickPreviews } = await vite.ssrLoadModule('/src/catalog/apple.ts');
globalThis.document ??= { documentElement: {} }; const { paletteFrom } = await vite.ssrLoadModule('/src/scene/art.ts');
const palette = async (id, url) => { const f = `${dir}/p-${id}.json`; if (existsSync(f)) return JSON.parse(readFileSync(f, 'utf8')); const r = await fetch(url, { headers: H }); if (!r.ok) throw new Error('封面 ' + r.status); const v = paletteFrom(execFileSync('convert', ['-', '-resize', '64x64!', '-depth', '8', 'rgba:-'], { input: Buffer.from(await r.arrayBuffer()) })); writeFileSync(f, JSON.stringify(v)); return v; };
const full = s => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ''), norm = s => full(s.replace(/\(.*?\)|\[.*?\]/g, '')), MAX = 9, out = [];
const base = r => ({ id: String(r.id), year: /^[12]\d{3}/.exec(r.year ?? '')?.[0] ?? '', country: r.country ?? '', label: (r.label?.[0] ?? '').replace(/ \(\d+\)$/, ''), catno: (r.catno ?? '').split(',')[0] });
for (const x of LIST) {
  const F = x.format ?? 'Vinyl', S = (k, o) => get(`s-${x.master}-${k}`, `https://api.discogs.com/database/search?master_id=${x.master}&type=release&format=${F}&per_page=100&sort=${k}&sort_order=${o}`);
  const hits = new Map([...(await S('have', 'desc')).results, ...(await S('year', 'asc')).results].filter(r => r.master_id === x.master).map(r => [r.id, r]));
  const pool = [...hits.values()].map(r => { const { full: format, text, qty, discs } = readFormats(r.formats ?? []); return { r, discs, have: r.community?.have ?? 0, qty, text, format, other: (r.formats ?? []).some(f => !['Vinyl', 'Shellac', 'All Media'].includes(f.name)) }; })
    .filter(c => c.qty && !c.other && !/unofficial|test pressing|white label|misprint|mispress|promo|partially/i.test(c.format)).map(c => ({ ...c, p: fromFormat(base(c.r), c.format, c.text) }));
  const by = (f, l = pool) => [...l].sort(f), want = [], add = c => { if (c && !want.includes(c)) want.push(c); }, y = c => Number(c.p.year) || 9999, black = pool.filter(c => c.p.look.style === 'black');
  const first = Math.min(...pool.filter(c => c.have > 5).map(y), 9999); by((a, b) => b.have - a.have, pool.filter(c => y(c) === first)).slice(0, 2).forEach(add);
  const looks = new Map(); for (const c of by((a, b) => b.have - a.have)) { const k = c.p.look.style + c.p.look.colors.join(); if (c.p.look.style !== 'black' && !looks.has(k)) looks.set(k, c); } const col = [...looks.values()];
  add(by((a, b) => b.have - a.have, black)[0]); add(by((a, b) => y(a) - y(b), black.filter(c => c.p.country === 'Japan'))[0]); add(by((a, b) => b.have - a.have, black.filter(c => c.p.rpm === 45 && c.p.size === 12))[0]); col.slice(0, 6).forEach(add); by((a, b) => b.have - a.have, black).slice(1, 6).forEach(add); by((a, b) => y(b) - y(a), black).slice(0, 3).forEach(add);
  const rows = []; for (const c of want) { if (rows.length >= MAX) break; const d = await get(`r-${c.r.id}`, `https://api.discogs.com/releases/${c.r.id}`), sides = discogsSides(d.tracklist); if (sides.length !== c.qty * 2 || sides.some((s, i) => !s.tracks.length || s.name !== String.fromCharCode(65 + i))) continue; rows.push({ c, sides, holo: findHolo(c.p, sides, d.notes), see: seeNotes(c.p.look, d.notes), barcode: d.identifiers?.find(i => i.type === 'Barcode')?.value }); }
  // 有的版本没登记时长：用同名曲目在别的版本或 Apple 上的时长补，补不到记 0
  const ap = await get(`a-${x.apple}`, `https://itunes.apple.com/lookup?id=${x.apple}&entity=song&limit=60&country=${x.store ?? 'us'}`, 3300), len = new Map(), songs = ap.results.filter(s => s.wrapperType === 'track');
  const put = (t, d) => { len.set(full(t), d); if (!len.has(norm(t)) || full(t) === norm(t)) len.set(norm(t), d); }; for (const s of songs) put(s.trackName, Math.round(s.trackTimeMillis / 1000)); for (const r of rows) for (const s of r.sides) for (const t of s.tracks) if (!t.assumed) put(t.title, t.duration);
  const sets = [], ps = rows.map(({ c, sides, holo, see, barcode }) => { const v = sides.map(s => s.tracks.map(t => [t.title, t.assumed ? len.get(full(t.title)) ?? 0 : t.duration])), k = JSON.stringify(v); let i = sets.findIndex(z => JSON.stringify(z) === k); if (i < 0) i = sets.push(v) - 1; return { id: String(c.r.id), y: c.p.year, c: c.p.country, l: c.p.label, n: c.p.catno, f: c.format, t: c.text, q: c.qty, d: c.discs, b: barcode, s: i, h: holo, v: see }; }).sort((a, b) => (a.y || '9999').localeCompare(b.y || '9999'));
  const cover = [...pool].sort((a, b) => b.have - a.have).find(c => c.r.cover_image?.startsWith('https://i.discogs.com/'));
  out.push({ id: String(x.master), artist: x.artist, title: x.title, alias: x.alias, plain: x.plain, bag: x.bag, mb: x.mb, star: x.star, palette: x.plain || x.bag || !cover ? undefined : await palette(x.master, cover.r.cover_image), genre: x.genre, year: String(first), apple: x.apple, store: x.store, sets, ps });
  const miss = sets.flatMap(z => { const ts = z.flat().map(t => t[0]), u = pickPreviews(songs, x, ts, true).urls; return ts.filter((_, i) => !u[i]); }); console.log(`${x.title}: 候选 ${pool.length}，收 ${ps.length} 版 ${sets.length} 种曲目，无时长 ${sets.flat(2).filter(t => !t[1]).length}，没有试听 ${[...new Set(miss)].join(' / ') || '无'}`); for (const p of rows) console.log('   ', p.c.p.year, p.c.p.country, p.c.p.look.style, p.c.p.look.colors.join(), p.c.p.size, p.c.p.rpm, p.c.p.packaging, '|', p.c.text);
}
writeFileSync('src/catalog/picks.json', '[\n' + out.map(a => JSON.stringify(a)).join(',\n') + '\n]\n'); await vite.close();
