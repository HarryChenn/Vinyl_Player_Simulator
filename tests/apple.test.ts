import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Album, Pressing } from '../src/catalog/types';
import { albumFromApple, artistCovers, loadPreviews, shopsOf, untitled } from '../src/catalog/apple';
import { findMusicBrainz } from '../src/catalog/musicbrainz';
import { blank } from '../src/catalog/guess';
import { tongues } from '../src/catalog/words';
// 用户报的那张：资料上写罗马字，Apple 只有日本区有，艺人名写日文
const side = (name: string, ...t: string[]) => ({ name, tracks: t.map((title, i) => ({ id: name + i, title, duration: 200 })) });
const pr = (country: string, ...sides: Pressing['sides']) => ({ id: '1', country, sides, year: '', assumed: [] }) as unknown as Pressing;
const al = (title: string, artist: string, ...pressings: Pressing[]) => ({ id: '9', source: 'discogs', title, artist, year: '', genre: '', link: '', pressings }) as Album;
const ask: string[] = [], serve = (f: (path: string, q: URLSearchParams) => unknown[] | number) => vi.stubGlobal('fetch', async (u: string) => { const x = new URL(u); ask.push(`${x.searchParams.get('country')} ${x.searchParams.get('attribute') ?? x.searchParams.get('entity')}`); const r = f(x.pathname, x.searchParams); return new Response(JSON.stringify(typeof r === 'number' ? {} : { results: r, releases: r }), { status: typeof r === 'number' ? r : 200 }); });
afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); ask.length = 0; });
const row = (title: string, artistName: string, collectionId = 5) => ({ wrapperType: 'collection', collectionId, collectionName: title, artistName, collectionViewUrl: '', artworkUrl100: 'https://x/100x100bb.jpg' }), song = (trackName: string, title = 'Quiet Emotion', artistName = '具島直子') => ({ ...row(title, artistName), wrapperType: 'track', trackName, previewUrl: 'u:' + trackName, trackTimeMillis: 1000 });
describe('试听找对店、认对人', () => {
  it('亚洲压的先去本国的店，别的先去美国', () => {
    expect(shopsOf(al('Best Of', 'Naoko Gushima', pr('Japan')))).toEqual(['jp', 'us']); expect(shopsOf(al('Abbey Road', 'The Beatles', pr('UK'), pr('UK'), pr('Japan')), pr('Japan'))).toEqual(['us', 'gb', 'jp']);
    expect(shopsOf(al('Alone', 'Somebody'))).toEqual(['us', 'jp', 'gb']); expect(shopsOf(al('淡淡幽情', '鄧麗君', pr('Hong Kong')))[0]).toBe('hk'); expect(shopsOf(al('X', 'Y', pr('Europe'), pr('USSR')))).toEqual(['us', 'jp', 'gb']); expect(shopsOf(al('X', 'Y', pr('Germany')))).toEqual(['us', 'de', 'gb']);
  });
  it('罗马字的艺人在日本区认得出日文名，取得到曲目和试听', async () => {
    serve((p, q) => q.get('country') !== 'jp' ? [] : p === '/lookup' ? [row('Quiet Emotion', '具島直子'), song('Candy'), song('まどろみ')] : q.get('attribute') === 'artistTerm' ? [row('With Friends', '別の人'), row('Mellow Medicine', '具島直子', 4), row('Quiet Emotion', 'Other Band', 3), row('Quiet Emotion', '具島直子')] : []);
    const a = al('Quiet Emotion', 'Naoko Gushima', pr('Japan')), x = await albumFromApple(a); expect(x?.apple).toEqual({ id: 5, store: 'jp', who: '具島直子' }); expect(x!.pressings[0].sides.flatMap(s => s.tracks.map(t => t.title))).toEqual(['Candy', 'まどろみ']);
    const r = await loadPreviews(a, pr('Japan', side('A', 'Candy'), side('B', 'まどろみ'))); expect(r.urls).toEqual(['u:Candy', 'u:まどろみ']); expect(r.cover).toBeTruthy(); expect(a.apple?.id).toBe(5);
  });
  it('整张里没有的歌，去艺人别的专辑里找；别人的同名歌不要', async () => {
    serve((p, q) => p === '/lookup' ? [song('One', 'Album', 'Band')] : q.get('entity') === 'song' ? [song('Two', 'Album', 'Cover Band Two'.replace('Band', 'Group')), song('Two', 'Hits', 'Band'), song('Three', 'X', 'Nobody')] : [row('Album', 'Band')]);
    expect((await loadPreviews(al('Album', 'Band', pr('US')), pr('US', side('A', 'One', 'Two', 'Three')))).urls).toEqual(['u:One', 'u:Two', undefined]);
  });
  it('双语名的等号少一边空格也拆得开；有日文写法就按日文名找', async () => {
    expect(['A = B', 'A =乙', '甲= B', 'X\u200b =\u200b Y', '4x4=12', '= (Equals)', '= 1', 'Plain'].map(tongues)).toEqual([['A', 'B'], ['A', '乙'], ['甲', 'B'], ['X', 'Y'], ['4x4=12'], ['= (Equals)'], ['= 1'], ['Plain']]);
    const terms: string[] = []; serve((p, q) => { if (p === '/lookup') return [song('Candy')]; terms.push(q.get('term')!); return [row('ADVENTURE', '具島直子', 3), row('TROPIC of X', '具島直子')]; });
    const r = await loadPreviews(al('Tropic Of X =トロピック', 'Gushima Naoko = 具島直子', pr('Japan')), pr('Japan', side('A', 'Candy'))); expect(r.urls).toEqual(['u:Candy']); expect(terms).toEqual(['具島直子']);
  });
  it('整张没上架的，用店里的日文名找他别的专辑里的同名歌；两面各一位艺人的，两位都找', async () => {
    serve((p, q) => q.get('entity') === 'song' ? [song('Silver', 'Best', '具島直子'), song('Gold', 'Other', '別の人')] : q.get('attribute') ? [row('Best', '具島直子')] : []); expect((await loadPreviews(al('Lost', 'Naoko Gushima', pr('Japan')), pr('Japan', side('A', 'Silver', 'Gold')))).urls).toEqual(['u:Silver', undefined]);
    serve((p, q) => q.get('entity') === 'song' ? [song('One', 'Hits', 'First Band'), song('Two', 'Hits', 'Second Band'), song('Two', 'Hits', 'Nobody')].filter(s => q.get('term') === s.artistName) : []); expect((await loadPreviews(al('One / Two', 'First Band / Second Band', pr('US')), pr('US', side('A', 'One'), side('B', 'Two')))).urls).toEqual(['u:One', 'u:Two']);
  });
  it('重名的不当成本人，短曲名不硬凑；同名专辑两种写法都认', async () => {
    serve((p, q) => q.get('entity') === 'song' ? [song('Song for a Friend', 'Life', '甲'), song('Song for You', 'Life', 'Spectrum')] : q.get('attribute') ? ['甲', '乙', '丙', '丁'].map(x => row('Spectrum', x)) : []); expect((await loadPreviews(al('Optical Sunrise', 'Spectrum', pr('Japan')), pr('Japan', side('A', 'Song')))).urls).toEqual([undefined]);
    serve(p => p === '/lookup' ? [song('Candy')] : [row('BEST', '具島直子', 3), row('NAOKO GUSHIMA', '具島直子')]); const a = al('具島直子', 'Naoko Gushima', pr('Japan')); expect((await loadPreviews(a, pr('Japan', side('A', 'Candy')))).urls).toEqual(['u:Candy']); expect(a.apple?.id).toBe(5);
  });
  it('先拿到艺人的全部专辑再对名字：多出“豪华版”和艺人名的也认，曲数最接近的优先', async () => {
    const terms: string[] = []; serve((p, q) => { if (p === '/lookup') return [song('One', 'x', 'Zed')]; terms.push(q.get('term')!); return [row('On Tour Again', 'Zed & Kim', 1), { ...row('On Tour (Deluxe)', 'Zed & Kim', 2), trackCount: 40 }, { ...row('On Tour with Mo Deluxe Edition', 'Zed & Kim', 3), trackCount: 1 }]; });
    const a = al('On Tour', 'Zed & Kim & Friends With Mo', pr('US')); await loadPreviews(a, pr('US', side('A', 'One'))); expect(a.apple?.id).toBe(2); expect(terms).toEqual(['Zed & Kim & Friends With Mo']);
    serve((p, q) => p === '/lookup' ? [song('One', 'x', 'Zod')] : q.get('attribute') ? [{ ...row('Hits', 'Zod', 7), trackCount: 9 }, { ...row('Hits', 'Zod', 8), trackCount: 1 }] : []); const b = al('Hits', 'Zod', pr('US')); await loadPreviews(b, pr('US', side('A', 'One'))); expect(b.apple?.id).toBe(8);
    serve((p, q) => q.get('entity') === 'song' ? q.get('term') === 'Kip Experience' ? [song('Live One', 'Old', 'Kip'.padEnd(5, 'y')), song('Live One', 'Old', 'Kip Experience')] : [] : []); expect((await loadPreviews(al('Paris', 'Kip Experience', pr('US')), pr('US', side('A', 'Live One')))).urls).toEqual(['u:Live One']);
  });
  it('搜索漏掉的专辑，按艺人编号列全了再找；列全了还没有就不再搜', async () => {
    const paths: string[] = []; serve((p, q) => { paths.push(p + (q.get('id') ?? '')); return p === '/lookup' ? q.get('id') === '77' ? [{ wrapperType: 'artist' }, { ...row('The Moon', 'Pim', 9), artistId: 77 }] : [song('Time', 'The Moon', 'Pim')] : q.get('entity') === 'song' ? [] : [{ ...row('Wall', 'Pim', 3), artistId: 77 }, { ...row('Lullaby Renditions Of Pim The Moon', 'Baby', 4), artistId: 5 }]; });
    const a = al('The Moon', 'Pim', pr('US')); expect((await loadPreviews(a, pr('US', side('A', 'Time')))).urls).toEqual(['u:Time']); expect(a.apple?.id).toBe(9); expect(paths).toEqual(['/search', '/lookup77', '/lookup9']);
  });
  it('古典：作曲家、乐团、指挥一起署名的，店里只写其中两位也认；德文曲名对英文', async () => {
    serve((p, q) => p === '/lookup' ? [song('Symphony No. 3: I. Allegro con brio', 'x', 'K'), song('Symphony No. 3: II. Marcia funebre', 'x', 'K'), song('Symphony No. 3: IV. Finale', 'x', 'K')] : q.get('attribute') ? [] : [row('Beethoven: Symphony No. 5', 'Berlin Philharmonic & Herbert von Karajan', 504), row('Beethoven: Symphony No. 3 "Eroica"', 'Someone Else', 506), row('Beethoven: Symphony No. 3 "Eroica"', 'Berlin Philharmonic & Herbert von Karajan', 505)]);
    const a = al("Symphonie Nr. 3 'Eroica'", 'Beethoven, Berliner Philharmoniker, Herbert von Karajan', pr('US')); expect((await loadPreviews(a, pr('US', side('A', 'Symphonie N° 3: 1. Allegro Con Brio', 'Symphonie N° 3: 2. Marche funèbre', 'Symphonie N° 3: 3. Scherzo', 'Symphonie N° 3: 4. Schluss')))).urls).toEqual(['u:Symphony No. 3: I. Allegro con brio', 'u:Symphony No. 3: II. Marcia funebre', undefined, 'u:Symphony No. 3: IV. Finale']); expect(a.apple?.id).toBe(505);
  });
  it('别的专辑里找同名歌，先要原版，再要现场版', async () => {
    serve((_, q) => q.get('entity') === 'song' ? [song('Master (Live)', 'Live In X', 'Front Two'), song('Master', 'Best Of', 'Front Two')] : []); expect((await loadPreviews(al('Master Single', 'Front Two', pr('US')), pr('US', side('A', 'Master')))).urls).toEqual(['u:Master']);
  });
  it('封面先用本人的专辑；和别人合作的同名单曲不当成他那张唱片的封面', async () => {
    const pic = (title: string, who: string, n: number) => ({ ...row(title, who, n), artworkUrl100: `https://x/${n}/100x100bb.jpg` }), url = (n?: number) => n && `https://x/${n}/600x600bb.jpg`;
    serve(() => [pic('小鎮舊事(Live) - Single', '丙丁 & 甲乙', 1), pic('山海', '甲乙 & 丙丁', 2), pic('山海 - Single', '甲乙', 3), pic('山海', '甲乙', 4), pic('晚會(Live) - Single', '丙丁 & 甲乙', 5), pic('系列名: 島上的歌 第六集 - 小鎮舊事', '甲乙', 6), pic('獨唱 - Single', '甲乙', 7)]);
    const l = [al('小鎮舊事', '甲乙'), al('山海', '甲乙'), al('晚會', '甲乙'), al('晚會', '丙丁 & 甲乙'), al('獨唱', '甲乙')]; (await artistCovers('甲乙', ['甲乙'], ['tw']))(l); expect(l.map(a => a.spareUrl)).toEqual([url(6), url(4), undefined, url(5), url(7)]);
  });
  it('日本区把姓和名隔开写、专辑名写成读音的，封面和试听都认得', async () => {
    const pic = (title: string, n: number, y: string) => ({ ...row(title, '山田 夏子', n), artworkUrl100: `https://x/${n}/100x100bb.jpg`, releaseDate: y });
    serve(p => p === '/lookup' ? [song('Kazeno Machi', 'x', 'K'), song('Umi', 'x', 'K'), song('Bonus', 'x', 'K')] : [pic('夏の色', 1, '1981'), pic('Hotel Without Time / Toki No Nai Hotel', 2, '1980')]);
    const l = [al('夏の色', '山田夏子', pr('Japan')), al('時のないホテル', '山田夏子', pr('Japan'))]; l[1].year = '1980'; (await artistCovers('山田夏子', ['山田夏子'], ['jp']))(l); expect(l.map(a => a.spareUrl?.split('/')[3])).toEqual(['1', '2']);
    expect((await loadPreviews(l[1], pr('Japan', side('A', '風の町', '海の家')))).urls).toEqual(['u:Kazeno Machi', undefined]); expect(l[1].apple?.id).toBe(2);
  });
  it('没查到曲目的不去问；没有 Apple 店的国家跳过', async () => {
    serve(() => 400); const p = blank({ title: 'X', year: '' }); expect(untitled(p)).toBe(true); expect((await loadPreviews(al('X', 'Y'), p)).urls).toEqual([undefined, undefined]); expect(ask).toEqual([]); expect(await albumFromApple(al('X', 'Y'))).toBeUndefined(); expect(untitled(blank({ title: 'One / Two', year: '' }))).toBe(false);
  });
  it('Apple 说问得太勤，等一等再问', async () => {
    vi.useFakeTimers(); let n = 0; serve(p => ++n === 1 ? 403 : p === '/lookup' ? [song('One', 'Album', 'Band')] : [row('Album', 'Band')]); const r = loadPreviews(al('Album', 'Band', pr('US')), pr('US', side('A', 'One'))); await vi.advanceTimersByTimeAsync(20000); expect((await r).urls).toEqual(['u:One']);
  });
  it('MusicBrainz 上写日文名的，用排序名倒过来认', async () => {
    const who = [{ name: '具島直子', artist: { name: '具島直子', 'sort-name': 'Gushima, Naoko' } }], rel = (title: string, c: unknown, id: string) => ({ id, title, 'artist-credit': c, 'release-group': { id, title } });
    serve((_, q) => /AND artist/.test(q.get('query')!) ? [] : [rel('Quiet Emotion', [{ name: 'Other', artist: { name: 'Other', 'sort-name': 'Other' } }], 'no'), rel('QUIET EMOTION', who, 'yes')]); expect(await findMusicBrainz({ title: 'Quiet Emotion', artist: 'Naoko Gushima' })).toBe('yes');
  });
});
