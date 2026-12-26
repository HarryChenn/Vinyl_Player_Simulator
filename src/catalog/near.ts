import { own } from '../again';
import { type Entry, find, fold } from './all';
import { pinyin, squash } from './sound';
import { split } from './words';
// 搜不到时猜想找的是什么：少打了空格（“acdc”“pinkfloyd”），或拼错了字母（“radiohed”）。
export const tight = (s: string) => fold(s).replace(/ /g, '');
/** 少打、多打了空格或标点：“acdc” 是 AC/DC，“pinkfloyd” 是 Pink Floyd。名字本来就对得上时返回空 */
export function joined(list: Entry[], q: string): string {
  const k = fold(q), t = k.replace(/ /g, ''); if (t.length < 3) return ''; for (const e of list) if (tight(e.a.artist) === t) return fold(e.a.artist) === k ? '' : e.a.artist; return '';
}
/** 两个词差几处：多一个、少一个、换一个字母，或者相邻两个打反。超过 max 就不再算 */
export function apart(a: string, b: string, max: number): number {
  if (Math.abs(a.length - b.length) > max) return max + 1; let p2: number[] = [], p = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) { const c = [i]; let low = i; for (let j = 1; j <= b.length; j++) { let v = Math.min(p[j] + 1, c[j - 1] + 1, p[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) v = Math.min(v, p2[j - 2] + 1); c.push(v); if (v < low) low = v; } if (low > max) return max + 1; p2 = p; p = c; }
  return p[b.length];
}
let words: { of: Entry[]; at: Map<string, number> } | undefined;
/** 名单里出现过的词 → 最热门的一张排第几 */
const vocab = (list: Entry[]) => { if (words?.of === list) return words.at; const at = new Map<string, number>(); list.forEach((e, i) => { for (const w of (e.key ||= fold(`${e.a.artist} ${e.a.title}`)).split(' ')) if (!at.has(w)) at.set(w, i); }); words = { of: list, at }; return at; };
/** 什么都没搜到时，猜想找的是哪个写法。只改西文；改完要真能搜到才算 */
export function spelled(list: Entry[], q: string): string {
  const { name, years } = split(q), ws = fold(name).split(' ').filter(Boolean), at = vocab(list); if (!ws.length || ws.length > 6) return '';
  const opts = ws.map(w => { const max = w.length < 3 || /[^\x00-\x7f]/.test(w) ? 0 : w.length < 6 ? 1 : 2, l: [string, number, number][] = [[w, 0, at.get(w) ?? 1e9]]; if (max) for (const [v, i] of at) if (v !== w) { const d = apart(w, v, max); if (d <= max) l.push([v, d + (v[0] === w[0] ? 0 : .5), i]); } return l.sort((a, b) => a[1] - b[1] || a[2] - b[2]).slice(0, 6); });
  let sets: [string[], number][] = [[[], 0]]; for (const o of opts) sets = sets.flatMap(([l, c]) => o.map(([w, d]) => [[...l, w], c + d] as [string[], number])).sort((a, b) => a[1] - b[1]).slice(0, 60);
  let best: { cost: number; rank: number; text: string } | undefined;
  for (const [l, cost] of sets) { if (!cost) continue; if (best && cost > best.cost) break; const text = l.join(' '), a = find(list, text)[0]; if (!a) continue; const rank = Math.min(...l.map(w => at.get(w) ?? 1e9)); if (!best || rank < best.rank) best = { cost, rank, text: fold(a.artist) === text ? a.artist : fold(a.title) === text ? a.title : text }; }
  return best ? [best.text, ...years.map(y => y.word)].join(' ') : '';
}
let han: Promise<{ who: string[]; titles: [string, string][] }> | undefined;
/** 中文艺人名和专辑名，名气大的在前，tools/han.mjs 生成。80 KB，打的像拼音又没搜到什么时才取 */
const chinese = () => han ??= own('catalog/han.json').then(r => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json() as Promise<{ who: string[]; titles: [string, string][] }>; }).catch(e => { han = undefined; throw e; });
/** 全拼打的中文名：denglijun、zhou jielun、fan te xi、艺人和专辑连着打也行。whose：只认艺人名（字面上也搜到几张时，免得把别的词当成专辑） */
export async function sounded(q: string, whose = false): Promise<string> {
  const k = squash(q); if (k.length < 5 || !/^(?:(?:[zcs]h|[bpmfdtnlgkhjqxzcsryw])?[aeiouv]{1,3}(?:ng?|r(?![aeiou]))?)+$/.test(k)) return '';
  const [{ who, titles }, py] = await Promise.all([chinese(), pinyin()]), is = (t: string) => !!py(t)?.test(k), name = who.find(is); if (name || whose) return name ?? '';
  const t = titles.find(([t]) => is(t)); if (t) return t[0]; const both = titles.find(([t, w]) => is(w + t) || is(t + w)); return both ? `${both[1]} ${both[0]}` : '';
}
