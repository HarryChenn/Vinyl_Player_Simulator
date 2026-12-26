import { describe, expect, it } from 'vitest';
import { parseVinylLook, parseSize, parseRpm, parseWeight } from '../src/catalog/parseVinyl';
import { advance, buildGroove, radiusFor, spotAt } from '../src/audio/groove';
import { picks } from '../src/catalog/picks';
const PICKS = await picks();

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
    expect(['Blue Light', 'Blue (Light)', 'Light Blue'].map(t => parseVinylLook(t).colors[0])).toEqual(['#8fc1e3', '#8fc1e3', '#8fc1e3']); expect(parseVinylLook('Blue (Dark)').colors).toEqual(['#17254f']); expect(parseVinylLook('Red, Light Blue').colors).toEqual(['#b9151f', '#8fc1e3']); expect(parseVinylLook('Red Dark Green Marble').colors[0]).toBe('#b9151f');
    expect(parseVinylLook('Blue and White Splatter on Clear').colors).toEqual(['#dfe6e4', '#1d57ab', '#f1efe9']); expect(parseVinylLook('Lavender Marbled').colors).toEqual(['#a68fd0', '#534868']);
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

describe('精选目录', () => {
  it('编号唯一，每张碟都有成对的面', () => {
    const ids = PICKS.flatMap(a => a.pressings.map(p => p.id));
    expect(new Set(ids).size).toBe(ids.length);
    for (const p of PICKS.flatMap(a => a.pressings)) { expect(p.sides.length % 2).toBe(0); expect(p.sides.length).toBeGreaterThan(0); for (const s of p.sides) { expect(s.tracks.length).toBeGreaterThan(0); for (const t of s.tracks) expect(t.duration, t.title).toBeGreaterThan(5); } }
  });
  it('每面时长放得下，版本够挑，有彩胶、7 寸和 78 转', () => {
    for (const a of PICKS) { expect(a.pressings.length, a.title).toBeGreaterThan(0); expect(a.apple!.id).toBeGreaterThan(0); for (const p of a.pressings) for (const s of p.sides) expect(s.tracks.reduce((n, t) => n + t.duration, 0), `${a.title} ${p.id} ${s.name}`).toBeLessThan(p.size === 12 ? 2000 : p.rpm === 33 ? 900 : 420); }
    const ps = PICKS.flatMap(a => a.pressings); expect(new Set(ps.map(p => p.look.style)).size).toBeGreaterThan(4); expect(ps.some(p => p.size === 7)).toBe(true); expect(ps.some(p => p.rpm === 78 && p.packaging === 'paper')).toBe(true);
  });
});

import { Deck, armAngle, armRadius, REST_R } from '../src/audio/deck';
describe('唱机', () => {
  const g = buildGroove({ name: 'A', tracks: [{ id: 'a', title: '', duration: 240 }] }, 12);
  const run = (d: Deck, s: number) => { for (let i = 0; i < s * 60; i++) d.step(1 / 60); };
  it('臂角与半径互逆', () => { for (const r of [0.55, 1, 1.46, REST_R]) expect(armRadius(armAngle(r))).toBeCloseTo(r, 6); });
  it('启停有惯性，到速了才出声，电机一停就停', () => {
    const d = new Deck(); d.motor = true; run(d, 0.2); expect(d.rpm).toBeLessThan(20); expect(d.playing).toBe(false); run(d, 1); expect(d.playing).toBe(true); d.spin = 80; run(d, 1); expect(d.rpm).toBeCloseTo(100 / 3); d.speed = 78; run(d, 3); expect(d.rpm).toBe(80); d.spin = undefined; run(d, 1); expect(d.rpm).toBe(78);
    d.speed = 45; run(d, 1); expect(d.rpm).toBeCloseTo(45, 5); expect(d.playing).toBe(true); d.motor = false; run(d, 0.2); expect(d.playing).toBe(false); d.motor = true; run(d, 1); d.motor = false; run(d, 0.3); expect(d.rpm).toBeGreaterThan(20); run(d, 2); expect(d.rpm).toBe(0);
  });
  it('自动放针后能播，没转时针不走', () => {
    const d = new Deck(); d.groove = g; d.moveTo(1.48, true); run(d, 12); expect(d.down).toBe(true); const r = d.armR; run(d, 5); expect(d.armR).toBe(r);
    d.motor = true; run(d, 30); expect(d.spot.zone).toBe('track'); run(d, 260); expect(d.spot.zone).toBe('locked'); d.park(); run(d, 12); expect(d.atRest).toBe(true);
  });
  it('音乐按原速放：转速选错、换机型都不变速，手按着唱片就停在原处', () => {
    for (const speed of [33, 45, 78] as const) { const d = new Deck(); d.groove = g; d.speed = speed; d.motor = true; run(d, 3); d.armR = 1.3; d.cueUp = false; run(d, 3); const t0 = d.spot.time; run(d, 20); expect(d.spot.time - t0).toBeCloseTo(20, 1); d.touch(true); const r = d.armR; for (let i = 0; i < 60; i++) { d.push(0.2); d.step(1 / 60); } expect(d.armR).toBe(r); d.touch(false); run(d, 5); expect(d.armR).toBeLessThan(r); }
  });
  it('没有唱片的位置不能落针', () => { const d = new Deck(); d.armR = 1.2; expect(d.setCue(false)).toBe(false); d.groove = g; expect(d.setCue(false)).toBe(true); });
});

