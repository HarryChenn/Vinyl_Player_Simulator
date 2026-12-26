import { fold } from './all';
import type { Album, Pressing } from './types';
/** 收藏与最近播放，存在这台设备上 */
export interface ShelfItem { src: Album['source']; id: string; pid: string; title: string; artist: string; coverUrl?: string; spareUrl?: string; palette?: string[]; plain?: boolean; pressing: Pressing; at: number }
/** 早先的示例唱片已经删掉，存过的也不再显示 */
const SRC = ['picks', 'musicbrainz', 'discogs', 'archive'];
type Kind = 'saved' | 'recent';
const KEY = (k: Kind) => `vinyl-${k}`;
export function readShelf(k: Kind): ShelfItem[] { try { const v = JSON.parse(localStorage.getItem(KEY(k)) ?? '[]'), l: ShelfItem[] = Array.isArray(v) ? v.filter(x => SRC.includes(x?.src)) : []; return k === 'recent' ? l.filter((x, i) => l.findIndex(y => sameAlbum(x, y)) === i) : l; } catch { return []; } }
/** 最近播放按专辑算，换个版本、换个资料来源还是同一张。同一来源里同名的可能真是两张（如几张同名专辑），只认编号 */
const sameAlbum = (x: ShelfItem, y: ShelfItem) => x.src === y.src ? x.id === y.id : fold(x.title) === fold(y.title) && fold(x.artist) === fold(y.artist);
const write = (k: Kind, v: ShelfItem[]) => { try { localStorage.setItem(KEY(k), JSON.stringify(v)); } catch { /* 空间不足或禁用存储时不影响播放 */ } };
const same = (x: ShelfItem, a: Album, p: Pressing) => x.src === a.source && x.id === a.id && x.pid === p.id;
/** 只留展示需要的字段，曲目回到数据源再取 */
const item = (a: Album, p: Pressing): ShelfItem => ({ src: a.source, id: a.id, pid: p.id, title: a.title, artist: a.artist, coverUrl: p.coverUrl ?? a.coverUrl ?? a.spareUrl, spareUrl: a.spareUrl, palette: a.palette, plain: a.plain, pressing: { ...p, sides: [] }, at: Date.now() });
export const isSaved = (a: Album, p: Pressing) => readShelf('saved').some(x => same(x, a, p));
export function toggleSaved(a: Album, p: Pressing): boolean { const l = readShelf('saved'), rest = l.filter(x => !same(x, a, p)), add = rest.length === l.length; write('saved', add ? [item(a, p), ...rest] : rest); return add; }
export function addRecent(a: Album, p: Pressing) { const n = item(a, p); write('recent', [n, ...readShelf('recent').filter(x => !sameAlbum(x, n))].slice(0, 24)); }
