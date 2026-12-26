import type { Side, Track } from '../catalog/types';
import type { Deck } from './deck';
import { radiusFor } from './groove';
import { drop, give, prime, take, type Unit } from './prime';
import type { Tube } from './tube';

interface Voice { el: HTMLAudioElement; gain: GainNode; unit: Unit; /** 从文件的第几秒开始 */ from: number }

/** 音乐原样放：不变速、不加底噪和音染。每帧由 Deck 状态决定放哪一首、放到哪里；另有手上动作的声音 */
export class DeckAudio {
  private ctx?: AudioContext;
  private voices = new Map<number, Voice>(); private ears = new AbortController();
  private master!: GainNode;
  volume = 0.8;
  analyser?: AnalyserNode;
  private taps: AnalyserNode[] = []; private buf = new Float32Array(1024);
  /** 放整首的小窗；没有就只放音频文件 */
  tube?: Tube; private side: Side | null = null; private onDuration?: (i: number, d: number) => void;
  /** 听的人愿意用 YouTube（或者还没问过）：有视频的歌，试听放完停下来等他选 */
  offer = true;
  /** 他选了整首：这张唱片往后都由小窗放 */
  full = false;
  /** 试听还在取 */
  coming = false;
  /** 试听放完、唱臂抬着在等的是第几首；没有是 -1 */
  over = -1;
  /** 小窗已经放起来了，唱针还在赶过去 */
  lead = false;
  /** 这首能接到 YouTube 上放整首：有视频，而且没有自己的音频 */
  takes(t?: Track): t is Track & { video: { id: string; len: number } } { return this.offer && !!t?.video && (!t.audioUrl || !!t.clip); }
  /** 这首此刻由小窗放：选了整首，或者根本没有试听 */
  viaTube(t?: Track) { return !!this.tube && this.takes(t) && (this.full || !t.audioUrl && !this.coming); }
  /** 画面照真实时间走时开着：声音在放就以声音为准，唱针跟它走；测试快进时关着，声音追唱针 */
  live = false;
  /** 正在出声的是第几首、放到唱针的哪一秒；slow：从什么时候起在等它缓冲 */
  private run = { track: -1, at: 0, slow: 0 };
  /** 声音还没到，唱针等了一会儿了 */
  get buffering() { return this.run.slow > 0 && performance.now() - this.run.slow > 900; }
  /** 试听从唱针落下的那一秒放起 */
  private clip = { track: -1, base: 0, done: false, last: 0 };
  private span(i: number) { const d = this.voices.get(i)?.el.duration; return d && isFinite(d) ? d : 30; }
  /** 唱针底下这段试听放到第几秒、一共几秒 */
  heard(deck: Deck) { const s = deck.spot, t = this.side?.tracks[s.track]; return s.track >= 0 && s.track === this.clip.track && !this.clip.done && t?.clip && !this.viaTube(t) ? { at: Math.min(this.span(s.track), Math.max(0, (s.time - this.clip.base) / this.rate(deck, s.track))), len: this.span(s.track) } : null; }
  /** 试听放一秒，唱针在槽里走几秒 */
  private rate(deck: Deck, i: number) { const n = deck.groove?.bands[i]?.play ?? 1; return this.takes(this.side?.tracks[i]) ? 1 : Math.max(0.01, (n - this.clip.base) / n); }
  /** 停下来再回到这里，该从槽的第几秒落针：放着试听的，回到试听的开头 */
  mark(deck: Deck) { const s = deck.spot; return !deck.down || s.track < 0 ? 0 : this.heard(deck) ? this.clip.base : s.time; }
  /** 唱针底下的，或者正要落到的那一首；过了最后一首是 -1 */
  ahead(deck: Deck) { const r = deck.job?.r ?? deck.armR; return deck.groove?.bands.findIndex(b => b.r1 < r) ?? -1; }
  /** 整首该从第几秒接：试听放完、唱针停下的地方，从头放的就是 0:30；没有试听、或者后面已经没剩什么，就从头 */
  resume(i: number) { const t = this.side?.tracks[i], end = Math.round((this.clip.track === i ? this.clip.base : 0) + this.span(i)); return t?.audioUrl && end < (t.video?.len ?? 0) - 5 ? end : 0; }
  /** 左右响度（均方根）和低频此刻的位置：功放表头和纸盆用。只算音乐，不算手上的动作声 */
  meter() {
    // 小窗里的声音量不到（它的规定也不许拆），表头和纸盆只跟着放、停和音量做个样子
    if (this.tube?.sounding) { const t = performance.now() / 1000, w = (k: number) => 0.13 + 0.05 * Math.sin(t * 2.3 + k) + 0.04 * Math.sin(t * 5.9 + k * 2) + 0.03 * Math.sin(t * 11.3 + k * 3); return { l: w(0) * this.volume, r: w(0.5) * this.volume, kick: 0.09 * this.volume * Math.sin(t * 41) * (0.6 + 0.4 * Math.sin(t * 3.1)) }; }
    const rms = (n?: AnalyserNode) => { if (!n) return 0; n.getFloatTimeDomainData(this.buf); let s = 0; for (const v of this.buf) s += v * v; return Math.sqrt(s / this.buf.length); }; const l = rms(this.taps[0]), r = rms(this.taps[1]); rms(this.taps[2]); return { l, r, kick: this.taps[2] ? this.buf[1023] : 0 };
  }