import { toPressing, toSides } from '../src/catalog/musicbrainz';
import { discogsSides, fromFormat } from '../src/catalog/discogs';
import { matchFiles } from '../src/catalog/localAudio';
import { PULL, reach, ritualPose, unease } from '../src/scene/ritual';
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
    expect(fromFormat(b, 'LP, Violet, Amber Translucent', 'Violet, Amber Translucent', ['Violet', 'Amber Translucent']).looks!.map(l => l.style)).toEqual(['solid', 'translucent']); expect(fromFormat(b, 'LP, Half-Speed Mastered', 'Half-Speed Mastered').look.style).toBe('black');
    const say = (t: string) => fromFormat(b, `LP, ${t}`, t).look; expect(say('White "360 Sound"').style).toBe('black'); expect(say('Blue Labels, 180g').style).toBe('black'); expect(say('Blue Backsleeve').style).toBe('black'); expect(say('Red [Ruby Red], Textured Sleeve').text).toBe('Red [Ruby Red]');
    expect(fromFormat({ ...b, country: 'US' }, '10", 78 RPM, Shellac', '')).toMatchObject({ size: 10, rpm: 78, packaging: 'paper' });
    const old = (f: string) => { const p = fromFormat({ ...b, country: 'US' }, f + ', Shellac', ''); return [p.rpm, p.spin]; }; expect([old('10", 80 RPM'), old('82 RPM, 12", Single Sided'), old('10"'), old('7", 45 RPM'), old('10", 33 ⅓ RPM'), old('12", 33 ⅓ RPM, 78 RPM')]).toEqual([[78, 80], [78, 82], [78, undefined], [45, undefined], [33, undefined], [78, undefined]]); expect(fromFormat({ ...b, country: 'US' }, '10", 80 RPM', '').spin).toBeUndefined();
    expect(fromFormat({ ...b, country: 'Japan' }, '7", 45 RPM, Single', '').largeHole).toBe(true);
    const e = (position: string, title: string, type_ = 'track', sub_tracks?: never) => ({ position, title, type_, duration: '1:00', sub_tracks }); expect(discogsSides([e('A1', 'a'), e('B', 'b'), e('CD1-1', 'a'), e('1', 'x')]).map(s => s.name + s.tracks.length)).toEqual(['A1', 'B1']);
    expect(discogsSides([e('', '组曲', 'index', [e('A1a', 'x'), e('A1b', 'y')] as never), e('B1', 'z')]).map(s => s.tracks.length)).toEqual([2, 1]);
    expect(discogsSides([{ position: 'A1', type_: 'track', title: 'a', duration: '3:05' }, { position: 'B1', type_: 'track', title: 'b', duration: '' }]).map(s => s.tracks[0].duration)).toEqual([185, 210]);
  });
  it('音频文件匹配', () => { expect(matchFiles(['02 beta.mp3', '01 alpha.mp3', '10 x.mp3', '9 y.mp3'], ['Alpha', 'Beta', 'Gamma', 'Delta'])).toEqual([1, 0, 3, 2]); });
});
describe('仪式时间轴', () => {
  const at = (T: number, flip = 0) => ritualPose({ T, flip, gate: 0, yaw: 0, pitch: 0, platter: 1, R: 1.508, aspect: 1.6 });
  it('全程连续，不跳变', () => { let q = at(0); for (let T = 0.005; T <= 3; T += 0.005) { const n = at(T); for (const k of ['sleeve', 'inner', 'disc'] as const) { expect(n[k].p.distanceTo(q[k].p), `${k}@${T.toFixed(3)}`).toBeLessThan(0.15); expect(n[k].q.angleTo(q[k].q), `${k}@${T.toFixed(3)}`).toBeLessThan(0.12); } q = n; } });
  it('结束时平放在主轴上，翻面后仍然平', () => { for (const f of [0, Math.PI]) { const d = at(3, f).disc; expect(Math.hypot(d.p.x, d.p.z)).toBeLessThan(1e-6); expect(d.p.y).toBeCloseTo(1.311, 2); } });
  it('抽多少走多少，手里的位置能反推进度', () => { for (const y of [0, 0.2, 0.5, 0.9, 1]) { const x = unease(y); expect(x * x * (3 - 2 * x)).toBeCloseTo(y, 6); } expect(at(PULL).inner.p.x - at(0).inner.p.x).toBeCloseTo(reach(1.508), 5); expect(at(1 + PULL).disc.p.x - at(1).disc.p.x).toBeCloseTo(reach(1.508), 5); });
  it('拿着唱片时跟着手偏，放到盘上就不偏了', () => { const s = (T: number) => ritualPose({ T, flip: 0, gate: 0, yaw: 0, pitch: 0, platter: 1, R: 1.508, aspect: 1.6, shift: [0.8, 0.3] }).disc.p; expect(s(2).x - at(2).disc.p.x).toBeCloseTo(0.8); expect(s(2).y - at(2).disc.p.y).toBeCloseTo(0.3); expect(s(1 + PULL).x).toBeCloseTo(at(1 + PULL).disc.p.x); expect(s(3).x).toBeCloseTo(0); });
  it('抽内袋时唱片一直在袋里', () => { for (const T of [0, 0.4, 0.9]) expect(at(T).disc.p.distanceTo(at(T).inner.p)).toBeLessThan(1e-6); });
});

