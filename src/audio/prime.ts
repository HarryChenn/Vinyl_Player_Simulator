/** Safari 只放行点击当场启动的播放器，可一首歌要等唱片上机、唱针落下才放，早过了那一刻。
 * 所以在点击里先备好一批空的播放器，各自 load() 一下，之后随时能放；声音总闸（AudioContext）也在这时打开 */
export interface Unit { el: HTMLAudioElement; node?: MediaElementAudioSourceNode; ok: boolean }
let ctx: AudioContext | undefined, free: Unit[] = [];
const make = (): Unit => { const el = new Audio(); el.crossOrigin = 'anonymous'; el.preload = 'auto'; return { el, ok: false }; };
/** 要在点击、按键这类手势里叫；不在手势里叫也不坏事，只是不算数 */
export function prime(): AudioContext {
  const c = ctx ??= new AudioContext(); void c.resume();
  if (navigator.userActivation?.isActive !== false) { while (free.length < 24) free.push(make()); for (const u of free) if (!u.ok) { u.el.load(); u.ok = true; } }
  return c;
}
/** 拿一个播放器，先拿解过锁的 */
export function take(): Unit { const i = free.findIndex(u => u.ok), u = (i < 0 ? free.pop() : free.splice(i, 1)[0]) ?? make(); u.node ??= ctx!.createMediaElementSource(u.el); return u; }
/** 用完还回来：解过的锁还在，换一首接着用 */
export function give(u: Unit) { u.node?.disconnect(); u.el.pause(); u.el.removeAttribute('src'); u.el.load(); free.push(u); }
/** 离开唱机页：总闸关了，连在它上面的播放器也不能再用 */
export function drop() { void ctx?.close(); ctx = undefined; free = []; }
