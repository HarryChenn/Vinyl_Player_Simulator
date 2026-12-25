import type { Album, Pressing, Track } from './types';
import { fold } from './all';
import { standard } from './guess';
/** 封面和 30 秒官方试听，附商店链接。每次向 Apple 现取，不随应用分发。 */
interface Row { wrapperType: string; collectionId: number; collectionName: string; collectionViewUrl: string; artistName: string; artworkUrl100?: string; trackName?: string; previewUrl?: string; trackTimeMillis?: number }
/** 上一次被 Apple 说“问得太勤”是什么时候 */
export let limited = -1e9;
const get = async (path: string): Promise<Row[]> => { const r = await fetch(`https://itunes.apple.com/${path}`); if (r.status === 403 || r.status === 429) limited = performance.now(); if (!r.ok) throw new Error(`HTTP ${r.status}`); return (await r.json() as { results: Row[] }).results; };

let covers: Promise<void> | undefined;
/** 一次请求取一个地区的全部封面；取不到就留着占位封面，下次再试 */
export function loadCovers(albums: Album[]): Promise<void> {
  const by = new Map<string, Album[]>(); for (const a of albums) if (a.apple && !(a.plain ? a.spareUrl : a.coverUrl)) by.set(a.apple.store, [...by.get(a.apple.store) ?? [], a]);
  return covers ??= Promise.all([...by].map(async ([store, l]) => { for (const r of await get(`lookup?id=${l.map(a => a.apple!.id).join(',')}&country=${store}`)) { const a = l.find(x => x.apple!.id === r.collectionId); if (a && r.artworkUrl100) a[a.plain ? 'spareUrl' : 'coverUrl'] = r.artworkUrl100.replace(/\d+x\d+bb/, '600x600bb'); } })).then(() => {}, () => { covers = undefined; });
}

