import { describe, expect, it } from 'vitest';
import { adopt, find, fold, genreName, GENRES, toEntry, uuid, type Row } from '../src/catalog/all';
import top from '../public/catalog/top.json';
import rest from '../public/catalog/rest.json';
import more from '../public/catalog/more.json';
import { whose } from '../src/catalog/musicbrainz';
import { standard } from '../src/catalog/guess';
import { splitSides } from '../src/catalog/guess';
import picks from '../src/catalog/picks.json';
const rows = [...top, ...rest, ...more] as Row[], list = rows.map(toEntry);
describe('全部唱片的目录', () => {
  it('搜索不分大小写、音调、标点和繁简体', () => { expect(fold('Sigur Rós – ( )')).toBe('sigur ros'); expect(fold("Don't Stop")).toBe('dont stop'); expect(fold('鄧麗君')).toBe(fold('邓丽君')); expect(fold('AC/DC')).toBe('ac dc'); });
  it('短编号还原成 MusicBrainz 编号', () => { expect(uuid('9Qk8BiPjQE-uqkD3KIXuOg')).toBe('f5093c06-23e3-404f-aeaa-40f72885ee3a'); });
  it('流派位和名字对得上', () => { const e = toEntry([1, 'T', 'A', 0, 1 << 3 | 1 << 8, '']); expect(e.a.genre).toBe('爵士'); expect(e.a.year).toBe(''); expect(e.a.coverUrl).toBeUndefined(); expect(toEntry([1, 'T', 'A', 1990, 2 | 1 << 15, '']).a.genre).toBe('华语流行'); expect(genreName('Hip Hop')).toBe('嘻哈'); expect(genreName('没见过的')).toBe('没见过的'); expect(GENRES.length).toBe(17); });
  it('数据完整：没有重复，每张都有名字和艺人，热门的几乎都对得上 MusicBrainz', () => { expect(rows.length).toBeGreaterThan(15000); expect(new Set(rows.map(r => r[0])).size).toBe(rows.length); expect(rows.every(r => r[1] && r[2] && r[4] < 1 << 17 && (!r[5] || /^[\w-]{22}$/.test(r[5])))).toBe(true); const has = (l: Row[]) => l.filter(r => r[5]).length / l.length; expect(has(rows.slice(0, 5000))).toBeGreaterThan(0.95); expect(has(rows)).toBeGreaterThan(0.6); expect(rows.some(r => /\(\d+\)$/.test(r[2]))).toBe(false); });
  it('常见的搜法都找得到，名字一样的排前面', () => { const first = (q: string) => { const a = find(list, q)[0]; return a && `${a.artist} - ${a.title}`; }; expect(first('help')).toMatch(/Beatles.*Help!/); expect(first('kind of blue')).toMatch(/Miles Davis/); expect(find(list, 'miles davis').length).toBeGreaterThan(20); expect(find(list, '邓丽君').length).toBeGreaterThan(3); expect(find(list, '张国荣').length).toBeGreaterThan(3); expect(find(list, 'zzzz qqqq')).toEqual([]); expect(find(list, '!!')).toEqual([]); });
  it('从搜索词里认出艺人：别名、简体、姓名倒过来', () => {
    const l = [{ id: '1', name: '河合奈保子', aliases: [{ name: 'Naoko Kawai' }] }, { id: '2', name: '具島直子', 'sort-name': 'Gushima, Naoko', aliases: [{ name: 'Naoko Gushima' }] }, { id: '3', name: 'Naoko' }], who = (q: string) => { const r = whose(q, l); return r && [r.who.id, r.rest.join(' ')]; };
    expect(who('naoko gushima')).toEqual(['2', '']); expect(who('Gushima Naoko')).toEqual(['2', '']); expect(who('具岛直子')).toEqual(['2', '']); expect(who('naoko gushima quiet emotion')).toEqual(['2', 'quiet emotion']); expect(who('nujabes')).toBeUndefined();
  });
  it('网上搜到的并进目录：同编号或同名同艺人的换成目录里那张，并补上编号', () => {
    const l = [toEntry([11, 'Miss. G', 'Naoko Gushima', 1996, 1 << 16, '']), toEntry([12, 'Candy', 'Someone Else', 1996, 2, ''])], x = (id: string, title: string) => ({ id, mb: id, source: 'musicbrainz' as const, title, artist: '具島直子', alias: 'naoko gushima', year: '', genre: '', coverUrl: 'c', pressings: [] });
    const r = adopt([x('m1', 'miss.G'), x('m2', 'Candy')], l); expect(r[0]).toBe(l[0].a); expect(l[0].a.mb).toBe('m1'); expect(r[1].source).toBe('musicbrainz'); expect(adopt([x('m1', '另一种写法')], l)[0]).toBe(l[0].a);
  });
  it('没有黑胶资料的按普通黑胶显示，短的当单曲', () => { const t = (n: number) => Array.from({ length: n }, (_, i) => ({ id: String(i), title: String(i), duration: 200 })); expect([standard(t(10), '1996').size, standard(t(2), '').size]).toEqual([12, 7]); });
  it('按时长分面，顺序不变，面数是偶数', () => { const t = (n: number, d: number) => Array.from({ length: n }, (_, i) => ({ id: String(i), title: String(i), duration: d })); const f = (l: ReturnType<typeof t>) => splitSides(l).map(s => s.tracks.map(x => x.id).join('')); expect(f(t(10, 240))).toEqual(['01234', '56789']); expect(f(t(4, 900))).toEqual(['0', '1', '2', '3']); expect(f(t(1, 200))).toEqual(['0', '']); });
  it('精选里的专辑多数也在目录里', () => { const ids = new Set(rows.map(r => String(r[0]))); expect((picks as { id: string }[]).filter(p => ids.has(p.id)).length).toBeGreaterThan(20); });
});
