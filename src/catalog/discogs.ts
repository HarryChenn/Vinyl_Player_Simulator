import type { Album, Pressing, Side } from './types';
import { getJson } from './musicbrainz';
import { fold, genreName } from './all';
import { splitSides } from './guess';
import { holoNotes, parseHolo, parseShape } from './shape';
import { parseInch, parsePackaging, parseRpm, parseSpin, parseSize, parseVinylLook, parseWeight } from './parseVinyl';

const API = 'https://api.discogs.com', KEY = 'discogs-token';
export const discogsToken = { get: () => localStorage.getItem(KEY) ?? '', set: (t: string) => t ? localStorage.setItem(KEY, t.trim()) : localStorage.removeItem(KEY) };
const get = <T,>(path: string) => getJson<T>(API + path, { headers: { Authorization: `Discogs token=${discogsToken.get()}` } });

interface Hit { id: number; master_id?: number; title: string; year?: string; genre?: string[]; cover_image?: string }
interface Found { id: number; master_id: number; year?: string; country?: string; label?: string[]; catno?: string; formats?: Fmt[] }
interface Fmt { name: string; qty: string; text?: string; descriptions?: string[] }
interface Entry { position: string; type_: string; title: string; duration: string; sub_tracks?: Entry[]; artists?: { name: string; anv?: string; join?: string }[] }
interface Release { formats?: Fmt[]; tracklist: Entry[]; images?: { type: string; uri: string }[]; identifiers?: { type: string; value: string }[]; notes?: string }

