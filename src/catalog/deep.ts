import type { Album } from './types';
import { own } from '../again';
import { type Entry, fold, toEntry, type Row } from './all';
import { binOf, Bytes, inYears, keyOf, loose, split, wordsOf } from './words';
// 目录以外的唱片：名单切成小块放在 find/ 里（tools/pack-find.mjs 生成），搜到哪个词才取哪一块，不用登录。
interface Meta { rows: number; total: number; per: number; bins: number; ids: number; /** 版本表分成几个文件，没有就是没打包 */ press?: number }
/** 一个词出现在哪些张里；part 表示太常见，只存了最热门的一部分 */
interface Hits { at: Map<number, number>; part: boolean }
const kept = new Map<string, Promise<unknown>>();
/** 取过的留着；没取到的下次再取 */
function once<T>(k: string, f: () => Promise<T>): Promise<T> { let p = kept.get(k) as Promise<T> | undefined; if (!p) { kept.set(k, p = f()); p.catch(() => kept.delete(k)); } return p; }
const file = async (n: string) => { const r = await own('find/' + n); if (r.status === 404 || r.headers.get('content-type')?.startsWith('text/html')) return; if (!r.ok) throw new Error(`HTTP ${r.status}`); return r; };
const bin = (n: string) => once(n, async () => { const r = await file(n); return r && new Uint8Array(await r.arrayBuffer()); });
export const deepMeta = () => once('meta', async () => { const r = await file('meta.json'); return r && await r.json() as Meta; });
const rows = (m: Meta, n: number) => once('r' + n, async () => { let who = ''; return ((await (await file(`r/${n}.txt`))?.text()) ?? '').split('\n').map(l => { const [id, title, a, y, bits, mb, kind] = l.split('\t'); who = a || who; const e = toEntry([+id || 0, title, who, +y || 0, parseInt(bits, 36), mb] as Row); if (id[0] === 'r') { e.a.id = id; e.a.link = `https://www.discogs.com/release/${id.slice(1)}`; } if (kind === 's' || kind === 'e') e.a.kind = kind; return e; }); });
const row = async (m: Meta, i: number) => (await rows(m, Math.floor(i / m.per)))[i % m.per];

async function hits(m: Meta, w: string): Promise<Hits> {
  const at = new Map<number, number>(); let part = false; const b = await bin(`w/${binOf(w, m.bins)}.bin`); if (!b) return { at, part };
  const r = new Bytes(b), like = loose(w), take: { from: number; n: number; exact: boolean }[] = []; let off = 0;
  for (let n = r.int(); n > 0; n--) { const t = r.text(), all = r.int(), kept = r.int(), len = r.int(); if (t === w || like && t.startsWith(w)) { take.push({ from: off, n: kept, exact: t === w }); if (kept < all) part = true; } off += len; }
  const head = r.at; for (const x of take) { r.at = head + x.from; for (let i = 0, p = 0; i < x.n; i++) { const v = r.int(); p += Math.floor(v / 32); at.set(p, Math.max(at.get(p) ?? 0, v % 32 * 2 + (x.exact ? 1 : 0))); } }
  return { at, part };
}
/** 按名字搜，热门的在前；艺人名对上的比专辑名对上的靠前 */
export async function findDeep(q: string, max = 160): Promise<Entry[]> {
  const s = split(q), years = s.name ? s.years : [], words = wordsOf(fold(s.name || q)), m = words.length ? await deepMeta() : undefined; if (!m) return [];
  const lists = await Promise.all(words.map(w => hits(m, w))); if (lists.some(l => !l.at.size)) return [];
  // 太常见的词名单不全，只用来排序，取到名字以后再核对
  const full = lists.filter(l => !l.part), use = (full.length ? full : lists).sort((a, b) => a.at.size - b.at.size), found: [number, number][] = [];
  for (const i of use[0].at.keys()) if (use.every(l => l.at.has(i))) { let pop = 0, who = 0, exact = 0; for (const l of lists) { const v = l.at.get(i); if (v === undefined) continue; pop = Math.max(pop, v >> 2); who += v >> 1 & 1; exact += v & 1; } found.push([i, pop + who / lists.length * 5 + exact / lists.length * 4]); }
  found.sort((a, b) => b[1] - a[1] || a[0] - b[0]); const out: Entry[] = [], sure = full.length === lists.length, asked = new Set<number>();
  for (let k = 0; k < found.length && out.length < max && asked.size < 48; k += 60) {
    const some = found.slice(k, k + 60); some.forEach(([i]) => asked.add(Math.floor(i / m.per)));
    for (const e of await Promise.all(some.map(([i]) => row(m, i)))) { if (!e) continue; if (years.length && !inYears(years, e.key ||= fold(`${e.a.artist} ${e.a.title}`), e.a.year)) continue; if (!sure) { const have = wordsOf(e.key ||= fold(`${e.a.artist} ${e.a.title}`)); if (!words.every(w => have.some(h => h === w || loose(w) && h.startsWith(w)))) continue; } out.push(e); }
  }
  return out.slice(0, max);
}
/** 按编号取一张 */
export async function deepRow(id: string): Promise<Album | undefined> {
  const m = await deepMeta(), k = keyOf(id); if (!m || !Number.isFinite(k)) return; const b = await bin(`i/${Math.floor(k / 2) % m.ids}.bin`); if (!b) return;
  const r = new Bytes(b); for (let p = 0; !r.end;) { p += r.int(); const i = r.int(); if (p === k) return (await row(m, i)).a; if (p > k) return; }
}
/** 一张专辑的黑胶版本，收藏的人多的在前。每行：发行号、年份、国家、厂牌、编号、格式 */
export async function deepPressings(id: string): Promise<string[][]> {
  const m = await deepMeta(), k = keyOf(id); if (!m?.press || !Number.isFinite(k)) return []; const n = Math.floor(k / 2) % m.press;
  const t = await once('p' + n, async () => (await (await file(`p/${n}.txt`))?.text()) ?? ''), i = `\n${t}`.indexOf(`\n>${id}\n`); if (i < 0) return [];
  const from = i + id.length + 2, to = t.indexOf('\n>', from); return t.slice(from, to < 0 ? undefined : to).split('\n').filter(Boolean).map(l => l.split('\t'));
}
