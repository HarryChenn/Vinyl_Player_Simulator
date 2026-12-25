import { outline } from '../catalog/shape';
import type { DiscSize, Shape, Side } from '../catalog/types';

/** 单位 dm（1 = 10 cm），对应 RIAA/IEC 尺寸 */
export interface DiscDims { radius: number; outer: number; inner: number; locked: number; label: number; hole: number }
export const DIMS: Record<DiscSize, DiscDims> = {
  12: { radius: 1.508, outer: 1.463, inner: 0.603, locked: 0.553, label: 0.5, hole: 0.0362 },
  10: { radius: 1.25, outer: 1.206, inner: 0.603, locked: 0.553, label: 0.5, hole: 0.0362 },
  7: { radius: 0.873, outer: 0.842, inner: 0.54, locked: 0.495, label: 0.44, hole: 0.0362 },
};

/** 异形的胶边不算，刻槽的圆至少要这么大才放得下标芯和声槽，所以“7 寸心形”本身有 10 寸宽 */
const NEED: Record<DiscSize, number> = { 7: 0.8, 10: 0.9, 12: 0.95 };
/** far：主轴到最远处的边。圆形唱片就是半径；异形的 radius 是能刻槽的圆 */
export interface FullDims extends DiscDims { far: number }
export function dimsOf(p: { size: DiscSize; shape?: Shape }): FullDims {
  const D = DIMS[p.size]; if (!p.shape) return { ...D, far: D.radius };
  const { inner } = outline(p.shape), far = Math.min(DIMS[12].radius, Math.max(D.radius, NEED[p.size] / inner)), radius = far * inner - 0.016; return { ...D, radius, outer: radius - 0.04, far };
}

/** 沟槽一面能装满的参考时长（秒） */
const FULL: Record<DiscSize, number> = { 12: 22 * 60, 10: 14 * 60, 7: 4.5 * 60 };
const GAP = 0.012;

export interface Band { track: number; r0: number; r1: number; play: number }
export interface GrooveMap { dims: DiscDims; bands: Band[]; end: number }
export type NeedleZone = 'off' | 'leadIn' | 'track' | 'gap' | 'runOut' | 'locked' | 'label';
export interface NeedleSpot { zone: NeedleZone; track: number; time: number }

export function buildGroove(side: Side, size: DiscSize, shape?: Shape): GrooveMap {
  const dims = dimsOf({ size, shape }), D = DIMS[size], full = FULL[size] * (dims.outer - dims.inner) / (D.outer - D.inner);
  const total = side.tracks.reduce((s, t) => s + t.duration, 0);
  // 短的一面不会切到最里圈，这是实物上能看见的差别
  const fill = Math.min(1, Math.max(0.42, total / full));
  const usable = (dims.outer - dims.inner) * fill - GAP * Math.max(0, side.tracks.length - 1);
  const bands: Band[] = [];
  let r = dims.outer;
  side.tracks.forEach((t, i) => {
    const w = total > 0 ? (usable * t.duration) / total : usable / side.tracks.length;
    bands.push({ track: i, r0: r, r1: r - w, play: t.audioDuration ?? t.duration });
    r -= w + GAP;
  });
  return { dims, bands, end: bands.length ? bands[bands.length - 1].r1 : dims.outer };
}

export function spotAt(g: GrooveMap, r: number): NeedleSpot {
  const none = { track: -1, time: 0 };
  if (r > g.dims.radius) return { zone: 'off', ...none };
  if (r > g.dims.outer) return { zone: 'leadIn', ...none };
  for (const b of g.bands) {
    if (r <= b.r0 && r > b.r1) return { zone: 'track', track: b.track, time: ((b.r0 - r) / (b.r0 - b.r1)) * b.play };
  }
  if (r > g.end) return { zone: 'gap', ...none };
  if (r > g.dims.locked) return { zone: 'runOut', ...none };
  return r > g.dims.label ? { zone: 'locked', ...none } : { zone: 'label', ...none };
}

export function radiusFor(g: GrooveMap, track: number, time: number): number {
  const b = g.bands[track];
  return b.r0 - Math.min(1, Math.max(0, time / b.play)) * (b.r0 - b.r1);
}

/**
 * 唱针随唱片转动向内走。dt 已乘以相对转速（1 = 正常速度），返回新半径。
 * 非音乐区的螺距更大，所以走得快。
 */
export function advance(g: GrooveMap, r: number, dt: number): number {
  // 手往回拨：在同一段里退回去
  if (dt < 0) { const s = spotAt(g, r), b = s.zone === 'track' ? g.bands[s.track] : null; return b ? Math.min(b.r0, r - dt * (b.r0 - b.r1) / b.play) : r; }
  let left = dt, cur = r;
  for (let guard = 0; left > 1e-9 && guard < 64; guard++) {
    const s = spotAt(g, cur);
    let speed: number, stop: number;
    if (s.zone === 'track') { const b = g.bands[s.track]; speed = (b.r0 - b.r1) / b.play; stop = b.r1; }
    else if (s.zone === 'leadIn') { speed = 0.022; stop = g.dims.outer; }
    else if (s.zone === 'gap') { speed = GAP / 2; stop = g.bands.find(b => b.r0 < cur)!.r0; }
    else if (s.zone === 'runOut') { speed = Math.max(0.05, (g.end - g.dims.locked) / 9); stop = g.dims.locked; }
    else return cur;
    const need = (cur - stop) / speed;
    if (need > left) return cur - speed * left;
    left -= need;
    cur = stop;
    // 落在边界上时推进一点点，避免浮点误差卡住
    if (spotAt(g, cur).zone === s.zone && spotAt(g, cur).track === s.track) cur -= 1e-7;
  }
  return cur;
}

export const fmt = (s: number) => `${Math.floor(Math.max(0, s) / 60)}:${String(Math.floor(Math.max(0, s) % 60)).padStart(2, '0')}`;
