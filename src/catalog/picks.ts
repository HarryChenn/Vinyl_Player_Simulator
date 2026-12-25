import type { Album, Pressing } from './types';
import { caa } from './all';
import { again } from '../again';
import { fitSides, fromFormat, withNotes, withQty } from './discogs';
/** 首页精选：真实专辑的版本资料，由 tools/fetch-picks.mjs 从 Discogs 的公开目录生成。封面和试听不在里面，打开时向 Apple 取。 */
interface Raw { id: string; artist: string; title: string; alias?: string; genre: string; year: string; apple: number; store?: string; plain?: boolean; bag?: boolean; mb?: string; star?: number; palette?: string[]; sets: [string, number][][][]; ps: { id: string; y: string; c: string; l: string; n: string; f: string; t: string; q: number; d?: string[]; b?: string; s: number; h?: Pressing['holo']; v?: string }[] }
const press = (a: Raw, p: Raw['ps'][number]): Pressing => {
  const x = withNotes(fromFormat({ id: p.id, year: p.y, country: p.c, label: p.l, catno: p.n }, p.f, p.t, p.d), p.v);
  // 没有画封面的单曲版本装在开孔纸套里
  const bag = (a.plain || a.bag) && x.size < 12 && !/picture sleeve/i.test(p.f); return { ...x, ...(bag ? { packaging: 'paper' as const } : {}), barcode: p.b, holo: p.h, notes: withQty(p.q, x.notes), sides: fitSides(a.sets[p.s].map((ts, i) => ({ name: String.fromCharCode(65 + i), tracks: ts.map(([title, d], j) => ({ id: `${i}-${j}`, title, duration: d || 210, ...(d ? {} : { assumed: true }) })) })), x.size) };
};
export const toAlbum = (a: Raw): Album => ({ id: a.id, source: 'picks', title: a.title, artist: a.artist, alias: a.alias, year: a.year, genre: a.genre, palette: a.palette, plain: a.plain, mb: a.mb, coverUrl: a.mb && caa(a.mb), star: a.star ? String(a.star) : undefined, apple: { id: a.apple, store: a.store ?? 'us' }, link: `https://www.discogs.com/master/${a.id}`, pressings: a.ps.map(p => press(a, p)) });
let all: Promise<Album[]> | undefined;
export const picks = () => all ??= again(() => import('./picks.json')).then(m => (m.default as unknown as Raw[]).map(toAlbum));
