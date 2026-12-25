/** 唱头跟着机型走：针尖越细，高频越多、内圈失真越小 */
export interface Cartridge { hi: number; dist: number; noise: number }
export const CARTRIDGES = {
  conical: { hi: 13000, dist: 1, noise: 0.8 },
  elliptical: { hi: 17000, dist: 0.55, noise: 1 },
  coil: { hi: 20000, dist: 0.25, noise: 1.1 },
} satisfies Record<string, Cartridge>;
/** 内圈线速度低，失真随之上升 */
export const innerDistortion = (c: Cartridge, r: number) => c.dist * Math.min(1, Math.max(0, (1.2 - r) / 0.6)) ** 1.5;
