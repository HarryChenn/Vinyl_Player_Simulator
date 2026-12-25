import { describe, expect, it } from 'vitest';
import { listFrom, planFiles, spread } from '../src/catalog/localAudio';
import type { Side } from '../src/catalog/types';
const side = (name: string, ...ts: [string, number][]): Side => ({ name, tracks: ts.map(([title, duration], i) => ({ id: name + i, title, duration })) }), LP = () => [side('A', ['Alpha', 200], ['Beta', 300]), side('B', ['Gamma', 250], ['Delta', 250])];
describe('用自己的音频', () => {
  it('一首一个文件：先按歌名，再按顺序', () => { expect(planFiles(['02 beta.mp3', '01 alpha.mp3', '10 x.mp3', '9 y.mp3'], [300, 200, 250, 250], LP())).toEqual({ long: [], songs: [{ file: 1, side: 0, track: 0 }, { file: 0, side: 0, track: 1 }, { file: 3, side: 1, track: 0 }, { file: 2, side: 1, track: 1 }] }); });
  it('一面一个文件：看名字里写的哪一面，没写就按顺序', () => {
    const want = (a: number, b: number) => [{ file: a, side: 0, from: 0, dur: 510 }, { file: b, side: 1, from: 0, dur: 505 }];
    for (const [n, a, b] of [[['Side B.flac', 'Side A.flac'], 1, 0], [['album side 1.wav', 'album side 2.wav'], 0, 1], [['专辑 B面.mp3', '专辑 A面.mp3'], 1, 0], [['rip-2.wav', 'rip-1.wav'], 1, 0]] as [string[], number, number][]) { const p = planFiles(n, n.map((_, i) => i === a ? 510 : 505), LP()); expect(p.songs).toEqual([]); expect([...p.long].sort((x, y) => x.side - y.side)).toEqual(want(a, b)); }
    expect(planFiles(['whatever.mp3'], [505], LP()).long).toEqual([{ file: 0, side: 0, from: 0, dur: 505 }]);
  });
  it('整张一个文件：按各面的时长分段', () => { expect(planFiles(['Alpha (Full Album).mp3'], [1000], LP()).long).toEqual([{ file: 0, side: 0, from: 0, dur: 500 }, { file: 0, side: 1, from: 500, dur: 500 }]); });
  it('一面加几首混着给，也各归各位', () => { const p = planFiles(['Side A.wav', 'Delta.mp3'], [500, 250], LP()); expect(p.long).toEqual([{ file: 0, side: 0, from: 0, dur: 500 }]); expect(p.songs).toEqual([{ file: 1, side: 1, track: 1 }]); });
  it('整面分给每首：从第几秒起、放多长', () => { const [a] = LP(); a.tracks[1].audioUrl = 'mine'; spread(a, 'u', 10, 1000, true); expect(a.tracks.map(t => [t.audioUrl, t.audioFrom, t.audioDuration])).toEqual([['u', 10, 400], ['mine', undefined, undefined]]); spread(a, 'v', 0, 500); expect(a.tracks.map(t => [t.audioFrom, t.audioDuration])).toEqual([[0, 200], [200, 300]]); });
  it('没有曲目的唱片，拿文件名排曲目', () => {
    const x = listFrom(['B1 - Three.mp3', 'A2 Two.mp3', 'A1 One.mp3'], [100, 200, 0], 1); expect(x.sides.map(s => [s.name, s.tracks.map(t => t.title)])).toEqual([['A', ['One', 'Two']], ['B', ['Three']]]); expect(x.order).toEqual([2, 1, 0]);
    const y = listFrom(['02 Second.flac', '01. First.flac', '03_7 Seconds.flac', '99 Luftballons.mp3'], [200, 200, 200, 200], 1); expect(y.sides.map(s => s.tracks.map(t => t.title))).toEqual([['First', 'Second'], ['7 Seconds', 'Luftballons']]); expect(y.order).toEqual([1, 0, 2, 3]);
  });
});
