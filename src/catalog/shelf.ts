import type { Album, CoverArt, Pressing } from './types';
/** 收藏与最近播放，存在这台设备上 */
export interface ShelfItem { src: Album['source']; id: string; pid: string; title: string; artist: string; coverUrl?: string; art?: CoverArt; pressing: Pressing; at: number }
type Kind = 'saved' | 'recent';
const KEY = (k: Kind) => `vinyl-${k}`;
export function readShelf(k: Kind): ShelfItem[] { try { const v = JSON.parse(localStorage.getItem(KEY(k)) ?? '[]'); return Array.isArray(v) ? v : []; } catch { return []; } }
const write = (k: Kind, v: ShelfItem[]) => { try { localStorage.setItem(KEY(k), JSON.stringify(v)); } catch { /* 空间不足或禁用存储时不影响播放 */ } };
const same = (x: ShelfItem, a: Album, p: Pressing) => x.src === a.source && x.id === a.id && x.pid === p.id;
/** 只留展示需要的字段，曲目回到数据源再取 */
const item = (a: Album, p: Pressing): ShelfItem => ({ src: a.source, id: a.id, pid: p.id, title: a.title, artist: a.artist, coverUrl: p.coverUrl ?? a.coverUrl, art: a.art, pressing: { ...p, sides: [] }, at: Date.now() });
export const isSaved = (a: Album, p: Pressing) => readShelf('saved').some(x => same(x, a, p));
export function toggleSaved(a: Album, p: Pressing): boolean { const l = readShelf('saved'), rest = l.filter(x => !same(x, a, p)), add = rest.length === l.length; write('saved', add ? [item(a, p), ...rest] : rest); return add; }
export function addRecent(a: Album, p: Pressing) { write('recent', [item(a, p), ...readShelf('recent').filter(x => !same(x, a, p))].slice(0, 24)); }
