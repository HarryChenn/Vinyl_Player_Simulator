import type { Album, Pressing, Side } from './types';
import { getJson } from './musicbrainz';
import { genreName } from './all';
import { holoNotes, parseHolo, parseShape } from './shape';
import { parseInch, parsePackaging, parseRpm, parseSize, parseVinylLook, parseWeight } from './parseVinyl';

const API = 'https://api.discogs.com', KEY = 'discogs-token';
export const discogsToken = { get: () => localStorage.getItem(KEY) ?? '', set: (t: string) => t ? localStorage.setItem(KEY, t.trim()) : localStorage.removeItem(KEY) };
const get = <T,>(path: string) => getJson<T>(API + path, { headers: { Authorization: `Discogs token=${discogsToken.get()}` } });

interface Hit { id: number; title: string; year?: string; genre?: string[]; cover_image?: string }
interface Found { id: number; master_id: number; year?: string; country?: string; label?: string[]; catno?: string; formats?: Fmt[] }
interface Fmt { name: string; qty: string; text?: string; descriptions?: string[] }
interface Entry { position: string; type_: string; title: string; duration: string; sub_tracks?: Entry[] }
interface Release { formats?: Fmt[]; tracklist: Entry[]; images?: { type: string; uri: string }[]; identifiers?: { type: string; value: string }[]; notes?: string }

