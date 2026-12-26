import type { Album, Pressing, Side, Track } from './types';
import { parsePackaging, parseRpm, parseSize, parseVinylLook, parseWeight } from './parseVinyl';
import { parseHolo, parseShape } from './shape';
import { caa, fold } from './all';
import { standard } from './guess';
import { tongues } from './words';

const API = 'https://musicbrainz.org/ws/2', CAA = 'https://coverartarchive.org';
/** 每家数据库排一条队，每秒不超过一次请求；MusicBrainz 忙的时候会随机回 502、503，隔一秒多再问就好。
 *  这种回答不带跨域标记，浏览器里看到的是“网络错误”，所以出错也要再问 */
const queues = new Map<string, Promise<unknown>>();
export function getJson<T>(url: string, init?: RequestInit): Promise<T> {
  const host = new URL(url).host, run = (queues.get(host) ?? Promise.resolve()).then(async () => { 
    for (let n = 0, end = Date.now() + 20000; ; n++) {
      const r = await fetch(url, { ...init, signal: AbortSignal.timeout(12000) }).catch((e: Error) => e), bad = r instanceof Error, wait = n < 6 && Date.now() < end && !(globalThis.navigator?.onLine === false) && (bad || r.status >= 500 || r.status === 429);
      if (wait) { await new Promise(ok => setTimeout(ok, !bad && r.status === 429 ? 3000 * (n + 1) : 1050 + 350 * n)); continue; } if (bad) throw r; if (!r.ok) throw new Error(`HTTP ${r.status}`); return await r.json() as T;
    }
  });
  queues.set(host, run.catch(() => {}).then(() => new Promise(ok => setTimeout(ok, 1050)))); return run;
}
interface Credit { name: string; joinphrase?: string; artist?: { name: string; 'sort-name'?: string } }
interface MbRg { id: string; title: string; 'primary-type'?: string | null; 'secondary-types'?: string[]; 'first-release-date'?: string; 'artist-credit'?: Credit[] }
interface MbTrack { id: string; title: string; number: string; length?: number | null }
interface MbMedium { format?: string | null; 'track-count'?: number; tracks?: MbTrack[] }
export interface MbArtist { id: string; name: string; 'sort-name'?: string; country?: string; aliases?: { name: string }[] | null }
export interface MbRelease { id: string; title: string; status?: string | null; score?: number; 'artist-credit'?: Credit[]; 'release-group'?: MbRg; date?: string; country?: string | null; barcode?: string | null; packaging?: string | null; disambiguation?: string; 'label-info'?: { 'catalog-number'?: string | null; label?: { name: string } | null }[]; media?: MbMedium[]; 'cover-art-archive'?: { front: boolean; back: boolean } }
const credit = (c?: Credit[]) => (c ?? []).map(x => x.name + (x.joinphrase ?? '')).join('');
const isVinyl = (m: MbMedium) => /vinyl|shellac/i.test(m.format ?? ''), heard = (m: MbMedium) => !/DVD|Blu-ray|VHS|Video/i.test(m.format ?? '');
const toTrack = (t: MbTrack): Track => ({ id: t.id, title: t.title, duration: t.length ? t.length / 1000 : 210, ...(t.length ? {} : { assumed: true }) });

