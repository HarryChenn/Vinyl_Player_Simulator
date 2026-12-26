import type { Album } from './types';
import { own } from '../again';
import { type Entry, fold, isBy, peekRow, toEntry, type Row } from './all';
import { binOf, Bytes, inYears, keyOf, loose, split, tongues, wordsOf } from './words';
// 目录以外的唱片：名单切成小块放在 find/ 里（tools/pack-find.mjs 生成），搜到哪个词才取哪一块，不用登录。
interface Meta { rows: number; total: number; per: number; bins: number; ids: number; /** 版本和曲目分成几个文件，没有就是没打包 */ albums?: number }
/** 一个词出现在哪些张里；part 表示太常见，只存了最热门的一部分 */
interface Hits { at: Map<number, number>; part: boolean }
const kept = new Map<string, Promise<unknown>>();
/** 取过的留着；没取到的下次再取 */
function once<T>(k: string, f: () => Promise<T>): Promise<T> { let p = kept.get(k) as Promise<T> | undefined; if (!p) { kept.set(k, p = f()); p.catch(() => kept.delete(k)); } return p; }
const file = async (n: string) => { const r = await own('find/' + n); if (r.status === 404 || r.headers.get('content-type')?.startsWith('text/html')) return; if (!r.ok) throw new Error(`HTTP ${r.status}`); return r; };
/** 碎片都是 gzip 过的：网站上限 1 GB，不压放不下 */
const open = async (n: string) => { const r = await file(n + '.z'); return r?.body ? new Response(r.body.pipeThrough(new DecompressionStream('gzip'))) : undefined; };
const bin = (n: string) => once(n, async () => { const r = await open(n); return r && new Uint8Array(await r.arrayBuffer()); });
export const deepMeta = (at = '') => once(at + 'meta', async () => { const r = await file(at + 'meta.json'); return r && await r.json() as Meta; });
const rows = (m: Meta, n: number, at = '') => once(at + 'r' + n, async () => { let who = ''; return ((await (await open(`${at}r/${n}`))?.text()) ?? '').split('\n').map(l => { const [id, title, a, y, bits, mb, kind] = l.split('\t'); who = a || who; const e = toEntry([+id || 0, title, who, +y || 0, parseInt(bits, 36), mb] as Row); if (id[0] === 'r') { e.a.id = id; e.a.link = `https://www.discogs.com/release/${id.slice(1)}`; } if (kind === 's' || kind === 'e') e.a.kind = kind; return e; }); });
const row = async (m: Meta, i: number, at = '') => (await rows(m, Math.floor(i / m.per), at))[i % m.per];

