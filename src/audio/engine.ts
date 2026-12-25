import type { Grade, Side } from '../catalog/types';
import type { Deck } from './deck';
import { rng } from '../rng';
import { CARTRIDGES, innerDistortion, type Cartridge } from './cartridges';

const WEAR: Record<Grade, number> = { M: 0.25, NM: 0.5, 'VG+': 1, VG: 2, G: 4 };
interface Voice { el: HTMLAudioElement; gain: GainNode; node: MediaElementAudioSourceNode }

/** 唱针听到的一切。每帧由 Deck 状态驱动。 */
export class DeckAudio {
  private ctx?: AudioContext;
  private voices = new Map<number, Voice>();
  private bus!: GainNode; private tone!: BiquadFilterNode; private wow!: OscillatorNode; private wowDepth!: GainNode; private master!: GainNode;
  private hiss!: AudioBufferSourceNode; private hissGain!: GainNode; private crackle!: AudioBufferSourceNode; private crackleGain!: GainNode;
  private lastAngle = 0;
  private rumbleGain!: GainNode; private hp!: BiquadFilterNode; private lp!: BiquadFilterNode;
  grade: Grade = 'NM';
  /** 机型的声音特征 */
  cart: Cartridge = CARTRIDGES.elliptical;
  private drive!: GainNode; private makeup!: GainNode; private wet!: GainNode;
  voice = { wow: 1, rumble: 0.25, hi: 16000, lo: 20 };
  volume = 0.8;
  /** 插电的机型才有电机的嗡声 */
  mains = true;
  analyser?: AnalyserNode;
  private taps: AnalyserNode[] = []; private buf = new Float32Array(1024);
  /** 送到喇叭的左右响度（均方根）和低频此刻的位置：功放表头和纸盆用。只算音乐，不算手上的动作声 */
  meter() { const rms = (n?: AnalyserNode) => { if (!n) return 0; n.getFloatTimeDomainData(this.buf); let s = 0; for (const v of this.buf) s += v * v; return Math.sqrt(s / this.buf.length); }; const l = rms(this.taps[0]), r = rms(this.taps[1]); rms(this.taps[2]); return { l, r, kick: this.taps[2] ? this.buf[1023] : 0 }; }

  /** 必须在用户手势里调用一次；第一次启动时返回 true */
  unlock(): boolean {
    if (this.ctx) { void this.ctx.resume(); return false; }
    const c = this.ctx = new AudioContext();
    this.master = c.createGain(); this.master.gain.value = this.volume; this.analyser = c.createAnalyser(); this.hp = c.createBiquadFilter(); this.hp.type = 'highpass'; this.lp = c.createBiquadFilter(); this.lp.type = 'lowpass'; this.master.connect(this.hp).connect(this.lp).connect(this.analyser);
    const two = c.createGain(), split = c.createChannelSplitter(2), low = c.createBiquadFilter(); two.channelCount = 2; two.channelCountMode = 'explicit'; /* 单声道录音也让两个表头一起走 */ low.type = 'lowpass'; low.frequency.value = 110; this.lp.connect(two).connect(split); this.lp.connect(low); this.taps = [0, 1, 2].map(i => { const n = c.createAnalyser(); n.fftSize = 1024; if (i < 2) split.connect(n, i); else low.connect(n); return n; });
    // 小房间：早期反射加短尾
    const ir = c.createBuffer(2, Math.floor(c.sampleRate * 0.55), c.sampleRate), rr = rng('room'); for (let k = 0; k < 2; k++) { const d = ir.getChannelData(k); for (let i = 0; i < d.length; i++) d[i] = (rr() * 2 - 1) * Math.exp(-i / c.sampleRate * 11) * (i < 300 ? 0 : 1); for (const ms of [7, 13, 19, 27]) d[Math.floor((ms + k * 1.7) * c.sampleRate / 1000)] += 0.9; }
    const conv = c.createConvolver(); conv.buffer = ir; this.wet = c.createGain(); this.wet.gain.value = 0.1; this.lp.connect(conv).connect(this.wet).connect(this.analyser); this.analyser.connect(c.destination);
    this.foleyInit(c, conv);
    this.bus = c.createGain(); this.tone = c.createBiquadFilter(); this.tone.type = 'lowpass'; this.tone.frequency.value = 15500;
    const warm = c.createBiquadFilter(); warm.type = 'lowshelf'; warm.frequency.value = 140; warm.gain.value = 2;
    const sat = c.createWaveShaper(); const curve = new Float32Array(1025); for (let i = 0; i < 1025; i++) { const x = i / 512 - 1; curve[i] = Math.tanh(x * 1.25) / Math.tanh(1.25); } sat.curve = curve;
    const d = c.createDelay(0.05); d.delayTime.value = 0.012;
    this.wow = c.createOscillator(); this.wow.frequency.value = 0.555; this.wowDepth = c.createGain(); this.wowDepth.gain.value = 0.0004; this.wow.connect(this.wowDepth).connect(d.delayTime); this.wow.start();
    this.drive = c.createGain(); this.makeup = c.createGain();
    this.bus.connect(this.tone).connect(warm).connect(this.drive).connect(sat).connect(this.makeup).connect(d).connect(this.master);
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
    return true;
  }

