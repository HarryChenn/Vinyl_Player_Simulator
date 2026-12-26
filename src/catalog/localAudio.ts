import type { Pressing, Side, Track } from './types';
import { splitSides } from './guess';
/** 用户自己的音频文件，只存在这台设备的 IndexedDB 里 */
const open = () => new Promise<IDBDatabase>((ok, no) => { const r = indexedDB.open('vinyl', 1); r.onupgradeneeded = () => r.result.createObjectStore('audio'); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
const tx = async <T,>(mode: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest<T>) => { const db = await open(); return new Promise<T>((ok, no) => { const r = f(db.transaction('audio', mode).objectStore('audio')); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); }); };
const key = (album: string, s: number, t: number) => `${album}/${s}/${t}`, put = (k: string, v: unknown) => tx('readwrite', st => st.put(v, k)), take = <T,>(k: string) => tx<T | undefined>('readonly', st => st.get(k)).catch(() => undefined);
/** 整面（或整张）录成一个文件：从第几秒起、多长一段是这一面 */
export interface Long { side: number; from: number; dur: number }
export const saveAudio = (album: string, s: number, t: number, f: File) => put(key(album, s, t), f);
export const saveLong = (album: string, file: File, l: Long[], sides: Side[]) => Promise.all(l.flatMap(x => [put(`${album}/long/${x.side}`, { file, from: x.from, dur: x.dur }), ...sides[x.side].tracks.map((_, t) => tx('readwrite', st => st.delete(key(album, x.side, t))))]));
/** 本来没有曲目的唱片，曲目照用户的文件排 */
export const saveList = (album: string, sides: Side[]) => put(`${album}/list`, sides.map(s => ({ name: s.name, tracks: s.tracks.map(({ id, title, duration }) => ({ id, title, duration })) })));
export async function restoreAudio(album: string, p: Pressing, bare: boolean) {
  if (bare) { const l = await take<Side[]>(`${album}/list`); if (l?.length) p.sides = l; }
  // 并行查：逐首等的话，每首都要让出一帧
  await Promise.all(p.sides.flatMap((sd, s) => sd.tracks.map(async (tr, t) => { if (tr.audioUrl) return; const f = await take<File>(key(album, s, t)); if (f) tr.audioUrl = URL.createObjectURL(f); })));
  await Promise.all(p.sides.map(async (sd, s) => { if (sd.tracks.every(t => t.audioUrl)) return; const x = await take<{ file: File; from: number; dur: number }>(`${album}/long/${s}`); if (x) spread(sd, URL.createObjectURL(x.file), x.from, x.dur, true); }));
}
/** 一整段按曲目时长的比例分给这一面的每首；keep：已经有声音的那首不动 */
export function spread(sd: Side, url: string, from: number, dur: number, keep = false) { const all = sd.tracks.reduce((n, t) => n + t.duration, 0) || 1; let at = from; for (const t of sd.tracks) { const len = dur * t.duration / all; if (!keep || !t.audioUrl) Object.assign(t, { audioUrl: url, audioFrom: at, audioDuration: len, clip: false, other: false }); at += len; } }
const norm = (s: string) => s.toLowerCase().replace(/\.[a-z0-9]+$/, '').replace(/[^\p{L}\p{N}]+/gu, '');
/** 先按曲名匹配，剩下的按文件名顺序填进空位 */
export function matchFiles(names: string[], titles: string[]): (number | -1)[] {
  const used = new Set<number>(), out = titles.map(t => { const n = norm(t); if (!n) return -1; const i = names.findIndex((x, k) => !used.has(k) && norm(x).includes(n)); if (i >= 0) used.add(i); return i; });
  const rest = names.map((_, i) => i).filter(i => !used.has(i)).sort((a, b) => names[a].localeCompare(names[b], undefined, { numeric: true })); return out.map(i => i >= 0 ? i : rest.shift() ?? -1);
}

/** 读出音频文件多长；读不出来是 0 */
export const lengthOf = (f: File) => new Promise<number>(ok => { const a = new Audio(), url = URL.createObjectURL(f), end = (n: number) => { clearTimeout(t); URL.revokeObjectURL(url); ok(isFinite(n) ? n : 0); }, t = setTimeout(() => end(0), 5000); a.preload = 'metadata'; a.onloadedmetadata = () => end(a.duration); a.onerror = () => end(0); a.src = url; });
const sideIn = (name: string, sides: Side[]) => { const x = /(?:^|[^a-z])side[ _.-]*([a-z]|\d)(?![a-z0-9])/i.exec(name)?.[1] ?? /(?:^|[^a-z])([a-z]) ?面/i.exec(name)?.[1] ?? /^([a-z])\.[a-z0-9]+$/i.exec(name)?.[1]; if (!x) return -1; return /\d/.test(x) ? +x - 1 < sides.length ? +x - 1 : -1 : sides.findIndex(s => s.name.toUpperCase() === x.toUpperCase()); };
const sum = (sd: Side) => sd.tracks.reduce((n, t) => n + t.duration, 0), before = (names: string[]) => (a: number, b: number) => names[a].localeCompare(names[b], undefined, { numeric: true });
/** 一批文件怎么放：long 是整面、整张录成一个的，其余按歌名、再按顺序配到每首 */
export function planFiles(names: string[], lens: number[], sides: Side[]): { long: (Long & { file: number })[]; songs: { file: number; side: number; track: number }[] } {
  const full = sides.map((s, i) => ({ s, i })).filter(x => x.s.tracks.length), long: (Long & { file: number })[] = [], left = new Set(names.map((_, i) => i)), most = Math.max(...full.map(x => Math.max(...x.s.tracks.map(t => t.duration))), 0), all = full.reduce((n, x) => n + sum(x.s), 0);
  if (names.length === 1 && full.length > 1 && lens[0] > all * 0.7 && lens[0] > most * 1.5) { let from = 0; for (const x of full) { const dur = lens[0] * sum(x.s) / all; long.push({ file: 0, side: x.i, from, dur }); from += dur; } return { long, songs: [] }; }
  const whole = (i: number) => lens[i] > most * 1.5, lay = (file: number, side: number) => { long.push({ file, side, from: 0, dur: lens[file] }); left.delete(file); };
  for (const i of [...left]) { const n = sideIn(names[i], sides); if (n >= 0 && sides[n].tracks.length > 1 && lens[i] && (whole(i) || lens[i] > sum(sides[n]) * 0.6) && !long.some(l => l.side === n)) lay(i, n); }
  const big = [...left].filter(whole).sort(before(names)), room = full.filter(x => x.s.tracks.length > 1 && !long.some(l => l.side === x.i)); if (big.length <= room.length) big.forEach((f, k) => lay(f, room[k].i));
  const rest = [...left], slots = full.filter(x => !long.some(l => l.side === x.i)).flatMap(x => x.s.tracks.map((t, track) => ({ side: x.i, track, title: t.title }))), m = matchFiles(rest.map(i => names[i]), slots.map(x => x.title));
  return { long, songs: slots.flatMap((x, k) => m[k] >= 0 ? [{ file: rest[m[k]], side: x.side, track: x.track }] : []) };
}
/** 唱片没有曲目时，拿文件名当曲目：A1、B2 开头的按面分，没有就按时长分 */
export function listFrom(names: string[], lens: number[], discs: number): { sides: Side[]; order: number[] } {
  const order = names.map((_, i) => i).sort(before(names)), at = (i: number) => /^([A-Z])\d{1,2}(?![a-z0-9])/i.exec(names[i])?.[1].toUpperCase(), song = (i: number): Track => ({ id: `f${i}`, title: names[i].replace(/\.[a-z0-9]+$/i, '').replace(/^(?:[A-Z]\d{1,2}|\d{1,3})(?![a-z0-9])[ ._-]*/i, '').trim() || names[i], duration: lens[i] || 210 });
  if (order.every(at)) { const n = Math.max(...order.map(i => at(i)!.charCodeAt(0) - 64)), sides: Side[] = Array.from({ length: n + n % 2 }, (_, k) => ({ name: String.fromCharCode(65 + k), tracks: [] })); for (const i of order) sides[at(i)!.charCodeAt(0) - 65].tracks.push(song(i)); return { sides, order: sides.flatMap(s => s.tracks.map(t => +t.id.slice(1))) }; }
  return { sides: splitSides(order.map(song), discs), order };
}
/** 拖进来的东西里的音频文件，文件夹也翻开看 */
export async function filesIn(d: DataTransfer): Promise<File[]> {
  const roots = [...d.items].map(i => i.webkitGetAsEntry?.()).filter((e): e is FileSystemEntry => !!e), out: File[] = []; if (!roots.length) return audioOnly([...d.files]);
  const walk = async (e: FileSystemEntry): Promise<void> => { if (out.length > 200) return; if (e.isFile) { const f = await new Promise<File | null>(ok => (e as FileSystemFileEntry).file(ok, () => ok(null))); if (f) out.push(f); return; } const r = (e as FileSystemDirectoryEntry).createReader(); for (;;) { const l = await new Promise<FileSystemEntry[]>(ok => r.readEntries(ok, () => ok([]))); if (!l.length) return; for (const x of l) await walk(x); } };
  for (const e of roots) await walk(e); return audioOnly(out);
}
export const audioOnly = (l: File[]) => l.filter(f => /^audio\//.test(f.type) || /\.(mp3|m4a|aac|flac|wav|ogg|opus|aiff?)$/i.test(f.name));