const link = (id: string) => `https://musicbrainz.org/release-group/${id}`, year = (d?: string) => (d ?? '').slice(0, 4);
const releases = (q: string) => getJson<{ releases: MbRelease[] }>(`${API}/release?query=${encodeURIComponent(q)}&limit=100&fmt=json`).then(r => r.releases);
const words = (q: string) => q.toLowerCase().replace(/[^\p{L}\p{N}\p{M}]+/gu, ' ').trim();
const toAlbum = (g: MbRg, artist: string, alias?: string): Album => ({ id: g.id, mb: g.id, source: 'musicbrainz', title: g.title, artist, alias, year: year(g['first-release-date']), genre: '', kind: g['primary-type'] === 'Single' ? 's' : undefined, coverUrl: caa(g.id), link: link(g.id), pressings: [] });
/** 搜索词里写的是哪位艺人：译名、罗马字、姓名倒过来都认（用 MusicBrainz 登记的别名），剩下的词当专辑名 */
export function whose(q: string, l: MbArtist[]): { who: MbArtist; names: string[]; rest: string[] } | undefined {
  const w = fold(q).split(' '); let best: ReturnType<typeof whose>;
  for (const who of l) { const names = [...new Set([who.name, ...(who.aliases ?? []).map(x => x.name), who['sort-name'] ?? ''].map(fold).filter(Boolean))]; for (const n of names) { const rest = [...w]; if (n.split(' ').every(x => { const i = rest.indexOf(x); if (i >= 0) rest.splice(i, 1); return i >= 0; }) && (!best || rest.length < best.rest.length)) best = { who, names, rest }; } }
  return best;
}
/** 先认艺人，列出这位艺人的专辑和出过黑胶的单曲，再补上名字里带这些词的黑胶。每找到一批就交给 put；put 返回 false 就不再往下找。
 * whole：黑胶在自己的名单里已经找全了，后面两次查询就不问了（它每秒只让问一次）；单曲也全给出去，标上 kind，用来给自己名单里的配封面 */
