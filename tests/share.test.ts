import { describe, expect, it } from 'vitest';
import { openShelf, packShelf, type ShelfItem } from '../src/catalog/shelf';

const one = (x: Partial<ShelfItem> = {}): ShelfItem => ({ src: 'discogs', id: '12', pid: '345', title: '夜の海', artist: '甲 & 乙', coverUrl: 'https://coverartarchive.org/release-group/x/front-500', palette: ['#102030', '#ffeedd'], at: 1, pressing: { id: '345', year: '1980', country: 'Japan', label: 'K', catno: 'C-1', size: 7, largeHole: true, rpm: 45, weight: 40, look: { style: 'translucent', colors: ['#c01020'], opacity: 0.6, text: 'Red Translucent' }, packaging: 'single', inner: 'white', sides: [], notes: '很长的说明' }, ...x });
/** 照着格式自己写一条链接：别人也可以 */
const forge = async (rows: unknown) => { const b = new Uint8Array(await new Response(new Blob([JSON.stringify(rows)]).stream().pipeThrough(new CompressionStream('deflate-raw'))).arrayBuffer()); return btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
describe('收藏写进链接', () => {
  it('来回一趟，展示要用的都在', async () => {
    const [a, b] = await openShelf(await packShelf([one(), one({ pid: '9', pressing: { ...one().pressing, id: '9', size: 12, largeHole: undefined, shape: 'heart', look: { style: 'black', colors: ['#111'], opacity: 1, text: '' } } })]));
    expect(a).toMatchObject({ src: 'discogs', id: '12', pid: '345', title: '夜の海', artist: '甲 & 乙', coverUrl: one().coverUrl, palette: ['#102030', '#ffeedd'], pressing: { id: '345', label: 'K', size: 7, largeHole: true, look: one().pressing.look } }); expect(b.pressing).toMatchObject({ size: 12, shape: 'heart', look: { style: 'black' } });
  });
  it('链接能直接放进网址，五十张也不太长', async () => { const s = await packShelf(Array.from({ length: 50 }, (_, i) => one({ id: String(1000 + i * 37), pid: String(9000 + i * 91), title: `第 ${i} 张` }))); expect(s).toMatch(/^[\w-]+$/); expect(s.length).toBeLessThan(4000); });
  it('乱写的链接：别处的图片、认不得的花色和来源都不收', async () => {
    const l = await openShelf(await forge([[2, '1', '2', 'A', 'B', 'https://evil.example/x.png', ['red'], 0, 5, 99, 'blob', 0, '__proto__', ['#fff'], 9, 1], [9, '1', '2', 'A', 'B'], ['x'], null, [2, {}, '2', 'A', 'B'], [2, '1', '2', '', 'B']]));
    expect(l).toHaveLength(1); expect(l[0]).toMatchObject({ coverUrl: undefined, palette: undefined, pressing: { label: '', size: 12, shape: undefined, look: { style: 'black' } } }); expect(await openShelf(await forge({ a: 1 }))).toEqual([]);
  });
  it('断掉的链接报错，不会卡住', async () => { const s = await packShelf([one(), one({ id: '13' })]); await expect(openShelf(s.slice(0, 40))).rejects.toThrow(); await expect(openShelf('***')).rejects.toThrow(); });
  it('撑得很大的链接中途就停', async () => { await expect(openShelf(await forge(['x'.repeat(5e6)]))).rejects.toThrow('too long'); });
});
