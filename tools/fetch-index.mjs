// 生成“全部唱片”的目录：DISCOGS_TOKEN=… node tools/fetch-index.mjs [缓存目录]（云端由代理带 token；CACHED=1 只用缓存里已有的重新拼）
// 只存专辑名、艺人、年份、流派和两边数据库的编号；版本、曲目、封面在打开专辑时才去取。
// 名单按 Discogs 上拥有的人数从多到少排；MusicBrainz 编号来自它自己登记的 Discogs 链接，没登记的按艺人和专辑名对。
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
const dir = process.argv[2] ?? '.index-cache'; mkdirSync(dir, { recursive: true }); mkdirSync('public/catalog', { recursive: true });
// 顺序就是流派位的顺序，和 src/catalog/all.ts 一致；只能往后加
const GENRES = ['Rock', 'Pop', 'Electronic', 'Jazz', 'Funk / Soul', 'Hip Hop', 'Classical', 'Folk, World, & Country', 'Latin', 'Reggae', 'Blues', 'Stage & Screen', "Children's", 'Non-Music', 'Brass & Military'], ZH = 1 << 15, JA = 1 << 16;
const sleep = ms => new Promise(r => setTimeout(r, ms)), H = { 'User-Agent': 'VinylPlayerSimulator/0.1 ( https://github.com/HarryChenn/Vinyl_Player_Simulator )', Accept: 'application/json' }, auth = process.env.DISCOGS_TOKEN ? { Authorization: `Discogs token=${process.env.DISCOGS_TOKEN}` } : {};
/** 每家数据库排一条队，请求之间至少隔 gap 毫秒 */
const lane = gap => { let next = 0; return async () => { const t = Math.max(Date.now(), next); next = t + gap; await sleep(t - Date.now()); }; }, dg = lane(1080), mbz = lane(1150);
const get = async (key, url, turn, h, pick) => { const f = `${dir}/${key}.json`; if (existsSync(f)) return JSON.parse(readFileSync(f, 'utf8')); if (process.env.CACHED) return null; for (let n = 0; n < 15; n++) { await turn(); const r = await fetch(url, { headers: h, signal: AbortSignal.timeout(30000) }).catch(() => null); if (r?.status === 404) return null; const j = r?.ok ? await r.json().catch(() => null) : null; if (j) { const v = pick(j); writeFileSync(f, JSON.stringify(v)); return v; } if (r?.status === 429) await sleep(15000); } throw new Error('取不到 ' + url); };
const rows = new Map(), mb = new Map(), bare = s => s.replace(/\*(?=\s|,|$)/g, '').replace(/ \(\d+\)(?=\s|,|$)/g, '').trim();
const page = async (key, q, p, flag) => {
  const l = await get(`${key}-${p}`, `https://api.discogs.com/database/search?type=master&format=Vinyl&sort=have&sort_order=desc&per_page=100&page=${p}&${q}`, dg, { ...H, ...auth }, j => j.results.map(({ id, title, year, genre, community }) => ({ id, title, year, genre, have: community?.have ?? 0 }))); const list = l?.results ?? l ?? [];
  for (const r of list) rows.set(r.id, { ...r, have: r.have ?? r.community?.have ?? 0, flag: (rows.get(r.id)?.flag ?? 0) | flag }); if (!list.length) return;
  const m = await get(`mb-${key}-${p}`, 'https://musicbrainz.org/ws/2/url?inc=release-group-rels&fmt=json&' + list.map(r => 'resource=' + encodeURIComponent('https://www.discogs.com/master/' + r.id)).join('&'), mbz, H, j => (j.urls ?? [j]).flatMap(u => { const g = u.relations?.map(r => r.release_group ?? r['release-group']).find(Boolean); return g ? [[Number(u.resource.split('/').pop()), g.id]] : []; })); for (const [k, v] of m ?? []) mb.set(k, v);
};
const jobs = [], add = (key, q, pages, flag = 0) => { for (let p = 1; p <= pages; p++) jobs.push([key, q, p, flag]); };
add('all', '', 100);
// 总榜九成是英美摇滚，各流派单独再取；粤语、国语、日本流行按风格取
for (const [i, g] of GENRES.entries()) if (i) add('g' + i, 'genre=' + encodeURIComponent(g), i < 12 ? 20 : 3);
for (const [s, n] of [['Cantopop', 12], ['Mandopop', 12]]) add('s-' + s, 'style=' + s, n, ZH);
for (const [s, n] of [['City Pop', 8], ['J-pop', 12], ['Kayōkyoku', 8]]) add('s-' + s.replace(/\W/g, ''), 'style=' + encodeURIComponent(s), n, JA);
// 上面只收得到“最早出的就是黑胶”的专辑。先出 CD、后来才有黑胶的，要从黑胶发行倒着找回专辑
const vinyl = new Map(), info = new Map(), dates = new Map(), rel = [], wait = [], asked = new Set(), YEAR = new Date().getFullYear();
const SEARCH = 'https://api.discogs.com/database/search?format=Vinyl&type=release&sort=have&sort_order=desc&per_page=100';
const from = async (key, q, p, flag) => { const l = await get(`v-${key}-${p}`, `${SEARCH}&page=${p}&${q}`, dg, { ...H, ...auth }, j => j.results.filter(x => x.master_id).map(x => [x.master_id, x.title, x.genre ?? [], x.community?.have ?? 0])) ?? []; for (const [id, title, genre, have] of l) { const v = vinyl.get(id) ?? { title, genre, have: 0, flag: 0 }; v.have = Math.max(v.have, have); v.flag |= flag; vinyl.set(id, v); if (!asked.has(id)) { asked.add(id); wait.push(id); } } if (wait.length >= 100) await link(wait.splice(0, 100)); return l.length; };
/** 专辑本身的年份和拥有人数，不限格式 */
const about = async (key, q, p) => { for (const x of await get(`i-${key}-${p}`, `https://api.discogs.com/database/search?type=master&sort=have&sort_order=desc&per_page=100&page=${p}&${q}`, dg, { ...H, ...auth }, j => j.results.map(x => ({ id: x.id, title: x.title, year: x.year, genre: x.genre, have: x.community?.have ?? 0 }))) ?? []) info.set(x.id, x); };
const learn = l => { for (const [id, g, d] of l ?? []) { mb.set(id, g); if (d) dates.set(id, d); } };
const link = async ids => learn(await get(`mbq-${ids[0]}-${ids.length}-${ids.at(-1)}`, 'https://musicbrainz.org/ws/2/url?inc=release-group-rels&fmt=json&' + ids.map(i => 'resource=' + encodeURIComponent('https://www.discogs.com/master/' + i)).join('&'), mbz, H, j => (j.urls ?? [j]).flatMap(u => { const g = u.relations?.map(r => r.release_group ?? r['release-group']).find(Boolean); return g ? [[Number(u.resource.split('/').pop()), g.id, g['first-release-date']?.slice(0, 4) ?? '']] : []; })));
const more = (f, key, q, pages, flag = 0) => { for (let p = 1; p <= pages; p++) rel.push([f, key, q, p, flag]); };
for (const [s, k, flag] of [['J-pop', 44, JA], ['City Pop', 30, JA], ['Kayōkyoku', 12, JA], ['J-Rock', 12, JA], ['Cantopop', 12, ZH], ['Mandopop', 12, ZH], ['K-pop', 10, 0], ['Jazzy Hip-Hop', 25, 0], ['Conscious', 15, 0], ['Future Jazz', 10, 0], ['Downtempo', 10, 0], ['Neo Soul', 10, 0], ['Contemporary R&B', 15, 0], ['Indie Rock', 25, 0], ['Shoegaze', 10, 0], ['Post Rock', 10, 0], ['Trip Hop', 10, 0], ['Soundtrack', 20, 0], ['Video Game Music', 10, 0]]) more(from, 's-' + s.replace(/\W/g, ''), 'style=' + encodeURIComponent(s), k, flag);
for (const c of ['Japan', 'Hong Kong', 'Taiwan', 'China']) more(from, 'c-' + c.replace(' ', ''), 'country=' + encodeURIComponent(c), c === 'Japan' ? 20 : 12);
for (let y = YEAR; y >= 1950; y--) { more(from, 'y' + y, 'year=' + y, y >= 1988 ? 14 : 5); if (y >= 1985) more(about, 'y' + y, 'year=' + y, 7); if (y >= 1993) { more(from, 'jp' + y, 'country=Japan&year=' + y, 3); more(from, 'hh' + y, 'genre=Hip+Hop&year=' + y, 4); } }
for (const f of readdirSync(dir).filter(f => f.startsWith('mbq-'))) { const l = JSON.parse(readFileSync(`${dir}/${f}`, 'utf8')); learn(l); for (const [id] of l) asked.add(id); }
const over = new Set(), m = rel.length; await Promise.all(Array.from({ length: 6 }, async () => { for (let j; (j = rel.shift());) { const [f, key, q, p, flag] = j; if (over.has(key)) continue; if (await f(key, q, p, flag) === 0) over.add(key); if (rel.length % 50 === 0) console.log('黑胶发行', m - rel.length, '/', m, '页，', vinyl.size, '张专辑'); } })); if (wait.length) await link(wait.splice(0));
const n = jobs.length; await Promise.all(Array.from({ length: 6 }, async () => { for (let j; (j = jobs.shift());) { await page(...j); if (jobs.length % 20 === 0) console.log(n - jobs.length, '/', n, '页，', rows.size, '张'); } }));
for (const [id, v] of vinyl) { const o = rows.get(id), i = info.get(id); if (o) { o.flag |= v.flag; continue; } rows.set(id, { id, title: i?.title ?? v.title, year: i?.year ?? dates.get(id), genre: i?.genre ?? v.genre, have: i?.have ?? v.have, flag: v.flag }); }
for (const r of rows.values()) if (!r.year && dates.has(r.id)) r.year = dates.get(r.id);
const list = [...rows.values()].filter(r => r.title.includes(' - ')).sort((a, b) => b.have - a.have || a.id - b.id);
// 没有登记 Discogs 链接的，按艺人把 MusicBrainz 上的专辑整批取来，名字一样、年份不冲突才算同一张。先补华语和日本，再补缺得多的艺人
const t2s = JSON.parse(readFileSync('src/catalog/t2s.json', 'utf8')), T2S = new Map(Array.from({ length: t2s.length / 2 }, (_, i) => [t2s[i * 2], t2s[i * 2 + 1]]));
const fold = s => s.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^\x00-\x7f]/gu, c => T2S.get(c) ?? c).replace(/['’]/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const split = r => { const i = r.title.indexOf(' - '); return { title: r.title.slice(i + 3).trim(), artist: bare(r.title.slice(0, i)) }; }, lost = new Map();
for (const r of list) if (!mb.has(r.id)) { const { artist } = split(r); if (!/^(Various|Unknown Artist|No Artist)/.test(artist)) lost.set(artist, [...lost.get(artist) ?? [], r]); }
const asia = l => l.some(r => r.flag & (ZH | JA)), who = [...lost].filter(([, l]) => asia(l) || l.length > 3).sort((a, b) => asia(b[1]) - asia(a[1]) || b[1].length - a[1].length).slice(0, Number(process.env.ARTISTS ?? 600)), total = who.length;
await Promise.all(Array.from({ length: 4 }, async () => { for (let x; (x = who.shift());) {
  const [artist, l] = x, q = artist.split(' = ').map(a => `artist:"${a.replace(/["\\]/g, ' ')}"`).join(' OR '), key = 'ar-' + Buffer.from(artist).toString('base64url').slice(0, 120);
  const ask = (k, q) => get(k, 'https://musicbrainz.org/ws/2/release-group?limit=100&fmt=json&query=' + encodeURIComponent(q), mbz, H, j => (j['release-groups'] ?? []).map(g => [g.id, g.title, g['first-release-date']?.slice(0, 4) ?? '', g['primary-type'] ?? ''])).catch(() => []); let gs = await ask(key, q);
  // Discogs 上写罗马字、MusicBrainz 上写原文的艺人：先按别名认出是谁
  if (!gs?.length) { const ns = artist.split(' = ').map(fold), id = await get('who-' + key.slice(3), 'https://musicbrainz.org/ws/2/artist?limit=5&fmt=json&query=' + encodeURIComponent(fold(artist.split(' = ')[0])), mbz, H, j => (j.artists ?? []).filter(a => [a.name, a['sort-name'], ...(a.aliases ?? []).map(x => x.name)].some(n => ns.some(m => fold(n ?? '').split(' ').sort().join() === m.split(' ').sort().join()))).map(a => a.id)[0] ?? '').catch(() => ''); if (id) gs = await ask('rg-' + id, 'arid:' + id); }
  for (const r of l) { const names = split(r).title.split(/ = | \/ /).map(fold).filter(Boolean), near = g => !g[2] || !r.year || Math.abs(g[2] - r.year) <= 1, same = (gs ?? []).filter(g => near(g) && (names.includes(fold(g[1])) || fold(g[1]) === fold(split(r).title))); lp = same.filter(g => g[3] === 'Album'), hit = lp.length ? lp : same; /* 同名的不止一张又没有年份可对，就不认 */ if (hit.length === 1 || hit.length && r.year) { mb.set(r.id, hit[0][0]); if (!r.year && hit[0][2]) r.year = hit[0][2]; } }
  if (who.length % 50 === 0) console.log('按艺人补', total - who.length, '/', total, '，共对上', mb.size);
} }));
// 一行：Discogs 专辑号、专辑名、艺人、年份、流派（按位）、MusicBrainz 编号（base64url，对不上就空）
const out = list.map(r => { const i = r.title.indexOf(' - '), id = mb.get(r.id); return [r.id, r.title.slice(i + 3).trim(), bare(r.title.slice(0, i)), Number(/^[12]\d{3}/.exec(r.year ?? '')?.[0] ?? 0), (r.genre ?? []).reduce((n, g) => GENRES.includes(g) ? n | 1 << GENRES.indexOf(g) : n, r.flag), id ? Buffer.from(id.replace(/-/g, ''), 'hex').toString('base64url') : '']; });
const TOP = 600, HALF = 25000, put = (n, l) => writeFileSync(`public/catalog/${n}.json`, '[\n' + l.map(r => JSON.stringify(r)).join(',\n') + '\n]\n'); put('top', out.slice(0, TOP)); put('rest', out.slice(TOP, HALF)); put('more', out.slice(HALF)); console.log('共', out.length, '张，对得上 MusicBrainz 的', out.filter(r => r[5]).length);
