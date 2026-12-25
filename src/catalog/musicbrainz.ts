import type { Album, Pressing, Side, Track } from './types';
import { parsePackaging, parseRpm, parseSize, parseVinylLook, parseWeight } from './parseVinyl';
import { parseHolo, parseShape } from './shape';
import { caa, fold } from './all';

const API = 'https://musicbrainz.org/ws/2', CAA = 'https://coverartarchive.org';
/** 每家数据库排一条队，每秒不超过一次请求；MusicBrainz 忙的时候会随机回 503，隔一秒多再问就好 */
const queues = new Map<string, Promise<unknown>>();
export function getJson<T>(url: string, init?: RequestInit): Promise<T> {
  const host = new URL(url).host, run = (queues.get(host) ?? Promise.resolve()).then(async () => { let r = await fetch(url, init).catch(() => new Promise(ok => setTimeout(ok, 1100)).then(() => fetch(url, init))); for (let n = 0; n < 6 && (r.status === 503 || r.status === 429); n++) { await new Promise(ok => setTimeout(ok, r.status === 429 ? 3000 * (n + 1) : 1050 + 350 * n)); r = await fetch(url, init); } if (!r.ok) throw new Error(`HTTP ${r.status}`); return await r.json() as T; });
  queues.set(host, run.catch(() => {}).then(() => new Promise(ok => setTimeout(ok, 1050)))); return run;
}
interface Credit { name: string; joinphrase?: string }
interface MbRg { id: string; title: string; 'first-release-date'?: string; 'artist-credit'?: Credit[] }
interface MbTrack { id: string; title: string; number: string; length?: number | null }
interface MbMedium { format?: string | null; 'track-count'?: number; tracks?: MbTrack[] }
export interface MbRelease { id: string; title: string; score?: number; 'artist-credit'?: Credit[]; 'release-group'?: MbRg; date?: string; country?: string | null; barcode?: string | null; packaging?: string | null; disambiguation?: string; 'label-info'?: { 'catalog-number'?: string | null; label?: { name: string } | null }[]; media?: MbMedium[]; 'cover-art-archive'?: { front: boolean; back: boolean } }
const credit = (c?: Credit[]) => (c ?? []).map(x => x.name + (x.joinphrase ?? '')).join('');
const isVinyl = (m: MbMedium) => /vinyl|shellac/i.test(m.format ?? '');

const link = (id: string) => `https://musicbrainz.org/release-group/${id}`, year = (d?: string) => (d ?? '').slice(0, 4);
/** 直接搜黑胶版本，再按专辑归拢，搜到的都有黑胶可放 */
const releases = (q: string) => getJson<{ releases: MbRelease[] }>(`${API}/release?query=${encodeURIComponent(q)}&limit=100&fmt=json`).then(r => r.releases);
const words = (q: string) => q.toLowerCase().replace(/[^\p{L}\p{N}\p{M}]+/gu, ' ').trim();
export async function searchMusicBrainz(q: string): Promise<Album[]> {
  const w = words(q), m = new Map<string, Album>(); if (!w) return [];
  for (const r of await releases(`(${w}) AND format:vinyl`)) { const g = r['release-group']; if (!g || m.has(g.id) || (r.score ?? 100) < 60) continue; m.set(g.id, { id: g.id, mb: g.id, source: 'musicbrainz', title: g.title, artist: credit(r['artist-credit']), year: '', genre: '', coverUrl: caa(g.id), link: link(g.id), pressings: [] }); }
  return [...m.values()].slice(0, 48);
}
/** 目录里没有对应编号的唱片，按专辑名和艺人找；名字对得上才算 */
export async function findMusicBrainz(a: Pick<Album, 'title' | 'artist'>): Promise<string | undefined> {
  const ts = a.title.split(' = '), as = a.artist.split(/ = |, | & /), hit = (x: string, l: string[]) => l.some(y => fold(y) && (fold(x).includes(fold(y)) || fold(y).includes(fold(x))));
  for (const r of await releases(`release:(${ts.map(t => `"${words(t)}"`).join(' OR ')}) AND artist:(${as.map(t => `"${words(t)}"`).join(' OR ')})`)) if (r['release-group'] && hit(r.title, ts) && hit(credit(r['artist-credit']), as)) return r['release-group'].id;
}
export async function loadMusicBrainz(id: string): Promise<Album> {
  const list: MbRelease[] = [];
  for (let off = 0; off < 300; off += 100) { const r = await getJson<{ releases: MbRelease[]; 'release-count': number }>(`${API}/release?release-group=${id}&inc=labels+media+artist-credits+release-groups&limit=100&offset=${off}&fmt=json`); list.push(...r.releases); if (off + 100 >= r['release-count']) break; }
  const g = list[0]?.['release-group']; return { id, mb: id, source: 'musicbrainz', title: g?.title ?? '', artist: credit(g?.['artist-credit'] ?? list[0]?.['artist-credit']), year: year(g?.['first-release-date']), genre: '', coverUrl: caa(id), link: link(id), pressings: list.map(toPressing).filter((p): p is Pressing => !!p).sort((a, b) => (a.year || '9999').localeCompare(b.year || '9999')) };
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
    const ts = m.tracks ?? [], mk = (t: MbTrack): Track => ({ id: t.id, title: t.title, duration: t.length ? t.length / 1000 : 210, ...(t.length ? {} : { assumed: true }) }), letters = ts.map(t => /^([A-Z])\d*/.exec(t.number)?.[1]), base = String.fromCharCode(65 + mi * 2), next = String.fromCharCode(66 + mi * 2);
    if (ts.length && letters.every(Boolean)) { const first = letters[0]; out.push({ name: base, tracks: ts.filter((_, i) => letters[i] === first).map(mk) }, { name: next, tracks: ts.filter((_, i) => letters[i] !== first).map(mk) }); return; }
    const all = ts.map(mk), total = all.reduce((s, t) => s + t.duration, 0); let acc = 0; const a: Track[] = [], b: Track[] = []; for (const t of all) { (acc + t.duration / 2 <= total / 2 ? a : b).push(t); acc += t.duration; } out.push({ name: base, tracks: a }, { name: next, tracks: b });
  }); return out;
}
export async function fillMusicBrainz(p: Pressing): Promise<Pressing> {
  if (p.sides.length) return p; const r = await getJson<MbRelease>(`${API}/release/${p.id}?inc=recordings&fmt=json`), c = r['cover-art-archive'];
  return { ...p, sides: toSides((r.media ?? []).filter(isVinyl)), coverUrl: c?.front ? `${CAA}/release/${p.id}/front-500` : undefined, backUrl: c?.back ? `${CAA}/release/${p.id}/back-500` : undefined };
}
