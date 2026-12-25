import { describe, expect, it } from 'vitest';
import { parseVinylLook, parseSize, parseRpm, parseWeight } from '../src/catalog/parseVinyl';
import { advance, buildGroove, radiusFor, spotAt } from '../src/audio/groove';
import { DEMO } from '../src/catalog/demo';

describe('胶色解析', () => {
  const cases: [string | undefined, string, number][] = [
    [undefined, 'black', 1], ['180 Gram', 'black', 1], ['Red', 'solid', 1], ['Red Translucent', 'translucent', 0.74], ['Clear', 'clear', 0.18],
    ['Clear With Red Splatter', 'splatter', 0.7], ['Blue & White Marbled', 'marble', 1], ['Picture Disc', 'picture', 1], ['Glow In The Dark', 'glow', 1],
    ['Half Red Half Black', 'half', 1], ['Tri-Color Stripe', 'tri', 1], ['Smoke', 'smoke', 0.72], ['Transparent Green', 'translucent', 0.74],
  ];
  it.each(cases)('%s → %s', (t, style, op) => { const l = parseVinylLook(t); expect(l.style).toBe(style); expect(l.opacity).toBe(op); });
  it('颜色按出现顺序，长词优先', () => {
    expect(parseVinylLook('Light Blue and Pink Splatter').colors).toEqual(['#8fc1e3', '#e58aa6']);
    expect(parseVinylLook('Transparent Green').colors).toEqual(['#17764a']);
  });
  it('尺寸、转速、克重', () => {
    expect(parseSize('7", 45 RPM')).toBe(7); expect(parseSize('10" Vinyl')).toBe(10); expect(parseSize('LP')).toBe(12);
    expect(parseRpm('LP, 45 RPM', 12)).toBe(45); expect(parseRpm('', 7)).toBe(45); expect(parseRpm('33 ⅓ RPM', 12)).toBe(33);
    expect(parseWeight('Reissue, 180g')).toBe(180); expect(parseWeight('1980')).toBeUndefined();
  });
});

describe('沟槽', () => {
  const side = { name: 'A', tracks: [300, 200, 400].map((d, i) => ({ id: `${i}`, title: '', duration: d })) };
  const g = buildGroove(side, 12);
  it('半径与时间互逆', () => {
    for (const [t, s] of [[0, 10], [1, 100], [2, 399]]) {
      const p = spotAt(g, radiusFor(g, t, s));
      expect(p.track).toBe(t); expect(p.time).toBeCloseTo(s, 3);
    }
  });
  it('从外圈一路走到尾槽并停住', () => {
    let r = g.dims.radius - 0.005, t = 0; const seen = new Set<string>();
    while (t < 2000) { r = advance(g, r, 0.5); seen.add(spotAt(g, r).zone + spotAt(g, r).track); t += 0.5; }
    expect(spotAt(g, r).zone).toBe('locked');
    for (const k of ['track0', 'track1', 'track2']) expect(seen).toContain(k);
  });
  it('大步长与小步长结果一致', () => {
    let a = g.dims.outer; for (let i = 0; i < 6000; i++) a = advance(g, a, 0.1);
    expect(a).toBeCloseTo(advance(g, g.dims.outer, 600), 4);
  });
  it('试听片段按自己的时长走完整条曲目', () => {
    const p = buildGroove({ name: 'A', tracks: [{ id: 'x', title: '', duration: 240, audioDuration: 30 }] }, 12);
    expect(advance(p, p.dims.outer, 15)).toBeCloseTo((p.bands[0].r0 + p.bands[0].r1) / 2, 4);
  });
});

describe('示例目录', () => {
  it('编号唯一，每张碟都有成对的面', () => {
    const ids = DEMO.flatMap(a => a.pressings.map(p => p.id));
    expect(new Set(ids).size).toBe(ids.length);
    for (const p of DEMO.flatMap(a => a.pressings)) { expect(p.sides.length % 2).toBe(0); expect(p.sides.length).toBeGreaterThan(0); for (const s of p.sides) expect(s.tracks.length).toBeGreaterThan(0); }
  });
});