/** 按黑胶发行来搜，再归到专辑：先出 CD、后来才有黑胶的，按专辑搜会漏。没有归到专辑的单独发行，编号写成 r 加发行号 */
export async function searchDiscogs(q: string, put: (l: Album[]) => boolean = () => true): Promise<Album[]> {
  const out = new Map<string, Album>(), w = fold(q).split(' '), named = (a: Album) => { const k = fold(`${a.artist} ${a.title}`); return w.every(x => k.includes(x)); }, all = () => { const l = [...out.values()]; return [...l.filter(named), ...l.filter(a => !named(a))]; };
  const add = (h: Hit, master: boolean) => { const id = master ? String(h.id) : h.master_id ? String(h.master_id) : `r${h.id}`, i = h.title.indexOf(' - '), old = out.get(id), pic = /spacer\.gif/.test(h.cover_image ?? '') ? undefined : h.cover_image; if (old) { if (master) old.year = h.year ?? ''; old.coverUrl ??= pic; return; } out.set(id, { id, source: 'discogs', artist: h.title.slice(0, i).split(', ').map(x => bareName(x.replace(/\*$/, ''))).join(', '), title: h.title.slice(i + 3), year: master || id[0] === 'r' ? h.year ?? '' : '', genre: genreName(h.genre?.[0]), coverUrl: pic, link: `https://www.discogs.com/${id[0] === 'r' ? `release/${h.id}` : `master/${id}`}`, pressings: [] }); };
  const ask = (type: string, n: number) => get<{ results: Hit[] }>(`/database/search?q=${encodeURIComponent(q)}&type=${type}&format=Vinyl&per_page=${n}`).then(r => r.results);
  for (const h of await ask('release', 100)) add(h, false); if (!put(all())) return all(); for (const h of await ask('master', 50)) add(h, true); put(all()); return all();
}
/** 目录里没有封面的，按同样的条件翻 Discogs 的榜，一次一百张 */
export const listCovers = (q: string, page: number) => get<{ results: Hit[] }>(`/database/search?type=master&format=Vinyl&sort=have&sort_order=desc&per_page=100&page=${page}&${q}`).then(r => r.results.map((h): [string, string] => [String(h.id), /spacer\.gif/.test(h.cover_image ?? '') ? '' : h.cover_image ?? '']));
/** 搜索结果或名单里的一条发行 → 版本 */
const toPressing = (b: Base, formats: Fmt[]): Pressing => { const { full, text, qty, discs } = readFormats(formats), p = fromFormat({ ...b, label: bareName(b.label) }, full, text, discs); return { ...p, notes: withQty(qty, p.notes) }; };
/** 名单里的格式写法：每种介质“张数|说明|类型,类型”，用 ; 隔开，虫胶唱片前面加 ! */
export const fromRow = ([id, year, country, label, catno, f = '']: string[]): Pressing => toPressing({ id, year, country, label, catno }, f.split(';').map(x => { const [qty, text, d = ''] = x.split('|'); return { name: qty[0] === '!' ? 'Shellac' : 'Vinyl', qty: qty.replace('!', ''), text, descriptions: d.split(',').filter(Boolean) }; }));
/** 用搜索接口列版本：它带胶色说明，版本列表接口不带 */
export async function loadDiscogs(id: string): Promise<Album> {
  if (id[0] === 'r') { const r = await get<Release & { title: string; year?: number; country?: string; artists: { name: string; anv?: string }[]; genres?: string[]; labels?: { name: string; catno: string }[] }>(`/releases/${id.slice(1)}`), l = r.labels?.[0], year = String(r.year || ''); return { id, source: 'discogs', title: r.title, artist: r.artists.map(a => a.anv || bareName(a.name)).join(', '), year, genre: genreName(r.genres?.[0]), coverUrl: r.images?.[0]?.uri, link: `https://www.discogs.com/release/${id.slice(1)}`, pressings: [detail({ id: id.slice(1), year, country: r.country ?? '', label: bareName(l?.name ?? ''), catno: l?.catno ?? '' }, r)] }; }
  const m = await get<{ title: string; year: number; artists: { name: string; anv?: string }[]; genres?: string[]; images?: { uri: string }[] }>(`/masters/${id}`), vs: Found[] = [];
  for (let page = 1; page <= 5; page++) { const r = await get<{ results: Found[]; pagination: { pages: number } }>(`/database/search?master_id=${id}&type=release&format=Vinyl&per_page=100&page=${page}`); vs.push(...r.results.filter(v => String(v.master_id) === id)); if (page >= r.pagination.pages) break; }
  return { id, source: 'discogs', title: m.title, artist: m.artists.map(a => a.anv || bareName(a.name)).join(', '), year: String(m.year || ''), genre: genreName(m.genres?.[0]), coverUrl: m.images?.[0]?.uri, link: `https://www.discogs.com/master/${id}`, pressings: vs.map(v => toPressing({ id: String(v.id), year: /^[12]\d{3}/.exec(v.year ?? '')?.[0] ?? '', country: v.country ?? '', label: v.label?.[0] ?? '', catno: v.catno ?? '' }, v.formats ?? [])) };
}
const bareName = (s: string) => s.replace(/ \(\d+\)$/, '');
export const withQty = (q: number, s?: string) => [q > 1 ? `${q} ×` : '', s].filter(Boolean).join(' ');
/** 双碟写“Red & Blue”，是一张红一张蓝：单色的说明正好和张数一样多，就一张分一种 */
function perDisc(t: string, n: number): string[] {
  const l = n > 1 && n < 9 ? colorWords(t).split(/\s*(?:,|;|&|\+|\band\b)\s*/i).filter(Boolean) : []; return l.length === n && !/\/|[ab][ -]side/i.test(t) && l.every(x => ['solid', 'translucent', 'clear'].includes(parseVinylLook(x).style) || /^black$/i.test(x)) ? l : Array<string>(n).fill(t);
}
/** 一个版本的格式：全部文字、专写胶色工艺的那段、张数 */
export function readFormats(all: Fmt[]) { const fs = all.filter(x => /vinyl|shellac/i.test(x.name)), text = [...new Set(fs.map(x => x.text?.trim()).filter(Boolean))].join(', '); // 画胶写在类型里，不在说明里；一套里只有几张是画胶时，分到每张碟上
  const pic = (x: Fmt) => !!x.descriptions?.includes('Picture Disc'), some = fs.some(pic) && !fs.every(pic), discs = fs.flatMap(x => perDisc(!some ? x.text?.trim() ?? '' : pic(x) ? 'Picture Disc' : x.text?.trim() || 'Black', Number(x.qty) || 1)); return { text, discs: new Set(discs.filter(Boolean)).size > 1 ? discs : undefined, full: [...new Set([text, ...fs.flatMap(x => x.descriptions ?? []).map((d, _, l) => { const n = l.filter(e => e === 'Shape').length; return d === 'Shape' && n < fs.length ? `Shape (${n} of ${fs.length})` : d; }), ...fs.filter(x => x.name === 'Shellac').map(x => x.name)].filter(Boolean))].join(', '), qty: fs.reduce((n, x) => n + (Number(x.qty) || 1), 0) }; }
