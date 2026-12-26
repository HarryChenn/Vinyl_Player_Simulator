import type { Side, Track } from '../catalog/types';
import type { Deck } from './deck';
import { radiusFor } from './groove';
import type { Tube } from './tube';

interface Voice { el: HTMLAudioElement; gain: GainNode; node: MediaElementAudioSourceNode; /** 从文件的第几秒开始 */ from: number }

/** 音乐原样放：不变速、不加底噪和音染。每帧由 Deck 状态决定放哪一首、放到哪里；另有手上动作的声音 */
export class DeckAudio {
  private ctx?: AudioContext;
  private voices = new Map<number, Voice>();
  private master!: GainNode;
  volume = 0.8;
  analyser?: AnalyserNode;
  private taps: AnalyserNode[] = []; private buf = new Float32Array(1024);
  /** 放整首的小窗；没有就只放音频文件 */
  tube?: Tube; private side: Side | null = null; private onDuration?: (i: number, d: number) => void;
  /** 这首由小窗放：有视频，而且没有自己的音频 */
  viaTube(t?: Track) { return !!this.tube && !!t?.video && (!t.audioUrl || !!t.clip); }
  /** 左右响度（均方根）和低频此刻的位置：功放表头和纸盆用。只算音乐，不算手上的动作声 */
  meter() {
    // 小窗里的声音量不到（它的规定也不许拆），表头和纸盆只跟着放、停和音量做个样子
    if (this.tube?.sounding) { const t = performance.now() / 1000, w = (k: number) => 0.13 + 0.05 * Math.sin(t * 2.3 + k) + 0.04 * Math.sin(t * 5.9 + k * 2) + 0.03 * Math.sin(t * 11.3 + k * 3); return { l: w(0) * this.volume, r: w(0.5) * this.volume, kick: 0.09 * this.volume * Math.sin(t * 41) * (0.6 + 0.4 * Math.sin(t * 3.1)) }; }
    const rms = (n?: AnalyserNode) => { if (!n) return 0; n.getFloatTimeDomainData(this.buf); let s = 0; for (const v of this.buf) s += v * v; return Math.sqrt(s / this.buf.length); }; const l = rms(this.taps[0]), r = rms(this.taps[1]); rms(this.taps[2]); return { l, r, kick: this.taps[2] ? this.buf[1023] : 0 };
  }

  /** 必须在用户手势里调用一次；第一次启动时返回 true */
  unlock(): boolean {
    if (this.ctx) { void this.ctx.resume(); return false; }
    const c = this.ctx = new AudioContext(); this.master = c.createGain(); this.master.gain.value = this.volume; this.analyser = c.createAnalyser(); this.master.connect(this.analyser).connect(c.destination);
    const two = c.createGain(), split = c.createChannelSplitter(2), low = c.createBiquadFilter(); two.channelCount = 2; two.channelCountMode = 'explicit'; /* 单声道录音也让两个表头一起走 */ low.type = 'lowpass'; low.frequency.value = 110; this.master.connect(two).connect(split); this.master.connect(low); this.taps = [0, 1, 2].map(i => { const n = c.createAnalyser(); n.fftSize = 1024; if (i < 2) split.connect(n, i); else low.connect(n); return n; });
    this.foleyInit(c); return true;
  }

  private thump(gain: number, f0: number, len: number) {
    const c = this.ctx; if (!c) return; const t = c.currentTime, o = c.createOscillator(), g = c.createGain();
    o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(30, t + len); g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(0.001, t + len);
    o.connect(g).connect(this.foley); o.start(t); o.stop(t + len);
  }
  private foley!: GainNode; private rub!: GainNode; private rubTone!: BiquadFilterNode; private noiseBuf!: AudioBuffer;
  /** 手上动作的声音，不经过音箱 */
  private foleyInit(c: AudioContext) {
    const f = this.foley = c.createGain(); f.gain.value = this.volume; f.connect(this.analyser!);
    const b = this.noiseBuf = c.createBuffer(1, c.sampleRate * 2, c.sampleRate), d = b.getChannelData(0); let slow = 0; for (let i = 0; i < d.length; i++) { slow = slow * 0.9995 + (Math.random() * 2 - 1) * 0.0005; d[i] = (Math.random() * 2 - 1) * (0.55 + slow * 26); }
    const s = c.createBufferSource(); s.buffer = b; s.loop = true; this.rubTone = c.createBiquadFilter(); this.rubTone.type = 'bandpass'; this.rubTone.Q.value = 0.7; this.rub = c.createGain(); this.rub.gain.value = 0; s.connect(this.rubTone).connect(this.rub).connect(f); s.start();
  }
  /** 纸和纸、纸和胶的摩擦；speed 是滑动速度，bright 越大越脆 */
  slide(speed: number, bright: number) { if (!this.ctx) return; const t = this.ctx.currentTime; this.rub.gain.setTargetAtTime(Math.min(0.16, speed * 0.085), t, 0.035); if (speed > 0.02) this.rubTone.frequency.setTargetAtTime(700 + bright * 2600 + speed * 500, t, 0.05); }
  /** 一下短促的碰触：布、毡、金属 */
  private tap(gain: number, freq: number, len: number, at = 0) { const c = this.ctx; if (!c) return; const t = c.currentTime + at, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(); s.buffer = this.noiseBuf; f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = 1.2; g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(0.0005, t + len); s.connect(f).connect(g).connect(this.foley); s.start(t, Math.random()); s.stop(t + len); }
  /** 唱片落到垫子上：中孔先碰主轴，再闷闷一下 */
  seat() { this.tap(0.1, 3200, 0.03); this.tap(0.5, 190, 0.13, 0.05); this.tap(0.06, 900, 0.09, 0.05); }
  /** 封套从一排唱片里抽出来 */
  take() { this.tap(0.12, 1300, 0.05); this.tap(0.1, 320, 0.08, 0.04); }
  rest() { this.tap(0.16, 1500, 0.035); this.tap(0.12, 420, 0.05); }
  lever() { this.tap(0.07, 2100, 0.03); }
  needleDrop() { this.thump(0.5, 110, 0.16); this.thump(0.12, 900, 0.03); }
  click() { this.tap(0.28, 1900, 0.022); this.tap(0.2, 520, 0.04, 0.008); }