async function hits(m: Meta, w: string, dir = ''): Promise<Hits> {
  const at = new Map<number, number>(); let part = false; const b = await bin(`${dir}w/${binOf(w, m.bins)}`); if (!b) return { at, part };
  const r = new Bytes(b), like = loose(w), take: { from: number; n: number; exact: boolean }[] = []; let off = 0;
  for (let n = r.int(); n > 0; n--) { const t = r.text(), all = r.int(), kept = r.int(), len = r.int(); if (t === w || like && t.startsWith(w)) { take.push({ from: off, n: kept, exact: t === w }); if (kept < all) part = true; } off += len; }
  const head = r.at; for (const x of take) { r.at = head + x.from; for (let i = 0, p = 0; i < x.n; i++) { const v = r.int(); p += Math.floor(v / 32); at.set(p, Math.max(at.get(p) ?? 0, v % 32 * 2 + (x.exact ? 1 : 0))); } }
  return { at, part };
}
/** 按名字搜，热门的在前；艺人名对上的比专辑名对上的靠前。名字分批取，每到一批就把目前有的交给 put，后来的只接在后面 */
export async function findDeep(q: string, max = 160, put?: (l: Entry[]) => void): Promise<Entry[]> {
  const s = split(q), years = s.name ? s.years : [], words = wordsOf(fold(s.name || q)), m = words.length ? await deepMeta() : undefined; if (!m) return [];
  const lists = await Promise.all(words.map(w => hits(m, w))); if (lists.some(l => !l.at.size)) return [];
  // 太常见的词名单不全，只用来排序，取到名字以后再核对；在名单里找到的不用核对，那也可能是艺人的另一种写法
  const full = lists.filter(l => !l.part), use = [...full.length ? full : lists].sort((a, b) => a.at.size - b.at.size), found: [number, number][] = [];
  for (const i of use[0].at.keys()) if (use.every(l => l.at.has(i))) { let pop = 0, who = 0, exact = 0; for (const l of lists) { const v = l.at.get(i); if (v === undefined) continue; pop = Math.max(pop, v >> 2); who += v >> 1 & 1; exact += v & 1; } found.push([i, pop + who / lists.length * 5 + exact / lists.length * 4]); }
  found.sort((a, b) => b[1] - a[1] || a[0] - b[0]); const out: Entry[] = [], asked = new Set<number>();
  // 头一批小一点，先有东西看；取多少还是每 24 张看一次
  for (let k = 0, end = 12; k < found.length && (k === 12 || out.length < max && asked.size < 36); k = end, end = k === 12 ? 24 : k + 24) {
    const some = found.slice(k, end); some.forEach(([i]) => asked.add(Math.floor(i / m.per)));
    for (const [k, e] of (await Promise.all(some.map(([i]) => row(m, i)))).entries()) { if (!e) continue; const doubt = words.filter((_, w) => !lists[w].at.has(some[k][0])); if (years.length && !inYears(years, e.key ||= fold(`${e.a.artist} ${e.a.title}`), e.a.year)) continue; if (doubt.length) { const have = wordsOf(e.key ||= fold(`${e.a.artist} ${e.a.title}`)); if (!doubt.every(w => have.some(h => h === w || loose(w) && h.startsWith(w)))) continue; } out.push(e); }
    if (out.length && end < found.length) put?.(out.slice(0, max));
  }
  return out.slice(0, max);
}
/** 一位艺人的全部唱片，热门的在前。名单按艺人排：先从索引里找到他的一张，再顺着往两头读，就是他名下的全部；和别人合写的散在别处，从索引里挑 */
export async function deepBy(name: string, put?: (l: Entry[]) => void): Promise<Entry[]> {
  const n = fold(name), words = wordsOf(n), m = words.length ? await deepMeta() : undefined; if (!m) return [];
  const lists = await Promise.all(words.map(w => hits(m, w))), full = lists.filter(l => !l.part), use = [...full.length ? full : lists].sort((a, b) => a.at.size - b.at.size), found: [number, number][] = [];
  // 每个词都整个落在艺人名里的；太常见的词名单不全，取到名字以后再核对
  for (const i of use[0].at.keys()) { const l = lists.map(x => x.at.get(i)); if (use.every(x => x.at.has(i)) && l.every(v => ((v ?? 3) & 3) === 3)) found.push([i, Math.max(...l.map(v => (v ?? 0) >> 2))]); }
  found.sort((a, b) => b[1] - a[1] || a[0] - b[0]); const out: Entry[] = [], got = new Set<Entry>(), asked = new Set<number>(), rare = full.length > 0 && use[0].at.size < (words.length > 1 ? 3000 : 400); let home = -1, near = -1;
  const add = (e?: Entry) => {
    if (!e || got.has(e)) return; const a = wordsOf(fold(e.a.artist));
    // 索引说是他、署名里却缺了几个词的，那是他的另一种写法（Gushima N.、Getz / Gilberto）；名字里都是常见词时靠不住
    if (isBy(e.a, name) || rare && words.some(w => !a.includes(w))) { got.add(e); out.push(e); }
  };
  const some = async (from: number, to: number) => { const part = found.slice(from, to), l = await Promise.all(part.map(([i]) => row(m, i))); part.forEach(([i], j) => { const at = Math.floor(i / m.per); asked.add(at); if (l[j]) { const k = fold(l[j].a.artist); if (home < 0 && k === n) home = at; else if (near < 0 && k.startsWith(n + ' ')) near = at; } add(l[j]); }); if (to < found.length) put?.([...out]); };
  await some(0, 24); await some(24, 48);
  if (home < 0) home = near; if (home >= 0) {
    const his = (e?: Entry) => !!e && `${fold(e.a.artist)} `.startsWith(n + ' '), mid = await rows(m, home), run = [...mid];
    for (let i = home, l = mid; i > 0 && home - i < 8 && his(l[0]);) { l = await rows(m, --i); run.unshift(...l); }
    for (let i = home, l = mid; (i + 1) * m.per < m.rows && i - home < 8 && his(l[l.length - 1]);) { l = await rows(m, ++i); run.push(...l); }
    run.filter(his).forEach(add);
  }
  for (let k = 48; k < found.length && asked.size < 40; k += 24) await some(k, k + 24);
  return out;
}
/** 一首歌和收它的最热门的那张唱片 */
export interface Song { title: string; artist: string; a: Album }
/** 按曲名搜，可以带上艺人：“dreams fleetwood”。索引由 tools/pack-songs.mjs 生成，只收最热门的十几万张里的歌 */
export async function findSongs(q: string, max = 6): Promise<Song[]> {
  const words = wordsOf(fold(q)), dir = 's/', m = words.length ? await deepMeta(dir) : undefined; if (!m) return [];
  const lists = await Promise.all(words.map(w => hits(m, w, dir))); if (lists.some(l => !l.at.size)) return [];
  // 打的就是一位艺人的名字（queen）：他最热门的唱片有多热门，歌要比这还热门才列
  const main = await deepMeta(), who = main ? await Promise.all(words.map(w => hits(main, w))) : []; let star = -1; for (const [i, v] of who[0]?.at ?? []) if (who.every(l => ((l.at.get(i) ?? 0) & 3) === 3)) star = Math.max(star, v >> 2);
  const full = lists.filter(l => !l.part), use = [...full.length ? full : lists].sort((a, b) => a.at.size - b.at.size), found: [number, number][] = [];
  // 每个词都落在艺人名里的，搜的是艺人，不是歌
  for (const i of use[0].at.keys()) if (use.every(l => l.at.has(i)) && !lists.every(l => (l.at.get(i) ?? 0) >> 1 & 1)) { let pop = 0, exact = 0; for (const l of lists) { const v = l.at.get(i); if (v === undefined) continue; pop = Math.max(pop, v >> 2); exact += v & 1; } if (pop > star) found.push([i, pop + exact / lists.length * 6]); }
  found.sort((a, b) => b[1] - a[1] || a[0] - b[0]); const near = (w: string, l: string[]) => l.some(h => h === w || loose(w) && h.startsWith(w)), out: { e: Entry; s: number; whole: boolean }[] = [];
  // 分批取，一批一个来回：先取最热门的几首，够数了、后面的就算全对上也排不进来，就不取了
  const top = () => out.filter(x => x.whole).sort((a, b) => b.s - a.s)[max - 1]?.s ?? -1;
  for (let from = 0, to = 12; from < Math.min(40, found.length) && top() < found[from][1] + 21; from = to, to = 40) for (const [n, e] of (await Promise.all(found.slice(from, to).map(([i]) => row(m, i, dir)))).entries()) {
    const k = from + n; if (!e) continue; const t = wordsOf(fold(e.a.title)), who = wordsOf(fold(e.a.artist)), inside = words.filter(w => near(w, t)).length;
    // 不在曲名里的词，得是这位艺人的名字，或他的另一种写法（只记在名单里）
    if (!inside || inside < t.length * 0.4 || words.some((w, j) => !near(w, t) && !near(w, who) && !((lists[j].at.get(found[k][0]) ?? 0) >> 1 & 1)) || words.every(w => near(w, who))) continue; out.push({ e, whole: inside === words.length, s: found[k][1] + inside / t.length * 9 + inside / words.length * 12 });
  }
  // 有歌名整个对上的，就不要拿艺人名凑数的
  const got = out.filter(x => x.whole || !out.some(y => y.whole)).sort((a, b) => b.s - a.s).slice(0, max); return (await Promise.all(got.map(async ({ e }) => { const a = peekRow(e.a.id) ?? await deepRow(e.a.id); return a && { title: e.a.title, artist: e.a.artist, a }; }))).filter(x => !!x);
}
/** 按编号取一张 */
export async function deepRow(id: string): Promise<Album | undefined> {
  const m = await deepMeta(), k = keyOf(id); if (!m || !Number.isFinite(k)) return; const b = await bin(`i/${Math.floor(k / 2) % m.ids}`); if (!b) return;
  const r = new Bytes(b); for (let p = 0; !r.end;) { p += r.int(); const i = r.int(); if (p === k) return (await row(m, i)).a; if (p > k) return; }
}
/** 一张专辑的全部黑胶版本和曲目，原版在前，其余按年份。
 * rows 每行：发行号、年份、国家、厂牌、编号、格式、用第几份曲目、备注；lists 每首：面号、曲名、时长、艺人 */
