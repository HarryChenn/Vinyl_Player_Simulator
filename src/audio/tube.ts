// 整首由 YouTube 的小窗放，声音和画面都在它自己的窗口里，这里只管放、停、跳。
// 它的规定：窗口至少 200×200、前面不盖东西、不拆声音；先征得听的人同意才去连它。
// https://developers.google.com/youtube/terms/required-minimum-functionality
interface Player { loadVideoById(o: { videoId: string; startSeconds: number }): void; cueVideoById(o: { videoId: string }): void; playVideo(): void; pauseVideo(): void; seekTo(s: number, far: boolean): void; getCurrentTime(): number; getDuration(): number; setVolume(v: number): void; destroy(): void }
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

export interface TubeEvents { /** 这个视频放不了（删了、不许嵌入） */ fail(id: string): void; /** 整个连不上 */ dead(): void; /** 等了好一会儿还没放出来：多半是浏览器要求先点一下视频 */ blocked(): void; /** 听的人在小窗里按了放或停 */ hand(play: boolean): void }
const PLAYING = 1, PAUSED = 2, ENDED = 0;

export class Tube {
  private p?: Player; private id = ''; private state = -1; private want = false; private asked = 0; private last = -1; private goal = -1; private vol = -1; private gone = false; private stuck = 0;
  constructor(box: HTMLElement, private on: TubeEvents) {
    const el = document.createElement('div'); box.replaceChildren(el);
    load().then(yt => {
      if (this.gone) return; let up = false; const late = setTimeout(() => { if (!up && !this.gone) on.dead(); }, 12000);
      const p = new yt.Player(el, { width: '100%', height: '100%', playerVars: { playsinline: 1, rel: 0, origin: location.origin }, events: {
        onReady: () => { up = true; clearTimeout(late); if (this.gone) return; this.p = p; if (this.id) { const id = this.id; this.id = ''; this.prepare(id); } },
        onStateChange: (e: { data: number }) => this.change(e.data),
        onError: () => { if (this.id) { const id = this.id; this.id = ''; on.fail(id); } },
        onAutoplayBlocked: () => on.blocked(),
      } });
    }).catch(() => { if (!this.gone) on.dead(); });
  }
  /** 正在出声 */
  get sounding() { return this.want && this.state === PLAYING; }
  private change(s: number) {
    this.state = s; if (performance.now() - this.asked < 900) return;
    // 不是我们让它变的，那就是听的人在小窗里按的
    if (s === PAUSED && this.want && this.goal < 0) this.on.hand(false); else if (s === PLAYING && !this.want) { this.p!.pauseVideo(); this.on.hand(true); }
  }
  /** 先把下一首的窗口换好，还不放 */
  prepare(id: string) { if (this.id === id || this.want) return; this.id = id; this.p?.cueVideoById({ videoId: id }); }
  /** 每帧叫一次。clip：唱针底下这首，没有就停；at：唱针在这首的第几秒。
   * 返回 'wait'：视频还没跟上，唱针等着；数字：唱针该在第几秒 */
  follow(clip: Clip | undefined, at: number, volume: number): 'wait' | number | undefined {
    const p = this.p, now = performance.now(); if (p && Math.abs(volume - this.vol) > 0.004) { this.vol = volume; p.setVolume(Math.round(volume * 100)); }
    if (!clip) { if (this.want) { this.want = false; this.asked = now; p?.pauseVideo(); } this.last = this.goal = -1; return; }
    if (!p) { this.id = clip.id; return 'wait'; }
    const jumped = this.last < 0 || Math.abs(at - this.last) > 0.6; this.last = at;
    if (this.id !== clip.id) { this.id = clip.id; this.state = -1; this.want = true; this.asked = now; this.goal = at; p.loadVideoById({ videoId: clip.id, startSeconds: at }); return 'wait'; }
    if (jumped) { this.want = true; this.asked = now; this.goal = at; if (Math.abs(p.getCurrentTime() - at) > 0.7) p.seekTo(at, true); p.playVideo(); return 'wait'; }
    if (this.state === ENDED && at > clip.len * 0.5) return Infinity;
    if (this.state !== PLAYING) { if (now - Math.max(this.asked, this.stuck) > 7000) { this.stuck = now + 20000; this.on.blocked(); } return 'wait'; }
    // 跳过去要一小会儿，它报的时间才是新的
    const t = p.getCurrentTime(); if (this.goal >= 0) { if (Math.abs(t - this.goal) > 1.5 && now - this.asked < 4000) return 'wait'; this.goal = -1; }
    if (Math.abs(t - at) > 0.35) { this.last = t; return t; }
  }
  /** 视频真正有多长，还不知道是 0 */
  get length() { return this.state === PLAYING && this.goal < 0 ? this.p?.getDuration() ?? 0 : 0; }
  /** 唱针刚被重新算过位置，不当成有人挪它 */
  settle(at: number) { if (this.last >= 0) this.last = at; }
  dispose() { this.gone = true; this.p?.destroy(); this.p = undefined; }
}
