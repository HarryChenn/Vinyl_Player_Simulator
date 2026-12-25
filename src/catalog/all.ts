import { useSyncExternalStore } from 'react';
import type { Album } from './types';
import t2s from './t2s.json';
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
const T2S = new Map<string, string>(); for (let i = 0; i + 1 < t2s.length; i += 2) T2S.set(t2s[i], t2s[i + 1]);
/** 搜索时不分大小写、音调符号、繁简体和标点 */
export const fold = (s: string) => s.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^\x00-\x7f]/gu, c => T2S.get(c) ?? c).replace(/['’]/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
export function toEntry([id, title, artist, year, bits, mb]: Row): Entry {
  const m = mb ? uuid(mb) : undefined, g = bits >> 15 & 1 ? 15 : bits >> 16 & 1 ? 16 : 31 - Math.clz32(bits & -bits);
  return { bits, key: '', a: { id: String(id), source: 'discogs', title, artist, year: year ? String(year) : '', genre: GENRES[g] ?? '', mb: m, coverUrl: m && caa(m), link: `https://www.discogs.com/master/${id}`, pressings: [] } };
}
/** 每个词都要出现；名字完全一样的排前面，其余按原来的热门顺序 */
export function find(list: Entry[], q: string): Album[] {
  const k = fold(q), w = k.split(' ').filter(Boolean); if (!w.length) return [];
  const hit = list.filter(e => { e.key ||= fold(`${e.a.artist} ${e.a.title}`); return w.every(x => e.key.includes(x)); }), rank = (e: Entry) => fold(e.a.title) === k ? 0 : fold(e.a.artist) === k ? 1 : e.key.startsWith(k) ? 2 : 3;
  return hit.map(e => [rank(e), e] as const).sort((x, y) => x[0] - y[0]).map(([, e]) => e.a);
}

interface State { list: Entry[]; done: boolean; bad?: boolean }
let state: State = { list: [], done: false }, job: Promise<void> | undefined; const subs = new Set<() => void>(), byId = new Map<string, Album>();
const set = (s: State) => { state = s; subs.forEach(f => f()); };
const load = async (n: string) => { const r = await fetch(`catalog/${n}.json`); if (!r.ok) throw new Error(`HTTP ${r.status}`); const l = (await r.json() as Row[]).map(toEntry); l.forEach(e => byId.set(e.a.id, e.a)); return l; };
/** 先取最热门的几百张，其余随后补上 */
export const loadAll = () => job ??= (async () => { const rest = load('rest'), more = rest.then(() => load('more')); rest.catch(() => {}); more.catch(() => {}); const top = await load('top'); set({ list: top, done: false }); const all = [...top, ...await rest]; set({ list: all, done: false }); set({ list: [...all, ...await more], done: true }); })().catch(() => { job = undefined; set({ ...state, done: true, bad: true }); });
export const useAll = () => useSyncExternalStore(f => { subs.add(f); return () => { subs.delete(f); }; }, () => state);
/** 流派对应的 Discogs 查询条件 */
export const discogsQuery = (t: number) => t === 15 ? ['style=Cantopop', 'style=Mandopop'] : t === 16 ? ['style=City+Pop', 'style=J-pop'] : ['genre=' + encodeURIComponent(NAMES[t])];
/** 补上备用封面：没有封面，或封面库里没有图时用 */
export function addCovers(l: [id: string, url: string][]) { let n = 0; for (const [id, url] of l) { const a = byId.get(id); if (a && url && !a.spareUrl) { a.spareUrl = url; n++; } } if (n) set({ ...state }); }
/** 网上搜到的专辑，目录里已经有的换成目录里那张；那张原来没有 MusicBrainz 编号的，顺便补上封面和编号 */
export function adopt(l: Album[], list = state.list): Album[] {
  const byMb = new Map(list.flatMap(e => e.a.mb ? [[e.a.mb, e.a] as const] : [])), near = new Map<string, Entry[]>(), tight = (s: string) => fold(s).replace(/ /g, '');
  const rows = (a: Album) => { const k = `${a.artist}/${a.alias ?? ''}`; let r = near.get(k); if (!r) { const names = [a.artist, ...(a.alias ?? '').split(' / ')].map(fold).filter(Boolean); near.set(k, r = list.filter(e => !e.a.mb && names.some(n => (e.key ||= fold(`${e.a.artist} ${e.a.title}`)).includes(n)))); } return r; };
  return [...new Set(l.map(a => { const same = byId.get(a.id) ?? byMb.get(a.mb ?? ''); if (same || a.source === 'discogs') return same ?? a; const t = tight(a.title), e = rows(a).find(e => e.a.title.split(' = ').some(x => tight(x) === t)); if (!e) return a; e.a.mb = a.mb; e.a.coverUrl = a.coverUrl; return e.a; }))];
}
export const peekRow = (id: string) => byId.get(id);
export const rowOf = async (id: string) => { if (!byId.has(id)) await loadAll(); return byId.get(id); };
