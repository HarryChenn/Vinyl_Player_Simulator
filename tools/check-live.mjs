// 普通访客（没有 token）能从各数据库取到什么。在 GitHub Actions 里跑，只看结果，不影响发布
const H = { Origin: 'https://example.com', 'User-Agent': 'Mozilla/5.0 record-catalog/1.0' };
const see = async (n, u, f = async () => '', o = {}) => { try { const r = await fetch(u, { headers: H, ...o }); console.log(n, r.status, 'CORS', r.headers.get('access-control-allow-origin'), await f(r)); return r; } catch (e) { console.log(n, '失败', e.message); } };
const left = r => `额度 ${r.headers.get('x-discogs-ratelimit-remaining')}/${r.headers.get('x-discogs-ratelimit')}`;
await see('Discogs 专辑', 'https://api.discogs.com/masters/5460', async r => { const j = await r.json(); return `${left(r)} ${j.title ?? j.message} 图 ${JSON.stringify(j.images?.[0]?.uri)}`; });
await see('Discogs 版本', 'https://api.discogs.com/masters/5460/versions?per_page=100&format=Vinyl', async r => { const j = await r.json(); return `${left(r)} ${j.pagination?.items ?? j.message} 张，缩略图 ${JSON.stringify(j.versions?.[0]?.thumb)}`; });
await see('Discogs 单个版本', 'https://api.discogs.com/releases/2252871', async r => { const j = await r.json(); return `${left(r)} 曲目 ${j.tracklist?.length ?? j.message} 图 ${JSON.stringify(j.images?.[0]?.uri)}`; });
await see('Discogs 搜索', 'https://api.discogs.com/database/search?q=kind+of+blue&type=master&per_page=1', async r => { const j = await r.json(); return `${left(r)} ${j.pagination?.items ?? j.message}`; });
await see('MusicBrainz 搜索', 'https://musicbrainz.org/ws/2/release?query=kind%20of%20blue%20AND%20format:vinyl&limit=1&fmt=json', async r => (await r.json()).count);
let u = 'https://coverartarchive.org/release-group/8e8a594f-2175-38c7-a871-abb68ec363e7/front-500';
for (let i = 0; i < 5 && u; i++) { const r = await see('封面 ' + new URL(u).host, u, async r => r.headers.get('content-type') ?? '', { redirect: 'manual' }); const l = r?.headers.get('location'); u = l ? new URL(l, u).href : ''; }
// Discogs 每月的整份数据：能不能下、多快
{ const u = 'https://data.discogs.com/?download=data%2F2026%2Fdiscogs_20261201_releases.xml.gz', t = Date.now(), r = await fetch(u, { headers: { Range: 'bytes=0-299999999', 'User-Agent': 'record-catalog/1.0' } }).catch(e => ({ status: String(e.cause ?? e) })); let n = 0; if (r.ok) for await (const b of r.body) n += b.length; console.log(`整份数据 ${r.status}，${(n / 1e6).toFixed(0)} MB，${((Date.now() - t) / 1000).toFixed(1)} 秒，Content-Range ${r.headers?.get('content-range')}`); }
