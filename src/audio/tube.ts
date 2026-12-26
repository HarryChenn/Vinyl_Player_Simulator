// 整首由 YouTube 的小窗放，声音和画面都在它自己的窗口里，这里只管放、停、跳。
// 它的规定：窗口至少 200×200、前面不盖东西、不拆声音；先征得听的人同意才去连它。
// https://developers.google.com/youtube/terms/required-minimum-functionality
interface Player { loadVideoById(o: { videoId: string; startSeconds: number }): void; cueVideoById(o: { videoId: string; startSeconds: number }): void; playVideo(): void; pauseVideo(): void; seekTo(s: number, far: boolean): void; getCurrentTime(): number; getDuration(): number; setVolume(v: number): void; destroy(): void }
interface Api { Player: new (el: HTMLElement, o: object) => Player }
type W = Window & { YT?: Api; onYouTubeIframeAPIReady?: () => void };
export interface Clip { id: string; len: number }

/** 听的人同不同意连 YouTube：没问过是空的 */
const KEY = 'vinyl-youtube';
export const consent = { get: (): '' | 'yes' | 'no' => { try { return (localStorage.getItem(KEY) ?? '') as 'yes'; } catch { return ''; } }, set: (v: 'yes' | 'no') => { try { localStorage.setItem(KEY, v); } catch { /* 禁用存储：只管这一次 */ } } };

let api: Promise<Api> | undefined;
const load = () => api ??= new Promise<Api>((ok, no) => {
  const w = window as W; if (w.YT?.Player) return ok(w.YT); const s = document.createElement('script'), bad = () => { api = undefined; s.remove(); no(new Error('连不上 YouTube')); };
  w.onYouTubeIframeAPIReady = () => ok(w.YT!); s.src = 'https://www.youtube.com/iframe_api'; s.onerror = bad; setTimeout(bad, 12000); document.head.append(s);
});

export interface TubeEvents { /** 这个视频放不了（删了、不许嵌入）；wanted：正要放它 */ fail(id: string, wanted: boolean): void; /** 整个连不上 */ dead(): void; /** 等了好一会儿还没放出来：多半是浏览器要求先点一下视频 */ blocked(): void; /** 听的人在小窗里按了停 */ paused(): void; /** 听的人在小窗里按了放，从第几秒起；唱机跟不上就返回 false，替他停掉 */ pressed(id: string, at: number): boolean }
const PLAYING = 1, PAUSED = 2, BUFFERING = 3, CUED = 5, ENDED = 0;

