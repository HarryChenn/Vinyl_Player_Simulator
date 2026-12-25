import type { Album, Pressing, Side, Track } from './types';
import { parsePackaging, parseRpm, parseSize, parseVinylLook, parseWeight } from './parseVinyl';
import { parseHolo, parseShape } from './shape';

const API = 'https://musicbrainz.org/ws/2', CAA = 'https://coverartarchive.org';
/** MusicBrainz 要求每秒不超过一次请求 */
let queue: Promise<unknown> = Promise.resolve();
export function getJson<T>(url: string, init?: RequestInit): Promise<T> {
  const run = queue.then(async () => { let r = await fetch(url, init); for (let n = 0; n < 3 && (r.status === 503 || r.status === 429); n++) { await new Promise(ok => setTimeout(ok, 1500 * 2 ** n)); r = await fetch(url, init); } if (!r.ok) throw new Error(`HTTP ${r.status}`); return await r.json() as T; });
  queue = run.catch(() => {}).then(() => new Promise(ok => setTimeout(ok, 1050))); return run;
}
interface Credit { name: string; joinphrase?: string }
interface MbRg { id: string; title: string; 'first-release-date'?: string; 'artist-credit'?: Credit[]; tags?: { name: string; count: number }[] }
interface MbTrack { id: string; title: string; number: string; length?: number | null }
interface MbMedium { format?: string | null; 'track-count'?: number; tracks?: MbTrack[] }
export interface MbRelease { id: string; title: string; date?: string; country?: string | null; barcode?: string | null; packaging?: string | null; disambiguation?: string; 'label-info'?: { 'catalog-number'?: string | null; label?: { name: string } | null }[]; media?: MbMedium[]; 'cover-art-archive'?: { front: boolean; back: boolean } }
const credit = (c?: Credit[]) => (c ?? []).map(x => x.name + (x.joinphrase ?? '')).join('');
const isVinyl = (m: MbMedium) => /vinyl|shellac/i.test(m.format ?? '');

export async function searchMusicBrainz(q: string): Promise<Album[]> {
  const r = await getJson<{ 'release-groups': MbRg[] }>(`${API}/release-group?query=${encodeURIComponent(q)}&limit=24&fmt=json`);
  return r['release-groups'].map(g => ({ id: g.id, source: 'musicbrainz', title: g.title, artist: credit(g['artist-credit']), year: (g['first-release-date'] ?? '').slice(0, 4), genre: [...(g.tags ?? [])].sort((a, b) => b.count - a.count)[0]?.name ?? '', coverUrl: `${CAA}/release-group/${g.id}/front-500`, link: `https://musicbrainz.org/release-group/${g.id}`, pressings: [] }));
}
export async function loadMusicBrainz(id: string): Promise<Album> {
  const g = await getJson<MbRg>(`${API}/release-group/${id}?inc=artist-credits+tags&fmt=json`);
  const list: MbRelease[] = [];
  for (let off = 0; off < 300; off += 100) { const r = await getJson<{ releases: MbRelease[]; 'release-count': number }>(`${API}/release?release-group=${id}&inc=labels+media&limit=100&offset=${off}&fmt=json`); list.push(...r.releases); if (off + 100 >= r['release-count']) break; }
  return { id, source: 'musicbrainz', title: g.title, artist: credit(g['artist-credit']), year: (g['first-release-date'] ?? '').slice(0, 4), genre: g.tags?.[0]?.name ?? '', coverUrl: `${CAA}/release-group/${id}/front-500`, link: `https://musicbrainz.org/release-group/${id}`, pressings: list.map(toPressing).filter((p): p is Pressing => !!p).sort((a, b) => (a.year || '9999').localeCompare(b.year || '9999')) };
}
export function toPressing(r: MbRelease): Pressing | null {
  const media = (r.media ?? []).filter(isVinyl); if (!media.length) return null;
  const fm = media[0].format ?? '', note = r.disambiguation ?? '', shape = parseShape(fm, note), holo = parseHolo(note), size = parseSize(fm), li = r['label-info']?.[0], assumed: string[] = [], look = parseVinylLook(note), w = parseWeight(note);
  if (shape === 'unknown') assumed.push('外形'); if (look.style === 'black' && !/black/i.test(note)) assumed.push('胶色'); if (!w) assumed.push('克重'); if (!/\b(33|45|78)\b/.test(note)) assumed.push('转速');
  return { id: r.id, title: r.title, year: (r.date ?? '').slice(0, 4), country: r.country ?? '', label: li?.label?.name ?? '', catno: li?.['catalog-number'] ?? '', barcode: r.barcode || undefined, size, rpm: /shellac/i.test(fm) ? 78 : parseRpm(note, size), weight: w ?? (size === 7 ? 40 : 140), look: { ...look, text: look.style === 'black' ? 'Black' : look.text }, ...(shape && shape !== 'unknown' ? { shape } : {}), holo, packaging: parsePackaging(r.packaging ?? ''), inner: 'white', notes: [media.length > 1 ? `${media.length}×LP` : '', note].filter(Boolean).join('，'), sides: media[0].tracks ? toSides(media) : [], assumed };
}
/** A1/B2 式编号直接分面；没有字母时按时长对半分 */
export function toSides(media: MbMedium[]): Side[] {
  const out: Side[] = [];
  media.forEach((m, mi) => {
    const ts = m.tracks ?? [], mk = (t: MbTrack): Track => ({ id: t.id, title: t.title, duration: t.length ? t.length / 1000 : 210 }), letters = ts.map(t => /^([A-Z])\d*/.exec(t.number)?.[1]), base = String.fromCharCode(65 + mi * 2), next = String.fromCharCode(66 + mi * 2);
    if (ts.length && letters.every(Boolean)) { const first = letters[0]; out.push({ name: base, tracks: ts.filter((_, i) => letters[i] === first).map(mk) }, { name: next, tracks: ts.filter((_, i) => letters[i] !== first).map(mk) }); return; }
    const all = ts.map(mk), total = all.reduce((s, t) => s + t.duration, 0); let acc = 0; const a: Track[] = [], b: Track[] = []; for (const t of all) { (acc + t.duration / 2 <= total / 2 ? a : b).push(t); acc += t.duration; } out.push({ name: base, tracks: a }, { name: next, tracks: b });
  }); return out;
}
export async function fillMusicBrainz(p: Pressing): Promise<Pressing> {
  if (p.sides.length) return p; const r = await getJson<MbRelease>(`${API}/release/${p.id}?inc=recordings&fmt=json`), c = r['cover-art-archive'];
  return { ...p, sides: toSides((r.media ?? []).filter(isVinyl)), coverUrl: c?.front ? `${CAA}/release/${p.id}/front-500` : undefined, backUrl: c?.back ? `${CAA}/release/${p.id}/back-500` : undefined };
}
