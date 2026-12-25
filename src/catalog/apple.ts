import type { Album, Pressing, Side, Track } from './types';
import { fold } from './all';
import { parseVinylLook } from './parseVinyl';
/** 封面和 30 秒官方试听，附商店链接。每次向 Apple 现取，不随应用分发。 */
interface Row { wrapperType: string; collectionId: number; collectionName: string; collectionViewUrl: string; artistName: string; artworkUrl100?: string; trackName?: string; previewUrl?: string; trackTimeMillis?: number }
const get = async (path: string): Promise<Row[]> => { const r = await fetch(`https://itunes.apple.com/${path}`); if (!r.ok) throw new Error(`HTTP ${r.status}`); return (await r.json() as { results: Row[] }).results; };

let covers: Promise<void> | undefined;
/** 一次请求取一个地区的全部封面；取不到就留着占位封面，下次再试 */
export function loadCovers(albums: Album[]): Promise<void> {
  const by = new Map<string, Album[]>(); for (const a of albums) if (a.apple && !a.plain && !a.coverUrl) by.set(a.apple.store, [...by.get(a.apple.store) ?? [], a]);
  return covers ??= Promise.all([...by].map(async ([store, l]) => { for (const r of await get(`lookup?id=${l.map(a => a.apple!.id).join(',')}&country=${store}`)) { const a = l.find(x => x.apple!.id === r.collectionId); if (a && r.artworkUrl100) a.coverUrl = r.artworkUrl100.replace(/\d+x\d+bb/, '600x600bb'); } })).then(() => {}, () => { covers = undefined; });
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
/** 按时长把曲目分到各面：一面不超过 26 分钟，面数取偶数 */
export function splitSides(ts: Track[]): Side[] {
  const total = ts.reduce((n, t) => n + t.duration, 0), n = Math.max(1, Math.ceil(total / 3120)) * 2, out: Side[] = Array.from({ length: n }, (_, i) => ({ name: String.fromCharCode(65 + i), tracks: [] })); let at = 0, last = 0;
  for (const t of ts) { if (at) last = Math.max(last, Math.min(n - 1, Math.floor((at + t.duration / 2) / (total / n)))); out[last].tracks.push(t); at += t.duration; } return out;
}
/** 免登录的数据库里没有黑胶资料时：曲目和封面取 Apple Music 上的同名专辑，唱片按普通黑胶显示，页面上写明 */
export async function albumFromApple(a: Album): Promise<Album | undefined> {
  const ts = a.title.split(/ = | \/ /).map(fold).filter(Boolean), as = a.artist.split(' = ').map(fold).filter(Boolean), stores = a.genre === '华语流行' ? ['hk', 'tw'] : a.genre === '日本流行' ? ['jp', 'us'] : ['us', 'gb'];
  for (const store of stores) {
    const near = (x: string, l: string[]) => l.some(y => x.includes(y) || y.includes(x)), hit = (await get(`search?term=${encodeURIComponent(`${a.artist.split(' = ')[0]} ${a.title.split(' = ')[0]}`)}&entity=album&limit=25&country=${store}`)).find(r => { const t = fold(r.collectionName), bare = fold(r.collectionName.replace(/\(.*?\)|\[.*?\]| - (EP|Single)$/g, '')); return (ts.includes(t) || ts.includes(bare)) && near(fold(r.artistName), as); }); if (!hit) continue;
    const ts2 = (await get(`lookup?id=${hit.collectionId}&entity=song&limit=200&country=${store}`)).filter(r => r.wrapperType === 'track' && r.trackName).map((r, i): Track => ({ id: `a${i}`, title: r.trackName!, duration: r.trackTimeMillis ? r.trackTimeMillis / 1000 : 210, ...(r.trackTimeMillis ? {} : { assumed: true }) })); if (!ts2.length) continue;
    const small = ts2.length < 4 && ts2.reduce((n, t) => n + t.duration, 0) < 720, p: Pressing = { id: 'lp', year: a.year, country: '', label: '', catno: '', size: small ? 7 : 12, rpm: small ? 45 : 33, weight: small ? 40 : 140, look: parseVinylLook('Black'), packaging: 'single', inner: 'white', sides: splitSides(ts2), assumed: ['胶色', '尺寸', '转速', '克重'] };
    return { ...a, coverUrl: hit.artworkUrl100?.replace(/\d+x\d+bb/, '600x600bb') ?? a.coverUrl, apple: { id: hit.collectionId, store }, guess: true, pressings: [p] };
  }
}
