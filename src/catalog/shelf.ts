import { fold } from './all';
import type { Album, Pressing, Shape, VinylStyle } from './types';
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

// —— 把收藏带到别的设备、发给朋友：内容压缩后就写在链接里，不经过服务器 ——
const STYLES: Record<VinylStyle, 1> = { black: 1, solid: 1, translucent: 1, clear: 1, marble: 1, splatter: 1, swirl: 1, half: 1, tri: 1, colorInColor: 1, smoke: 1, picture: 1, glow: 1, galaxy: 1, merge: 1, pinwheel: 1, burst: 1, quad: 1, sides: 1 };
const SHAPES: Record<Shape, 1> = { heart: 1, star: 1, square: 1, triangle: 1, hexagon: 1, octagon: 1, nonagon: 1, decagon: 1, saw: 1, pumpkin: 1, egg: 1, flower: 1, cloud: 1, cross: 1 };
/** 封面只从这几处取，别处的地址不收 */
const PICS = /^https:\/\/(coverartarchive\.org|archive\.org|i\.discogs\.com|is\d-ssl\.mzstatic\.com)\//, HEX = /^#[0-9a-f]{3,8}$/i, MAX = 500;
const through = async (b: Uint8Array<ArrayBuffer>, t: CompressionStream | DecompressionStream) => { const r = new Blob([b]).stream().pipeThrough(t).getReader(), l: Uint8Array<ArrayBuffer>[] = []; let n = 0; for (;;) { const x = await r.read(); if (x.done) break; l.push(x.value as Uint8Array<ArrayBuffer>); if ((n += x.value.length) > 2e6) { void r.cancel(); throw new Error('too long'); } } return new Uint8Array(await new Blob(l).arrayBuffer()); };
export async function packShelf(l: ShelfItem[]): Promise<string> {
  const rows = l.slice(0, MAX).map(x => { const p = x.pressing, k = p.look; return [SRC.indexOf(x.src), x.id, x.pid, x.title, x.artist, x.coverUrl ?? 0, x.palette ?? 0, x.plain ? 1 : 0, p.label, p.size, p.shape ?? 0, p.largeHole ? 1 : 0, ...(k.style === 'black' ? [] : [k.style, k.colors, k.opacity, k.text])]; });
  let s = ''; for (const c of await through(new TextEncoder().encode(JSON.stringify(rows)), new CompressionStream('deflate-raw'))) s += String.fromCharCode(c); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
/** 链接谁都能写，一项项核对，认不得的整条丢掉 */
export async function openShelf(s: string): Promise<ShelfItem[]> {
  const rows: unknown = JSON.parse(new TextDecoder().decode(await through(Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0)), new DecompressionStream('deflate-raw')))); if (!Array.isArray(rows)) return [];
  const str = (x: unknown, n: number): x is string => typeof x === 'string' && x.length <= n, hex = (x: unknown): x is string[] => Array.isArray(x) && x.length > 0 && x.length < 9 && x.every(c => str(c, 9) && HEX.test(c));
  return rows.slice(0, MAX).flatMap((r: unknown): ShelfItem[] => {
    if (!Array.isArray(r)) return []; const [src, id, pid, title, artist, cover, palette, plain, label, size, shape, hole, style, colors, opacity, text] = r as unknown[];
    if (!SRC[src as number] || !str(id, 200) || !id || !str(pid, 200) || !pid || !str(title, 400) || !title || !str(artist, 400)) return [];
    const tinted = str(style, 20) && Object.hasOwn(STYLES, style) && hex(colors);
    return [{ src: SRC[src as number] as Album['source'], id, pid, title, artist, coverUrl: str(cover, 600) && PICS.test(cover) ? cover : undefined, palette: hex(palette) ? palette : undefined, plain: plain === 1 || undefined, at: Date.now(),
      pressing: { id: pid, year: '', country: '', label: str(label, 200) ? label : '', catno: '', size: size === 7 || size === 10 ? size : 12, shape: str(shape, 20) && Object.hasOwn(SHAPES, shape) ? shape as Shape : undefined, largeHole: hole === 1 || undefined, rpm: 33, weight: 140, packaging: 'single', inner: 'white', sides: [],
        look: tinted ? { style: style as VinylStyle, colors: colors as string[], opacity: typeof opacity === 'number' && opacity >= 0 && opacity <= 1 ? opacity : 1, text: str(text, 300) ? text : '' } : { style: 'black', colors: ['#111111'], opacity: 1, text: '' } } }];
  });
}
/** 收下别人发来的：已经有的不重复 */
export const missing = (l: ShelfItem[]) => { const mine = readShelf('saved'); return l.filter((x, i) => ![...mine, ...l.slice(0, i)].some(y => y.src === x.src && y.id === x.id && y.pid === x.pid)); };
export const takeAll = (l: ShelfItem[]) => write('saved', [...missing(l), ...readShelf('saved')]);
