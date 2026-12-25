import type { Album, Pressing, Track } from './types';
import { fold } from './all';
import { standard } from './guess';
import { codeOf } from './country';
import { tongues } from './words';
/** 封面和 30 秒官方试听，附商店链接。每次向 Apple 现取，不随应用分发。 */
interface Row { wrapperType: string; collectionId: number; collectionName: string; collectionViewUrl: string; artistName: string; artworkUrl100?: string; trackName?: string; previewUrl?: string; trackTimeMillis?: number }
/** 上一次被 Apple 说“问得太勤”是什么时候 */
export let limited = -1e9;
/** patience：被说问得太勤时，最多等多少毫秒再问；平时不等 */
const get = async (path: string, patience = 0): Promise<Row[]> => {
  for (const end = performance.now() + patience; ;) {
    const r = await fetch(`https://itunes.apple.com/${path}`).catch((e: Error) => e), bad = r instanceof Error; if (!bad && (r.status === 403 || r.status === 429)) limited = performance.now();
    if (!bad && r.ok) return (await r.json() as { results: Row[] }).results; if (!bad && r.status === 400) return []; // 这个国家没有 Apple 的店
    if (performance.now() + 9000 > end || globalThis.navigator?.onLine === false) throw bad ? r : new Error(`HTTP ${r.status}`); await new Promise(ok => setTimeout(ok, 9000));
  }
};

let covers: Promise<void> | undefined;
/** 一次请求取一个地区的全部封面；取不到就留着占位封面，下次再试 */
export function loadCovers(albums: Album[]): Promise<void> {
  const by = new Map<string, Album[]>(); for (const a of albums) if (a.apple && !(a.plain ? a.spareUrl : a.coverUrl)) by.set(a.apple.store, [...by.get(a.apple.store) ?? [], a]);
  return covers ??= Promise.all([...by].map(async ([store, l]) => { for (const r of await get(`lookup?id=${l.map(a => a.apple!.id).join(',')}&country=${store}`)) { const a = l.find(x => x.apple!.id === r.collectionId); if (a && r.artworkUrl100) a[a.plain ? 'spareUrl' : 'coverUrl'] = r.artworkUrl100.replace(/\d+x\d+bb/, '600x600bb'); } })).then(() => {}, () => { covers = undefined; });
}

