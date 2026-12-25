import type { Grade, Side } from '../catalog/types';
import type { Deck } from './deck';
import { rng } from './synth';
import { CARTRIDGES, forceEffect, innerDistortion } from './cartridges';

const WEAR: Record<Grade, number> = { M: 0.25, NM: 0.5, 'VG+': 1, VG: 2, G: 4 };
const synthCache = new Map<string, Promise<{ url: string; duration: number }>>();
const waiting = new Map<string, (r: { buf: ArrayBuffer; duration: number }) => void>();
let worker: Worker | undefined;
export function synthUrl(spec: string) {
  let p = synthCache.get(spec);
  if (!p) {
    if (!worker) { worker = new Worker(new URL('./synth.worker.ts', import.meta.url), { type: 'module' }); worker.onmessage = e => { waiting.get(e.data.spec)?.(e.data); waiting.delete(e.data.spec); }; }
    synthCache.set(spec, p = new Promise<{ buf: ArrayBuffer; duration: number }>(ok => { waiting.set(spec, ok); worker!.postMessage(spec); }).then(r => ({ url: URL.createObjectURL(new Blob([r.buf], { type: 'audio/wav' })), duration: r.duration })));
  }
  return p;
}

interface Voice { el: HTMLAudioElement; gain: GainNode; node: MediaElementAudioSourceNode }

/** 唱针听到的一切。每帧由 Deck 状态驱动。 */
export class DeckAudio {
  private ctx?: AudioContext;
  private voices = new Map<number, Voice>();
  private bus!: GainNode; private tone!: BiquadFilterNode; private wow!: OscillatorNode; private wowDepth!: GainNode; private master!: GainNode;
  private hiss!: AudioBufferSourceNode; private hissGain!: GainNode; private crackle!: AudioBufferSourceNode; private crackleGain!: GainNode;
  private lastAngle = 0;
  private rumbleGain!: GainNode; private hp!: BiquadFilterNode; private lp!: BiquadFilterNode;
  grade: Grade = 'NM'; dust = 0;
  /** 机型的声音特征 */
  cart = CARTRIDGES[1]; force = 2; room = 0.1;
  private drive!: GainNode; private makeup!: GainNode; private wet!: GainNode;
  voice = { wow: 1, rumble: 0.25, hi: 16000, lo: 20 };
  volume = 0.8;
  analyser?: AnalyserNode;

  /** 必须在用户手势里调用一次 */
  unlock() {
    if (this.ctx) { void this.ctx.resume(); return; }
    const c = this.ctx = new AudioContext();
    this.master = c.createGain(); this.master.gain.value = this.volume; this.analyser = c.createAnalyser(); this.hp = c.createBiquadFilter(); this.hp.type = 'highpass'; this.lp = c.createBiquadFilter(); this.lp.type = 'lowpass'; this.master.connect(this.hp).connect(this.lp).connect(this.analyser);
    // 小房间：早期反射加短尾
    const ir = c.createBuffer(2, Math.floor(c.sampleRate * 0.55), c.sampleRate), rr = rng('room'); for (let k = 0; k < 2; k++) { const d = ir.getChannelData(k); for (let i = 0; i < d.length; i++) d[i] = (rr() * 2 - 1) * Math.exp(-i / c.sampleRate * 11) * (i < 300 ? 0 : 1); for (const ms of [7, 13, 19, 27]) d[Math.floor((ms + k * 1.7) * c.sampleRate / 1000)] += 0.9; }
    const conv = c.createConvolver(); conv.buffer = ir; this.wet = c.createGain(); this.wet.gain.value = this.room; this.lp.connect(conv).connect(this.wet).connect(this.analyser); this.analyser.connect(c.destination);
    this.bus = c.createGain(); this.tone = c.createBiquadFilter(); this.tone.type = 'lowpass'; this.tone.frequency.value = 15500;
    const low = c.createBiquadFilter(); low.type = 'lowshelf'; low.frequency.value = 140; low.gain.value = 2;
    const sat = c.createWaveShaper(); const curve = new Float32Array(1025); for (let i = 0; i < 1025; i++) { const x = i / 512 - 1; curve[i] = Math.tanh(x * 1.25) / Math.tanh(1.25); } sat.curve = curve;
    const d = c.createDelay(0.05); d.delayTime.value = 0.012;
    this.wow = c.createOscillator(); this.wow.frequency.value = 0.555; this.wowDepth = c.createGain(); this.wowDepth.gain.value = 0.0004; this.wow.connect(this.wowDepth).connect(d.delayTime); this.wow.start();
    this.drive = c.createGain(); this.makeup = c.createGain();
    this.bus.connect(this.tone).connect(low).connect(this.drive).connect(sat).connect(this.makeup).connect(d).connect(this.master);
    const loop = (sec: number, fill: (l: Float32Array, r: Float32Array, sr: number) => void) => {
      const b = c.createBuffer(2, sec * c.sampleRate, c.sampleRate); fill(b.getChannelData(0), b.getChannelData(1), c.sampleRate);
      const s = c.createBufferSource(); s.buffer = b; s.loop = true; const g = c.createGain(); g.gain.value = 0; s.connect(g).connect(this.master); s.start(); return [s, g] as const;
    };
    [this.hiss, this.hissGain] = loop(5, (l, r) => { let a = 0, b = 0; for (let i = 0; i < l.length; i++) { a = a * 0.93 + (Math.random() * 2 - 1) * 0.07; b = b * 0.93 + (Math.random() * 2 - 1) * 0.07; l[i] = a * 0.10; r[i] = b * 0.10; } });
    [, this.rumbleGain] = loop(7, (l, r) => { let a = 0, b = 0; for (let i = 0; i < l.length; i++) { a = a * 0.997 + (Math.random() * 2 - 1) * 0.003; b = b * 0.996 + a * 0.004; l[i] = r[i] = b * 6; } });
    [this.crackle, this.crackleGain] = loop(11, (l, r, sr) => {
      const R = rng('crackle');
      for (let n = 0; n < 190; n++) {
        const at = Math.floor(R() * (l.length - 400)), amp = 0.03 + R() ** 7 * 0.5, len = 12 + R() * 70, pan = R(), f = 0.3 + R() * 0.9;
        for (let i = 0; i < len * 4; i++) { const v = amp * Math.exp(-i / len * 3) * Math.sin(i * f); l[at + i] += v * (1 - pan * 0.7); r[at + i] += v * (0.3 + pan * 0.7); }
      }
      void sr;
    });
  }

