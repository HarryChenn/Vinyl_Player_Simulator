import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Album, Pressing } from '../src/catalog/types';
import { albumFromApple, loadPreviews, shopsOf, untitled } from '../src/catalog/apple';
import { findMusicBrainz } from '../src/catalog/musicbrainz';
import { blank } from '../src/catalog/guess';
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
    expect(shopsOf(al('Alone', 'Somebody'))).toEqual(['us', 'jp']); expect(shopsOf(al('淡淡幽情', '鄧麗君', pr('Hong Kong')))[0]).toBe('hk'); expect(shopsOf(al('X', 'Y', pr('Europe'), pr('USSR')))).toEqual(['us', 'jp']);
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
