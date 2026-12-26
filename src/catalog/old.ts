import { again, own } from '../again';
import { fold } from './all';
import { fromFormat } from './discogs';
import { parseVinylLook } from './parseVinyl';
import type { Album, Pressing, Side, Track } from './types';
/** 整首能听的老唱片：1925 年中以前出版的 78 转，录音在美国已进入公有领域。名单由 tools/fetch-old.mjs 生成，只有名字和编号；录音和标芯照片打开时向 Internet Archive 现取。 */
type Row = [num: number, slugA: string, slugB: string, a: string, b: string, whoA: string, whoB: string, label: string, catno: string, year: number, size: 7 | 10 | 12, kind: number];
/** 和 tools/fetch-old.mjs 里 KIND 的顺序一致 */
export const OLD_KINDS = ['蓝调', '爵士', '歌剧', '古典', '舞曲', '夏威夷音乐', '铜管与军乐', '民谣与世界音乐', '宗教音乐', '喜剧'], SITE = 'https://archive.org';
const itemOf = (r: Row, k: 0 | 1) => `78_${r[1 + k]}_gbia${String(r[0]).padStart(7, '0')}${'ab'[k]}`;
const rows = new Map<string, Row>();
/** Edison 的钻石唱片：木粉压的芯，外面一层酚醛树脂，不是虫胶；约四分之一英寸厚，规定 80 转，10 寸的约 10 盎司 */
const DIAMOND: Partial<Pressing> = { spin: 80, thick: 6.35, weight: 280, notes: '80 RPM', look: { ...parseVinylLook('Black'), text: 'Diamond Disc' } };
export function toOld(r: Row): Album {
  const [num, , , a, b, whoA, whoB, label, catno, year, size, kind] = r, id = String(num); rows.set(id, r);
  const p: Pressing = { ...fromFormat({ id: '78', year: String(year), country: '', label, catno: catno.replace(/[ -]*\(?[ABLRab]\)?$/, '') }, `${size}", 78 RPM, Shellac`), assumed: ['克重'], ...(label === 'Edison' ? DIAMOND : {}) };
  return { id, source: 'archive', title: a === b ? a : `${a} / ${b}`, artist: whoB && whoB !== whoA ? `${whoA} / ${whoB}` : whoA, year: String(year), genre: OLD_KINDS[kind] ?? '', plain: true, coverUrl: `${SITE}/services/img/${itemOf(r, 0)}`, link: `${SITE}/details/${itemOf(r, 0)}`, pressings: [p] };
}
let all: Promise<Album[]> | undefined;
export function oldRecords(): Promise<Album[]> {
  if (!all) { all = own('catalog/old.json').then(async r => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return (await r.json() as Row[]).map(toOld); }); all.catch(() => { all = undefined; }); } return all;
}
const keys = new WeakMap<Album, string>();
export const matchOld = (a: Album, words: string[]) => { let k = keys.get(a); if (k === undefined) keys.set(a, k = ` ${fold(`${a.artist} ${a.title}`)} `); return words.every(w => k!.includes(` ${w}`)); };
interface File { name: string; format?: string; length?: string; size?: string }
const seconds = (s = '') => s.split(':').reduce((n, x) => n * 60 + Number(x), 0);
/** 一个条目里有好几种唱针录的版本，音响师挑中的那份用歌名当文件名，其余以条目编号开头 */
export function readItem(files: File[]): { audio?: string; size: number; time: number; photo?: string } {
  const mp3 = files.filter(f => /\.mp3$/i.test(f.name)), best = mp3.find(f => !/^_?78_/.test(f.name)) ?? mp3[0], photo = files.find(f => f.format === 'Item Image') ?? files.find(f => f.format === 'JPEG' && !/spectrogram/i.test(f.name)); return { audio: best?.name, size: Number(best?.size ?? 0), time: seconds(best?.length), photo: photo?.name };
}
/** 两面的录音、时长和标芯照片 */
export async function fillOld(a: Album, p: Pressing): Promise<Pressing> {
  const r = rows.get(a.id); if (!r) throw new Error('没有这张专辑');
  const sides = await Promise.all(([0, 1] as const).map(async (k): Promise<Side> => {
    const item = itemOf(r, k), at = (n: string) => `${SITE}/download/${item}/${encodeURIComponent(n)}`, files = await again(async () => { const x = await fetch(`${SITE}/metadata/${item}/files`); if (!x.ok) throw new Error(`HTTP ${x.status}`); return ((await x.json()) as { result?: File[] }).result ?? []; }, 800, 3), { audio, size, time, photo } = readItem(files);
    return { name: 'AB'[k], label: photo && at(photo), tracks: [{ id: 'ab'[k], title: r[3 + k] as string, duration: time || 190, ...(time ? {} : { assumed: true }), ...(audio ? { full: { url: at(audio), size } } : {}) }] };
  }));
  return { ...p, sides };
}
/** 取下来的录音最多留十面，再多就放掉最早的 */
const kept: { t: Track; url: string }[] = [];
/** 整个录音先取下来再放：搓盘、跳着听都不用等网络。on 报告取了几成；二十秒没有动静就算断了，自动再试两次 */
export function fetchFull(t: Track, on: (part: number) => void, stop: AbortSignal): Promise<string> {
  const full = t.full!; return again(async () => {
    const c = new AbortController(), quit = () => c.abort(); if (stop.aborted) throw new DOMException('停了', 'AbortError'); stop.addEventListener('abort', quit); let timer = setTimeout(quit, 20000);
    try {
      const r = await fetch(full.url, { signal: c.signal }); if (!r.ok || !r.body) throw new Error(`HTTP ${r.status}`); const all = Number(r.headers.get('content-length')) || full.size, bits: BlobPart[] = [], rd = r.body.getReader(); let n = 0;
      for (;;) { const { done, value } = await rd.read(); if (done) break; clearTimeout(timer); timer = setTimeout(quit, 20000); bits.push(value); n += value.length; on(all ? Math.min(0.99, n / all) : 0); }
      const url = URL.createObjectURL(new Blob(bits, { type: r.headers.get('content-type') || 'audio/mpeg' })); kept.push({ t, url }); while (kept.length > 10) { const x = kept.shift()!; if (x.t.audioUrl === x.url) x.t.audioUrl = undefined; URL.revokeObjectURL(x.url); } return url;
    } catch (e) { if (!stop.aborted && (e as Error).name === 'AbortError') throw new Error('对方没有回应'); throw e; } finally { clearTimeout(timer); stop.removeEventListener('abort', quit); }
  }, 1500, 3);
}
