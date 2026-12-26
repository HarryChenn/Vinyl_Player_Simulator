import { describe, expect, it } from 'vitest';
import type { Side } from '../src/catalog/types';
import { Deck } from '../src/audio/deck';
import { DeckAudio } from '../src/audio/engine';
import { buildGroove, radiusFor } from '../src/audio/groove';
import type { Tube } from '../src/audio/tube';
import { spread } from '../src/catalog/localAudio';

const side = (): Side => ({ name: 'A', tracks: [
  { id: '1', title: '有视频有试听', duration: 200, video: { id: 'a', len: 204 }, audioUrl: 'x', clip: true },
  { id: '2', title: '有视频没试听', duration: 200, video: { id: 'b', len: 200 } },
  { id: '3', title: '只有试听', duration: 200, audioUrl: 'x', clip: true },
  { id: '4', title: '自己的音频', duration: 200, video: { id: 'd', len: 200 }, audioUrl: 'x' },
  { id: '5', title: '很短', duration: 40, video: { id: 'e', len: 40 }, audioUrl: 'x', clip: true },
  { id: '6', title: '不到一分半', duration: 80, video: { id: 'f', len: 80 }, audioUrl: 'x', clip: true },
] });
const make = () => { const s = side(), a = new DeckAudio(), d = new Deck(); d.groove = buildGroove(s, 12); a.loadSide(s, (i, n) => { s.tracks[i].audioDuration = n; d.groove = buildGroove(s, 12); }); return { s, a, d }; };
describe('试听接整首', () => {
  it('只有配了视频、又没换成自己音频的歌能接；说过只听试听就都不接', () => {
    const { s, a } = make(); expect(s.tracks.map(t => a.takes(t))).toEqual([true, true, false, false, true, true]); a.offer = false; expect(s.tracks.some(t => a.takes(t))).toBe(false);
  });
  it('有试听就先放试听，选了整首才交给小窗；没有试听的，确定取不到了才直接用小窗', () => {
    const { s, a } = make(); expect(s.tracks.some(t => a.viaTube(t))).toBe(false); a.tube = {} as Tube; a.coming = true; expect(s.tracks.map(t => a.viaTube(t))).toEqual([false, false, false, false, false, false]);
    a.coming = false; expect(s.tracks.map(t => a.viaTube(t))).toEqual([false, true, false, false, false, false]); a.full = true; expect(s.tracks.map(t => a.viaTube(t))).toEqual([true, true, false, false, true, true]);
  });
  it('试听换成自己的整面文件以后，不再当 30 秒试听', () => { const { s, a } = make(); spread(s, 'blob:x', 2, 900); expect(s.tracks.some(t => t.clip || a.takes(t))).toBe(false); });
  it('从试听停下的 0:30 接；唱针放在中间的，从那之后 30 秒接；没有试听、后面没剩什么的从头', () => { const { a } = make(); expect([0, 1, 4, 5].map(i => a.resume(i))).toEqual([30, 0, 30, 30]); a.anchor(0, 100); expect([0, 5].map(i => a.resume(i))).toEqual([130, 30]); a.anchor(0, 174); expect(a.resume(0)).toBe(0); });
  it('能接整首的歌，槽里按整首的长度走；改成只听试听，就按 30 秒试听或原来的长度走', () => {
    const { s, a, d } = make(); expect(d.groove!.bands.map(b => b.play).slice(0, 2)).toEqual([204, 200]); a.offer = false; a.relay(); expect(s.tracks[0].audioDuration).toBe(200);
  });
  it('在小窗里按了播放：唱臂刚要抬、还没离开盘面的那一帧（高刷新率屏幕），不把视频拉回唱针那里', () => {
    const { s, a, d } = make(), asked: (number | undefined)[] = []; d.armR = radiusFor(d.groove!, 0, 1); d.lift = 0; d.cueUp = false; d.motor = true; d.rpm = 100 / 3; expect(d.down && d.playing).toBe(true);
    a.tube = { loud() {}, prepare() {}, settle() {}, length: 0, follow: (c: unknown, at: number) => { asked.push(c ? at : undefined); return undefined; } } as unknown as Tube; a.full = a.lead = true; d.moveTo(radiusFor(d.groove!, 0, 30), true);
    for (let i = 0; i < 1200 && (d.job || !d.down); i++) { d.step(1 / 240); a.tick(d); } expect(s.tracks[0].video).toBeTruthy(); expect(asked.filter(x => x !== undefined && x < 29)).toEqual([]); for (let i = 0; i < 5; i++) { d.step(1 / 240); a.tick(d); } expect(asked.at(-1)).toBeGreaterThan(29);
  });
  it.each([['自己的音频', 3], ['只有试听', 2], ['有视频有试听', 0]])('画面卡很久，唱针跟到声音那里，下一帧再慢也不去拨声音：%s', (_, i) => {
    const { a, d } = make(), par = { gain: { value: 0, setTargetAtTime() {} } }, set: number[] = []; let t = 0; const el = { get currentTime() { return t; }, set currentTime(v) { set.push(v); t = v; }, paused: true, ended: false, seeking: false, readyState: 4, duration: 30, error: null, play() { this.paused = false; return Promise.resolve(); }, pause() { this.paused = true; } };
    Object.assign(a, { ctx: { currentTime: 0 }, master: par, foley: par }); (a as unknown as { voices: Map<number, unknown> }).voices.set(i, { el, gain: par, from: 0 });
    d.armR = radiusFor(d.groove!, i, 0) - 1e-6; d.lift = 0; d.cueUp = false; d.motor = true; d.rpm = 100 / 3; const frame = (real: number, seen = real) => { t += real; a.live = true; for (let l = seen; l > 1e-6; l -= 1 / 30) { d.step(Math.min(l, 1 / 30)); a.tick(d); } a.live = false; a.align(d); };
    frame(0, 1 / 30); for (let k = 0; k < 30; k++) frame(1 / 30); set.length = 0; expect(el.paused).toBe(false); frame(2.4, 0.5); for (let k = 0; k < 6; k++) frame(0.5); frame(1.8, 0.5); for (let k = 0; k < 6; k++) frame(0.45); expect(set).toEqual([]); expect(t).toBeGreaterThan(8);
  });
  it('小窗跟的是唱针底下那首；唱臂在路上时，跟正要落到的那首', () => {
    const { a, d } = make(), g = d.groove!; expect(a.ahead(d)).toBe(0); d.armR = radiusFor(g, 2, 50); expect(a.ahead(d)).toBe(2); d.moveTo(radiusFor(g, 4, 0) + 0.005, true); expect(a.ahead(d)).toBe(4); d.job = null; d.armR = g.end - 0.01; expect(a.ahead(d)).toBe(-1);
  });
});