export class Tube {
  private p?: Player; private id = ''; /** 换好的这个视频会从第几秒放起 */ private from = 0; /** 换好了，停在封面上等人按 */ private cued = false; private state = -1; private want = false; private asked = 0; private last = -1; private goal = -1; private vol = -1; private gone = false; private stuck = 0;
  constructor(box: HTMLElement, private on: TubeEvents) {
    const el = document.createElement('div'); box.replaceChildren(el);
    load().then(yt => {
      if (this.gone) return; let up = false; const late = setTimeout(() => { if (!up && !this.gone) on.dead(); }, 12000);
      const p = new yt.Player(el, { width: '100%', height: '100%', playerVars: { playsinline: 1, rel: 0, origin: location.origin }, events: {
        onReady: () => { up = true; clearTimeout(late); if (this.gone) return; this.p = p; if (this.id && this.want) { this.asked = performance.now(); p.loadVideoById({ videoId: this.id, startSeconds: this.from }); } else if (this.id) p.cueVideoById({ videoId: this.id, startSeconds: this.from }); },
        onStateChange: (e: { data: number }) => this.change(e.data),
        onError: () => { if (this.id) { const id = this.id, was = this.want; this.id = ''; this.want = false; this.last = this.goal = -1; on.fail(id, was); } },
        onAutoplayBlocked: () => on.blocked(),
      } });
    }).catch(() => { if (!this.gone) on.dead(); });
  }
  /** 正在出声 */
  get sounding() { return this.want && this.state === PLAYING; }
  private change(s: number) {
    this.state = s; if (s === CUED) this.cued = true; if (performance.now() - this.asked < 900) return;
    // 不是我们让它变的，那就是听的人在小窗里按的
    if (s === PAUSED && this.want && this.goal < 0) this.on.paused();
    // 停在封面上的视频一开始缓冲，就是有人按了播放：前面有广告时，要等广告完了才报“正在放”
    else if (!this.want && (s === PLAYING || s === BUFFERING && this.cued) && !this.on.pressed(this.id, this.p!.getCurrentTime() || this.from)) this.p!.pauseVideo();
  }
  /** 把窗口换成这一首，停在 at 秒等着，还不放；没写 at 就是已经是这首的话不动它 */
  prepare(id: string, at?: number) { if (this.want || this.id === id && (at === undefined || at === this.from)) return; this.id = id; this.from = at ?? 0; this.cued = false; this.p?.cueVideoById({ videoId: id, startSeconds: this.from }); }
  /** 视频先放起来，唱针随后落到 at 秒。going：听的人在小窗里按的，已经在放了 */
  begin(id: string, at: number, going: boolean) {
    const same = this.id === id && this.from === at && this.cued; this.asked = performance.now(); this.want = true; this.last = at; this.goal = going ? -1 : at; this.id = id; this.from = at; this.cued = false;
    if (going) return; this.state = -1; if (same) this.p?.playVideo(); else this.p?.loadVideoById({ videoId: id, startSeconds: at });
  }
  loud(v: number) { if (this.p && Math.abs(v - this.vol) > 0.004) { this.vol = v; this.p.setVolume(Math.round(v * 100)); } }
  /** 每帧叫一次。clip：唱针底下这首，没有就停；at：唱针在这首的第几秒。
   * 返回 'wait'：视频还没跟上，唱针等着；数字：唱针该在第几秒 */
  follow(clip: Clip | undefined, at: number): 'wait' | number | undefined {
    const p = this.p, now = performance.now();
    if (!clip) { if (this.want) { this.want = false; this.asked = now; p?.pauseVideo(); } this.last = this.goal = -1; return; }
    if (!p) { this.id = clip.id; return 'wait'; }
    // 页面在后台时不替人开新的视频，回来再接（它不许做后台播放）
    if (document.hidden && (this.id !== clip.id || !this.want)) return 'wait';
    const jumped = this.last < 0 || Math.abs(at - this.last) > 0.6; this.last = at;
    if (this.id !== clip.id) { this.id = clip.id; this.from = at; this.cued = false; this.state = -1; this.want = true; this.asked = now; this.goal = at; p.loadVideoById({ videoId: clip.id, startSeconds: at }); return 'wait'; }
    if (jumped) { this.want = true; this.asked = now; this.goal = at; if (Math.abs(p.getCurrentTime() - at) > 0.7) p.seekTo(at, true); p.playVideo(); return 'wait'; }
    if (this.state === ENDED && at > clip.len * 0.5) return Infinity;
    if (this.state !== PLAYING) { if (now - Math.max(this.asked, this.stuck) > 7000) { this.stuck = now + 20000; this.on.blocked(); } return 'wait'; }
    // 跳过去要一小会儿，它报的时间才是新的
    const t = p.getCurrentTime(); if (this.goal >= 0) { if ((t < this.goal - 1.5 || t > this.goal + 1.5 + (now - this.asked) / 1000) && now - this.asked < 4000) return 'wait'; this.goal = -1; }
    if (Math.abs(t - at) > 0.35) { this.last = t; return t; }
  }
  /** 视频真正有多长，还不知道是 0 */
  get length() { return this.state === PLAYING && this.goal < 0 ? this.p?.getDuration() ?? 0 : 0; }
  /** 唱针刚被重新算过位置，不当成有人挪它 */
  settle(at: number) { if (this.last >= 0) this.last = at; }
  dispose() { this.gone = true; this.p?.destroy(); this.p = undefined; }
}
