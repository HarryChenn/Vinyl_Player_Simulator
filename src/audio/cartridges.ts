/** 唱头跟着机型走：针尖越细，高频越多、内圈失真越小 */
export interface Cartridge { hi: number; dist: number; noise: number; /** 左右声道分离度，dB */ sep: number }
export const CARTRIDGES = {
  conical: { hi: 13000, dist: 1, noise: 0.8, sep: 20 },
  elliptical: { hi: 17000, dist: 0.55, noise: 1, sep: 25 },
  coil: { hi: 20000, dist: 0.25, noise: 1.1, sep: 30 },
} satisfies Record<string, Cartridge>;
/** 内圈线速度低，失真随之上升 */
export const innerDistortion = (c: Cartridge, r: number) => c.dist * Math.min(1, Math.max(0, (1.2 - r) / 0.6)) ** 1.5;
/** 串音：两个声道互相漏一点，高频漏得更多；低音在刻片时就合成单声道。拆成“和、差”两路，只动差的那一路 */
export function crosstalk(c: BaseAudioContext) {
  const input = c.createGain(), output = c.createChannelMerger(2), split = c.createChannelSplitter(2), gain = (v: number) => { const g = c.createGain(); g.gain.value = v; return g; };
  input.channelCount = 2; input.channelCountMode = 'explicit'; input.connect(split);
  const mid = gain(0.5), side = gain(0.5), flip = gain(-1), back = gain(-1), width = gain(1), low = c.createBiquadFilter(), high = c.createBiquadFilter();
  split.connect(mid, 0); split.connect(mid, 1); split.connect(side, 0); split.connect(flip, 1).connect(side);
  low.type = 'highpass'; low.frequency.value = 110; low.Q.value = 0; high.type = 'highshelf'; high.frequency.value = 7000; high.gain.value = -2.5;
  side.connect(low).connect(high).connect(width); mid.connect(output, 0, 0); mid.connect(output, 0, 1); width.connect(output, 0, 0); width.connect(back).connect(output, 0, 1);
  return { input, output, set: (sep: number) => { const k = 10 ** (-sep / 20); width.gain.value = (1 - k) / (1 + k); } };
}