export async function searchMusicBrainz(q: string, put: (l: Album[], who?: MbArtist, names?: string[]) => boolean = () => true, whole = false): Promise<Album[]> {
  const w = words(q), out = new Map<string, Album>(); if (!w) return []; const add = (l: Album[]) => { for (const a of l) if (!out.has(a.id)) out.set(a.id, a); }, all = () => [...out.values()];
  const hit = whose(q, (await getJson<{ artists?: MbArtist[] }>(`${API}/artist?query=${encodeURIComponent(w)}&limit=8&fmt=json`)).artists ?? []); if (!put([])) return [];
  if (hit) {
    const { who, names, rest } = hit, gs: MbRg[] = [];
    for (let off = 0; off < 300; off += 100) { const r = await getJson<{ 'release-groups': MbRg[]; 'release-group-count': number }>(`${API}/release-group?artist=${who.id}&release-group-status=website-default&inc=artist-credits&limit=100&offset=${off}&fmt=json`); gs.push(...r['release-groups']); if (off + 100 >= r['release-group-count']) break; }
    const fit = gs.filter(g => !(g['secondary-types'] ?? []).some(t => /Mixtape|DJ-mix|Interview|Audio|Spoken/.test(t)) && rest.every(x => fold(g.title).includes(x))).sort((a, b) => (a['secondary-types']?.length ?? 0) - (b['secondary-types']?.length ?? 0) || (a['first-release-date'] || '9999').localeCompare(b['first-release-date'] || '9999')), take = (t: string, f: (g: MbRg) => boolean = () => true) => add(fit.filter(g => g['primary-type'] === t && f(g)).map(g => toAlbum(g, credit(g['artist-credit']) || who.name, names.join(' / '))));
    take('Album'); take('EP'); if (rest.length || whole) take('Single'); if (!put(all(), who, names) || whole) return all();
    if (!rest.length && fit.some(g => g['primary-type'] === 'Single')) { const v = new Set((await releases(`arid:${who.id} AND primarytype:single AND format:*vinyl*`)).map(r => r['release-group']?.id)); take('Single', g => v.has(g.id)); if (!put(all(), who, names)) return all(); }
  }
  if (whole) return all();
  // 7 寸、12 寸的格式写作 7" Vinyl，要用通配才搜得到
  add((await releases(`${w.split(' ').map(x => `(release:"${x}" OR artist:"${x}")`).join(' AND ')} AND format:*vinyl*`)).flatMap(r => r['release-group'] ? [toAlbum(r['release-group'], credit(r['artist-credit']))] : [])); put(all(), hit?.who, hit?.names); return all();
}
/** 一张唱片署的艺人：登记的名字，加上按姓氏排序用的罗马字（“Gushima, Naoko”）倒回来的写法 */
const signed = (c?: Credit[]) => [credit(c), ...(c ?? []).flatMap(x => [x.artist?.name ?? '', x.artist?.['sort-name']?.split(', ').reverse().join(' ') ?? ''])].filter(x => fold(x));
/** 目录里没有对应编号的唱片，按专辑名和艺人找；名字对得上才算。艺人写成别国文字的搜不到，再只按专辑名找一遍 */
export async function findMusicBrainz(a: Pick<Album, 'title' | 'artist'>): Promise<string | undefined> {
  const ts = tongues(a.title), as = tongues(a.artist).flatMap(x => x.split(/, | & | \/ /)), hit = (x: string, l: string[]) => l.some(y => fold(y) && (fold(x).includes(fold(y)) || fold(y).includes(fold(x))));
  const name = `release:(${ts.map(t => `"${words(t)}"`).join(' OR ')})`; for (const q of [`${name} AND artist:(${as.map(t => `"${words(t)}"`).join(' OR ')})`, name]) for (const r of await releases(q)) if (r['release-group'] && hit(r.title, ts) && signed(r['artist-credit']).some(x => hit(x, as))) return r['release-group'].id;
}
export async function loadMusicBrainz(id: string): Promise<Album> {
  const list: MbRelease[] = [];
  for (let off = 0; off < 300; off += 100) { const r = await getJson<{ releases: MbRelease[]; 'release-count': number }>(`${API}/release?release-group=${id}&inc=labels+media+artist-credits+release-groups&limit=100&offset=${off}&fmt=json`); list.push(...r.releases); if (off + 100 >= r['release-count']) break; }
  const g = list[0]?.['release-group'], vinyl = list.map(toPressing).filter((p): p is Pressing => !!p).sort((a, b) => (a.year || '9999').localeCompare(b.year || '9999')), one = vinyl.length ? undefined : [...list].filter(r => r.media?.some(heard)).sort((a, b) => Number(b.status === 'Official') - Number(a.status === 'Official') || (a.date || '9999').localeCompare(b.date || '9999'))[0];
  // 一张黑胶都没登记：取最早那版 CD 或数字版的曲目
  const ts = one && ((await getJson<MbRelease>(`${API}/release/${one.id}?inc=recordings&fmt=json`)).media ?? []).filter(heard).flatMap(m => (m.tracks ?? []).map(toTrack));
  return { id, mb: id, source: 'musicbrainz', title: g?.title ?? '', artist: credit(g?.['artist-credit'] ?? list[0]?.['artist-credit']), year: year(g?.['first-release-date']), genre: '', coverUrl: caa(id), link: link(id), ...(ts?.length ? { guess: 'MusicBrainz' as const, pressings: [standard(ts, year(g?.['first-release-date']))] } : { pressings: vinyl }) };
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
    const ts = m.tracks ?? [], letters = ts.map(t => /^([A-Z])\d*/.exec(t.number)?.[1]), base = String.fromCharCode(65 + mi * 2), next = String.fromCharCode(66 + mi * 2);
    if (ts.length && letters.every(Boolean)) { const first = letters[0]; out.push({ name: base, tracks: ts.filter((_, i) => letters[i] === first).map(toTrack) }, { name: next, tracks: ts.filter((_, i) => letters[i] !== first).map(toTrack) }); return; }
    const all = ts.map(toTrack), total = all.reduce((s, t) => s + t.duration, 0); let acc = 0; const a: Track[] = [], b: Track[] = []; for (const t of all) { (acc + t.duration / 2 <= total / 2 ? a : b).push(t); acc += t.duration; } out.push({ name: base, tracks: a }, { name: next, tracks: b });
  }); return out;
}
export async function fillMusicBrainz(p: Pressing): Promise<Pressing> {
  if (p.sides.length) return p; const r = await getJson<MbRelease>(`${API}/release/${p.id}?inc=recordings&fmt=json`), c = r['cover-art-archive'];
  return { ...p, sides: toSides((r.media ?? []).filter(isVinyl)), coverUrl: c?.front ? `${CAA}/release/${p.id}/front-500` : undefined, backUrl: c?.back ? `${CAA}/release/${p.id}/back-500` : undefined };
}
