import type { Album, Pressing } from './types';
import { picks } from './picks';
import { fillMusicBrainz, loadMusicBrainz, searchMusicBrainz } from './musicbrainz';
import { fillDiscogs, loadDiscogs, searchDiscogs } from './discogs';

export type Source = Album['source'];
const cache = new Map<string, Album>();
export async function search(src: Source, q: string): Promise<Album[]> {
  if (src === 'picks') { const k = q.trim().toLowerCase(); return (await picks()).filter(a => !k || [a.title, a.artist, a.alias, a.genre, a.year, ...a.pressings.flatMap(p => [p.label, p.catno, p.look.text])].join(' ').toLowerCase().includes(k)); }
  return q.trim() ? (src === 'discogs' ? searchDiscogs(q) : searchMusicBrainz(q)) : [];
}
export async function getAlbum(src: Source, id: string): Promise<Album> {
  if (src !== 'discogs' && src !== 'musicbrainz') { const a = (await picks()).find(x => x.id === id); if (!a) throw new Error('没有这张专辑'); return a; }
  const k = `${src}/${id}`, c = cache.get(k); if (c) return c; const a = await (src === 'discogs' ? loadDiscogs(id) : loadMusicBrainz(id)); cache.set(k, a); return a;
}
export async function getPressing(a: Album, id: string): Promise<Pressing> {
  const p = a.pressings.find(x => x.id === id); if (!p) throw new Error('没有这个版本'); if (p.sides.length) return p;
  const f = await (a.source === 'discogs' ? fillDiscogs(p) : fillMusicBrainz(p)); a.pressings[a.pressings.indexOf(p)] = f; return f;
}