export interface Pressed { rows: string[][]; lists: string[][][] }
/** 只差大小写、标点的算同一首，和 tools/dump/pack.go 的 plain 一样 */
const plain = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
/** 这张专辑里哪些歌有整首的视频：按曲名查 */
export async function deepVideos(id: string): Promise<(title: string) => { id: string; len: number } | undefined> {
  const g = await part(id), none = () => undefined; if (!g?.c[19]) return none; const { c, at, sum } = g, by = new Map<string, { id: string; len: number }>(), v = sum(c[16], at), l = sum(c[2], at), t = sum(c[11], l), n = c[11].slice(l, l + +c[2][at]).reduce((s, x) => s + +x, 0);
  for (let i = t; i < t + n; i++) if (c[19][i]) { const k = v + +c[19][i]; by.set(plain(c[13][i]), { id: c[17][k], len: +c[18][k] }); }
  return title => by.get(plain(title));
}
/** 一首歌在这张唱片里排第几、共几首：各版本的曲名可能换一种文字写，位置一样 */
export async function deepSpot(id: string, title: string): Promise<{ i: number; n: number } | undefined> {
  const g = await part(id); if (!g) return; const { c, at, sum } = g, l = sum(c[2], at), want = plain(title); let t = sum(c[11], l);
  for (let k = l; k < l + +c[2][at]; k++) { // 没有面号的是小标题，不算一首
    const all = c[13].slice(t, t += +c[11][k]).filter((_, j, l) => c[12][t - l.length + j]), i = all.findIndex(x => tongues(x).some(y => plain(y) === want)); if (i >= 0) return { i, n: all.length }; }
}
export async function deepAlbum(id: string): Promise<Pressed | undefined> {
  const g = await part(id); if (!g) return; const { c, at, sum } = g, v = sum(c[1], at), l = sum(c[2], at); let t = sum(c[11], l);
  return { rows: Array.from({ length: +c[1][at] }, (_, i) => c.slice(3, 11).map(x => x[v + i])), lists: Array.from({ length: +c[2][at] }, (_, i) => { const len = +c[11][l + i], from = t; t += len; return Array.from({ length: len }, (_, j) => c.slice(12, 16).map(x => x[from + j])); }) };
}
/** 这张专辑所在的那片，和它是片里的第几张 */
async function part(id: string) {
  const m = await deepMeta(), k = keyOf(id); if (!m?.albums || !Number.isFinite(k)) return; const n = Math.floor(k / 2) % m.albums;
  // 按列存的，写法见 tools/dump/pack.go
  const c = await once('a' + n, async () => { const t = await (await open(`a/${n}`))?.text(); return t?.split('\x02').map(x => x.split('\n')); }), at = c?.[0].indexOf(id) ?? -1; if (!c || at < 0) return;
  return { c, at, sum: (l: string[], n: number) => { let s = 0; for (let i = 0; i < n; i++) s += +l[i]; return s; } };
}
