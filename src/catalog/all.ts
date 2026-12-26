import { useSyncExternalStore } from 'react';
import type { Album } from './types';
import t2s from './t2s.json';
import { folder, inYears, parties, split, tongues } from './words';
import { own } from '../again';
/** “全部唱片”的目录，由 tools/fetch-index.mjs 生成：只有名字、年份、流派和编号，按拥有的人数排。版本、曲目、封面在打开时才取。 */
export type Row = [id: number, title: string, artist: string, year: number, genres: number, mb: string];
/** 流派位的顺序，和 tools/fetch-index.mjs 一致 */
export const GENRES = ['摇滚', '流行', '电子', '爵士', '放克与灵魂', '嘻哈', '古典', '民谣与世界音乐', '拉丁', '雷鬼', '蓝调', '影视音乐', '儿童', '非音乐', '铜管与军乐', '华语流行', '日本流行'];
/** Discogs 的写法 → 界面上的写法 */
const NAMES = ['Rock', 'Pop', 'Electronic', 'Jazz', 'Funk / Soul', 'Hip Hop', 'Classical', 'Folk, World, & Country', 'Latin', 'Reggae', 'Blues', 'Stage & Screen', "Children's", 'Non-Music', 'Brass & Military'];
export const genreName = (s = '') => GENRES[NAMES.indexOf(s)] ?? s;
export const caa = (mb: string) => `https://coverartarchive.org/release-group/${mb}/front-500`;
/** 22 位的 base64url → MusicBrainz 编号 */
export function uuid(s: string) { const h = [...atob(s.replace(/-/g, '+').replace(/_/g, '/'))].map(c => c.charCodeAt(0).toString(16).padStart(2, '0')).join(''); return h.replace(/^(.{8})(.{4})(.{4})(.{4})/, '$1-$2-$3-$4-'); }
export interface Entry { a: Album; bits: number; key: string }
/** 搜索时不分大小写、音调符号、繁简体和标点 */
export const fold = folder(t2s);
export function toEntry([id, title, artist, year, bits, mb]: Row): Entry {
  const m = mb ? uuid(mb) : undefined, g = bits >> 15 & 1 ? 15 : bits >> 16 & 1 ? 16 : 31 - Math.clz32(bits & -bits);
  return { bits, key: '', a: { id: String(id), source: 'discogs', title, artist, year: year ? String(year) : '', genre: GENRES[g] ?? '', mb: m, coverUrl: m && caa(m), link: `https://www.discogs.com/master/${id}`, pressings: [] } };
}
/** 每个词都要出现，写了年份的按年份挑；名字一样的排前面，其余按原来的热门顺序。extra 是从分片名单里已经搜到的，接在后面一起排 */
export function find(list: Entry[], q: string, extra: Entry[] = []): Album[] {
  const s = split(q), k = fold(q), n = fold(s.name), w = n.split(' ').filter(Boolean); if (!w.length && !s.years.length) return [];
  const name = (e: Entry) => e.key ||= fold(`${e.a.artist} ${e.a.title}`), hit = list.filter(e => w.every(x => name(e).includes(x)) && inYears(s.years, name(e), e.a.year)); extra.forEach(name); hit.push(...extra);
  // 专辑和艺人同名时，看哪边更热门：搜 Radiohead 先出乐队的唱片，搜 Blue 先出那张专辑
  const bare = (x: string) => x.replace(/^the /, ''), same = (x: string) => x === k || !!n && bare(x) === bare(n), by = (e: Entry) => same(fold(e.a.artist)), titled = hit.findIndex(e => same(fold(e.a.title)) && !by(e)), band = hit.findIndex(by), first = band >= 0 && (titled < 0 || band < titled);
  const rank = (e: Entry) => first && by(e) ? 0 : same(fold(e.a.title)) ? 1 : by(e) ? 2 : e.key.startsWith(n || k) ? 3 : w.length || e.key.includes(k) ? 4 : 5;
  return hit.map(e => [rank(e), e] as const).sort((x, y) => x[0] - y[0]).map(([, e]) => e.a);
}