describe('机型', () => {
  const g = buildGroove({ name: 'A', tracks: [{ id: 'a', title: '', duration: 60 }] }, 7), run = (d: Deck, s: number) => { for (let i = 0; i < s * 60; i++) d.step(1 / 60); };
  it('全自动：放完一面自己归位停转', () => { const d = new Deck(); d.groove = g; d.autoReturn = true; d.motor = true; d.moveTo(0.85, true); run(d, 110); expect(d.atRest).toBe(true); expect(d.motor).toBe(false); });
});

import { codeOf, countryName } from '../src/catalog/country';
import { pickPreviews } from '../src/catalog/apple';
import { paletteFrom } from '../src/scene/art';
describe('国家与试听', () => {
  it('国家名', () => { setLang('zh'); expect(['XE', 'JP', 'US', 'Japan', 'UK, Europe & US', 'USA & Canada', '日本', ''].map(countryName)).toEqual(['欧洲', '日本', '美国', '日本', '英国、欧洲、美国', '美国、加拿大', '日本', '']); });
  it('国名换代码：跳过停用的旧代码', () => expect(['Germany', 'UK', 'US', 'France', 'Russia', 'Vietnam', 'Yugoslavia', 'Europe', 'UK & Europe', 'Japan'].map(codeOf)).toEqual(['DE', 'GB', 'US', 'FR', 'RU', 'VN', undefined, undefined, 'GB', 'JP']));
  it('混音、现场和原版分得清：有一样的就用一样的，只有别的版本时标出来', () => {
    const s = (t: string, c = 'Single') => ({ trackName: t, artistName: 'Band', collectionName: c, collectionViewUrl: '', previewUrl: t, trackTimeMillis: 200000 }), go = (have: string[], want: string[], exact: boolean | 'any' = 'any') => { const r = pickPreviews(have.map(x => s(x)), { title: 'Single', artist: 'Band' }, want, exact); return r.urls.map((u, i) => (u ?? '-') + (u && r.other[i] ? ' *' : '')); };
    expect(go(['Heart', 'Heart (Dub Mix)'], ['Heart (Dub Mix)', 'Heart'])).toEqual(['Heart (Dub Mix)', 'Heart']); expect(go(['Heart'], ['Heart (Dub)', 'Heart'])).toEqual(['-', 'Heart']); expect(go(['Heart'], ['Heart (Extended Remix)'])).toEqual(['Heart *']);
    expect(go(['Heart (Live)', 'Heart (2011 Remaster)'], ['Heart'])).toEqual(['Heart (2011 Remaster)']); expect(go(['Heart (Live)'], ['Heart'])).toEqual(['Heart (Live) *']); expect(go(['Heart (Live)'], ['Heart'], true)).toEqual(['Heart (Live)']); expect(go(['Heart - Single Version'], ['Heart (Album Version)'])).toEqual(['Heart - Single Version']);
  });
  it('试听只收曲名对得上的，优先同名专辑', () => {
    const s = (trackName: string, collectionName: string, previewUrl?: string, artistName = 'X') => ({ trackName, collectionName, previewUrl, artistName, collectionViewUrl: 'L' + collectionName }), al = { title: 'Album', artist: 'X' };
    expect(pickPreviews([s('Alpha', 'Live', 'x'), s('Alpha (Remastered)', 'Album (Deluxe)', 'a'), s('Other', 'Album', 'o')], al, ['Alpha', 'Beta'])).toMatchObject({ urls: ['a', undefined], link: 'LAlbum (Deluxe)' });
    expect(pickPreviews([s('Alpha', 'Hits', 'x', 'Someone Else')], al, ['Alpha']).urls).toEqual([undefined]);
  });
  it('试听：双语曲名、短曲名不误配，同一张专辑按顺序补位', () => {
    const s = (trackName: string, i: number) => ({ trackName, collectionName: 'Z', previewUrl: `${i}`, artistName: 'X', collectionViewUrl: 'L' }), al = { title: 'Z', artist: 'X' };
    expect(pickPreviews([s('プラスティック・ラヴ', 0), s('もう一度', 1)], al, ['もう一度 = Once Again', 'プラスティック・ラヴ = Plastic Love']).urls).toEqual(['1', '0']);
    expect(pickPreviews([s('Sometimes', 0), s('Time', 1)], al, ['Time']).urls).toEqual(['1']);
    const art = { ...s('Time', 1), artworkUrl100: 'https://x/100x100bb.jpg' }; expect([pickPreviews([{ ...art, collectionName: 'Best Of' }], al, ['Time']).cover, pickPreviews([{ ...art, collectionName: al.title, artistName: 'Someone Else' }], al, ['Time']).cover, pickPreviews([{ ...art, collectionName: al.title, artistName: al.artist }], al, ['Time']).cover]).toEqual([undefined, undefined, 'https://x/1200x1200bb.jpg']);
    // 按顺序补：大半对上了的、两边文字不同的才补；两首的单曲换了 B 面，不能硬配
    expect(pickPreviews([s('Uno', 0), s('Dos', 1), s('Tres', 2), s('Cuatro', 3)], al, ['One', 'Dos', 'Tres', 'Cuatro'], true).urls).toEqual(['0', '1', '2', '3']); expect(pickPreviews([s('Uno', 0), s('Dos', 1)], al, ['One', 'Dos'], true).urls).toEqual([undefined, '1']);
    expect(pickPreviews([s('夏', 0), s('Winter', 1)], al, ['Natsu', 'Winter'], true).urls).toEqual(['0', '1']);
    expect(pickPreviews([s('Uno', 0), s('Dos', 1)], al, ['One', 'Dos']).urls).toEqual([undefined, '1']);
  });
  it('封面取色：最多的在前，留住少量的鲜艳色', () => { const px = [...Array(90).fill([10, 12, 40, 255]), ...Array(10).fill([230, 40, 30, 255])].flat(); const c = paletteFrom(px); expect(c.slice(0, 2)).toEqual(['#0a0c28', '#e6281e']); });
});

