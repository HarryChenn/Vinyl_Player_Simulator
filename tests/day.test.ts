import { describe, expect, it } from 'vitest';
import { clockText, daylight, hourGap, wrapHour } from '../src/scene/day';

describe('昼夜光线', () => {
  const all = Array.from({ length: 1440 }, (_, i) => i / 60);
  it('一整天里亮度连续，不会突然跳', () => {
    for (const h of all) { const a = daylight(h), b = daylight(h + 1 / 60); for (const k of ['keyI', 'skyI', 'fillI', 'spotI', 'winI', 'level'] as const) expect(Math.abs(a[k] - b[k]), `${k} ${clockText(h)}`).toBeLessThan(k === 'spotI' ? 0.4 : 0.15); }
  });
  it('太阳和灯交接时主光是暗的，看不出换了方向', () => {
    let swaps = 0; for (const h of all) { const a = daylight(h), b = daylight(h + 1 / 60); if (a.dir.angleTo(b.dir) > 0.1) { swaps++; expect(Math.max(a.keyI, b.keyI)).toBeLessThan(0.12); } } expect(swaps).toBe(2);
  });
  it('白天太阳从左边窗来，晚上换成灯', () => {
    for (const h of [7, 10.5, 14, 17.5]) { const l = daylight(h); expect(l.lamp).toBe(0); expect(l.dir.x).toBeLessThan(0); expect(l.dir.y).toBeGreaterThan(0.2); }
    for (const h of [0, 3, 21, 23.9]) { const l = daylight(h); expect(l.lamp).toBe(1); expect(l.pane).toBe(0); }
    expect(daylight(17.6).key.r / daylight(17.6).key.b).toBeGreaterThan(daylight(12).key.r / daylight(12).key.b * 2);
  });
  it('钟点跨零点', () => { expect(hourGap(23, 1)).toBeCloseTo(2); expect(hourGap(1, 23)).toBeCloseTo(-2); expect(wrapHour(-1)).toBe(23); expect(clockText(23.999)).toBe('00:00'); expect(clockText(7.5)).toBe('07:30'); });
});