import { Deck, armAngle, armRadius, REST_R } from '../src/audio/deck';
describe('唱机', () => {
  const g = buildGroove({ name: 'A', tracks: [{ id: 'a', title: '', duration: 240 }] }, 12);
  const run = (d: Deck, s: number) => { for (let i = 0; i < s * 60; i++) d.step(1 / 60); };
  it('臂角与半径互逆', () => { for (const r of [0.55, 1, 1.46, REST_R]) expect(armRadius(armAngle(r))).toBeCloseTo(r, 6); });
  it('启停有惯性，45 转放 33 转唱片会变快', () => {
    const d = new Deck(); d.motor = true; run(d, 0.2); expect(d.rpm).toBeLessThan(20); run(d, 1); expect(d.rate).toBeCloseTo(1, 5);
    d.speed = 45; run(d, 1); expect(d.rate).toBeCloseTo(1.35, 5); d.motor = false; run(d, 0.3); expect(d.rpm).toBeGreaterThan(20); run(d, 2); expect(d.rpm).toBe(0);
  });
  it('自动放针后能播，没转时针不走', () => {
    const d = new Deck(); d.groove = g; d.moveTo(1.48, true); run(d, 12); expect(d.down).toBe(true); const r = d.armR; run(d, 5); expect(d.armR).toBe(r);
    d.motor = true; run(d, 30); expect(d.spot.zone).toBe('track'); run(d, 260); expect(d.spot.zone).toBe('locked'); d.park(); run(d, 12); expect(d.atRest).toBe(true);
  });
  it('没有唱片的位置不能落针', () => { const d = new Deck(); d.armR = 1.2; expect(d.setCue(false)).toBe(false); d.groove = g; expect(d.setCue(false)).toBe(true); });
});

import { toPressing, toSides } from '../src/catalog/musicbrainz';
import { discogsSides, fromFormat } from '../src/catalog/discogs';
import { matchFiles } from '../src/catalog/localAudio';
import { ritualPose } from '../src/scene/ritual';
describe('外部数据转换', () => {
  it('MusicBrainz：过滤非黑胶，标出补全的字段', () => {
    expect(toPressing({ id: '1', title: 'x', media: [{ format: 'CD' }] })).toBeNull();
    const p = toPressing({ id: '2', title: 'x', date: '2019-04-01', disambiguation: 'red translucent, 180g', packaging: 'Gatefold Cover', media: [{ format: '12" Vinyl' }] })!;
    expect([p.look.style, p.weight, p.packaging, p.year]).toEqual(['translucent', 180, 'gatefold', '2019']); expect(p.assumed).toEqual(['转速']);
  });
  it('分面：有字母按字母，没有就按时长对半', () => {
    const t = (number: string, length = 200000) => ({ id: number, title: number, number, length });
    expect(toSides([{ tracks: [t('A1'), t('A2'), t('B1')] }]).map(s => s.tracks.length)).toEqual([2, 1]);
    expect(toSides([{ tracks: [t('1'), t('2'), t('3'), t('4')] }]).map(s => s.tracks.length)).toEqual([2, 2]);
  });
  it('Discogs 格式文字', () => {
    const p = fromFormat({ id: '1', year: '', country: '', label: '', catno: '' }, 'LP, Album, Reissue, Gatefold, 180g, Red Splatter'); expect([p.look.style, p.weight, p.packaging, p.size]).toEqual(['splatter', 180, 'gatefold', 12]);
    const b = { id: '1', year: '', country: '', label: '', catno: '' };
    expect(fromFormat(b, 'LP, Test Pressing, White Label').look.style).toBe('black');
    const c = fromFormat(b, 'Clear/Blue Swirl, 180g, LP, Album', 'Clear/Blue Swirl, 180g'); expect([c.look.style, c.look.text, c.weight]).toEqual(['swirl', 'Clear/Blue Swirl', 180]);
    expect(discogsSides([{ position: 'A1', type_: 'track', title: 'a', duration: '3:05' }, { position: 'B1', type_: 'track', title: 'b', duration: '' }]).map(s => s.tracks[0].duration)).toEqual([185, 210]);
  });
  it('音频文件匹配', () => { expect(matchFiles(['02 beta.mp3', '01 alpha.mp3', '10 x.mp3', '9 y.mp3'], ['Alpha', 'Beta', 'Gamma', 'Delta'])).toEqual([1, 0, 3, 2]); });
});
describe('仪式时间轴', () => {
  const at = (T: number, flip = 0) => ritualPose({ T, flip, gate: 0, yaw: 0, pitch: 0, platter: 1, size: 12, aspect: 1.6 });
  it('全程连续，不跳变', () => { let q = at(0); for (let T = 0.005; T <= 3; T += 0.005) { const n = at(T); for (const k of ['sleeve', 'inner', 'disc'] as const) { expect(n[k].p.distanceTo(q[k].p), `${k}@${T.toFixed(3)}`).toBeLessThan(0.12); expect(n[k].q.angleTo(q[k].q), `${k}@${T.toFixed(3)}`).toBeLessThan(0.12); } q = n; } });
  it('结束时平放在主轴上，翻面后仍然平', () => { for (const f of [0, Math.PI]) { const d = at(3, f).disc; expect(Math.hypot(d.p.x, d.p.z)).toBeLessThan(1e-6); expect(d.p.y).toBeCloseTo(1.311, 2); } });
  it('抽内袋时唱片一直在袋里', () => { for (const T of [0, 0.4, 0.9]) expect(at(T).disc.p.distanceTo(at(T).inner.p)).toBeLessThan(1e-6); });
});

