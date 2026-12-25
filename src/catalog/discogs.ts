import type { Album, Pressing, Side } from './types';
import { getJson } from './musicbrainz';
import { parsePackaging, parseRpm, parseSize, parseVinylLook, parseWeight } from './parseVinyl';

const API = 'https://api.discogs.com', KEY = 'discogs-token';
export const discogsToken = { get: () => localStorage.getItem(KEY) ?? '', set: (t: string) => t ? localStorage.setItem(KEY, t.trim()) : localStorage.removeItem(KEY) };
const get = <T,>(path: string) => getJson<T>(API + path, { headers: { Authorization: `Discogs token=${discogsToken.get()}` } });

interface Hit { id: number; title: string; year?: string; genre?: string[]; cover_image?: string }
interface Version { id: number; title: string; released?: string; country?: string; label?: string; catno?: string; format?: string; major_formats?: string[] }
interface Fmt { name: string; qty: string; text?: string; descriptions?: string[] }
interface Release { formats?: Fmt[]; tracklist: { position: string; type_: string; title: string; duration: string }[]; images?: { type: string; uri: string }[]; identifiers?: { type: string; value: string }[]; notes?: string }

export async function searchDiscogs(q: string): Promise<Album[]> {
  const r = await get<{ results: Hit[] }>(`/database/search?q=${encodeURIComponent(q)}&type=master&format=Vinyl&per_page=24`);
  return r.results.map(h => { const i = h.title.indexOf(' - '); return { id: String(h.id), source: 'discogs', artist: h.title.slice(0, i), title: h.title.slice(i + 3), year: h.year ?? '', genre: h.genre?.[0] ?? '', coverUrl: h.cover_image, link: `https://www.discogs.com/master/${h.id}`, pressings: [] }; });
}
export async function loadDiscogs(id: string): Promise<Album> {
  const m = await get<{ title: string; year: number; artists: { name: string }[]; genres?: string[]; images?: { uri: string }[] }>(`/masters/${id}`), vs: Version[] = [];
  for (let page = 1; page <= 3; page++) { const r = await get<{ versions: Version[]; pagination: { pages: number } }>(`/masters/${id}/versions?format=Vinyl&per_page=100&page=${page}`); vs.push(...r.versions); if (page >= r.pagination.pages) break; }
  return { id, source: 'discogs', title: m.title, artist: m.artists.map(a => a.name.replace(/ \(\d+\)$/, '')).join(', '), year: String(m.year || ''), genre: m.genres?.[0] ?? '', coverUrl: m.images?.[0]?.uri, link: `https://www.discogs.com/master/${id}`, pressings: vs.map(v => fromFormat({ id: String(v.id), title: v.title, year: /^[12]\d{3}/.exec(v.released ?? '')?.[0] ?? '', country: v.country ?? '', label: v.label ?? '', catno: v.catno ?? '' }, v.format ?? '')) };
}
type Base = Pick<Pressing, 'id' | 'title' | 'year' | 'country' | 'label' | 'catno'>;
/** f 是完整格式文字；detail 是版本详情里专写胶色/工艺的那一段（列表接口不给） */
export function fromFormat(b: Base, f: string, detail?: string): Pressing {
  const size = parseSize(f), w = parseWeight(f), words = (detail ?? f).split(',').map(x => x.trim()).filter(x => x && !NOT_COLOR.test(x)).join(', ');
  const look = parseVinylLook(words), known = look.style !== 'black' || /black/i.test(words);
  return { ...b, size, rpm: parseRpm(f, size), weight: w ?? (size === 7 ? 40 : 140), look: known ? look : { ...look, text: 'Black' }, packaging: parsePackaging(f), inner: 'white', notes: f, sides: [], assumed: [known ? '' : '胶色', w ? '' : '克重'].filter(Boolean) };
}
const NOT_COLOR = /^(LP|EP|Album|Single|Reissue|Remastered|Repress|Stereo|Mono|Gatefold|(Deluxe|Limited|Special) Edition|Test Pressing|White Label|Promo|Mispress|Compilation|Numbered|\d+(\.\d+)?\s*(g|gr|grams?)|\d+\s*["×x].*)$/i;
const sec = (d: string) => d ? d.split(':').reduce((s, x) => s * 60 + Number(x), 0) : 210;
export function discogsSides(list: Release['tracklist']): Side[] {
  const m = new Map<string, Side>(); for (const t of list.filter(x => x.type_ === 'track')) { const k = /^([A-Z]+)/i.exec(t.position)?.[1]?.toUpperCase() ?? 'A'; if (!m.has(k)) m.set(k, { name: k, tracks: [] }); m.get(k)!.tracks.push({ id: `${t.position}-${t.title}`, title: t.title, duration: sec(t.duration) }); }
  const out = [...m.values()]; if (out.length % 2) out.push({ name: String.fromCharCode(65 + out.length), tracks: [] }); return out;
}
export async function fillDiscogs(p: Pressing): Promise<Pressing> {
  if (p.sides.length) return p; const r = await get<Release>(`/releases/${p.id}`), fs = (r.formats ?? []).filter(x => /vinyl/i.test(x.name)), f = fs[0];
  const texts = [...new Set(fs.map(x => x.text).filter(Boolean))].join(', '), qty = fs.reduce((n, x) => n + (Number(x.qty) || 1), 0);
  const full = f ? fromFormat(p, [texts, ...(f.descriptions ?? [])].filter(Boolean).join(', '), texts) : p;
  return { ...full, notes: [qty > 1 ? `${qty} ×` : '', full.notes].filter(Boolean).join(', '), sides: discogsSides(r.tracklist), barcode: r.identifiers?.find(x => x.type === 'Barcode')?.value, coverUrl: r.images?.[0]?.uri, backUrl: r.images?.[1]?.uri };
}
