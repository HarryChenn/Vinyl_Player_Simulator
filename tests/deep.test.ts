// @ts-nocheck 用到 Node 的文件接口，工程里没有装它的类型
import { mkdtempSync, readFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { deepBy, deepRow, findDeep, findSongs } from '../src/catalog/deep';
import { binOf, Bytes, idOf, keyOf, put, wordsOf } from '../src/catalog/words';
import { pack } from '../tools/pack-find.mjs';

const MB = Buffer.from('0123456789abcdef0123456789abcdef', 'hex').toString('base64url');
const ROWS = [
  [101, 'Modal Soul', 'Nujabes', 2005, 1 << 5, MB, 'a', 9000], [102, 'Hydeout Productions 2nd Collection', 'Nujabes', 2007, 1 << 5, '', 'c', 2000], ['r555', 'Modal Test Pressing', 'Nujabes', 2006, 1 << 5, '', 's', 40],
  [103, '黒船', 'サディスティック・ミカ・バンド = Sadistic Mika Band', 1974, 1 << 16, '', 'a', 3000], [104, '黑船', '別人', 1980, 1 << 15, '', 'a', 12], [105, 'The The', 'The The', 1983, 1, '', 'a', 500], [106, "Ágætis Byrjun", 'Sigur Rós', 1999, 1, '', 'a', 30000], [107, 'Quiet Emotion', 'Naoko Gushima', 2018, 1 << 16, '', 'a', 900, '77'], [108, 'Mellow Medicine', 'Gushima N.', 2018, 1 << 16, '', 'a', 80, '77'],
  ...Array.from({ length: 7000 }, (_, i) => [1000 + i, `The Song ${i}`, `Artist ${i % 900}`, 1970 + i % 40, 1, '', 'a', 5 + i % 50]),
];
// 曲名索引：编号是收它的那张唱片
const SONGS = [[101, 'Feather', 'Nujabes', 0, 0, '', '', 9000, ''], [106, 'Svefn-g-englar', 'Sigur Rós', 0, 0, '', '', 30000, ''], [107, 'Candy', 'Naoko Gushima', 0, 0, '', '', 900, '77'], [105, 'The Feather Song', 'The The', 0, 0, '', '', 9000, ''], [103, '黒船', 'Sadistic Mika Band', 0, 0, '', '', 3000, ''], [104, 'Nujabes', '別人', 0, 0, '', '', 12, ''], [104, 'A Very Long Title That Has Feather Somewhere', '別人', 0, 0, '', '', 12, '']];
beforeAll(() => {
  const dir = mkdtempSync(join(tmpdir(), 'find-')); pack(ROWS, dir, JSON.parse(readFileSync('src/catalog/t2s.json', 'utf8')), 10, {}, new Map([['77', ['Naoko Gushima', '具島直子']]]));
  pack(SONGS, join(dir, 's'), JSON.parse(readFileSync('src/catalog/t2s.json', 'utf8')), 0, {}, new Map([['77', ['Naoko Gushima', '具島直子']]]));
  vi.stubGlobal('fetch', async (u: string) => { const f = join(dir, u.replace(/^find\//, '')); return existsSync(f) ? new Response(readFileSync(f)) : new Response('', { status: 404 }); });
});
const names = async (q: string) => (await findDeep(q)).map(e => e.a.title);

describe('分片名单', () => {
  it('切词：西文按空格，中日文两字一组', () => { expect(wordsOf('modal soul')).toEqual(['modal', 'soul']); expect(wordsOf('黑船乐队 live')).toEqual(['黑船', '船乐', '乐队', 'live']); expect(wordsOf('夜')).toEqual(['夜']); });
  it('同样开头的词在一个文件里', () => { expect(binOf('nujabes', 2048)).toBe(binOf('nuj', 2048)); expect(binOf('黑船', 2048)).toBe(binOf('黑', 2048)); expect(binOf('nujabes', 2048)).toBeLessThan(2048); });
  it('变长整数和编号来回不变', () => { const o: number[] = [], v = [0, 1, 127, 128, 70_000_123, 2 ** 31 + 5]; v.forEach(x => put(o, x)); const r = new Bytes(Uint8Array.from(o)); expect(v.map(() => r.int())).toEqual(v); expect(idOf(keyOf('r555'))).toBe('r555'); expect(idOf(keyOf('101'))).toBe('101'); });
  it('一位艺人的唱片全部列出来，不混进名字相近的', async () => { const l = (await deepBy('Artist 7')).map(e => e.a); expect(l.length).toBe(ROWS.filter(r => r[2] === 'Artist 7').length); expect(l.every(a => a.artist === 'Artist 7')).toBe(true); expect((await deepBy('Nujabes')).map(e => e.a.title)).toEqual((await findDeep('nujabes')).map(e => e.a.title)); expect((await deepBy('具島直子')).map(e => e.a.artist)).toEqual(['Naoko Gushima', 'Gushima N.']); expect((await deepBy('Naoko Gushima')).map(e => e.a.artist)).toEqual(['Naoko Gushima', 'Gushima N.']); expect(await deepBy('没有这个人')).toEqual([]); });
  it('按艺人搜，热门的在前，单曲标出来', async () => { const l = await findDeep('nujabes'); expect(l.map(e => e.a.title)).toEqual(['Modal Soul', 'Hydeout Productions 2nd Collection', 'Modal Test Pressing']); expect(l[2].a).toMatchObject({ id: 'r555', kind: 's', link: 'https://www.discogs.com/release/555' }); expect(l[0].a).toMatchObject({ year: '2005', mb: '01234567-89ab-cdef-0123-456789abcdef' }); });
  it('分批到的，后来的只接在后面', async () => { const parts: string[][] = [], all = (await findDeep('song', 160, l => parts.push(l.map(e => e.a.id)))).map(e => e.a.id); expect(all.length).toBe(160); expect(parts.map(p => p.length)[0]).toBe(12); expect(parts.length).toBeGreaterThan(2); for (const p of parts) expect(p).toEqual(all.slice(0, p.length)); let n = 0; await findDeep('nujabes', 160, () => { n++; }); expect(n).toBe(0); });
  it('打到一半、词序颠倒、不写音调符号都行', async () => { expect(await names('nuja mod')).toEqual(['Modal Soul', 'Modal Test Pressing']); expect(await names('byrjun agaetis')).toEqual([]); expect(await names('byrjun sigur ros')).toEqual(['Ágætis Byrjun']); });
  it('繁简日体互通', async () => { expect((await names('黑船')).sort()).toEqual(['黑船', '黒船'].sort()); expect(await names('サディスティック')).toEqual(['黒船']); });
  it('艺人换一种文字写也搜得到，显示的还是唱片上的署名', async () => { for (const q of ['具島直子', '具岛直子', 'naoko gushima']) expect(await names(q)).toEqual(['Quiet Emotion', 'Mellow Medicine']); expect((await findDeep('具岛 mellow')).map(e => e.a.artist)).toEqual(['Gushima N.']); });
  it('太常见的词核对过名字才算', async () => { expect(await names('the song 4321')).toEqual(['The Song 4321']); expect((await names('the')).length).toBe(160); expect((await names('the song')).length).toBeGreaterThan(100); });
  it('按编号取', async () => { expect(await deepRow('106')).toMatchObject({ title: 'Ágætis Byrjun', artist: 'Sigur Rós' }); expect(await deepRow('r555')).toMatchObject({ id: 'r555' }); expect(await deepRow('99999999')).toBeUndefined(); expect(await deepRow('abc')).toBeUndefined(); });
});

describe('按曲名搜', () => {
  const find = async (q: string) => (await findSongs(q)).map(x => `${x.title} / ${x.artist} / ${x.a.title}`);
  it('曲名完全对上的在前，带出收它的那张唱片；三个词里只对上一个的不要', async () => expect(await find('feather')).toEqual(['Feather / Nujabes / Modal Soul']));
  it('可以带上艺人，繁简和别的文字的写法也行', async () => { expect(await find('feather nujabes')).toEqual(['Feather / Nujabes / Modal Soul']); expect(await find('candy 具岛')).toEqual(['Candy / Naoko Gushima / Quiet Emotion']); expect(await find('黑船')).toEqual(['黒船 / Sadistic Mika Band / 黒船']); });
  it('搜的就是艺人时不列歌', async () => { expect(await find('nujabes')).toEqual([]); expect(await find('sigur ros')).toEqual([]); });
});

describe('没有曲目资料的唱片', () => {
  it('每面当一整段，时长标明是估的', async () => { const { blank } = await import('../src/catalog/guess'); const p = blank({ title: 'Old Vienna', year: '1950', kind: undefined }), s = blank({ title: 'Wine Cooler / Back Biter', year: '1952' }); expect(p.sides.map(x => x.tracks.length)).toEqual([1, 1]); expect(p.sides[0].tracks[0].assumed).toBe(true); expect([p.size, p.rpm, s.size, s.rpm]).toEqual([12, 33, 7, 45]); expect(s.sides.map(x => x.tracks[0].title)).toEqual(['Wine Cooler', 'Back Biter']); expect(p.assumed).toContain('胶色'); });
});

describe('版本和曲目', () => {
  // 一片里两张专辑，写法和 tools/dump/pack.go 一致
  const v = [['3', '1977', 'UK', 'Warner', 'K1', '1||LP,Album,Stereo', '0', ''], ['2', '2022', 'US', 'Warner Records', 'R1 1', '2|Sea Blue Translucent|LP,Album,Reissue,45 RPM', '1', ''], ['1', '', 'Japan', 'RCA', 'RVP-1', '1||7"', '0', '']];
  const lists = [[['A1', 'Dreams', '4:14', ''], ['', 'Bonus', '', ''], ['B1', 'The Chain', '', 'Someone']], [['A1', 'Dreams', '', ''], ['B1', 'Suite', '', ''], ['>C1', 'One', '1:00', ''], ['>C2', 'Two', '2:00', ''], ['D1', 'The Chain', '', '']], [['А', 'Раз', '3:00', ''], ['В', 'Два', '3:05', '']]];
  const cols = [['38722', 'r1'], ['2', '1'], ['2', '1'], ...[0, 1, 2, 3, 4, 5, 6, 7].map(i => v.map(r => r[i])), lists.map(l => String(l.length)), ...[0, 1, 2, 3].map(i => lists.flat().map(t => t[i]))];
  it('按专辑取出每一版和它自己的曲目，胶色、张数、转速读得出来', async () => {
    const { gzipSync } = await import('node:zlib'), z = gzipSync(cols.map(c => c.join('\n')).join('\x02')); vi.resetModules(); vi.stubGlobal('fetch', async (u: string) => u === 'find/meta.json' ? new Response('{"rows":2,"albums":1}') : u === 'find/a/0.z' ? new Response(z) : new Response('', { status: 404 }));
    const { deepAlbum } = await import('../src/catalog/deep'), { fromDump } = await import('../src/catalog/discogs'), get = async (id: string) => { const d = (await deepAlbum(id))!; return d.rows.map(r => fromDump(r, d.lists[+r[6]])); }, l = await get('38722');
    expect(l.map(p => p.id)).toEqual(['3', '2']); expect(l[0]).toMatchObject({ year: '1977', look: { text: 'Black' } }); expect(l[1]).toMatchObject({ country: 'US', label: 'Warner Records', rpm: 45, look: { style: 'translucent' } }); expect(l[1].notes).toMatch(/^2 ×/);
    expect(l[0].sides.map(s => [s.name, s.tracks.map(t => [t.title, t.by, !!t.assumed])])).toEqual([['A', [['Dreams', undefined, false]]], ['B', [['The Chain', 'Someone', true]]]]);
    expect(l[1].sides.map(s => [s.name, s.tracks.map(t => t.title)])).toEqual([['A', ['Dreams']], ['C', ['One', 'Two']], ['D', ['The Chain']], ['D', []]].slice(0, 3).concat([['D', []]]));
    const [r] = await get('r1'); expect(r).toMatchObject({ label: 'RCA', country: 'Japan', size: 7 }); expect(r.sides.map(s => [s.name, s.tracks[0].title, s.tracks[0].duration])).toEqual([['A', 'Раз', 180], ['B', 'Два', 185]]); expect(await deepAlbum('5')).toBeUndefined();
  });
  it('整首的视频按曲名查，标点大小写不同也算；没有这几列的旧数据当作没有', async () => {
    const { gzipSync } = await import('node:zlib'), serve = (c: string[][]) => { vi.resetModules(); vi.stubGlobal('fetch', async (u: string) => u === 'find/meta.json' ? new Response('{"rows":2,"albums":1}') : u === 'find/a/0.z' ? new Response(gzipSync(c.map(x => x.join('\n')).join('\x02'))) : new Response('', { status: 404 })); return import('../src/catalog/deep'); };
    const { deepVideos } = await serve([...cols, ['2', '1'], ['aaaaaaaaaaa', 'bbbbbbbbbbb', 'ccccccccccc'], ['258', '270', '181'], ['0', '', '1', '0', '', '', '', '1', '', '0']]), one = await deepVideos('38722'), two = await deepVideos('r1');
    expect(one('dreams!')).toEqual({ id: 'aaaaaaaaaaa', len: 258 }); expect(one('The Chain')).toEqual({ id: 'bbbbbbbbbbb', len: 270 }); expect(one('Bonus')).toBeUndefined(); expect(two('Два')).toEqual({ id: 'ccccccccccc', len: 181 }); expect(two('Раз')).toBeUndefined(); expect((await deepVideos('5'))('Dreams')).toBeUndefined();
    const old = await serve(cols); expect((await old.deepVideos('38722'))('Dreams')).toBeUndefined();
    expect(await old.deepSpot('38722', 'the chain')).toEqual({ i: 1, n: 2 }); expect(await old.deepSpot('38722', 'Two')).toEqual({ i: 3, n: 5 }); expect(await old.deepSpot('r1', 'Dreams')).toBeUndefined();
  });
  it('只写数字的：从 1 重新数起算翻面；两首一面一首；分不清的按时长分，标明是估的', async () => {
    const { fromDump } = await import('../src/catalog/discogs'), v = ['1', '', '', '', '', '1||LP', '0', ''], go = (...at: string[]) => { const p = fromDump(v, at.map(x => [x, 'T' + x, '5:00', ''])); return [p.sides.map(s => s.tracks.length), !!p.assumed?.includes('分面')]; };
    expect(go('1', '2', '3', '1', '2')).toEqual([[3, 2], false]); expect(go('1', '2')).toEqual([[1, 1], false]); expect(go('1', '2', '3', '4')).toEqual([[2, 2], true]); expect(go('A1', 'A2', 'B1')).toEqual([[2, 1], false]);
  });
});

describe('格式说明的中文', () => {
  it('混音不是混色；国名都有中文', async () => {
    const { parseVinylLook } = await import('../src/catalog/parseVinyl'), { fromRow } = await import('../src/catalog/discogs'), { countryName } = await import('../src/catalog/country'), { setLang } = await import('../src/i18n'); setLang('zh');
    expect(['Quad Mix on Side 1', 'Remixed', 'New Mix, 180g', 'Red/Orange Mix', 'Green And Black Mixed', 'Eco-Mix', 'Mixed Color'].map(t => parseVinylLook(t).style)).toEqual(['black', 'black', 'black', 'swirl', 'swirl', 'swirl', 'swirl']);
    expect(['Transparent', 'Clear', 'Red Transparent', 'Blue Translucent'].map(t => parseVinylLook(t).style)).toEqual(['clear', 'clear', 'translucent', 'translucent']);
    expect(['Blue Back', 'Red Title', 'White Barcode', 'Silver Injection', 'Red Stereo', 'Red'].map(t => fromRow(['1', '', '', '', '', `1|${t}|LP`]).look.style)).toEqual(['black', 'black', 'black', 'black', 'black', 'solid']);
    expect(['UK, Europe & US', 'Germany, Austria, & Switzerland', 'German Democratic Republic (GDR)', 'Scandinavia', 'Singapore, Malaysia & Hong Kong', 'Czech Republic', 'Unknown', 'Netherlands'].map(countryName)).toEqual(['英国、欧洲、美国', '德国、奥地利、瑞士', '东德', '北欧', '新加坡、马来西亚、香港', '捷克', '未知', '荷兰']);
  });
  it('类型里标了 Picture Disc 的是画胶，一套里只有一张时只算那一张', async () => {
    const { fromRow } = await import('../src/catalog/discogs'), f = (t: string) => fromRow(['1', '', '', '', '', t]);
    expect(f('1||LP,Album,Picture Disc')).toMatchObject({ look: { style: 'picture', text: 'Picture Disc' }, assumed: ['克重'] }); expect(f('2|Red|LP,Picture Disc').look.style).toBe('picture'); expect(f('1||LP;1||7",Picture Disc').looks!.map(l => l.style)).toEqual(['black', 'picture']); expect(f('1||LP,Album').look.style).toBe('black');
  });
  it('两种颜色、各种花纹、花纹上的点子都认得', async () => {
    const { parseVinylLook } = await import('../src/catalog/parseVinyl'), { fromRow } = await import('../src/catalog/discogs'), { lookText } = await import('../src/catalog/terms'), { setLang } = await import('../src/i18n'); setLang('zh');
    const y = (t: string) => parseVinylLook(t).style, row = (q: number, t: string) => fromRow(['1', '', '', '', '', `${q}|${t}|LP`]);
    expect(['Blue/Purple Merge', 'Red & White Smash', 'Red / White Pinwheel', 'Clear and Black Cornetto', 'Orange/Yellow Starburst', 'Orange / Black Quad', 'Silver & Black (A-Side / B-Side)', 'Red in Clear', 'Glow In The Dark'].map(y)).toEqual(['merge', 'merge', 'pinwheel', 'pinwheel', 'burst', 'quad', 'sides', 'colorInColor', 'glow']);
    // 一种颜色的几种叫法不能拆成两色
    expect(['Olive Green', 'Green Mint', 'White [Bone]', 'Red Orange', 'Golden Yellow', 'Bronze', 'Peach'].map(y)).toEqual(Array(7).fill('solid')); expect(parseVinylLook('White [Bone]').colors).toEqual(['#e8dcc0']); expect(parseVinylLook('Brown [White Russian]').colors).toEqual(['#54301b']);
    const m = parseVinylLook('Green / Black Merge With Neon Green, White Splatter'); expect([m.style, m.colors.length, m.drops]).toEqual(['merge', 2, ['#8fd43a', '#f1efe9']]); expect(parseVinylLook('Sea Blue With White Butterfly Wings And Gold Splatter')).toMatchObject({ style: 'quad', drops: ['#c39a35'] });
    expect(parseVinylLook('Custom Tri Color Merge [Red, Cyan Blue And Black] With White, Hot Pink Splatter')).toMatchObject({ style: 'merge', colors: ['#b9151f', '#1c9aa0', '#0c0c0d'], drops: ['#f1efe9', '#cf2a7c'] });
    expect(parseVinylLook('Blue Royal Transparent / Opaque Bone Quad with Black Splatter')).toMatchObject({ style: 'quad', colors: ['#2350d8', '#e8dcc0'], drops: ['#0c0c0d'] });
    // 双碟一张一色；单碟没写花纹的写明是猜的
    expect(row(2, 'Red & Blue').looks!.map(l => l.colors[0])).toEqual(['#b9151f', '#1d57ab']); expect(row(1, 'Red & Blue')).toMatchObject({ look: { style: 'merge' }, assumed: ['花纹', '克重'] }); expect(row(2, 'Red & Blue Splatter').looks).toBeUndefined(); expect(row(1, 'Random Color').assumed).toContain('胶色');
    expect(['Green [Forest Green]', 'Green [Cola Bottle Clear]', 'White [Bone]', 'Brown [White Russian]', 'Red [Blood]'].map(t => lookText(t))).toEqual(['森林绿胶', '可乐瓶色', '骨白胶', '棕胶（White Russian）', '血红胶']);
    expect(['Glow In The Dark', 'Red / White Pinwheel [Peppermint Candy]', 'Blue / White / Clear Tri-color', 'Black Inside Clear', 'Half Blue Half White', 'Grape - Spotify Exclusive', 'Blue & Red A-Side/B-Side'].map(t => lookText(t))).toEqual(['夜光', '红 + 白风车纹（Peppermint Candy）', '蓝 + 白 + 透明三色', '黑 + 透明套色', '蓝 + 白双拼', '葡萄紫胶（Spotify Exclusive）', '蓝 + 红两面异色']);
  });
  it('胶色按词翻，有不认识的词就留原文', async () => {
    const { lookText, term } = await import('../src/catalog/terms'), { setLang } = await import('../src/i18n'); setLang('zh'); for (const [a, b] of [['Red Heart', '心形红胶'], ['Clear Star Shaped', '星形透明'], ['Black', '黑胶'], ['Red', '红胶'], ['Blue Translucent', '半透明蓝胶'], ['Light Blue Translucent', '半透明浅蓝胶'], ['White With Red Splatter', '白 + 红泼溅'], ['Clear', '透明'], ['Emerald Green', '祖母绿胶'], ['Oxblood Red', '牛血红胶'], ['Clear w/ Black Smoke', '透明 + 黑烟雾'], ['Pink Opaque [Kiss Pink]', '不透明粉胶（Kiss Pink）'], ['Zoetrope Wax', 'Zoetrope Wax'], ['红色透明胶', '红色透明胶']]) expect(lookText(a)).toBe(b);
    // 商品名、测试压片的代号照抄在括号里，颜色照翻；翻不全的整句不动
    expect(lookText('Beige Opaque "In The Trees"')).toBe('不透明米色（In The Trees）'); expect(lookText('Red (Battery Brick)', true)).toBe('红胶'); expect(lookText('BRY - Purple Translucent')).toBe('半透明紫胶（BRY）'); expect(lookText('"Swimming Blue" Transparent Blue with Opaque Green', true)).toBe('透明蓝 + 不透明绿'); expect(lookText('R (Sting) / Purple Translucent', true)).toBe('R (Sting) / Purple Translucent'); expect(lookText('Clear Opaque', true)).toBe('透明');
    expect(lookText('Pink Opaque [Kiss Pink]', true)).toBe('不透明粉胶'); expect(['1st Press', 'Monarch Pressing', '50th Anniversary Edition', 'Blue Labels', 'Reissue', 'textured sleeve', 'KP Mastering'].map(term)).toEqual(['第 1 版', 'Monarch 压制', '50 周年版', '蓝标芯', '再版', '压纹封套', 'KP Mastering']);
  });
});
