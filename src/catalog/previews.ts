import type { Pressing } from './types';
import { matchFiles } from './localAudio';
/** Apple 提供的 30 秒官方试听，附商店链接。每次现取，不保存。 */
interface Song { trackName: string; artistName: string; collectionName: string; collectionViewUrl: string; previewUrl?: string }
export function pickPreviews(songs: Song[], album: string, titles: string[]): { urls: (string | undefined)[]; link?: string } {
  const n = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ''), k = n(album), ok = songs.filter(s => s.previewUrl), best = ok.filter(s => n(s.collectionName).startsWith(k)), pool = best.length ? best : ok;
  // 只收曲名真正对得上的，不像本地文件那样按顺序补位
  const names = pool.map(s => s.trackName), m = matchFiles(names, titles).map((i, t) => i >= 0 && n(names[i]).includes(n(titles[t])) ? i : -1);
  return { urls: m.map(i => pool[i]?.previewUrl), link: pool[m.find(i => i >= 0) ?? -1]?.collectionViewUrl };
}
export async function loadPreviews(artist: string, album: string, p: Pressing) {
  const r = await fetch(`https://itunes.apple.com/search?term=${encodeURIComponent(`${artist} ${album}`)}&entity=song&limit=100`); if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return pickPreviews((await r.json() as { results: Song[] }).results, album, p.sides.flatMap(s => s.tracks.map(t => t.title)));
}