export async function searchDiscogs(q: string): Promise<Album[]> {
  const r = await get<{ results: Hit[] }>(`/database/search?q=${encodeURIComponent(q)}&type=master&format=Vinyl&per_page=48`);
  return r.results.map(h => { const i = h.title.indexOf(' - '); return { id: String(h.id), source: 'discogs', artist: h.title.slice(0, i).split(', ').map(x => bareName(x.replace(/\*$/, ''))).join(', '), title: h.title.slice(i + 3), year: h.year ?? '', genre: genreName(h.genre?.[0]), coverUrl: h.cover_image, link: `https://www.discogs.com/master/${h.id}`, pressings: [] }; });
}
/** 目录里没有封面的，按同样的条件翻 Discogs 的榜，一次一百张 */
export const listCovers = (q: string, page: number) => get<{ results: Hit[] }>(`/database/search?type=master&format=Vinyl&sort=have&sort_order=desc&per_page=100&page=${page}&${q}`).then(r => r.results.map((h): [string, string] => [String(h.id), /spacer\.gif/.test(h.cover_image ?? '') ? '' : h.cover_image ?? '']));
/** 用搜索接口列版本：它带胶色说明，版本列表接口不带 */
export async function loadDiscogs(id: string): Promise<Album> {
  const m = await get<{ title: string; year: number; artists: { name: string; anv?: string }[]; genres?: string[]; images?: { uri: string }[] }>(`/masters/${id}`), vs: Found[] = [];
  for (let page = 1; page <= 5; page++) { const r = await get<{ results: Found[]; pagination: { pages: number } }>(`/database/search?master_id=${id}&type=release&format=Vinyl&per_page=100&page=${page}`); vs.push(...r.results.filter(v => String(v.master_id) === id)); if (page >= r.pagination.pages) break; }
  return { id, source: 'discogs', title: m.title, artist: m.artists.map(a => a.anv || bareName(a.name)).join(', '), year: String(m.year || ''), genre: genreName(m.genres?.[0]), coverUrl: m.images?.[0]?.uri, link: `https://www.discogs.com/master/${id}`, pressings: vs.map(v => { const { full, text, qty, discs } = readFormats(v.formats ?? []), p = fromFormat({ id: String(v.id), year: /^[12]\d{3}/.exec(v.year ?? '')?.[0] ?? '', country: v.country ?? '', label: bareName(v.label?.[0] ?? ''), catno: v.catno ?? '' }, full, text, discs); return { ...p, notes: withQty(qty, p.notes) }; }) };
}
const bareName = (s: string) => s.replace(/ \(\d+\)$/, '');
export const withQty = (q: number, s?: string) => [q > 1 ? `${q} ×` : '', s].filter(Boolean).join(' ');
/** 一个版本的格式：全部文字、专写胶色工艺的那段、张数 */
export function readFormats(all: Fmt[]) { const fs = all.filter(x => /vinyl|shellac/i.test(x.name)), text = [...new Set(fs.map(x => x.text?.trim()).filter(Boolean))].join(', '); const discs = fs.flatMap(x => Array<string>(Number(x.qty) || 1).fill(x.text?.trim() ?? '')); return { text, discs: new Set(discs.filter(Boolean)).size > 1 ? discs : undefined, full: [...new Set([text, ...fs.flatMap(x => x.descriptions ?? []).map((d, _, l) => { const n = l.filter(e => e === 'Shape').length; return d === 'Shape' && n < fs.length ? `Shape (${n} of ${fs.length})` : d; }), ...fs.filter(x => x.name === 'Shellac').map(x => x.name)].filter(Boolean))].join(', '), qty: fs.reduce((n, x) => n + (Number(x.qty) || 1), 0) }; }
type Base = Pick<Pressing, 'id' | 'title' | 'year' | 'country' | 'label' | 'catno'>;
/** f 是完整格式文字；detail 是版本详情里专写胶色和工艺的那一段；discs 是每张碟各自的说明 */
export function fromFormat(b: Base, f: string, detail?: string, discs?: string[]): Pressing {
  const size = parseSize(f), w = parseWeight(f), old = /shellac/i.test(f), shape = parseShape(f), holo = parseHolo(f), words = colorWords(detail ?? f), look = parseVinylLook(words), rpm = old ? 78 : parseRpm(f, size), each = discs?.map(colorWords);
  return { ...b, size, rpm, weight: w ?? (old ? 200 : size === 7 ? 40 : 140), look: words ? look : { ...look, text: 'Black' }, ...(each && new Set(each).size > 1 && each.every(Boolean) ? { looks: each.map(parseVinylLook) } : {}), packaging: old ? 'paper' : parsePackaging(f), inner: old ? 'kraft' : 'white', ...(size === 7 && rpm === 45 && BIG_HOLE.test(b.country) && !shape ? { largeHole: true } : {}), inch: parseInch(f), ...(shape && shape !== 'unknown' ? { shape } : {}), holo, notes: f, sides: [], assumed: [shape === 'unknown' ? '外形' : '', old || words ? '' : '胶色', w || old || size === 7 ? '' : '克重'].filter(Boolean) };
}
/** 从格式文字里留下真正说胶色和工艺的几段 */
const colorWords = (t: string) => t.split(',').map(x => x.trim()).filter(x => x && !NOT_COLOR.test(x) && !NOT_DISC.test(x) && (/black/i.test(x) || parseVinylLook(x).style !== 'black')).join(', ');
/** 这些地方的 7 寸 45 转通常是大孔 */
const BIG_HOLE = /^(US|USA.*|Canada|Japan)$/;
const NOT_COLOR = /^(LP|EP|Album|Single|Reissue|Remastered|Repress|Stereo|Mono|Gatefold|(Deluxe|Limited|Special) Edition|Test Pressing|White Label|Promo|Mispress|Compilation|Numbered|\d+(\.\d+)?\s*(g|gr|grams?)|\d+\s*["×x].*)$/i;
/** 说的是标芯、封套、贴纸或压片厂，里面的颜色不是胶色 */
const NOT_DISC = /\b(labels?|\w*sleeves?|\w*covers?|jackets?|stickers?|obi|inserts?|inners?|logos?|text|print(ed|ing)?|fonts?|lettering|poster|booklet|pressing plant|pressed (at|by)|GmbH|Records Press\w*|rim|boxed|360 sound|\d-?eye|deep groove)\b/i;
const sec = (d: string) => d ? d.split(':').reduce((s, x) => s * 60 + Number(x), 0) : 210;
/** 位置 A1、B、AA2 → 面；套装里 CD、DVD 的曲目不算 */
const sideOf = (p: string) => { const m = /^([A-Z]{1,2})(?=\d|$|[.\-])/i.exec(p)?.[1]?.toUpperCase(); return m === 'CD' ? undefined : m; };
export function discogsSides(list: Release['tracklist']): Side[] {
  // 组曲：小段有自己的位置就按小段，否则整组算一首
  const flat = list.flatMap(x => x.type_ === 'index' ? (x.sub_tracks?.some(t => t.position) ? x.sub_tracks : [{ ...x, position: x.position || x.sub_tracks?.[0]?.position || '' }]) : x.type_ === 'track' ? [x] : []), lettered = flat.some(t => sideOf(t.position));
  const m = new Map<string, Side>(); for (const t of flat) { const k = sideOf(t.position) ?? (lettered ? undefined : 'A'); if (!k) continue; if (!m.has(k)) m.set(k, { name: k, tracks: [] }); m.get(k)!.tracks.push({ id: `${t.position}-${t.title}`, title: t.title, duration: sec(t.duration), ...(t.duration ? {} : { assumed: true }) }); }
  const out = [...m.values()]; if (out.length % 2) out.push({ name: String.fromCharCode(65 + out.length), tracks: [] }); return out;
}
/** 格式里只写“红”，备注写明“透明红胶”的，按备注 */
export function seeNotes(l: Pressing['look'], notes = ''): string | undefined {
  if (l.style !== 'solid') return undefined; const m = /\b(clear|transparent|translucent)[ -](\w+)[ -](coloured |colored )?vinyl|\b(\w+) (transparent|translucent|clear) vinyl/i.exec(notes)?.[0], x = m && parseVinylLook(m); return x && x.style === 'translucent' && x.colors[0] === l.colors[0] ? m : undefined;
}
export const withNotes = (p: Pressing, see?: string): Pressing => see ? { ...p, look: { ...parseVinylLook(see), text: p.look.text } } : p;
/** 盘面图案：格式文字说有什么，备注说在哪一面；有整面空白又写了 Etched 的，是蚀刻 */
export function findHolo(p: Pressing, sides: Side[], notes = ''): Pressing['holo'] {
  const blank = sides.findIndex(s => !s.tracks.length), f = parseHolo(p.notes ?? '', blank >= 0), n = f?.kind === 'foil' || f?.kind === 'etched' ? undefined : holoNotes(notes); if (!f && !n) return undefined;
  const side = n?.side ?? (f?.kind === 'foil' ? undefined : blank >= 0 ? blank : undefined), kind = f?.kind ?? n!.kind; return { kind, ...(side !== undefined && side < sides.length ? { side } : {}) };
}
/** 没登记时长的曲目先按 3 分半估；一面装不下时，把剩下的时间平分给它们 */
export function fitSides(sides: Side[], size: Pressing['size']): Side[] {
  const room = { 12: 1320, 10: 840, 7: 330 }[size];
  return sides.map(s => { const u = s.tracks.filter(t => t.assumed).length, known = s.tracks.reduce((n, t) => n + (t.assumed ? 0 : t.duration), 0), d = u ? Math.max(30, Math.min(210, Math.round((room - known) / u))) : 210; return d === 210 ? s : { ...s, tracks: s.tracks.map(t => t.assumed ? { ...t, duration: d } : t) }; });
}
export async function fillDiscogs(p: Pressing): Promise<Pressing> {
  if (p.sides.length) return p; const r = await get<Release>(`/releases/${p.id}`), { full, text, qty, discs } = readFormats(r.formats ?? []), x = full ? fromFormat(p, full, text, discs) : p;
  const sides = fitSides(discogsSides(r.tracklist), x.size); return { ...withNotes(x, seeNotes(x.look, r.notes)), holo: findHolo(x, sides, r.notes), notes: withQty(qty, x.notes), sides, barcode: r.identifiers?.find(i => i.type === 'Barcode')?.value, coverUrl: r.images?.[0]?.uri, backUrl: r.images?.[1]?.uri };
}