/** 这张是不是这位艺人的：名字要整个对上，搜 Prince 不会带出 Prince Buster。合作的、带乐队的也算；who 可以写成“英文名 = 原文名” */
export function isBy(a: Album, who: string): boolean {
  const bare = (x: string) => fold(x).replace(/^the /, ''), solo = (x: string) => !/ |[^\x00-\u024f]/.test(fold(x)), parts = parties(a.artist).flatMap(tongues);
  return tongues(who).some(name => {
    const w = bare(name), n = fold(name); if (!w) return false;
    return parts.some(x => {
      const k = bare(x); if (k === w || w.includes(' ') && k.startsWith(w + ' ') && /^(trio|quartet|quintet|sextet|septet|octet|orchestra|big band|group|band|ensemble)$/.test(k.slice(w.length + 1))) return true;
      // “Prince And The Revolution”是他，“Love And Rockets”不是 Love：只有一个词的名字，另一边得像个完整的名字
      const l = x.split(/\s*[,&、]\s*|\s+(?:\+|and|y|et|und|con|x)\s+/i); return l.length > 1 && l.some(p => fold(p) === n) && (!solo(name) || /\s\+\s/.test(x) || !l.every(solo));
    });
  });
}

/** part：最热门的已经取好，其余的等按分类、年代筛，或翻到底时再取 */
interface State { list: Entry[]; done: boolean; bad?: boolean; part?: boolean }
export let state: State = { list: [], done: false }, job: Promise<void> | undefined; const subs = new Set<() => void>(), byId = new Map<string, Album>();
const set = (s: State) => { state = s; subs.forEach(f => f()); };
const load = async (n: string) => { const r = await own(`catalog/${n}.json`); if (!r.ok) throw new Error(`HTTP ${r.status}`); const l = (await r.json() as Row[]).map(toEntry); l.forEach(e => byId.set(e.a.id, e.a)); return l; };
/** 先取最热门的几百张，再取两万多张。lazy：名单可以分片搜时，剩下的五万张先不取 */
export const loadAll = (lazy: Promise<unknown> = Promise.resolve()) => job ??= (async () => { const rest = load('rest'); rest.catch(() => {}); const top = await load('top'); set({ list: top, done: false }); const all = [...top, ...await rest]; if (await lazy.catch(() => {})) return set({ list: all, done: true, part: true }); set({ list: all, done: false }); set({ list: [...all, ...await load('more')], done: true }); })().catch(() => { job = undefined; set({ ...state, done: true, bad: true }); });
export function loadMore() {
  if (!state.part || !state.done) return; const { list } = state; set({ list, done: false, part: true });
  load('more').then(l => set({ list: [...list, ...l], done: true }), () => set({ list, done: true, part: true, bad: true }));
}
export const useAll = () => useSyncExternalStore(f => { subs.add(f); return () => { subs.delete(f); }; }, () => state);
/** 流派对应的 Discogs 查询条件 */
export const discogsQuery = (t: number) => t === 15 ? ['style=Cantopop', 'style=Mandopop'] : t === 16 ? ['style=City+Pop', 'style=J-pop'] : ['genre=' + encodeURIComponent(NAMES[t])];
/** 补上备用封面：没有封面，或封面库里没有图时用 */
export function addCovers(l: [id: string, url: string][]) { let n = 0; for (const [id, url] of l) { const a = byId.get(id); if (a && url && !a.spareUrl) { a.spareUrl = url; n++; } } if (n) set({ ...state }); }
/** 网上搜到的专辑，目录里已经有的换成目录里那张；那张原来没有 MusicBrainz 编号的，顺便补上封面和编号 */
export function adopt(l: Album[], list = state.list): Album[] {
  const byMb = new Map(list.flatMap(e => e.a.mb ? [[e.a.mb, e.a] as const] : [])), near = new Map<string, Entry[]>(), tight = (s: string) => fold(s).replace(/ /g, '');
  const rows = (a: Album) => { const k = `${a.artist}/${a.alias ?? ''}`; let r = near.get(k); if (!r) { const names = [a.artist, ...(a.alias ?? '').split(' / ')].map(fold).filter(Boolean); near.set(k, r = list.filter(e => !e.a.mb && names.some(n => (e.key ||= fold(`${e.a.artist} ${e.a.title}`)).includes(n)))); } return r; };
  return [...new Set(l.map(a => { const same = byId.get(a.id) ?? byMb.get(a.mb ?? ''); if (same || a.source === 'discogs') return same ?? a; const t = tight(a.title), e = rows(a).find(e => tongues(e.a.title).some(x => tight(x) === t)); if (!e) return a; e.a.mb = a.mb; e.a.coverUrl = a.coverUrl; return e.a; }))];
}
/** 从分片名单里搜到的，记下来，点开时马上有名字 */
export const keep = (l: Entry[]) => { for (const e of l) { const a = byId.get(e.a.id); if (a) e.a = a; else byId.set(e.a.id, e.a); } return l; };
export const peekRow = (id: string) => byId.get(id);