import { getLang, L, setLang, tr } from '../src/i18n';
import { TURNTABLES } from '../src/scene/turntables';
describe('双语与直接操作', () => {
  it('精选目录和机型的中文说明都有英文', () => {
    const was = getLang(); setLang('en'); const cjk = /[\u4e00-\u9fff]/;
    for (const s of [...PICKS.map(a => a.genre), ...PICKS.flatMap(a => a.pressings.flatMap(p => p.assumed ?? [])), ...TURNTABLES.map(t => t.name)]) expect(tr(s)).not.toMatch(cjk);
    expect(countryName('JP')).toBe('Japan'); expect(L('中', 'en')).toBe('en'); setLang(was);
  });
  const g = buildGroove({ name: 'A', tracks: [{ id: 'a', title: '', duration: 60 }] }, 7), run = (d: Deck, s: number) => { for (let i = 0; i < s * 60; i++) d.step(1 / 60); };
  it('手拖唱臂到唱片上，松手就落针；放回臂托不落', () => { const d = new Deck(); d.groove = g; d.motor = true; d.grab(); run(d, 0.5); d.drag(0.8); d.release(); run(d, 2); expect(d.down).toBe(true); d.grab(); run(d, 0.5); d.drag(1.9); d.release(); expect(d.atRest).toBe(true); expect(d.cueUp).toBe(true); });
  it('提臂自动开转的机型，放回就停', () => { const d = new Deck(); d.groove = g; d.autoStart = true; d.grab(); run(d, 0.5); d.drag(1.5); expect(d.motor).toBe(true); d.drag(2); d.release(); expect(d.motor).toBe(false); });
  it('手拨唱盘：跟着手转，松手靠惯性慢慢停', () => {
    const d = new Deck(); d.touch(true); for (let i = 0; i < 60; i++) { d.push(Math.PI / 60); d.step(1 / 60); } expect(d.angle).toBeCloseTo(Math.PI, 5); expect(d.rpm).toBeCloseTo(30, 0);
    d.touch(false); run(d, 1); expect(d.rpm).toBeGreaterThan(12); run(d, 3); expect(d.rpm).toBe(0);
    d.touch(true); for (let i = 0; i < 30; i++) { d.push(-Math.PI / 60); d.step(1 / 60); } expect(d.rpm).toBeLessThan(-25);
  });
  it('手按住唱片，唱盘停住，松开继续', () => { const d = new Deck(); d.motor = true; run(d, 2); d.touch(true); run(d, 1); expect(d.rpm).toBe(0); d.touch(false); run(d, 2); expect(d.rpm).toBeCloseTo(100 / 3, 3); });
});

import { strobeAngle } from '../src/audio/deck';
it('频闪：转速准时 180 点那排不动，慢了就漂', () => {
  const drift = (speed: 33 | 45, up = 62) => { const d = new Deck(); d.speed = speed; d.up = up; d.motor = true; run2(d, 4); const pat = () => { const x = strobeAngle(d.angle, d.rpm, d.time, speed) * 180 / Math.PI / 2; return x - Math.floor(x); }; const a = pat(); run2(d, 0.35); const e = Math.abs(pat() - a); return Math.min(e, 1 - e); };
  const run2 = (d: Deck, s: number) => { for (let i = 0; i < Math.round(s * 60); i++) d.step(1 / 60); };
  expect(drift(33)).toBeLessThan(0.02); expect(drift(45)).toBeLessThan(0.02); expect(drift(33, 8)).toBeGreaterThan(0.1);
});
