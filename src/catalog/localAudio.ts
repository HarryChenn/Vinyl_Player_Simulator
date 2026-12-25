import type { Pressing } from './types';
/** 用户自己的音频文件，只存在这台设备的 IndexedDB 里 */
const open = () => new Promise<IDBDatabase>((ok, no) => { const r = indexedDB.open('vinyl', 1); r.onupgradeneeded = () => r.result.createObjectStore('audio'); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
const tx = async <T,>(mode: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest<T>) => { const db = await open(); return new Promise<T>((ok, no) => { const r = f(db.transaction('audio', mode).objectStore('audio')); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); }); };
const key = (album: string, s: number, t: number) => `${album}/${s}/${t}`;
export const saveAudio = (album: string, s: number, t: number, f: File) => tx('readwrite', st => st.put(f, key(album, s, t)));
export async function restoreAudio(album: string, p: Pressing) {
  // 并行查：逐首等的话，每首都要让出一帧
  await Promise.all(p.sides.flatMap((sd, s) => sd.tracks.map(async (tr, t) => { if (tr.audioUrl) return; const f = await tx<File | undefined>('readonly', st => st.get(key(album, s, t))).catch(() => undefined); if (f) tr.audioUrl = URL.createObjectURL(f); })));
}
const norm = (s: string) => s.toLowerCase().replace(/\.[a-z0-9]+$/, '').replace(/[^\p{L}\p{N}]+/gu, '');
/** 先按曲名匹配，剩下的按文件名顺序填进空位 */
export function matchFiles(names: string[], titles: string[]): (number | -1)[] {
  const used = new Set<number>(), out = titles.map(t => { const n = norm(t); if (!n) return -1; const i = names.findIndex((x, k) => !used.has(k) && norm(x).includes(n)); if (i >= 0) used.add(i); return i; });
  const rest = names.map((_, i) => i).filter(i => !used.has(i)).sort((a, b) => names[a].localeCompare(names[b], undefined, { numeric: true })); return out.map(i => i >= 0 ? i : rest.shift() ?? -1);
}