const n = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ''), bare = (s: string) => n(s.replace(/\(.*?\)|\[.*?\]|（.*?）/g, ''));
/** 只收曲名真正对得上的。exact：songs 就是这张专辑，曲数一样时允许按顺序补上写法不同的曲名 */
export function pickPreviews(songs: Pick<Row, 'trackName' | 'artistName' | 'collectionName' | 'collectionViewUrl' | 'previewUrl' | 'artworkUrl100'>[], album: { title: string; artist: string }, titles: string[], exact = false): { urls: (string | undefined)[]; link?: string; cover?: string } {
  const ok = songs.filter(s => s.trackName), same = ok.filter(s => n(s.collectionName).startsWith(n(album.title))), mine = same.find(s => n(s.artistName).includes(n(album.artist))), pool = exact ? ok : same.length ? same : ok.filter(s => n(s.artistName).includes(n(album.artist))), used = new Set<number>();
  const hit = titles.map(t => {
    // Discogs 的双语曲名写成 “原名 = 译名”
    const names = t.split(/\s+=\s+/).flatMap(x => [n(x), bare(x)]).filter(Boolean), find = (f: (song: string, name: string) => boolean) => pool.findIndex((s, i) => !used.has(i) && names.some(x => f(n(s.trackName!), x) || f(bare(s.trackName!), x)));
    let i = find((a, b) => a === b); if (i < 0) i = find((a, b) => a.startsWith(b) || (b.length > 5 && a.includes(b)) || (a.length > 5 && b.startsWith(a))); if (i >= 0) used.add(i); return i;
  });
  const m = exact && pool.length === titles.length ? hit.map((i, t) => i >= 0 ? i : used.has(t) ? -1 : t) : hit;
  return { urls: m.map(i => pool[i]?.previewUrl), link: pool[m.find(i => i >= 0) ?? -1]?.collectionViewUrl, cover: mine?.artworkUrl100?.replace(/\d+x\d+bb/, '1200x1200bb') };
}
export async function loadPreviews(a: Album, p: Pressing) {
  const songs = (await get(a.apple ? `lookup?id=${a.apple.id}&entity=song&limit=200&country=${a.apple.store}` : `search?term=${encodeURIComponent(`${a.artist} ${a.title}`)}&entity=song&limit=100`)).filter(r => r.wrapperType === 'track');
  return pickPreviews(songs, a, p.sides.flatMap(s => s.tracks.map(t => t.title)), !!a.apple);
}
/** 先问哪个地区的店：中文歌手去香港、台湾，日本的去日本，其余去美国 */
export function storesOf(as: Pick<Album, 'title' | 'artist' | 'genre'>[]): string[] {
  const t = as.map(a => a.title + a.artist).join(''), g = as[0].genre; if (g === '华语流行') return ['hk', 'tw']; if (g === '日本流行' || /[\u3040-\u30ff]/.test(t)) return ['jp', 'us']; return /[\u4e00-\u9fff]/.test(t) ? ['hk', 'jp'] : ['us', 'gb'];
}
/** 一位艺人的全部专辑封面，一次请求取回：封面库里没有图的，用它补上 */
const known = new Map<string, ReturnType<typeof askCovers>>();
export function artistCovers(artist: string, names: string[], stores: string[]): Promise<(l: Album[]) => void> {
  const k = fold(artist); let p = known.get(k); if (!p) known.set(k, p = askCovers(artist, names, stores)); return p.then(r => { if (!r.size) known.delete(k); return r.fill; });
}
async function askCovers(artist: string, names: string[], stores: string[]) {
  const bare = (t: string) => fold(t.replace(/\(.*?\)|\[.*?\]| - (EP|Single)$/g, '').replace(/\bPt\b\.?/i, 'Part')).replace(/ /g, ''), m = new Map<string, string>();
  // 搜出来的有别人的致敬专辑和翻唱，只收这位艺人自己的；本国的店里收获少，才再问下一家
  const from = performance.now(); for (const s of stores) if (m.size < 10 && limited < from) for (const r of await get(`search?term=${encodeURIComponent(artist)}&entity=album&attribute=artistTerm&limit=200&country=${s}`).catch(() => [])) { const k = bare(r.collectionName), by = ` ${fold(r.artistName)} `; if (r.artworkUrl100 && !m.has(k) && names.some(n => by.includes(` ${n} `))) m.set(k, r.artworkUrl100.replace(/\d+x\d+bb/, '600x600bb')); }
  // 双 A 面单曲两首歌都写在名字里，先按全名对，再按第一首对；名字后面挂着“某某版”的，去掉再对一次
  return { size: m.size, fill: (l: Album[]) => { for (const a of l) a.spareUrl ??= [...a.title.split(' = '), a.title.split(' / ')[0], a.title.replace(/ [-–] [^-–]*(edition|version|ver\.|remaster|mix|anniversary)\S*$/i, '')].map(t => m.get(bare(t))).find(Boolean); } };
}
/** 免登录的数据库里没有黑胶资料时：曲目和封面取 Apple Music 上的同名专辑，唱片按普通黑胶显示，页面上写明 */
export async function albumFromApple(a: Album): Promise<Album | undefined> {
  const ts = a.title.split(/ = | \/ /).map(fold).filter(Boolean), as = a.artist.split(' = ').map(fold).filter(Boolean), stores = storesOf([a]);
  for (const store of stores) {
    const near = (x: string, l: string[]) => l.some(y => x.includes(y) || y.includes(x)), hit = (await get(`search?term=${encodeURIComponent(`${a.artist.split(' = ')[0]} ${a.title.split(' = ')[0]}`)}&entity=album&limit=25&country=${store}`)).find(r => { const t = fold(r.collectionName), bare = fold(r.collectionName.replace(/\(.*?\)|\[.*?\]| - (EP|Single)$/g, '')); return (ts.includes(t) || ts.includes(bare)) && near(fold(r.artistName), as); }); if (!hit) continue;
    const ts2 = (await get(`lookup?id=${hit.collectionId}&entity=song&limit=200&country=${store}`)).filter(r => r.wrapperType === 'track' && r.trackName).map((r, i): Track => ({ id: `a${i}`, title: r.trackName!, duration: r.trackTimeMillis ? r.trackTimeMillis / 1000 : 210, ...(r.trackTimeMillis ? {} : { assumed: true }) })); if (!ts2.length) continue;
    return { ...a, coverUrl: hit.artworkUrl100?.replace(/\d+x\d+bb/, '600x600bb') ?? a.coverUrl, apple: { id: hit.collectionId, store }, guess: 'Apple Music', pressings: [standard(ts2, a.year)] };
  }
}
