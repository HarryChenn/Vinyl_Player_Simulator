/** 程序生成示例乐曲：同一个种子永远得到同一首 */
export function rng(seed: string | number) {
  let h = 2166136261;
  for (const c of String(seed)) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return () => { h += 0x6d2b79f5; let t = Math.imul(h ^ (h >>> 15), 1 | h); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const hz = (m: number) => 440 * 2 ** ((m - 69) / 12);

interface Style { bpm: [number, number]; swing: number; progs: number[][][]; scale: number[]; bars: number }
const maj7 = [0, 4, 7, 11], min7 = [0, 3, 7, 10], dom = [0, 4, 7, 10], maj = [0, 4, 7], min = [0, 3, 7], pow = [0, 7, 12];
const ch = (root: number, q: number[]) => [root, ...q];
const STYLES: Record<string, Style> = {
  jazz: { bpm: [104, 138], swing: 0.16, scale: [0, 2, 3, 5, 7, 9, 10], bars: 32, progs: [[ch(2, min7), ch(7, dom), ch(0, maj7), ch(9, dom)], [ch(0, min7), ch(5, min7), ch(10, dom), ch(7, dom)]] },
  synth: { bpm: [108, 126], swing: 0, scale: [0, 2, 4, 7, 9], bars: 36, progs: [[ch(9, min), ch(5, maj7), ch(0, maj), ch(7, maj)], [ch(5, maj7), ch(4, min7), ch(9, min7), ch(0, maj)]] },
  ambient: { bpm: [56, 64], swing: 0, scale: [0, 2, 4, 7, 11], bars: 20, progs: [[ch(0, maj7), ch(9, min7), ch(5, maj7), ch(4, min7)]] },
  rock: { bpm: [92, 112], swing: 0.05, scale: [0, 3, 5, 6, 7, 10], bars: 32, progs: [[ch(4, pow), ch(4, pow), ch(7, pow), ch(9, pow)], [ch(9, pow), ch(7, pow), ch(4, pow), ch(4, pow)]] },
  bossa: { bpm: [120, 134], swing: 0, scale: [0, 2, 4, 5, 7, 9, 11], bars: 36, progs: [[ch(0, maj7), ch(2, dom), ch(2, min7), ch(7, dom)], [ch(5, maj7), ch(10, dom), ch(0, maj7), ch(9, dom)]] },
  beats: { bpm: [76, 88], swing: 0.12, scale: [0, 2, 3, 5, 7, 10], bars: 24, progs: [[ch(2, min7), ch(9, min7), ch(5, maj7), ch(0, dom)], [ch(9, min7), ch(5, maj7), ch(2, min7), ch(4, min7)]] },
  rag: { bpm: [92, 104], swing: 0, scale: [0, 2, 4, 5, 7, 9, 10], bars: 32, progs: [[ch(0, maj), ch(9, dom), ch(2, dom), ch(7, dom)], [ch(0, maj), ch(5, maj), ch(0, maj), ch(7, dom)]] },
};

type Osc = 'sine' | 'triangle' | 'square' | 'sawtooth';
type Filt = 'lowpass' | 'highpass' | 'bandpass';

/** 纯计算，不依赖 Web Audio：可以放进 Worker，也可以在 Node 里测 */
export function synthesize(spec: string, sr = 32000): { L: Float32Array; Rr: Float32Array; duration: number; sr: number } {
  const [name, seed] = spec.split(':');
  const S = STYLES[name] ?? STYLES.jazz, R = rng(spec + seed);
  const bpm = S.bpm[0] + R() * (S.bpm[1] - S.bpm[0]), beat = 60 / bpm, bar = beat * 4;
  const duration = S.bars * bar + 2.5, N = Math.ceil(duration * sr), L = new Float32Array(N), Rr = new Float32Array(N);
  const nz = new Float32Array(sr); for (let i = 0; i < sr; i++) nz[i] = R() * 2 - 1;

  /** 状态变量滤波器 */
  const svf = (type: Filt) => { let lo = 0, bp = 0; return (x: number, f: number) => { lo += f * bp; const hi = x - lo - 1.1 * bp; bp += f * hi; return type === 'lowpass' ? lo : type === 'highpass' ? hi : bp; }; };
  const coef = (hzv: number) => 2 * Math.sin(Math.PI * Math.min(hzv, sr / 6.5) / sr);
  const tone = (t: number, m: number, len: number, vol: number, type: Osc, cut: number, atk = 0.005, pan = 0, det = 0) => {
    const i0 = Math.max(0, Math.floor(t * sr)), n = Math.min(N - i0, Math.floor(len * sr)), dp = hz(m) * 2 ** (det / 1200) / sr, f = svf('lowpass'), na = Math.max(1, atk * sr), dec = Math.exp(Math.log(0.004) / Math.max(1, n - na)), gl = Math.cos((pan + 1) * Math.PI / 4) * 1.2, gr = Math.sin((pan + 1) * Math.PI / 4) * 1.2, k = Math.log(0.35);
    let ph = R(), e = 1, c = coef(cut);
    for (let i = 0; i < n; i++) {
      ph += dp; if (ph >= 1) ph -= 1; if (!(i & 63)) c = coef(Math.max(120, cut * Math.exp(k * i / n)));
      let x: number; if (type === 'sine') x = Math.sin(ph * 6.283185); else if (type === 'triangle') x = 4 * Math.abs(ph - 0.5) - 1;
      else { const bl = (p: number) => p < dp ? (p / dp) * 2 - (p / dp) ** 2 - 1 : p > 1 - dp ? ((p - 1) / dp) ** 2 + 2 * ((p - 1) / dp) + 1 : 0; if (type === 'sawtooth') x = 2 * ph - 1 - bl(ph); else x = (ph < 0.5 ? 1 : -1) + bl(ph) - bl((ph + 0.5) % 1); }
      let env: number; if (i < na) env = i / na; else { e *= dec; env = e; }
      const v = f(x, c) * env * vol; L[i0 + i] += v * gl; Rr[i0 + i] += v * gr;
    }
  };
  const hit = (t: number, len: number, vol: number, type: Filt, freq: number, pan = 0) => {
    const i0 = Math.max(0, Math.floor(t * sr)), n = Math.min(N - i0, Math.floor(len * sr)), f = svf(type), c = coef(freq), dec = Math.exp(Math.log(0.004) / n), o = Math.floor(R() * sr), gl = Math.cos((pan + 1) * Math.PI / 4) * 1.2, gr = Math.sin((pan + 1) * Math.PI / 4) * 1.2; let e = vol;
    for (let i = 0; i < n; i++) { e *= dec; const v = f(nz[(o + i) % sr], c) * e; L[i0 + i] += v * gl; Rr[i0 + i] += v * gr; }
  };
  const kick = (t: number, v: number) => { const i0 = Math.max(0, Math.floor(t * sr)), n = Math.min(N - i0, Math.floor(0.3 * sr)); let ph = 0; for (let i = 0; i < n; i++) { const q = i / sr; ph += (44 + 86 * Math.exp(-q * 22)) / sr; const x = Math.sin(ph * 6.283185) * v * Math.exp(-q * 16); L[i0 + i] += x; Rr[i0 + i] += x; } };

  const key = Math.floor(R() * 7) - 3, prog = S.progs[Math.floor(R() * S.progs.length)];
  // 先写一个两小节动机，再变奏，听上去才像曲子而不是随机音
  const motif = Array.from({ length: 16 }, () => ({ on: R() < (name === 'ambient' ? 0.22 : 0.48), deg: Math.floor(R() * 6) }));
  let deg = 3;
  for (let b = 0; b < S.bars; b++) {
    const t0 = 0.15 + b * bar, chord = prog[b % 4], root = chord[0] + key, notes = chord.slice(1).map(n => 60 + ((root + n + 24) % 12) - (n > 9 ? 0 : 0));
    const intro = b < 4, last = b === S.bars - 1, solo = b >= S.bars / 2 && b < S.bars * 0.75;
    const at = (s: number) => t0 + s * beat / 4 + (s % 4 === 2 ? S.swing * beat : 0);
    const bass = 36 + ((root + 24) % 12);
    if (name === 'jazz') {
      const walk = [0, chord[2], chord[3], chord[2] + (R() < 0.5 ? 2 : -1)];
      for (let q = 0; q < 4; q++) tone(at(q * 4), bass + walk[q], beat * 0.95, 0.34, 'triangle', 700);
      for (const s of [0, 4, 6, 8, 12, 14]) hit(at(s), 0.22, s % 8 === 4 ? 0.07 : 0.045, 'highpass', 7000, 0.35);
      for (const s of [4, 12]) hit(at(s), 0.16, 0.06, 'bandpass', 2200, -0.2);
      const comps = R() < 0.5 ? [0, 6] : [2, 11]; for (const s of comps) notes.forEach((n, i) => tone(at(s), n, beat * 1.3, 0.07, 'sine', 2600, 0.008, -0.3 + i * 0.12));
    } else if (name === 'synth') {
      for (let s = 0; s < 16; s += 2) tone(at(s), bass + (s % 4 === 2 ? 12 : 0), beat * 0.42, 0.2, 'sawtooth', 900);
      if (!intro) { for (const s of [0, 4, 8, 12]) kick(at(s), 0.62); for (const s of [4, 12]) hit(at(s), 0.2, 0.26, 'bandpass', 1800); for (let s = 2; s < 16; s += 4) hit(at(s), 0.06, 0.1, 'highpass', 8000, 0.2); }
      notes.forEach((n, i) => { tone(t0, n, bar, 0.045, 'sawtooth', 1900, 0.08, -0.5 + i * 0.3, 6); tone(t0, n, bar, 0.045, 'sawtooth', 1900, 0.08, 0.5 - i * 0.3, -7); });
      for (let s = 0; s < 16; s++) tone(at(s), notes[s % notes.length] + 12, 0.16, 0.035, 'square', 3000, 0.003, s % 2 ? 0.5 : -0.5);
    } else if (name === 'ambient') {
      notes.forEach((n, i) => { tone(t0, n - (i ? 0 : 12), bar * 1.6, 0.09, 'triangle', 1100, bar * 0.4, -0.6 + i * 0.4, 5); tone(t0 + beat, n, bar * 1.4, 0.05, 'sine', 1500, bar * 0.5, 0.6 - i * 0.4, -6); });
      tone(t0, bass, bar * 1.2, 0.2, 'sine', 300, 0.8); hit(t0, bar, 0.018, 'lowpass', 600 + R() * 500, R() - 0.5);
    } else if (name === 'rock') {
      for (const s of [0, 3, 6, 8, 11, 14]) for (const n of chord.slice(1)) { tone(at(s), 40 + ((root + 20) % 12) + n, beat * 0.55, 0.09, 'sawtooth', 2100, 0.004, -0.45); tone(at(s), 40 + ((root + 20) % 12) + n, beat * 0.55, 0.09, 'square', 1700, 0.004, 0.45, 8); }
      for (const s of [0, 6, 8, 14]) tone(at(s), bass, beat * 0.7, 0.3, 'triangle', 900);
      if (!intro) { for (const s of [0, 7, 8]) kick(at(s), 0.75); for (const s of [4, 12]) hit(at(s), 0.22, 0.42, 'bandpass', 1500); for (let s = 0; s < 16; s += 2) hit(at(s), 0.08, 0.11, 'highpass', 6500, 0.3); if (b % 8 === 0) hit(t0, 1.4, 0.22, 'highpass', 5000, -0.3); }
    } else if (name === 'bossa') {
      for (const [s, n] of [[0, 0], [6, 7], [8, 7], [14, 0]]) tone(at(s), bass + n, beat * 0.9, 0.3, 'sine', 700);
      for (const s of [0, 3, 6, 10, 13]) notes.forEach((n, i) => tone(at(s) + i * 0.007, n, beat * 0.8, 0.075, 'triangle', 2600, 0.004, -0.35));
      for (const s of b % 2 ? [2, 5, 8, 12] : [0, 3, 6, 10, 13]) hit(at(s), 0.045, 0.16, 'bandpass', 2600, 0.4); for (let s = 0; s < 16; s++) hit(at(s), 0.04, s % 4 ? 0.02 : 0.04, 'highpass', 8000, 0.15);
    } else if (name === 'beats') {
      if (!intro) { for (const s of R() < 0.5 ? [0, 7, 10] : [0, 3, 10]) kick(at(s), 0.8); for (const s of [4, 12]) hit(at(s), 0.18, 0.36, 'bandpass', 1300); for (let s = 0; s < 16; s += 2) hit(at(s), 0.05, 0.07 + R() * 0.03, 'highpass', 7500, 0.2); }
      notes.forEach((n, i) => { tone(at(0) + i * 0.012, n, beat * 2.4, 0.1, 'sine', 1500, 0.01, -0.3 + i * 0.2); tone(at(0), n + 12, beat * 1.2, 0.02, 'triangle', 2500, 0.01); });
      for (const s of [0, 7, 10]) tone(at(s), bass, beat * 0.8, 0.36, 'sine', 400);
    } else {
      for (const s of [0, 8]) { tone(at(s), bass, beat * 0.6, 0.3, 'triangle', 1800); tone(at(s), bass + 12, beat * 0.6, 0.15, 'triangle', 1800); }
      for (const s of [4, 12]) notes.forEach(n => tone(at(s), n, beat * 0.4, 0.1, 'triangle', 2400));
    }
    // 旋律
    if (!intro && !last) for (let s = 0; s < 16; s++) {
      const m = motif[(s + (b % 4 === 3 ? 5 : 0)) % 16];
      if (solo ? R() < (name === 'ambient' ? 0.2 : 0.42) : m.on && s % (name === 'rag' ? 1 : 2) === 0) {
        deg = solo ? Math.max(0, Math.min(11, deg + Math.floor(R() * 5) - 2)) : m.deg + (b % 2);
        const n = 72 + key + S.scale[deg % S.scale.length] + 12 * Math.floor(deg / S.scale.length) - (name === 'beats' || name === 'rock' ? 12 : 0);
        const w: Record<string, [Osc, number, number, number]> = { jazz: ['sawtooth', 1700, 1.1, 0.13], synth: ['square', 2600, 0.8, 0.07], ambient: ['sine', 2400, 4, 0.08], rock: ['sawtooth', 2600, 1, 0.12], bossa: ['sine', 3000, 1.3, 0.15], beats: ['triangle', 2200, 0.9, 0.13], rag: ['triangle', 4200, 0.5, 0.2] };
        const [ty, cut, len, vol] = w[name]; tone(at(s), n, beat * len, vol, ty, cut, name === 'jazz' ? 0.03 : 0.006, 0.12);
      }
    }
  }
  // Schroeder 混响
  const wet = name === 'ambient' ? 0.34 : name === 'rag' ? 0.03 : 0.1;
  for (const [ch, off] of [[L, 0], [Rr, 23]] as const) {
    const combs = [1116, 1188, 1277, 1356].map(n => ({ b: new Float32Array(Math.round((n + off) * sr / 44100)), i: 0, lp: 0 })), aps = [556, 225].map(n => ({ b: new Float32Array(Math.round((n + off) * sr / 44100)), i: 0 })), fb = name === 'ambient' ? 0.88 : 0.78;
    for (let i = 0; i < N; i++) { let y = 0; for (const q of combs) { const o = q.b[q.i]; q.lp = o * 0.7 + q.lp * 0.3; q.b[q.i] = ch[i] + q.lp * fb; if (++q.i >= q.b.length) q.i = 0; y += o; } for (const q of aps) { const o = q.b[q.i]; q.b[q.i] = y + o * 0.5; y = o - y * 0.5; if (++q.i >= q.b.length) q.i = 0; } ch[i] += y * wet * 0.4; }
  }
  // 归一化后轻微压缩
  let peak = 1e-6; for (let i = 0; i < N; i++) peak = Math.max(peak, Math.abs(L[i]), Math.abs(Rr[i])); const g = 1.5 / peak; for (let i = 0; i < N; i++) { L[i] = Math.tanh(L[i] * g) * 0.88; Rr[i] = Math.tanh(Rr[i] * g) * 0.88; }
  return { L, Rr, duration, sr };
}

export function toWav({ L, Rr, sr }: { L: Float32Array; Rr: Float32Array; sr: number }): ArrayBuffer {
  const n = L.length, buf = new ArrayBuffer(44 + n * 4), v = new DataView(buf);
  const s = (o: number, t: string) => { for (let i = 0; i < t.length; i++) v.setUint8(o + i, t.charCodeAt(i)); };
  s(0, 'RIFF'); v.setUint32(4, 36 + n * 4, true); s(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 2, true);
  v.setUint32(24, sr, true); v.setUint32(28, sr * 4, true); v.setUint16(32, 4, true); v.setUint16(34, 16, true); s(36, 'data'); v.setUint32(40, n * 4, true);
  for (let i = 0; i < n; i++) { v.setInt16(44 + i * 4, Math.max(-1, Math.min(1, L[i])) * 32767, true); v.setInt16(46 + i * 4, Math.max(-1, Math.min(1, Rr[i])) * 32767, true); }
  return buf;
}
