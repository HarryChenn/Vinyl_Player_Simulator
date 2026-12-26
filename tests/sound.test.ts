import { describe, expect, it } from 'vitest';
import { almost, forms, heardAs, listen, pinyin, romaji } from '../src/catalog/sound';

const row = (collectionName: string, year = '') => ({ collectionName, releaseDate: year });
describe('同一张唱片的不同写法', () => {
  it('去掉并排的英文名、歌手名和系列名', () => {
    expect(forms('半斤八兩 - The Private Eyes', ['許冠傑'])).toContain(forms('半斤八兩', [])[0]);
    expect(forms('劉文正閃亮的日子', ['劉文正'], true)).toContain(forms('閃亮的日子', [])[0]);
    expect(forms('復黑王: 愛念', ['譚詠麟'], true)).toContain(forms('愛念', [])[0]);
  });
  it('分不清是哪张的不算', () => {
    expect(forms('蔡琴 (國語精選)', ['蔡琴'], true)).toEqual([]); expect(forms('都市觸覺 Part II', []).some(x => forms('都市觸覺', []).includes(x))).toBe(false);
    expect(forms('歌姫 Double Decade', []).some(x => forms('歌姫', []).includes(x))).toBe(false);
    expect(forms('渡口 / 再愛我一次', [], true)).not.toContain(forms('再愛我一次', [])[0]); // 店里并列的几首只认第一首
  });
  it('只差一个异体字算同一张，差在第几集就不是', () => { expect(almost('最佳拍挡大显神通', '最佳拍档大显神通')).toBe(true); expect(almost('岛国之情歌第一集', '岛国之情歌第二集')).toBe(false); expect(almost('春风', '春雨')).toBe(false); });
});
describe('照读音登记的名字', () => {
  it('拼音，一字多音也认', async () => { const py = await pinyin(); expect(py('小李飛刀')?.test('xiaolifeidao')).toBe(true); expect(py('千王之王')?.test('qianwangzhiwang')).toBe(true); expect(py('楊門女將')?.test('yangmennujiang')).toBe(true); expect(py('凝望')?.test('yangmen')).toBe(false); expect(py('夢の人')).toBeUndefined(); });
  it('罗马字', () => { for (const [j, r] of [['白い恋人達', 'shiroikoibitotachi'], ['人気者で行こう', 'ninkimonodeiko'], ['波乗りジョニー', 'naminorijohnny'], ['君への手紙', 'kimihenotegami'], ['夕焼けこやけ', 'yuyakekoyake'], ['ヴァージン', 'vaajin'], ['結婚しようよ', 'kekkonshiyouyo']]) expect(romaji(j)?.re.test(r), j).toBe(true); expect(romaji('風の人')?.re.test('pineapple')).toBe(false); });
  it('日文要有把握才配', async () => {
    const f = await listen(true), l = heardAs([row('Hotel Without Time / Toki No Nai Hotel', '1980'), row('Anzenchitai 4', '2007'), row('Anzenchitai 2', '2007'), row('Olive', '1979'), row('Kokoro', '1984')]);
    expect(f(['時のないホテル'], 1980, ['松任谷由実'], l)?.collectionName).toMatch(/^Hotel/); expect(f(['安全地帯 IV'], 1985, ['安全地帯'], l)?.collectionName).toBe('Anzenchitai 4');
    expect(f(['夜空'], 1984, ['甲'], l)).toBeUndefined(); // 纯汉字的读音定不下来，不猜
  });
  it('中文挑年份最近的，歌手同名专辑不猜', async () => { const f = await listen(false), l = heardAs([row('Dong Nuan', '2019'), row('Dong Nuan (Remastered)', '1988'), row('Chen Bai Qiang', '1997')]); expect(f(['冬暖'], 1988, ['陳百強'], l)?.releaseDate).toBe('1988'); expect(f(['陳百強'], 1983, ['陳百強'], l)).toBeUndefined(); });
});