type Base = Pick<Pressing, 'id' | 'title' | 'year' | 'country' | 'label' | 'catno'>;
/** f 是完整格式文字；detail 是版本详情里专写胶色和工艺的那一段；discs 是每张碟各自的说明 */
export function fromFormat(b: Base, f: string, detail?: string, discs?: string[]): Pressing {
  const size = parseSize(f), w = parseWeight(f), old = /shellac/i.test(f), shape = parseShape(f), holo = parseHolo(f), pic = /\bpicture disc\b/i.test(f), said = colorWords(detail ?? f), words = pic && !/pic/i.test(said) ? [said, 'Picture Disc'].filter(Boolean).join(', ') : said, look = parseVinylLook(words), spin = old ? parseSpin(f) : undefined, rpm = old && (spin || /\b78\b/.test(f) || !/\b(33|45)\b[^,]*RPM/i.test(f)) ? 78 : parseRpm(f, size), each = discs?.map(colorWords), looks = each && new Set(each).size > 1 && each.every(Boolean) ? each.map(parseVinylLook) : undefined;
  return { ...b, size, rpm, ...(spin ? { spin } : {}), weight: w ?? (old ? 200 : size === 7 ? 40 : 140), look: looks ? { ...looks[0], text: look.text } : words ? look : { ...look, text: old ? 'Shellac' : 'Black' }, ...(looks ? { looks } : {}), packaging: old ? 'paper' : parsePackaging(f), inner: old ? 'kraft' : 'white', ...(size === 7 && rpm === 45 && BIG_HOLE.test(b.country) && !shape ? { largeHole: true } : {}), inch: parseInch(f), ...(shape && shape !== 'unknown' ? { shape } : {}), holo, notes: f, sides: [], assumed: [shape === 'unknown' ? '外形' : '', old || words ? !looks && look.loose || '' : '胶色', w || old || size === 7 ? '' : '克重'].filter(Boolean) };
}
/** 从格式文字里留下真正说胶色和工艺的几段 */
const colorWords = (t: string) => t.split(',').map(x => x.trim()).filter(x => x && !NOT_COLOR.test(x) && !NOT_DISC.test(x) && (/black/i.test(x) || parseVinylLook(x).style !== 'black')).join(', ');
/** 这些地方的 7 寸 45 转通常是大孔 */
const BIG_HOLE = /^(US|USA.*|Canada|Japan)$/;
const NOT_COLOR = /^(LP|EP|Album|Single|Reissue|Remastered|Repress|Stereo|Mono|Gatefold|(Deluxe|Limited|Special) Edition|Test Pressing|White Label|Promo|Mispress|Compilation|Numbered|\d+(\.\d+)?\s*(g|gr|grams?)|\d+\s*["×x].*)$/i;
/** 说的是标芯、封套、贴纸或压片厂，里面的颜色不是胶色 */
const NOT_DISC = /\b(labels?|\w*sleeves?|\w*covers?|jackets?|stickers?|obi|inserts?|inners?|logos?|text|print(ed|ing)?|fonts?|lettering|poster|booklet|pressing plant|pressed (at|by)|GmbH|Records Press\w*|rim|boxed|back|borders?|titles?|artwork|stereo|mono|letters|barcode|frame|number|injection|top bar|award|seal|boxes|liner notes|foil|slipcase|spine|360 sound|\d-?eye|deep groove)\b/i;
const sec = (d: string) => { const s = d ? d.split(/[:.]/).reduce((s, x) => s * 60 + Number(x), 0) : 0; return s > 0 ? s : 210; };
/** 位置 A1、B、AA2 → 面；套装里 CD、DVD 的曲目不算 */
const sideOf = (p: string) => { const m = /^([A-Z]{1,2})(?=\d|$|[.\-])/i.exec(p)?.[1]?.toUpperCase(); return m === 'CD' ? undefined : m; };
export function discogsSides(list: Release['tracklist']): Side[] {
  // 组曲：小段有自己的位置就按小段，否则整组算一首
  const flat = list.flatMap(x => x.type_ === 'index' ? (x.sub_tracks?.some(t => t.position) ? x.sub_tracks : [{ ...x, position: x.position || x.sub_tracks?.[0]?.position || '' }]) : x.type_ === 'track' ? [x] : []), lettered = flat.some(t => sideOf(t.position));
  const m = new Map<string, Side>(); for (const t of flat) { const k = sideOf(t.position) ?? (lettered ? undefined : 'A'); if (!k) continue; if (!m.has(k)) m.set(k, { name: k, tracks: [] }); m.get(k)!.tracks.push({ id: `${t.position}-${t.title}`, title: t.title, duration: sec(t.duration), ...(t.duration ? {} : { assumed: true }), ...(t.artists?.length ? { by: t.artists.map((x, i, l) => (x.anv || bareName(x.name)) + (i < l.length - 1 ? x.join && x.join !== ',' ? ` ${x.join} ` : ', ' : '')).join('') } : {}) }); }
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
/** 整份数据里的一版：规格和曲目都是这一版自己登记的。v 和 list 的写法见 deep.ts 的 Pressed */
export function fromDump(v: string[], list: string[][] = []): Pressing {
  const p = fromRow(v), notes = v[7] ?? '', all: Entry[] = [], any = list.some(t => t[0]);
  for (const [at, title, duration, by] of list) { const e = (position: string): Entry => ({ position, title, duration, type_: position || !any ? 'track' : 'heading', ...(by ? { artists: [{ name: by }] } : {}) }), last = all.at(-1); if (at[0] === '>' && last) { last.type_ = 'index'; (last.sub_tracks ??= []).push(e(latin(at.slice(1)))); } else all.push(e(latin(at))); }
  let sides = discogsSides(all), guessed = false; const discs = Number(/^(\d+) ?×/.exec(p.notes ?? '')?.[1] ?? 1);
  // 只写了数字的：从 1 重新数起就是翻面了；两首一面一首；其余按时长分，标明是估的
  if (sides.length && !all.some(t => sideOf(t.position) || t.sub_tracks?.some(x => sideOf(x.position)))) {
    const ts = sides.flatMap(s => s.tracks), no = all.filter(t => t.type_ !== 'heading').map(t => parseInt(t.position) || 0), cut = no.length === ts.length ? no.flatMap((n, i) => i && n === 1 && no[i - 1] >= 1 ? [i] : []) : [];
    if (cut.length || ts.length === 2) { const c = [0, ...(cut.length ? cut : [1]), ts.length]; sides = c.slice(1).map((e, i) => ({ name: String.fromCharCode(65 + i), tracks: ts.slice(c[i], e) })); if (sides.length % 2) sides.push({ name: String.fromCharCode(65 + sides.length), tracks: [] }); } else if (ts.length > 2) { sides = splitSides(ts, discs); guessed = true; }
  }
  sides = fitSides(sides, p.size); const see = withNotes(p, seeNotes(p.look, notes)); return { ...see, holo: findHolo(p, sides, notes), sides, ...(guessed ? { assumed: [...see.assumed ?? [], '分面'] } : {}) };
}
/** 俄文、希腊文的 А、В 和拉丁字母长得一样 */
const latin = (s: string) => s.replace(/^[АΑ]/, 'A').replace(/^[ВΒБ]/, 'B');
/** 没登记时长的曲目先按 3 分半估；一面装不下时，把剩下的时间平分给它们 */
export function fitSides(sides: Side[], size: Pressing['size']): Side[] {
  const room = { 12: 1320, 10: 840, 7: 330 }[size];
  return sides.map(s => { const u = s.tracks.filter(t => t.assumed).length, known = s.tracks.reduce((n, t) => n + (t.assumed ? 0 : t.duration), 0), d = u ? Math.max(30, Math.min(210, Math.round((room - known) / u))) : 210; return d === 210 ? s : { ...s, tracks: s.tracks.map(t => t.assumed ? { ...t, duration: d } : t) }; });
}
/** 版本详情 → 规格、曲目、封面 */
function detail(b: Base, r: Release, p?: Pressing): Pressing {
  const { full, text, qty, discs } = readFormats(r.formats ?? []), x = full || !p ? fromFormat(b, full, text, discs) : p, sides = fitSides(discogsSides(r.tracklist), x.size);
  return { ...withNotes(x, seeNotes(x.look, r.notes)), holo: findHolo(x, sides, r.notes), notes: withQty(qty, x.notes), sides, barcode: r.identifiers?.find(i => i.type === 'Barcode')?.value, coverUrl: r.images?.[0]?.uri, backUrl: r.images?.[1]?.uri };
}
export const fillDiscogs = async (p: Pressing): Promise<Pressing> => p.sides.length ? p : detail(p, await get<Release>(`/releases/${p.id}`), p);
