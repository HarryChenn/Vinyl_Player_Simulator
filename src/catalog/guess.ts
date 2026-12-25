import type { Pressing, Side, Track } from './types';
import { parseVinylLook } from './parseVinyl';
/** 按时长把曲目分到各面：一面不超过 26 分钟，面数取偶数 */
export function splitSides(ts: Track[]): Side[] {
  const total = ts.reduce((n, t) => n + t.duration, 0), n = Math.max(1, Math.ceil(total / 3120)) * 2, out: Side[] = Array.from({ length: n }, (_, i) => ({ name: String.fromCharCode(65 + i), tracks: [] })); let at = 0, last = 0;
  for (const t of ts) { if (at) last = Math.max(last, Math.min(n - 1, Math.floor((at + t.duration / 2) / (total / n)))); out[last].tracks.push(t); at += t.duration; } return out;
}
/** 没有黑胶资料的专辑：只有曲目，唱片按普通黑胶显示，短的当 7 寸单曲 */
export function standard(ts: Track[], year: string): Pressing {
  const small = ts.length < 4 && ts.reduce((n, t) => n + t.duration, 0) < 720;
  return { id: 'lp', year, country: '', label: '', catno: '', size: small ? 7 : 12, rpm: small ? 45 : 33, weight: small ? 40 : 140, look: parseVinylLook('Black'), packaging: 'single', inner: 'white', sides: splitSides(ts), assumed: ['胶色', '尺寸', '转速', '克重'] };
}
