import type { Album, Pressing, Track } from './types';
import { fold } from './all';
import { standard } from './guess';
import { codeOf } from './country';
import { almost, forms, heardAs, listen, squash } from './sound';
import { tongues } from './words';
/** 封面和 30 秒官方试听，附商店链接。每次向 Apple 现取，不随应用分发。 */
interface Row { wrapperType: string; collectionId: number; collectionName: string; collectionViewUrl: string; artistName: string; artworkUrl100?: string; trackName?: string; previewUrl?: string; trackTimeMillis?: number; trackCount?: number; artistId?: number; releaseDate?: string }
/** 上一次被 Apple 说“问得太勤”是什么时候 */
export let limited = -1e9;
/** 同一个问题问过就用上次的答案：找封面和找试听常问到同一位艺人 */
const asked = new Map<string, Promise<Row[]>>();
const get = (path: string, patience = 0): Promise<Row[]> => { let p = asked.get(path); if (!p) { asked.set(path, p = ask(path, patience)); p.catch(() => asked.delete(path)); if (asked.size > 60) asked.delete(asked.keys().next().value!); } return p; };
/** patience：被说问得太勤时，最多等多少毫秒再问；平时不等 */
const ask = async (path: string, patience: number): Promise<Row[]> => {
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

const n = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ''), bare = (s: string) => n(s.replace(/\(.*?\)|\[.*?\]|（.*?）/g, '').replace(/ [-–] [^-–]*\b(version|mix|remix|edit|dub|instrumental|live|remaster(ed)?|demo|mono|stereo)\b.*$/i, ''));
/** 第几乐章：曲名里 “: 2. ” 或 “: II. ” 的那个数，没有就是 0 */
const movement = (s: string) => { const x = /(?:^|: ?)(\d{1,2}|[IVX]+)\. /.exec(s)?.[1]; return !x ? 0 : /\d/.test(x) ? +x : [...x].reduce((k, c, i) => { const v = { I: 1, V: 5, X: 10 } as Record<string, number>; return k + (v[c] < (v[x[i + 1]] ?? 0) ? -v[c] : v[c]); }, 0); };
/** 括号里或横线后面写的是哪个版本：混音、现场、伴奏……；重制、单曲版、电台版之类还是同一个录音，不算 */
const version = (s: string) => [...s.matchAll(/[([（]([^)\]）]*)[)\]）]| [-–] (.+)$/g)].map(x => x[1] ?? x[2]).filter(x => /\b(re-?mix|mix|rmx|dub|instrumental|live|acoustic|demo|a ?cap+el+a|extended|reprise|take|version|edit)\b|现场|現場|伴奏|ライブ/i.test(x) && !/remaster|\b(original|album|single|radio|lp|mono|stereo|7")\b/i.test(x)).map(x => n(x)).join('');
/** 只收曲名真正对得上的。exact：songs 就是这张专辑，曲数一样时允许按顺序补上写法不同的曲名；'any'：songs 是这位艺人的歌，哪张专辑里的都行 */
export function pickPreviews(songs: (Pick<Row, 'trackTimeMillis'> & Pick<Row, 'trackName' | 'artistName' | 'collectionName' | 'collectionViewUrl' | 'previewUrl' | 'artworkUrl100'>)[], album: { title: string; artist: string }, titles: string[], exact: boolean | 'any' = false, heard?: Awaited<ReturnType<typeof listen>>): { urls: (string | undefined)[]; /** 对上的那首有多长（秒） */ lens: (number | undefined)[]; /** 同一首歌，但录音是另一个版本 */ other: boolean[]; link?: string; cover?: string } {
  const ok = songs.filter(s => s.trackName), same = ok.filter(s => n(s.collectionName).startsWith(n(album.title))), mine = same.find(s => n(s.artistName).includes(n(album.artist))), pool = exact ? ok : same.length ? same : ok.filter(s => n(s.artistName).includes(n(album.artist))), used = new Set<number>();
  // 一轮比一轮松，每一轮都让所有曲目先挑：“Song (Dub)” 不能抢走 “Song” 的那首
  const hit = titles.map(() => -1), called = pool.map(s => [n(s.trackName!), bare(s.trackName!)]), way = pool.map(s => version(s.trackName!)), other = titles.map(() => false);
  const near = (a: string, b: string) => (a.startsWith(b) && (exact !== 'any' || b.length > 5)) || (b.length > 5 && a.includes(b)) || (a.length > 5 && b.startsWith(a)), want = titles.map(t => ({ // Discogs 的双语曲名写成 “原名 = 译名”
    names: tongues(t).flatMap(x => [n(x), bare(x)]).filter(Boolean), way: version(t) }));
  // 就是这张专辑时，曲名没写 Live、对方写了也算同一首；从别处找来的，版本要一样
  const alike = (k: number, i: number) => want[k].way === way[i] || !!want[k].way && !!way[i] && (way[i].includes(want[k].way) || want[k].way.includes(way[i])) || exact === true && !want[k].way;
  for (const [f, strict] of [[(a: string, b: string) => a === b, true], [near, true], [(a: string, b: string) => a === b, false], [near, false]] as const) want.forEach((w, k) => { if (hit[k] >= 0) return; let i = strict ? called.findIndex(([a], i) => !used.has(i) && a === w.names[0]) : -1; if (i < 0) i = called.findIndex((l, i) => !used.has(i) && (!strict || alike(k, i)) && w.names.some(x => l.some(a => f(a, x)))); if (i >= 0) { hit[k] = i; used.add(i); other[k] = !alike(k, i); } });
  // 店里照读音写的曲名
  if (heard && exact === true) { const l = heardAs(pool.flatMap((s, i) => used.has(i) || native(s.trackName!) ? [] : [{ collectionName: s.trackName!, i }])); titles.forEach((t, k) => { const x = hit[k] < 0 && native(t) ? heard(tongues(t), 0, [], l.filter(y => !used.has(y.row.i)), true) : undefined; if (x) { hit[k] = x.i; used.add(x.i); } }); }
  // 古典的乐章各国写法不同，编号一样：“2. Marche funèbre” 就是 “II. Marcia funebre”。同号的不止一首就分不清，不配
  if (exact === true) { const no = pool.map(s => movement(s.trackName!)); titles.forEach((t, k) => { const x = hit[k] < 0 ? movement(t) : 0, l = x ? no.flatMap((y, i) => y === x ? [i] : []) : []; if (l.length === 1 && !used.has(l[0]) && titles.filter(y => movement(y) === x).length === 1) { hit[k] = l[0]; used.add(l[0]); } }); }
  // 按顺序补，只在两边文字不同（日文对英文），或者大半都已对上时；两首的单曲常换 B 面，不能硬配
  const most = titles.length > 3 && used.size * 2 > titles.length, m = exact === true && pool.length === titles.length ? hit.map((i, t) => i >= 0 ? i : used.has(t) || !(most || native(titles[t]) !== native(pool[t].trackName!)) ? -1 : t) : hit;
  return { urls: m.map(i => pool[i]?.previewUrl), lens: m.map((i, k) => other[k] ? undefined : pool[i]?.trackTimeMillis && pool[i].trackTimeMillis! / 1000), other, link: pool[m.find(i => i >= 0) ?? -1]?.collectionViewUrl, cover: (mine ?? (exact === true ? ok[0] : undefined))?.artworkUrl100?.replace(/\d+x\d+bb/, '1200x1200bb') };
}
/** 没查到曲目，拿“Side A”顶着的 */
export const untitled = (p: Pressing) => p.sides.every(s => s.tracks.every(t => /^Side [A-Z]$/.test(t.title)));
export async function loadPreviews(a: Album, p: Pressing): Promise<ReturnType<typeof pickPreviews>> {
  const titles = p.sides.flatMap(s => s.tracks.map(t => t.title)), wait = 60000; if (untitled(p)) return { urls: titles.map(() => undefined), lens: [], other: [] };
  const found = a.apple ? undefined : await findAlbum(a, p, wait), at = a.apple ??= found?.at, song = (l: Row[]) => l.filter(r => r.wrapperType === 'track');
  const r = pickPreviews(at ? song(await get(`lookup?id=${at.id}&entity=song&limit=200&country=${at.store}`, wait)) : [], a, titles, true, titles.some(native) ? await listen(at?.store === 'jp') : undefined), left = titles.flatMap((_, i) => r.urls[i] ? [] : [i]); if (!left.length) return r;
  // 这张里没有的（或者整张都没上架），在同一家店里找这位艺人的同名歌；两面各一位艺人的，两位都找；合辑按每首写的艺人找，最多问六位
  const store = at?.store ?? found?.home?.store ?? shopsOf(a, p)[0], sure = at?.who ?? found?.home?.who, two = singers(a), bys = p.sides.flatMap(s => s.tracks.map(t => t.by ?? '')), whos = two.length > 1 ? two.slice(0, 3) : VARIOUS.test(two[0]) ? [...new Set(left.map(i => bys[i]).filter(Boolean))].slice(0, 6) : [sure ?? two[0]], each = whos.length > 1 || VARIOUS.test(two[0]); let todo = left, { link, cover } = r;
  for (const who of whos) {
    if (!todo.length) break; const by = !!sure || each, names = (each ? [who] : [who, ...namesOf(a)]).map(n).filter(Boolean), his = (s: Row) => { const x = n(s.artistName); return names.some(y => x.includes(y) || (x.length > 4 && y.startsWith(x))); };
    // 没认准是哪位时先连专辑名一起搜，还缺的再按排在最前的那位艺人搜
    for (const [term, attr] of by ? [[who, '&attribute=artistTerm']] : [[`${who} ${tongues(a.title)[0]}`, ''], [lead(who), '&attribute=artistTerm']]) {
      if (!todo.length) break; const more = song(await get(`search?term=${encodeURIComponent(term)}&entity=song&limit=200${attr}&country=${store}`, wait).catch(() => [])), ask = VARIOUS.test(two[0]) ? todo.filter(i => bys[i] === who) : todo, m = pickPreviews(more.filter(his).sort((x, y) => +variant(x) - +variant(y)), a, ask.map(i => titles[i]), 'any');
      ask.forEach((i, k) => { r.urls[i] = m.urls[k]; r.other[i] = m.other[k]; r.lens[i] ??= m.lens[k]; }); todo = todo.filter(i => !r.urls[i]); link ??= m.link; cover ??= m.cover;
    }
  }
  return { urls: r.urls, lens: r.lens, other: r.other, link, cover };
}
/** 先问哪个地区的店：中文歌手去香港、台湾，日本的去日本，其余去美国 */
export function storesOf(as: Pick<Album, 'title' | 'artist' | 'genre'>[]): string[] {
  const t = as.map(a => a.title + a.artist).join(''), g = as[0].genre; if (g === '华语流行') return ['hk', 'tw']; if (g === '日本流行' || /[\u3040-\u30ff]/.test(t)) return ['jp', 'us']; return /[\u4e00-\u9fff]/.test(t) ? ['hk', 'jp'] : ['us', 'gb'];
}
/** 艺人名比对用的写法。日本区把姓和名隔开写（松田 聖子），资料上是连着的 */
const person = (s: string) => fold(s.replace(/(?<=[\u3040-\u30ff\u3400-\u9fff々])[ \u3000](?=[\u3040-\u30ff\u3400-\u9fff々])/g, ''));
/** 一位艺人的全部专辑封面，一次请求取回：封面库里没有图的，用它补上 */
const known = new Map<string, ReturnType<typeof askCovers>>();
export function artistCovers(artist: string, names: string[], stores: string[], full = false): Promise<(l: Album[]) => void> {
  const k = fold(artist) + (full ? '+' : ''); let p = known.get(k); if (!p) known.set(k, p = askCovers(artist, names, stores, full)); return p.then(r => { if (!r.size) known.delete(k); return r.fill; });
}
/** full：搜索会漏，再按艺人编号把他的专辑列全 */
async function askCovers(artist: string, called: string[], stores: string[], full: boolean) {
  const names = called.map(person);
  const bare = (t: string) => fold(t.replace(/\(.*?\)|\[.*?\]| - (EP|Single)$/g, '').replace(/\bPt\b\.?/i, 'Part')).replace(/ /g, ''), m = new Map<string, { url: string; rank: number }>(), latin: Row[] = [];
  // 本人的专辑最可靠，其次本人的单曲，再次和别人一起出的；和别人合作的单曲（3）常是晚会、翻唱，不当成他自己那张唱片的封面
  const rankOf = (r: Row, who: string) => (names.includes(person(r.artistName)) || r.artistName === who ? 0 : 2) + (/ - Single$/i.test(r.collectionName) ? 1 : 0), alone = (a: Album) => tongues(a.artist).some(t => fold(t) === fold(artist));
  const put = (k: string, r: Row, rank: number) => { if (r.artworkUrl100 && rank < (m.get(k)?.rank ?? 9)) m.set(k, { url: r.artworkUrl100.replace(/\d+x\d+bb/, '600x600bb'), rank }); };
  // 搜出来的有别人的致敬专辑和翻唱，只收这位艺人自己的；本国的店里收获少，才再问下一家；一张都没有的，去日本区看看是不是罗马字写的日本艺人
  const from = performance.now(); for (const s of new Set([...stores, 'jp'])) if (m.size < (stores.includes(s) ? 10 : 1) && limited < from) { const l = await get(`search?term=${encodeURIComponent(artist)}&entity=album&attribute=artistTerm&limit=200&country=${s}`).catch(() => []), who = LOCAL.includes(s) && !native(artist) ? homeName(l) : '', id = full && l.find(r => names.includes(person(r.artistName)) || !!who && r.artistName === who)?.artistId, all = id ? [...l, ...await discography(id, s).catch(() => [])] : l; for (const r of all) { const k = bare(r.collectionName), by = ` ${person(r.artistName)} `, rank = rankOf(r, who); if (names.some(n => by.includes(` ${n} `)) || who && r.artistName.includes(who)) put(k, r, rank); if (rank < 2) { for (const x of forms(r.collectionName, names, true)) put(x, r, 2); if (!native(r.collectionName)) latin.push(r); } } }
  // 双 A 面单曲两首歌都写在名字里，先按全名对，再按第一首对；名字后面挂着“某某版”的，去掉再对一次；还对不上就换个写法，再不行看是不是照读音登记的
  const heard = latin.length && LOCAL.includes(stores[0]) ? await listen(stores[0] === 'jp') : undefined, said = heardAs(latin);
  return { size: m.size, fill: (l: Album[]) => { for (const a of l) a.spareUrl ??= [...[...tongues(a.title), a.title.split(' / ')[0], a.title.replace(/ [-–] [^-–]*(edition|version|ver\.|remaster|mix|anniversary)\S*$/i, '')].map(bare), ...forms(a.title, names)].map(t => m.get(t)).find(x => x && (x.rank < 3 || !alone(a)))?.url ?? [...m].find(([k, x]) => x.rank < 3 && almost(k, bare(tongues(a.title)[0])))?.[1].url ?? heard?.(tongues(a.title), +a.year, names, said)?.artworkUrl100?.replace(/\d+x\d+bb/, '600x600bb'); } };
}
/** 古典曲名各国写法不同：Symphonie Nr. 3 = Symphony No. 3 */
const word = (w: string) => /^(sym?ph|sinf)oni/.test(w) ? 'symphony' : /^(nr|nos|n)$/.test(w) ? 'no' : /^(kon[zc]ert|concerto)/.test(w) ? 'concerto' : /^sonat/.test(w) ? 'sonata' : w;
/** 版本用词，不算名字的一部分 */
const EDITION = /^(the|a|an|deluxe|expanded|special|limited|edition|version|remaster(ed)?|live|mono|stereo|anniversary|original|bonus|tracks?|album|ep|lp|\d+(st|nd|rd|th)?)$/;
/** 这些地方的店，艺人名常写本国文字，唱片资料上写的却是罗马字 */
const LOCAL = ['jp', 'kr', 'tw', 'hk', 'cn', 'th'], native = (s: string) => /[^\u0000-\u024f\u2000-\u206f]/.test(s);
/** 按罗马字搜艺人，前十条里出现最多的本国文字写法就是本人；偶尔有一两条是和别人合作的。各是各的，说明搜到的只是重名，不算 */
function homeName(l: Row[]): string { const m = new Map<string, number>(); for (const r of l.slice(0, 10)) if (native(r.artistName)) m.set(r.artistName, (m.get(r.artistName) ?? 0) + 1); const [who, c] = [...m].sort((x, y) => y[1] - x[1])[0] ?? ['', 0]; return c >= 3 || c * 2 >= Math.min(10, l.length) ? who : ''; }
const namesOf = (a: Album) => [...tongues(a.artist), ...(a.alias?.split(' / ') ?? [])];
/** 现场、重混、伴奏这些不是原版的，排在后面 */
const variant = (r: Row) => /\b(live|remix|mix|karaoke|instrumental|acoustic|demo|re-?recorded)\b/i.test(r.trackName + ' ' + r.collectionName);
const VARIOUS = /^(various|群星)/i;
/** 几位一起署名时，排在最前的那位 */
const lead = (s: string) => s.split(/ (?:& Friends|with|feat\.?|featuring|\+) |, /i)[0];
/** 两面各是一位艺人的，写作“甲 / 乙” */
const singers = (a: Album) => tongues(a.artist)[0].split(' / ');
/** 去哪几家店找这张：亚洲压的先去本国；其余先去美国，再去压得最多的国家和手上这版的国家，都没有再去英国 */
export function shopsOf(a: Album, p?: Pick<Pressing, 'country'>): string[] {
  const m = new Map<string, number>(), shop = (c: string) => codeOf(c)?.toLowerCase(); for (const x of a.pressings) { const s = shop(x.country); if (s) m.set(s, (m.get(s) ?? 0) + 1); }
  const most = [...m].sort((x, y) => y[1] - x[1])[0]?.[0], [first, next] = storesOf([a]), mine = p && shop(p.country);
  return [...new Set([LOCAL.includes(most) ? most : '', first, first === 'us' ? '' : next, most, mine, m.size ? '' : 'jp', first === 'us' && !LOCAL.includes(most) ? 'gb' : ''])].filter((x): x is string => !!x).slice(0, 5);
}
const discography = async (id: number, store: string, patience = 0) => (await get(`lookup?id=${id}&entity=album&limit=200&country=${store}`, patience)).filter(r => r.wrapperType === 'collection');
/** 在 Apple 上找同一张专辑 */
async function findAlbum(a: Album, p?: Pick<Pressing, 'country'>, patience = 0): Promise<{ row?: Row; at?: NonNullable<Album['apple']>; home?: { who: string; store: string } }> {
  // 古典唱片常把作曲家、乐团、指挥一起署名，店里只写其中一两位
  const each = tongues(a.artist).flatMap(x => { const l = x.split(/, | & | and | \/ /i); return l.length > 1 ? l.map(fold).filter(y => y.includes(' ')) : []; });
  const ts = tongues(a.title).flatMap(t => t.split(' / ')).map(fold).filter(Boolean), as = namesOf(a).map(person).filter(Boolean), artist = singers(a)[0], mine = (r: Row) => { const x = person(r.artistName); return !!x && (as.some(y => x.includes(y) || y.includes(x)) || each.some(y => ` ${x} `.includes(` ${y} `))); };
  const self = ts.some(t => as.includes(t)), plain = (t: string) => fold(t.replace(/\(.*?\)|\[.*?\]| - (EP|Single)$/g, '')), named = (r: Row, who = '') => [fold(r.collectionName), plain(r.collectionName)].some(t => ts.includes(t) || (self || !!who && ts.includes(fold(who))) && as.includes(t));
  // 名字里多出来的只是艺人名或“豪华版”这类词，也算
  const own = new Set(as.flatMap(x => x.split(' '))), near = (r: Row) => { const l = plain(r.collectionName).split(' ').map(word); return ts.some(t => { const w = t.split(' ').map(word); return w.join('').length > 3 && w.every(x => l.includes(x)) && l.every(x => w.includes(x) || own.has(x) || EDITION.test(x)); }); };
  const count = p && 'sides' in p ? (p as Pressing).sides.reduce((k, x) => k + x.tracks.length, 0) : 0, best = (l: Row[]) => count ? [...l].sort((x, y) => Math.abs((x.trackCount ?? 99) - count) - Math.abs((y.trackCount ?? 99) - count))[0] : l[0];
  const ways = new Set([...ts.map(squash), ...forms(a.title, as)]), heard = native(a.title) ? await listen(shopsOf(a, p)[0] === 'jp') : undefined;
  const pick = (l: Row[], who = '') => {
    // 和别人合作的单曲（晚会、翻唱）不是这张；整张的唱片先不看单曲
    const lone = (r: Row) => / - Single$/i.test(r.collectionName), his = l.filter(r => (mine(r) || !!who && r.artistName.includes(who)) && !(lone(r) && r.artistName !== who && !as.some(y => y.includes(person(r.artistName))))), main = count > 3 ? his.filter(r => !lone(r)) : his;
    return best(main.filter(r => named(r, who))) ?? best(main.filter(near)) ?? best(main.filter(r => forms(r.collectionName, who ? [...as, who] : as, true).some(x => ways.has(x)))) ?? best(main.filter(r => almost(squash(plain(r.collectionName)), squash(plain(tongues(a.title)[0]))))) ?? heard?.(tongues(a.title), +a.year, as, heardAs(main.filter(r => !native(r.collectionName)))) ?? best(his.filter(r => named(r, who)));
  };
  let home: { who: string; store: string } | undefined;
  for (const [i, store] of shopsOf(a, p).entries()) {
    const ask = (term: string, by = '') => get(`search?term=${encodeURIComponent(term)}&entity=album${by}&limit=${by ? 200 : 25}&country=${store}`, patience), local = LOCAL.includes(store); let row: Row | undefined;
    // 按人找最准：一次拿到他的全部专辑。本国的店里，资料上有本国文字的写法就用它；只有罗马字的，看店里把他写成什么
    if (local || !i) { const same = local ? tongues(a.artist).map(x => x.split(' / ')[0]).find(native) : undefined, l = await ask(same ?? artist, '&attribute=artistTerm'), who = same ?? (local ? homeName(l) : ''); if (who) home ??= { who, store }; row = pick(l, who);
      // 搜索会漏掉一些大牌专辑，按艺人编号列出来的才全；列全了还没有，就是这家店没有
      if (!row) { const id = l.find(r => as.includes(person(r.artistName)) || !!who && r.artistName === who)?.artistId; if (id) { row = pick(await discography(id, store, patience), who); if (!row) continue; } } }
    row ??= pick(await ask(`${artist} ${tongues(a.title)[0]}`)); if (row) return { row, at: { id: row.collectionId, store, who: row.artistName } };
  }
  return { home };
}
/** 免登录的数据库里没有黑胶资料时：曲目和封面取 Apple Music 上的同名专辑，唱片按普通黑胶显示，页面上写明 */
export async function albumFromApple(a: Album, p?: Pick<Pressing, 'country'>): Promise<Album | undefined> {
  const { row, at } = await findAlbum(a, p); if (!row || !at) return;
  const ts = (await get(`lookup?id=${at.id}&entity=song&limit=200&country=${at.store}`)).filter(r => r.wrapperType === 'track' && r.trackName).map((r, i): Track => ({ id: `a${i}`, title: r.trackName!, duration: r.trackTimeMillis ? r.trackTimeMillis / 1000 : 210, ...(r.trackTimeMillis ? {} : { assumed: true }) })); if (!ts.length) return;
  return { ...a, coverUrl: row.artworkUrl100?.replace(/\d+x\d+bb/, '600x600bb') ?? a.coverUrl, apple: at, guess: 'Apple Music', pressings: [standard(ts, a.year)] };
}