  private thump(gain: number, f0: number, len: number) {
    const c = this.ctx; if (!c) return; const t = c.currentTime, o = c.createOscillator(), g = c.createGain();
    o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(30, t + len); g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(0.001, t + len);
    o.connect(g).connect(this.master); o.start(t); o.stop(t + len);
  }
  private foley!: GainNode; private rub!: GainNode; private rubTone!: BiquadFilterNode; private hum!: GainNode; private noiseBuf!: AudioBuffer;
  /** 房间里直接听到的声音，不经过唱头和喇叭 */
  private foleyInit(c: AudioContext, room: AudioNode) {
    const f = this.foley = c.createGain(); f.gain.value = this.volume; f.connect(this.analyser!); f.connect(room);
    const b = this.noiseBuf = c.createBuffer(1, c.sampleRate * 2, c.sampleRate), d = b.getChannelData(0); let slow = 0; for (let i = 0; i < d.length; i++) { slow = slow * 0.9995 + (Math.random() * 2 - 1) * 0.0005; d[i] = (Math.random() * 2 - 1) * (0.55 + slow * 26); }
    const s = c.createBufferSource(); s.buffer = b; s.loop = true; this.rubTone = c.createBiquadFilter(); this.rubTone.type = 'bandpass'; this.rubTone.Q.value = 0.7; this.rub = c.createGain(); this.rub.gain.value = 0; s.connect(this.rubTone).connect(this.rub).connect(f); s.start();
    const o = c.createOscillator(), lp = c.createBiquadFilter(); o.type = 'triangle'; o.frequency.value = 50; lp.type = 'lowpass'; lp.frequency.value = 180; this.hum = c.createGain(); this.hum.gain.value = 0; o.connect(lp).connect(this.hum).connect(f); o.start();
  }
  /** 纸和纸、纸和胶的摩擦；speed 是滑动速度，bright 越大越脆 */
  slide(speed: number, bright: number) { if (!this.ctx) return; const t = this.ctx.currentTime; this.rub.gain.setTargetAtTime(Math.min(0.16, speed * 0.085), t, 0.035); if (speed > 0.02) this.rubTone.frequency.setTargetAtTime(700 + bright * 2600 + speed * 500, t, 0.05); }
  /** 一下短促的碰触：布、毡、金属 */
  private tap(gain: number, freq: number, len: number, at = 0) { const c = this.ctx; if (!c) return; const t = c.currentTime + at, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(); s.buffer = this.noiseBuf; f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = 1.2; g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(0.0005, t + len); s.connect(f).connect(g).connect(this.foley); s.start(t, Math.random()); s.stop(t + len); }
  /** 唱片落到垫子上：中孔先碰主轴，再闷闷一下 */
  seat() { this.tap(0.1, 3200, 0.03); this.tap(0.5, 190, 0.13, 0.05); this.tap(0.06, 900, 0.09, 0.05); }
  rest() { this.tap(0.16, 1500, 0.035); this.tap(0.12, 420, 0.05); }
  lever() { this.tap(0.07, 2100, 0.03); }
  needleDrop() { this.thump(0.5, 110, 0.16); this.thump(0.12, 900, 0.03); }
  skip() { this.thump(0.45, 240, 0.05); this.thump(0.3, 1500, 0.015); }
  click() { this.tap(0.28, 1900, 0.022); this.tap(0.2, 520, 0.04, 0.008); }

