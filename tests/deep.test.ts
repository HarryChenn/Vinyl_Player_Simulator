// @ts-nocheck 用到 Node 的文件接口，工程里没有装它的类型
import { mkdtempSync, readFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { deepRow, findDeep } from '../src/catalog/deep';
import { binOf, Bytes, idOf, keyOf, put, wordsOf } from '../src/catalog/words';
import { pack } from '../tools/pack-find.mjs';

const MB = Buffer.from('0123456789abcdef0123456789abcdef', 'hex').toString('base64url');
const ROWS = [
  [101, 'Modal Soul', 'Nujabes', 2005, 1 << 5, MB, 'a', 9000], [102, 'Hydeout Productions 2nd Collection', 'Nujabes', 2007, 1 << 5, '', 'c', 2000], ['r555', 'Modal Test Pressing', 'Nujabes', 2006, 1 << 5, '', 's', 40],
  [103, '黒船', 'サディスティック・ミカ・バンド = Sadistic Mika Band', 1974, 1 << 16, '', 'a', 3000], [104, '黑船', '別人', 1980, 1 << 15, '', 'a', 12], [105, 'The The', 'The The', 1983, 1, '', 'a', 500], [106, "Ágætis Byrjun", 'Sigur Rós', 1999, 1, '', 'a', 30000],
  ...Array.from({ length: 7000 }, (_, i) => [1000 + i, `The Song ${i}`, `Artist ${i % 900}`, 1970 + i % 40, 1, '', 'a', 5 + i % 50]),
];
beforeAll(() => {
  const dir = mkdtempSync(join(tmpdir(), 'find-')); pack(ROWS, dir, JSON.parse(readFileSync('src/catalog/t2s.json', 'utf8')), 10);
  vi.stubGlobal('fetch', async (u: string) => { const f = join(dir, u.replace(/^find\//, '')); return existsSync(f) ? new Response(readFileSync(f)) : new Response('', { status: 404 }); });
});
const names = async (q: string) => (await findDeep(q)).map(e => e.a.title);

describe('分片名单', () => {
  it('切词：西文按空格，中日文两字一组', () => { expect(wordsOf('modal soul')).toEqual(['modal', 'soul']); expect(wordsOf('黑船乐队 live')).toEqual(['黑船', '船乐', '乐队', 'live']); expect(wordsOf('夜')).toEqual(['夜']); });
  it('同样开头的词在一个文件里', () => { expect(binOf('nujabes', 2048)).toBe(binOf('nuj', 2048)); expect(binOf('黑船', 2048)).toBe(binOf('黑', 2048)); expect(binOf('nujabes', 2048)).toBeLessThan(2048); });
  it('变长整数和编号来回不变', () => { const o: number[] = [], v = [0, 1, 127, 128, 70_000_123, 2 ** 31 + 5]; v.forEach(x => put(o, x)); const r = new Bytes(Uint8Array.from(o)); expect(v.map(() => r.int())).toEqual(v); expect(idOf(keyOf('r555'))).toBe('r555'); expect(idOf(keyOf('101'))).toBe('101'); });
  it('按艺人搜，热门的在前，单曲标出来', async () => { const l = await findDeep('nujabes'); expect(l.map(e => e.a.title)).toEqual(['Modal Soul', 'Hydeout Productions 2nd Collection', 'Modal Test Pressing']); expect(l[2].a).toMatchObject({ id: 'r555', kind: 's', link: 'https://www.discogs.com/release/555' }); expect(l[0].a).toMatchObject({ year: '2005', mb: '01234567-89ab-cdef-0123-456789abcdef' }); });
  it('打到一半、词序颠倒、不写音调符号都行', async () => { expect(await names('nuja mod')).toEqual(['Modal Soul', 'Modal Test Pressing']); expect(await names('byrjun agaetis')).toEqual([]); expect(await names('byrjun sigur ros')).toEqual(['Ágætis Byrjun']); });
  it('繁简日体互通', async () => { expect((await names('黑船')).sort()).toEqual(['黑船', '黒船'].sort()); expect(await names('サディスティック')).toEqual(['黒船']); });
  it('太常见的词核对过名字才算', async () => { expect(await names('the song 4321')).toEqual(['The Song 4321']); expect((await names('the')).length).toBe(160); expect((await names('the song')).length).toBeGreaterThan(100); });
  it('按编号取', async () => { expect(await deepRow('106')).toMatchObject({ title: 'Ágætis Byrjun', artist: 'Sigur Rós' }); expect(await deepRow('r555')).toMatchObject({ id: 'r555' }); expect(await deepRow('99999999')).toBeUndefined(); expect(await deepRow('abc')).toBeUndefined(); });
});