import { synthesize } from '../src/audio/synth';
describe('示例乐曲合成', () => {
  it.each(['jazz', 'synth', 'ambient', 'rock', 'bossa', 'beats', 'rag'])('%s：有声、不爆音、可重复', name => {
    const a = synthesize(`${name}:t1`, 16000); let sum = 0, peak = 0; for (const x of a.L) { sum += x * x; peak = Math.max(peak, Math.abs(x)); }
    expect(Number.isFinite(sum)).toBe(true); expect(Math.sqrt(sum / a.L.length)).toBeGreaterThan(0.03); expect(peak).toBeLessThan(0.9);
    expect(synthesize(`${name}:t1`, 16000).L[20000]).toBe(a.L[20000]);
  });
});

describe('机型与划痕', () => {
  const g = buildGroove({ name: 'A', tracks: [{ id: 'a', title: '', duration: 60 }] }, 7), run = (d: Deck, s: number) => { for (let i = 0; i < s * 60; i++) d.step(1 / 60); };
  it('全自动：放完一面自己归位停转', () => { const d = new Deck(); d.groove = g; d.autoReturn = true; d.motor = true; d.moveTo(0.85, true); run(d, 110); expect(d.atRest).toBe(true); expect(d.motor).toBe(false); });
  it('划痕会让针跳回一圈，次数用完后继续', () => {
    const d = new Deck(); d.groove = g; d.motor = true; const b = g.bands[0], r = (b.r0 + b.r1) / 2; d.scratches = [{ r, left: 3 }]; let n = 0; d.onSkip = () => { n++; }; d.moveTo(0.85, true); run(d, 60); expect(n).toBe(3); expect(d.armR).toBeLessThan(r); });
});