  private thump(gain: number, f0: number, len: number) {
    const c = this.ctx; if (!c) return; const t = c.currentTime, o = c.createOscillator(), g = c.createGain();
    o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(30, t + len); g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(0.001, t + len);
    o.connect(g).connect(this.master); o.start(t); o.stop(t + len);
  }
  needleDrop() { this.thump(0.5, 110, 0.16); this.thump(0.12, 900, 0.03); }
  skip() { this.thump(0.45, 240, 0.05); this.thump(0.3, 1500, 0.015); }
  click() { this.thump(0.12, 420, 0.04); }

  async loadSide(side: Side | null, onDuration: (i: number, d: number) => void) {
    for (const v of this.voices.values()) { v.el.pause(); v.el.removeAttribute('src'); v.node.disconnect(); }
    const mine = this.voices = new Map();
    if (!side) return;
    for (let i = 0; i < side.tracks.length; i++) {
      const t = side.tracks[i]; let url = t.audioUrl;
      if (!url && t.synth) { const r = await synthUrl(t.synth); if (this.voices !== mine) return; url = r.url; onDuration(i, r.duration); }
      if (!url || !this.ctx) continue;
      const el = new Audio(); el.crossOrigin = 'anonymous'; el.preload = 'auto'; el.src = url; el.preservesPitch = false;
      el.addEventListener('loadedmetadata', () => { if (this.voices === mine && isFinite(el.duration) && !t.synth) onDuration(i, el.duration); });
      el.addEventListener('error', () => { if (this.voices === mine) this.onError?.(); });
      const node = this.ctx.createMediaElementSource(el), gain = this.ctx.createGain(); gain.gain.value = 0; node.connect(gain).connect(this.bus);
      mine.set(i, { el, gain, node });
    }
  }

  tick(deck: Deck) {
    const c = this.ctx; if (!c) return;
    const t = c.currentTime, s = deck.spot, on = deck.down && deck.rpm > 1.5, rate = deck.rate, fx = forceEffect(this.cart, this.force), wear = (WEAR[this.grade] + this.dust * 1.6) * this.cart.noise;
    this.master.gain.setTargetAtTime(this.volume, t, 0.03);
    const push = 1 + innerDistortion(this.cart, deck.armR) * 1.6 + fx.loose * 2.2; this.drive.gain.setTargetAtTime(push, t, 0.08); this.makeup.gain.setTargetAtTime(1 / push ** 0.75, t, 0.08); this.wet.gain.setTargetAtTime(this.room, t, 0.05);
    const inGroove = on && s.zone !== 'label' && s.zone !== 'off';
    this.hissGain.gain.setTargetAtTime(inGroove ? 0.22 + wear * 0.12 : 0, t, 0.02);
    this.crackleGain.gain.setTargetAtTime(inGroove ? 0.16 + wear * 0.2 : 0, t, 0.02);
    this.rumbleGain.gain.setTargetAtTime(inGroove ? this.voice.rumble * 0.5 : 0, t, 0.05); this.hp.frequency.value = this.voice.lo; this.lp.frequency.value = this.voice.hi;
    this.hiss.playbackRate.value = this.crackle.playbackRate.value = Math.max(0.05, Math.min(3, rate));
    this.wow.frequency.value = Math.max(0.05, deck.rpm / 60);
    this.wowDepth.gain.value = (0.00025 + wear * 0.0001) * this.voice.wow;
    // 越靠内圈线速度越低，高频越少
    this.tone.frequency.setTargetAtTime(Math.min(20000, this.cart.hi * (0.5 + 0.5 * Math.min(1, deck.armR / 1.4)) * (1 - fx.heavy * 0.45) * Math.max(0.2, rate)), t, 0.05);
    if (inGroove && s.zone === 'locked' && deck.angle < this.lastAngle) this.thump(0.16, 90, 0.07);
    this.lastAngle = deck.angle;
    for (const [i, v] of this.voices) {
      const active = on && s.zone === 'track' && s.track === i && rate > 0.0626;
      v.gain.gain.setTargetAtTime(active ? 1 : 0, t, 0.012);
      if (active) {
        v.el.playbackRate = Math.min(8, rate);
        if (Math.abs(v.el.currentTime - s.time) > 0.25) v.el.currentTime = s.time;
        if (v.el.paused && s.time < (v.el.duration || 1e9) - 0.05) v.el.play().catch(() => {});
      } else if (!v.el.paused) v.el.pause();
    }
  }
  /** 音频加载失败（跨域、格式、断网） */
  onError?: () => void;
  dispose() { void this.loadSide(null, () => {}); void this.ctx?.close(); this.ctx = undefined; }
}
