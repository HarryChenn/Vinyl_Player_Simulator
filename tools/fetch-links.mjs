// 给 fetch-all.mjs 取下来的专辑配 MusicBrainz 编号（MusicBrainz 上登记了 Discogs 链接的才有）：node tools/fetch-links.mjs 缓存目录
// 可以和 fetch-all.mjs 同时跑，收藏人数多的先配；随时停，再跑接着配。
import { appendFileSync, existsSync, readFileSync } from 'node:fs';
const dir = process.argv[2], file = `${dir}/links.ndjson`, sleep = ms => new Promise(r => setTimeout(r, ms)), asked = new Set(), rows = new Map(); let read = 0, next = 0, n = 0, hit = 0;
if (existsSync(file)) for (const l of readFileSync(file, 'utf8').split('\n')) if (l) { const [ids, got] = JSON.parse(l); ids.forEach(i => asked.add(i)); hit += got.length; }
for (const f of ['top', 'rest', 'more']) for (const r of JSON.parse(readFileSync(`public/catalog/${f}.json`, 'utf8'))) if (r[5]) asked.add(r[0]);
const scan = () => { const t = existsSync(`${dir}/rows.ndjson`) ? readFileSync(`${dir}/rows.ndjson`, 'utf8') : '', cut = t.lastIndexOf('\n') + 1; for (const l of t.slice(read, cut).split('\n')) if (l) { const r = JSON.parse(l); if (r[0] > 0 && !asked.has(r[0])) rows.set(r[0], Math.max(rows.get(r[0]) ?? 0, r[4])); } read = cut; };
const ask = async ids => { for (let i = 0; i < 40; i++) { const t = Math.max(Date.now(), next); next = t + 1150; await sleep(t - Date.now()); const r = await fetch('https://musicbrainz.org/ws/2/url?inc=release-group-rels&fmt=json&' + ids.map(i => 'resource=' + encodeURIComponent('https://www.discogs.com/master/' + i)).join('&'), { headers: { 'User-Agent': 'VinylPlayerSimulator/0.1 ( https://github.com/HarryChenn/Vinyl_Player_Simulator )', Accept: 'application/json' }, signal: AbortSignal.timeout(30000) }).catch(() => null); if (r?.status === 404) return []; const j = r?.ok ? await r.json().catch(() => null) : null; if (j) return (j.urls ?? [j]).flatMap(u => { const g = u.relations?.map(r => r.release_group ?? r['release-group']).find(Boolean); return g ? [[Number(u.resource.split('/').pop()), g.id]] : []; }); if (r?.status === 503) await sleep(1500); } return null; };
for (let idle = 0; idle < 40;) {
  scan(); const l = [...rows].sort((a, b) => b[1] - a[1]).slice(0, 5000).map(x => x[0]); if (!l.length) { idle++; await sleep(15000); continue; } idle = 0;
  const packs = []; for (let i = 0; i < l.length; i += 100) packs.push(l.slice(i, i + 100));
  await Promise.all([1, 2, 3].map(async () => { for (let p; (p = packs.shift());) { const got = await ask(p); if (!got) continue; appendFileSync(file, JSON.stringify([p, got]) + '\n'); hit += got.length; p.forEach(i => { asked.add(i); rows.delete(i); }); if (++n % 20 === 0) console.log(new Date().toISOString().slice(11, 19), '问了', n * 100, '张，累计对上', hit); } }));
}