import { countryName } from '../src/catalog/country';
import { pickPreviews } from '../src/catalog/previews';
describe('国家与试听', () => {
  it('国家名', () => { setLang('zh'); expect(['XE', 'JP', 'US', 'Japan', 'UK, Europe & US', 'USA & Canada', '日本', ''].map(countryName)).toEqual(['欧洲', '日本', '美国', '日本', '英国、欧洲、美国', '美国、加拿大', '日本', '']); });
  it('试听只收曲名对得上的，优先同名专辑', () => {
    const s = (trackName: string, collectionName: string, previewUrl?: string) => ({ trackName, collectionName, previewUrl, artistName: '', collectionViewUrl: 'L' + collectionName });
    expect(pickPreviews([s('Alpha', 'Live', 'x'), s('Alpha (Remastered)', 'Album (Deluxe)', 'a'), s('Other', 'Album', 'o')], 'Album', ['Alpha', 'Beta'])).toEqual({ urls: ['a', undefined], link: 'LAlbum (Deluxe)' });
  });
});

import { CARTRIDGES, innerDistortion } from '../src/audio/cartridges';
it('唱头：越靠内圈失真越大，细针更小', () => {
  for (const c of Object.values(CARTRIDGES)) expect(innerDistortion(c, 0.65)).toBeGreaterThan(innerDistortion(c, 1.1));
  expect(innerDistortion(CARTRIDGES.coil, 0.65)).toBeLessThan(innerDistortion(CARTRIDGES.conical, 0.65));
});

import { DEMO as ALL } from '../src/catalog/demo';
import { getLang, L, setLang, tr } from '../src/i18n';
import { TURNTABLES } from '../src/scene/turntables';
describe('双语与直接操作', () => {
  it('示例目录和机型的中文说明都有英文', () => {
    const was = getLang(); setLang('en'); const cjk = /[\u4e00-\u9fff]/;
    for (const s of [...ALL.flatMap(a => [a.genre, ...a.pressings.map(p => p.notes ?? '')]), ...TURNTABLES.map(t => t.name)]) expect(tr(s)).not.toMatch(cjk);
    expect(countryName('JP')).toBe('Japan'); expect(L('中', 'en')).toBe('en'); setLang(was);
  });
  const g = buildGroove({ name: 'A', tracks: [{ id: 'a', title: '', duration: 60 }] }, 7), run = (d: Deck, s: number) => { for (let i = 0; i < s * 60; i++) d.step(1 / 60); };
  it('手拖唱臂到唱片上，松手就落针；放回臂托不落', () => { const d = new Deck(); d.groove = g; d.motor = true; d.grab(); run(d, 0.5); d.drag(0.8); d.release(); run(d, 2); expect(d.down).toBe(true); d.grab(); run(d, 0.5); d.drag(1.9); d.release(); expect(d.atRest).toBe(true); expect(d.cueUp).toBe(true); });
  it('提臂自动开转的机型，放回就停', () => { const d = new Deck(); d.groove = g; d.autoStart = true; d.grab(); run(d, 0.5); d.drag(1.5); expect(d.motor).toBe(true); d.drag(2); d.release(); expect(d.motor).toBe(false); });
  it('手按住唱片，唱盘停住，松开继续', () => { const d = new Deck(); d.motor = true; run(d, 2); d.touch(true); run(d, 1); expect(d.rpm).toBe(0); d.touch(false); run(d, 2); expect(d.rpm).toBeCloseTo(100 / 3, 3); });
});

import { strobeAngle } from '../src/audio/deck';
it('频闪：转速准时 180 点那排不动，音高偏了就漂', () => {
  const drift = (pitch: number, speed: 33 | 45) => { const d = new Deck(); d.speed = speed; d.pitch = pitch; d.motor = true; run2(d, 4); const pat = () => { const x = strobeAngle(d.angle, d.rpm, d.time, speed) * 180 / Math.PI / 2; return x - Math.floor(x); }; const a = pat(); run2(d, 0.35); const e = Math.abs(pat() - a); return Math.min(e, 1 - e); };
  const run2 = (d: Deck, s: number) => { for (let i = 0; i < Math.round(s * 60); i++) d.step(1 / 60); };
  expect(drift(0, 33)).toBeLessThan(0.02); expect(drift(0, 45)).toBeLessThan(0.02); expect(drift(0.01, 33)).toBeGreaterThan(0.1);
});
