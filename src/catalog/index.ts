import type { Album, Pressing } from './types';
import { picks } from './picks';
import { fillMusicBrainz, findMusicBrainz, loadMusicBrainz, searchMusicBrainz } from './musicbrainz';
import { discogsToken, fillDiscogs, loadDiscogs, searchDiscogs } from './discogs';
import { adopt, type Entry, loadAll, peekRow, state } from './all';
import { deepRow } from './deep';
import { albumFromApple, artistCovers } from './apple';
import { readShelf } from './shelf';

export type Source = Album['source'];
/** Discogs 的接口都要登录。填了 token 就用它（版本和胶色最全），没填就用不用登录的 MusicBrainz。 */
const key = (src: Source, id: string) => `${src}/${id}/${src === 'discogs' && discogsToken.get() ? 't' : ''}`;
const cache = new Map<string, Album>();
/** 到数据库里搜目录以外的唱片，每找到一批交给 put 一次；put 返回 false 就停 */
export async function searchOnline(q: string, put: (l: Album[]) => boolean, known: Entry[] = []): Promise<void> {
  const adopted = (l: Album[]) => adopt(l, [...state.list, ...known]);
  if (discogsToken.get()) return void await searchDiscogs(q, l => put(adopted(l))); let fill: ((l: Album[]) => void) | undefined, asked = false, last: Album[] = [];
  await searchMusicBrainz(q, (l, who, names) => { last = adopted(l); fill?.(last); if (who && !asked) { asked = true; const home = /^[A-W][A-Z]$/.test(who.country ?? '') ? who.country!.toLowerCase() : 'us'; void artistCovers(who.name, names ?? [], [...new Set([home, 'us'])]).then(f => { fill = f; f(last); put([...last]); }, () => {}); } return put(last); });
}
/** 版本还没读到时，先拿手上有的名字、封面和收藏过的那一版显示 */
export function peekAlbum(src: Source, id: string, pid?: string): Album | undefined {
  const c = cache.get(key(src, id)); if (c) return c; const s = [...readShelf('saved'), ...readShelf('recent')].find(x => x.src === src && x.id === id && (!pid || x.pid === pid));
  return (src === 'discogs' ? peekRow(id) : undefined) ?? (s && { id, source: src, title: s.title, artist: s.artist, year: '', genre: '', coverUrl: s.coverUrl, palette: s.palette, plain: s.plain, pressings: [s.pressing] });
}
/** 目录里的名字和编号；不在目录里的去分片名单里找 */
const rowOf = async (id: string) => peekRow(id) ?? await deepRow(id).catch(() => undefined) ?? (await loadAll(), peekRow(id));
/** 从目录里点开的唱片，没有 token 时返回的是 MusicBrainz 上的同一张（source 和 id 跟着变） */
export async function getAlbum(src: Source, id: string): Promise<Album> {
  if (src !== 'discogs' && src !== 'musicbrainz') { const a = (await picks()).find(x => x.id === id); if (!a) throw new Error('没有这张专辑'); return a; }
  const k = key(src, id), c = cache.get(k); if (c) return c; let a: Album;
  if (src === 'musicbrainz') a = await loadMusicBrainz(id);
  else { const row = await rowOf(id) ?? (await picks()).find(x => x.id === id); if (discogsToken.get()) a = { ...await loadDiscogs(id), mb: row?.mb }; else { const x = row && await fromMusicBrainz(row) || row && await albumFromApple(row).catch(() => undefined); if (!x) throw new Error('要 token'); a = x; } }
  cache.set(k, a); return a;
}
async function fromMusicBrainz(row: Album): Promise<Album | undefined> {
  const mb = row.mb ?? await findMusicBrainz(row); if (!mb) return; const a = await loadMusicBrainz(mb); if (!a.pressings.length) return;
  const x = { ...a, year: a.year || row.year, genre: row.genre }; cache.set(key('musicbrainz', a.id), x); return x;
}
export async function getPressing(a: Album, id: string): Promise<Pressing> {
  const p = a.pressings.find(x => x.id === id); if (!p) throw new Error('没有这个版本'); if (p.sides.length) return p;
  const f = await (a.source === 'discogs' ? fillDiscogs(p) : fillMusicBrainz(p)), i = a.pressings.findIndex(x => x.id === id); a.pressings[i] = f; return f;
}
/** 精选连厂牌、编号、胶色一起搜 */
export const matchPick = (a: Album, q: string) => [a.title, a.artist, a.alias, a.genre, a.year, ...a.pressings.flatMap(p => [p.label, p.catno, p.look.text])].join(' ').toLowerCase().includes(q.trim().toLowerCase());