  /** 必须在用户手势里调用一次；第一次启动时返回 true */
  unlock(): boolean {
    if (this.ctx) { prime(); return false; }
    const c = this.ctx = prime(); this.master = c.createGain(); this.master.gain.value = this.volume; this.analyser = c.createAnalyser(); this.master.connect(this.analyser).connect(c.destination);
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
    this.ears.abort(); const { signal } = this.ears = new AbortController(); for (const v of this.voices.values()) { v.gain.disconnect(); give(v.unit); }
    const mine = this.voices = new Map(); this.side = side; this.onDuration = onDuration;
    this.over = this.clip.track = -1; this.lead = false; if (!side) return;
    for (let i = 0; i < side.tracks.length; i++) {
      const t = side.tracks[i], url = t.audioUrl; if (this.takes(t)) onDuration(i, t.video.len);
      if (!url || !this.ctx) continue;
      const unit = take(), { el } = unit; el.src = url;
      el.addEventListener('loadedmetadata', () => { if (this.voices === mine && isFinite(el.duration) && t.audioFrom === undefined && !this.takes(t)) onDuration(i, el.duration); }, { signal });
      el.addEventListener('error', () => { if (this.voices === mine) this.onError?.(); }, { signal });
      const gain = this.ctx.createGain(); gain.gain.value = 0; unit.node!.connect(gain).connect(this.master);
      mine.set(i, { el, gain, unit, from: t.audioFrom ?? 0 });
    }
  }
  /** 能不能放整首变了：重排每首在槽里占几秒，正在放的声音不断 */
  relay() { this.side?.tracks.forEach((t, i) => { const d = this.voices.get(i)?.el.duration; if (this.takes(t)) this.onDuration?.(i, t.video.len); else if (t.audioFrom === undefined) this.onDuration?.(i, d && isFinite(d) ? d : t.duration); }); }
  /** 从现在起，这首的试听算是从槽里的第 base 秒放起的 */
  anchor(track: number, base: number) { this.clip = { track, base, done: false, last: base }; }

