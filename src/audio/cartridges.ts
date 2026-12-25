/** 唱头：针尖越细，高频越多、内圈失真越小；针压偏离合适值会走样 */
export interface Cartridge { id: string; name: string; note: string; hi: number; dist: number; noise: number; force: number }
export const CARTRIDGES: Cartridge[] = [
  { id: 'conical', name: '圆针', note: '耐用，高频柔，内圈容易糊', hi: 13000, dist: 1, noise: 0.8, force: 2.5 },
  { id: 'elliptical', name: '椭圆针', note: '均衡，最常见', hi: 17000, dist: 0.55, noise: 1, force: 2 },
  { id: 'coil', name: '动圈', note: '细节最多，也更容易听见灰尘', hi: 20000, dist: 0.25, noise: 1.25, force: 1.8 },
];
/** 针压太轻时循迹不稳（0–1），太重时声音发闷（0–1） */
export function forceEffect(c: Cartridge, g: number) { const d = g - c.force; return { loose: Math.min(1, Math.max(0, (-d - 0.25) / 1)), heavy: Math.min(1, Math.max(0, (d - 0.4) / 1.5)) }; }
/** 内圈线速度低，失真随之上升 */
export const innerDistortion = (c: Cartridge, r: number) => c.dist * Math.min(1, Math.max(0, (1.2 - r) / 0.6)) ** 1.5;