const n = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ''), bare = (s: string) => n(s.replace(/\(.*?\)|\[.*?\]|（.*?）/g, ''));
/** 只收曲名真正对得上的。exact：songs 就是这张专辑，曲数一样时允许按顺序补上写法不同的曲名；'any'：songs 是这位艺人的歌，哪张专辑里的都行 */
export function pickPreviews(songs: Pick<Row, 'trackName' | 'artistName' | 'collectionName' | 'collectionViewUrl' | 'previewUrl' | 'artworkUrl100'>[], album: { title: string; artist: string }, titles: string[], exact: boolean | 'any' = false): { urls: (string | undefined)[]; link?: string; cover?: string } {
  const ok = songs.filter(s => s.trackName), same = ok.filter(s => n(s.collectionName).startsWith(n(album.title))), mine = same.find(s => n(s.artistName).includes(n(album.artist))), pool = exact ? ok : same.length ? same : ok.filter(s => n(s.artistName).includes(n(album.artist))), used = new Set<number>();
  const hit = titles.map(t => {
    // Discogs 的双语曲名写成 “原名 = 译名”
    const names = tongues(t).flatMap(x => [n(x), bare(x)]).filter(Boolean), find = (f: (song: string, name: string) => boolean) => pool.findIndex((s, i) => !used.has(i) && names.some(x => f(n(s.trackName!), x) || f(bare(s.trackName!), x)));
    let i = find((a, b) => a === b); if (i < 0) i = find((a, b) => (a.startsWith(b) && (exact !== 'any' || b.length > 5)) || (b.length > 5 && a.includes(b)) || (a.length > 5 && b.startsWith(a))); if (i >= 0) used.add(i); return i;
  });
  const m = exact === true && pool.length === titles.length ? hit.map((i, t) => i >= 0 ? i : used.has(t) ? -1 : t) : hit;
  return { urls: m.map(i => pool[i]?.previewUrl), link: pool[m.find(i => i >= 0) ?? -1]?.collectionViewUrl, cover: (mine ?? (exact === true ? ok[0] : undefined))?.artworkUrl100?.replace(/\d+x\d+bb/, '1200x1200bb') };
}
/** 没查到曲目，拿“Side A”顶着的 */
export const untitled = (p: Pressing) => p.sides.every(s => s.tracks.every(t => /^Side [A-Z]$/.test(t.title)));
export async function loadPreviews(a: Album, p: Pressing): Promise<ReturnType<typeof pickPreviews>> {
  const titles = p.sides.flatMap(s => s.tracks.map(t => t.title)), wait = 60000; if (untitled(p)) return { urls: titles.map(() => undefined) };
  const found = a.apple ? undefined : await findAlbum(a, p, wait), at = a.apple ??= found?.at, song = (l: Row[]) => l.filter(r => r.wrapperType === 'track');
  const r = pickPreviews(at ? song(await get(`lookup?id=${at.id}&entity=song&limit=200&country=${at.store}`, wait)) : [], a, titles, true), left = titles.flatMap((_, i) => r.urls[i] ? [] : [i]); if (!left.length) return r;
  // 这张里没有的（或者整张都没上架），在同一家店里找这位艺人的同名歌；两面各一位艺人的，两位都找
  const store = at?.store ?? found?.home?.store ?? shopsOf(a, p)[0], sure = at?.who ?? found?.home?.who, two = singers(a), whos = two.length > 1 ? two.slice(0, 3) : [sure ?? two[0]]; let todo = left, { link, cover } = r;
  for (const who of whos) {
    if (!todo.length || /^(various|群星)/i.test(who)) break; const by = !!sure || two.length > 1, names = (two.length > 1 ? [who] : [who, ...namesOf(a)]).map(n).filter(Boolean);
    const more = song(await get(`search?term=${encodeURIComponent(by ? who : `${who} ${tongues(a.title)[0]}`)}&entity=song&limit=200${by ? '&attribute=artistTerm' : ''}&country=${store}`, wait).catch(() => [])), m = pickPreviews(more.filter(s => names.some(x => n(s.artistName).includes(x))), a, todo.map(i => titles[i]), 'any');
    todo.forEach((i, k) => { r.urls[i] = m.urls[k]; }); todo = todo.filter(i => !r.urls[i]); link ??= m.link; cover ??= m.cover;
  }
  return { urls: r.urls, link, cover };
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
  // 搜出来的有别人的致敬专辑和翻唱，只收这位艺人自己的；本国的店里收获少，才再问下一家；一张都没有的，去日本区看看是不是罗马字写的日本艺人
  const from = performance.now(); for (const s of new Set([...stores, 'jp'])) if (m.size < (stores.includes(s) ? 10 : 1) && limited < from) { const l = await get(`search?term=${encodeURIComponent(artist)}&entity=album&attribute=artistTerm&limit=200&country=${s}`).catch(() => []), who = LOCAL.includes(s) && !native(artist) ? homeName(l) : ''; for (const r of l) { const k = bare(r.collectionName), by = ` ${fold(r.artistName)} `; if (r.artworkUrl100 && !m.has(k) && (names.some(n => by.includes(` ${n} `)) || who && r.artistName.includes(who))) m.set(k, r.artworkUrl100.replace(/\d+x\d+bb/, '600x600bb')); } }
  // 双 A 面单曲两首歌都写在名字里，先按全名对，再按第一首对；名字后面挂着“某某版”的，去掉再对一次
  return { size: m.size, fill: (l: Album[]) => { for (const a of l) a.spareUrl ??= [...tongues(a.title), a.title.split(' / ')[0], a.title.replace(/ [-–] [^-–]*(edition|version|ver\.|remaster|mix|anniversary)\S*$/i, '')].map(t => m.get(bare(t))).find(Boolean); } };
}
/** 这些地方的店，艺人名常写本国文字，唱片资料上写的却是罗马字 */
const LOCAL = ['jp', 'kr', 'tw', 'hk', 'cn', 'th'], native = (s: string) => /[^\u0000-\u024f\u2000-\u206f]/.test(s);
/** 按罗马字搜艺人，前十条里出现最多的本国文字写法就是本人；偶尔有一两条是和别人合作的。各是各的，说明搜到的只是重名，不算 */
function homeName(l: Row[]): string { const m = new Map<string, number>(); for (const r of l.slice(0, 10)) if (native(r.artistName)) m.set(r.artistName, (m.get(r.artistName) ?? 0) + 1); const [who, c] = [...m].sort((x, y) => y[1] - x[1])[0] ?? ['', 0]; return c >= 3 || c * 2 >= Math.min(10, l.length) ? who : ''; }
const namesOf = (a: Album) => [...tongues(a.artist), ...(a.alias?.split(' / ') ?? [])];
/** 两面各是一位艺人的，写作“甲 / 乙” */
const singers = (a: Album) => tongues(a.artist)[0].split(' / ');
/** 去哪几家店找这张：亚洲压的先去本国；其余先去美国，再去压得最多的国家和手上这版的国家 */
export function shopsOf(a: Album, p?: Pick<Pressing, 'country'>): string[] {
  const m = new Map<string, number>(), shop = (c: string) => codeOf(c)?.toLowerCase(); for (const x of a.pressings) { const s = shop(x.country); if (s) m.set(s, (m.get(s) ?? 0) + 1); }
  const most = [...m].sort((x, y) => y[1] - x[1])[0]?.[0], [first, next] = storesOf([a]), mine = p && shop(p.country);
  return [...new Set([LOCAL.includes(most) ? most : '', first, first === 'us' ? '' : next, most, mine, m.size ? '' : 'jp'])].filter((x): x is string => !!x).slice(0, 4);
}
/** 在 Apple 上找同一张专辑 */
async function findAlbum(a: Album, p?: Pick<Pressing, 'country'>, patience = 0): Promise<{ row?: Row; at?: NonNullable<Album['apple']>; home?: { who: string; store: string } }> {
  const ts = tongues(a.title).flatMap(t => t.split(' / ')).map(fold).filter(Boolean), as = namesOf(a).map(fold).filter(Boolean), artist = singers(a)[0], mine = (r: Row) => { const x = fold(r.artistName); return !!x && as.some(y => x.includes(y) || y.includes(x)); };
  const self = ts.some(t => as.includes(t)), named = (r: Row, who = '') => [r.collectionName, r.collectionName.replace(/\(.*?\)|\[.*?\]| - (EP|Single)$/g, '')].some(t => ts.includes(fold(t)) || (self || !!who && ts.includes(fold(who))) && as.includes(fold(t)));
  let home: { who: string; store: string } | undefined;
  for (const store of shopsOf(a, p)) {
    const ask = (term: string, by = '') => get(`search?term=${encodeURIComponent(term)}&entity=album&limit=${by ? 200 : 25}${by}&country=${store}`, patience); let row: Row | undefined;
    // 本国的店里按人找：资料上有本国文字的写法就用它；只有罗马字的，看店里把他写成什么
    if (LOCAL.includes(store)) { const own = tongues(a.artist).map(x => x.split(' / ')[0]).find(native), l = await ask(own ?? artist, '&attribute=artistTerm'), who = own ?? homeName(l); if (who) home ??= { who, store }; row = l.find(r => named(r, who) && (mine(r) || !!who && r.artistName.includes(who))); }
    row ??= (await ask(`${artist} ${tongues(a.title)[0]}`)).find(r => named(r) && mine(r)); if (row) return { row, at: { id: row.collectionId, store, who: row.artistName } };
  }
  return { home };
}
/** 免登录的数据库里没有黑胶资料时：曲目和封面取 Apple Music 上的同名专辑，唱片按普通黑胶显示，页面上写明 */
export async function albumFromApple(a: Album, p?: Pick<Pressing, 'country'>): Promise<Album | undefined> {
  const { row, at } = await findAlbum(a, p); if (!row || !at) return;
  const ts = (await get(`lookup?id=${at.id}&entity=song&limit=200&country=${at.store}`)).filter(r => r.wrapperType === 'track' && r.trackName).map((r, i): Track => ({ id: `a${i}`, title: r.trackName!, duration: r.trackTimeMillis ? r.trackTimeMillis / 1000 : 210, ...(r.trackTimeMillis ? {} : { assumed: true }) })); if (!ts.length) return;
  return { ...a, coverUrl: row.artworkUrl100?.replace(/\d+x\d+bb/, '600x600bb') ?? a.coverUrl, apple: at, guess: 'Apple Music', pressings: [standard(ts, a.year)] };
}