  tick(deck: Deck) {
    this.watch(deck); deck.pace = 1; const c = this.ctx; if (!c) return; const t = c.currentTime, s = deck.spot, on = deck.down && deck.playing && s.zone === 'track';
    // 唱臂移开了，回来就是重新放
    if (deck.job || deck.atRest) this.clip.track = -1;
    if (this.over >= 0 && (deck.job || deck.held || s.track !== this.over || deck.down && !deck.cueUp)) this.over = -1;
    this.master.gain.setTargetAtTime(this.volume, t, 0.03); this.foley.gain.setTargetAtTime(Math.min(1, this.volume * 1.2), t, 0.03);
    let going = false; for (const [i, v] of this.voices) {
      const active = on && s.track === i && !this.viaTube(this.side?.tracks[i]); v.gain.gain.setTargetAtTime(active ? 1 : 0, t, 0.012);
      if (active) {
        const song = this.side?.tracks[i], at = this.takes(song) ? this.part(deck, i) : song?.clip ? this.whole(deck, i) : s.time + v.from, e = v.el, run = this.run, on = this.live && run.track === i && Math.abs(at - run.at) < 0.6; going = true; if (!on) run.slow = 0; run.track = i; run.at = at;
        // 接着放：声音不去追唱针，画面卡一下也不会重放一小段；声音还没到，唱针等它，最多等 15 秒
        if (on && (e.ended || !e.paused)) { const late = !e.ended && !e.error && e.readyState < 3 && at < (e.duration || 1e9) - 0.5; run.slow = late ? run.slow || performance.now() : 0; if (late && performance.now() - run.slow < 15000) deck.hold = true; continue; }
        if (Math.abs(e.currentTime - at) > 0.25) e.currentTime = at;
        if (e.paused && at < (e.duration || 1e9) - 0.05) e.play().catch((x: Error) => { if (x.name === 'NotAllowedError') this.knock(); });
      } else if (!v.el.paused) v.el.pause();
    }
    if (!going) { this.run.track = -1; this.run.slow = 0; }
    // 没有试听、小窗也还没开：停下来问要不要放整首
    const now = this.side?.tracks[s.track]; if (on && this.over < 0 && this.takes(now) && !this.viaTube(now) && !now.audioUrl && !this.coming) this.rise(deck);
  }
  /** 走完一帧叫一次：唱针和声音差多了，把唱针挪到声音放到的地方 */
  align(deck: Deck) {
    const i = this.run.track, v = this.voices.get(i), e = v?.el, s = deck.spot; if (!e || !deck.groove || !deck.down || s.track !== i || e.seeking || e.paused && !e.ended || !e.ended && e.readyState < 3) return;
    const k = this.side?.tracks[i].clip ? this.rate(deck, i) : 1, at = (e.ended ? e.duration : e.currentTime) * k - v!.from + (this.side?.tracks[i].clip ? this.clip.base : 0); if (Math.abs(at - s.time) < 0.25 * k) return; deck.armR = Math.max(deck.groove.bands[i].r1, radiusFor(deck.groove, i, Math.max(0, at))); this.clip.last = deck.spot.time;
    // 是跟着声音挪的，不是人把唱针放到了别处：记下来，下一帧才不会反过来去拨声音
    this.run.at = e.ended ? e.duration : e.currentTime;
  }
  /** 能接整首的歌，槽里的时间就是整首的时间，试听只占其中 30 秒：唱针落在哪，试听就从哪放起，放完抬针等着 */
  private part(deck: Deck, i: number) {
    const s = deck.spot, len = this.span(i), play = deck.groove!.bands[i].play, c = this.clip;
    // 放完又原地落针：同一段再放一遍，唱针回到这段的开头
    if (c.track === i && c.done && Math.abs(s.time - c.base - len) < 1) { deck.armR = radiusFor(deck.groove!, i, c.base) - 1e-6; this.anchor(i, c.base); return 0; }
    if (c.track !== i || c.done || s.time < c.base - 0.3 || s.time > c.base + len + 0.5) this.anchor(i, Math.min(s.time, Math.max(0, play - len)));
    const at = s.time - this.clip.base; if (at >= Math.min(len + 0.1, play - this.clip.base - 0.15)) this.rise(deck); return at;
  }
  /** 只有试听的歌：一条槽就放这 30 秒。手放下的针多半落在中间，也从试听开头放起，走完剩下的槽正好放完 */
  private whole(deck: Deck, i: number) {
    const g = deck.groove!, end = g.bands[i].play - 1, t = deck.spot.time, c = this.clip; if (c.track !== i || c.done || Math.abs(t - c.last) > 0.4) { if (t > end) deck.armR = radiusFor(g, i, end); this.anchor(i, Math.min(t, end)); }
    this.clip.last = deck.spot.time; deck.pace = this.rate(deck, i); return Math.max(0, (this.clip.last - this.clip.base) / deck.pace);
  }
  /** 浏览器不让出声：说一声，等人点一下画面，就在那一下里放 */
  private knock() {
    if (this.shut) return; this.shut = true; this.onShut?.(); const kinds = ['pointerup', 'touchend', 'click', 'keydown'] as const;
    const go = () => { for (const k of kinds) removeEventListener(k, go, true); this.shut = false; if (!this.ctx) return; prime(); const v = this.voices.get(this.run.track); if (v?.el.paused) v.el.play().catch(() => {}); }; for (const k of kinds) addEventListener(k, go, true);
  }
  private shut = false; onShut?: () => void;
  private rise(deck: Deck) { this.over = deck.spot.track; this.clip.done = true; deck.cueUp = true; this.lever(); }
  /** 小窗跟着唱针走；它没跟上时唱针等它，它走在前面就把唱针挪过去 */
  private watch(deck: Deck) {
    deck.hold = false; if (!this.tube) return; this.tube.loud(this.volume);
    if (this.lead && deck.motor && !deck.hand && !deck.held && (deck.job || !deck.cueUp && !(deck.down && deck.playing))) return; this.lead = false;
    const s = deck.spot, l = this.side?.tracks, t = l?.[s.track], on = deck.down && deck.playing && this.viaTube(t), r = this.tube.follow(on ? t!.video : undefined, s.time);
    // 窗口总是停在唱针底下、或者正要落到的那一首
    if (!on && !deck.held && l) { let i = this.ahead(deck); if (deck.atRest && !deck.job && !this.takes(l[i])) i = l.findIndex(x => this.takes(x)); const n = l[i]; if (this.takes(n)) this.tube.prepare(n.video.id, this.viaTube(n) ? undefined : this.resume(i)); }
    if (r === 'wait') deck.hold = true; else if (r !== undefined && deck.groove) { deck.armR = r === Infinity ? deck.groove.bands[s.track].r1 - 1e-6 : radiusFor(deck.groove, s.track, r); this.tube.settle(deck.spot.time); }
    // 资料里的长度只到秒，放起来以后按真的长度走，不切掉尾音
    const len = on ? this.tube.length : 0; if (len && Math.abs(len - deck.groove!.bands[s.track].play) > 0.2) { const at = deck.spot.time; t!.video!.len = len; this.onDuration?.(s.track, len); if (deck.groove && at < len) { deck.armR = radiusFor(deck.groove, s.track, at); this.tube.settle(at); } }
  }
  /** 音频加载失败（跨域、格式、断网） */
  onError?: () => void;
  dispose() { this.loadSide(null, () => {}); this.tube?.dispose(); this.tube = undefined; if (this.ctx) drop(); this.ctx = undefined; }
}