  loadSide(side: Side | null, onDuration: (i: number, d: number) => void) {
    for (const v of this.voices.values()) { v.el.pause(); v.el.removeAttribute('src'); v.node.disconnect(); }
    const mine = this.voices = new Map();
    if (!side) return;
    for (let i = 0; i < side.tracks.length; i++) {
      const url = side.tracks[i].audioUrl;
      if (!url || !this.ctx) continue;
      const el = new Audio(); el.crossOrigin = 'anonymous'; el.preload = 'auto'; el.src = url; el.preservesPitch = false;
      el.addEventListener('loadedmetadata', () => { if (this.voices === mine && isFinite(el.duration)) onDuration(i, el.duration); });
      el.addEventListener('error', () => { if (this.voices === mine) this.onError?.(); });
      const node = this.ctx.createMediaElementSource(el), gain = this.ctx.createGain(); gain.gain.value = 0; node.connect(gain).connect(this.bus);
      mine.set(i, { el, gain, node });
    }
  }

  /** 划痕每转一圈响一次：提前算好时刻，不受画面帧率影响 */
  private due = new Map<number, number>();
  private ticks(deck: Deck, on: boolean) {
    const n = this.grade === 'G' ? 4 : this.grade === 'VG' ? 2 : this.grade === 'VG+' ? 1 : 0; if (!on || !n || deck.rpm < 10) return; const c = this.ctx!, w = deck.rpm / 60 * Math.PI * 2, zone = Math.floor(deck.armR * 28);
    for (let k = 0; k < n; k++) { const R = rng(`tick${zone}:${k}`); if (R() > 0.55) continue; const at = R() * Math.PI * 2, amp = 0.05 + R() * 0.16, wait = ((at - deck.angle + Math.PI * 4) % (Math.PI * 2)) / w, when = c.currentTime + wait; if (wait > 0.12 || Math.abs(when - (this.due.get(k) ?? -9)) < 0.2) continue; this.due.set(k, when); this.pop(amp, when); }
  }
  private pop(amp: number, t: number) { const c = this.ctx!, s = c.createBufferSource(), g = c.createGain(); s.buffer = this.noiseBuf; g.gain.setValueAtTime(amp, t); g.gain.exponentialRampToValueAtTime(0.0005, t + 0.006); s.connect(g).connect(this.master); s.start(t, Math.random()); s.stop(t + 0.008); }

  tick(deck: Deck) {
    const c = this.ctx; if (!c) return;
    const t = c.currentTime, s = deck.spot, on = deck.down && deck.rpm > 1.5, rate = deck.rate, wear = WEAR[this.grade] * this.cart.noise;
    this.master.gain.setTargetAtTime(this.volume, t, 0.03); this.foley.gain.setTargetAtTime(Math.min(1, this.volume * 1.2), t, 0.03);
    this.hum.gain.setTargetAtTime(deck.motor && this.mains ? 0.004 + this.voice.rumble * 0.012 : 0, t, 0.25); this.ticks(deck, on);
    const push = 1 + innerDistortion(this.cart, deck.armR) * 1.6; this.drive.gain.setTargetAtTime(push, t, 0.08); this.makeup.gain.setTargetAtTime(1 / push ** 0.75, t, 0.08);
    const inGroove = on && s.zone !== 'label' && s.zone !== 'off';
    this.hissGain.gain.setTargetAtTime(inGroove ? 0.22 + wear * 0.12 : 0, t, 0.02);
    this.crackleGain.gain.setTargetAtTime(inGroove ? 0.16 + wear * 0.2 : 0, t, 0.02);
    this.rumbleGain.gain.setTargetAtTime(inGroove ? this.voice.rumble * 0.5 : 0, t, 0.05); this.hp.frequency.value = this.voice.lo; this.lp.frequency.value = this.voice.hi;
    this.hiss.playbackRate.value = this.crackle.playbackRate.value = Math.max(0.05, Math.min(3, rate));
    this.wow.frequency.value = Math.max(0.05, deck.rpm / 60);
    this.wowDepth.gain.value = (0.00025 + wear * 0.0001) * this.voice.wow;
    // 越靠内圈线速度越低，高频越少
    this.tone.frequency.setTargetAtTime(Math.min(20000, this.cart.hi * (0.5 + 0.5 * Math.min(1, deck.armR / 1.4)) * Math.max(0.2, rate)), t, 0.05);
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
  dispose() { this.loadSide(null, () => {}); void this.ctx?.close(); this.ctx = undefined; }
}