  loadSide(side: Side | null, onDuration: (i: number, d: number) => void) {
    for (const v of this.voices.values()) { v.el.pause(); v.el.removeAttribute('src'); v.node.disconnect(); }
    const mine = this.voices = new Map(); this.side = side; this.onDuration = onDuration;
    if (!side) return; const first = side.tracks.find(t => this.viaTube(t)); if (first) this.tube!.prepare(first.video!.id);
    for (let i = 0; i < side.tracks.length; i++) {
      const url = side.tracks[i].audioUrl; if (this.viaTube(side.tracks[i])) { onDuration(i, side.tracks[i].video!.len); continue; }
      if (!url || !this.ctx) continue;
      const el = new Audio(); el.crossOrigin = 'anonymous'; el.preload = 'auto'; el.src = url;
      el.addEventListener('loadedmetadata', () => { if (this.voices === mine && isFinite(el.duration) && side.tracks[i].audioFrom === undefined) onDuration(i, el.duration); });
      el.addEventListener('error', () => { if (this.voices === mine) this.onError?.(); });
      const node = this.ctx.createMediaElementSource(el), gain = this.ctx.createGain(); gain.gain.value = 0; node.connect(gain).connect(this.master);
      mine.set(i, { el, gain, node, from: side.tracks[i].audioFrom ?? 0 });
    }
  }

  tick(deck: Deck) {
    this.watch(deck); const c = this.ctx; if (!c) return; const t = c.currentTime, s = deck.spot, on = deck.down && deck.playing && s.zone === 'track';
    this.master.gain.setTargetAtTime(this.volume, t, 0.03); this.foley.gain.setTargetAtTime(Math.min(1, this.volume * 1.2), t, 0.03);
    for (const [i, v] of this.voices) {
      const active = on && s.track === i; v.gain.gain.setTargetAtTime(active ? 1 : 0, t, 0.012);
      if (active) {
        const at = s.time + v.from; if (Math.abs(v.el.currentTime - at) > 0.25) v.el.currentTime = at;
        if (v.el.paused && at < (v.el.duration || 1e9) - 0.05) v.el.play().catch(() => {});
      } else if (!v.el.paused) v.el.pause();
    }
  }
  /** 小窗跟着唱针走；它没跟上时唱针等它，它走在前面就把唱针挪过去 */
  private watch(deck: Deck) {
    deck.hold = false; if (!this.tube) return; const s = deck.spot, l = this.side?.tracks, t = l?.[s.track], on = deck.down && deck.playing && this.viaTube(t), r = this.tube.follow(on ? t!.video : undefined, s.time, this.volume);
    if (s.zone === 'gap' && deck.groove) { const n = l?.[deck.groove.bands.findIndex(b => b.r0 < deck.armR)]; if (this.viaTube(n)) this.tube.prepare(n!.video!.id); }
    if (r === 'wait') deck.hold = true; else if (r !== undefined && deck.groove) { deck.armR = r === Infinity ? deck.groove.bands[s.track].r1 - 1e-6 : radiusFor(deck.groove, s.track, r); this.tube.settle(deck.spot.time); }
    // 资料里的长度只到秒，放起来以后按真的长度走，不切掉尾音
    const len = on ? this.tube.length : 0; if (len && Math.abs(len - deck.groove!.bands[s.track].play) > 0.2) { const at = deck.spot.time; this.onDuration?.(s.track, len); if (deck.groove && at < len) { deck.armR = radiusFor(deck.groove, s.track, at); this.tube.settle(at); } }
  }
  /** 音频加载失败（跨域、格式、断网） */
  onError?: () => void;
  dispose() { this.loadSide(null, () => {}); this.tube?.dispose(); this.tube = undefined; void this.ctx?.close(); this.ctx = undefined; }
}
