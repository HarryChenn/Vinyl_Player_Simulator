import { afterEach, describe, expect, it, vi } from 'vitest';
import { fetchFull, fillOld, matchOld, OLD_KINDS, readItem, toOld } from '../src/catalog/old';
import { findLabel } from '../src/scene/photo';
import { thickOf } from '../src/scene/record';
import { detail } from '../src/catalog/terms';
import LIST from '../public/catalog/old.json';
const ROWS = LIST as unknown as Parameters<typeof toOld>[0][];
afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });
describe('整首的老唱片', () => {
  it('名单齐整：编号不重复，都在 1925 年以前，两面都有', () => {
    expect(ROWS.length).toBeGreaterThan(3000); expect(new Set(ROWS.map(r => r[0])).size).toBe(ROWS.length);
    expect(ROWS.filter(r => !(r[9] >= 1890 && r[9] <= 1925) || !r[1] || !r[2] || !r[3] || !r[4] || !r[5] || ![7, 10, 12].includes(r[10]) || r[11] >= OLD_KINDS.length)).toEqual([]);
  });
  it('一行变成一张唱片：两面歌名、虫胶 78 转、标芯照片的地址，编号去掉面标', () => {
    const a = toOld([101463, 'africa_band', 'shake_band', 'Africa', 'Shake Your Feet', 'Memphis Five', '', 'Perfect', '14298-A', 1924, 10, 1]), p = a.pressings[0];
    expect([a.id, a.title, a.artist, a.genre, a.year]).toEqual(['101463', 'Africa / Shake Your Feet', 'Memphis Five', '爵士', '1924']); expect(a.coverUrl).toBe('https://archive.org/services/img/78_africa_band_gbia0101463a');
    expect([p.rpm, p.size, p.packaging, p.catno, p.look.text]).toEqual([78, 10, 'paper', '14298', 'Shellac']); expect(matchOld(a, ['memphis', 'afr'])).toBe(true); expect(matchOld(a, ['frica'])).toBe(false);
    expect(toOld([2, 'a', 'b', 'X', 'Y', 'One', 'Two', 'L', '9158', 1920, 12, -1])).toMatchObject({ artist: 'One / Two', genre: '' });
  });
  it('Edison 的钻石唱片是 80 转的厚盘，不是虫胶；英国的 Edison Bell 是另一家，照旧', () => {
    const make = (label: string) => toOld([1, 'a', 'b', 'X', 'Y', 'One', '', label, '50443-R', 1917, 10, -1]).pressings[0], p = make('Edison');
    expect(p).toMatchObject({ rpm: 78, spin: 80, thick: 6.35, weight: 280, catno: '50443', look: { text: 'Diamond Disc', style: 'black' } }); expect(thickOf(p) * 2).toBeCloseTo(0.0635); expect(detail(p)).toEqual([]); expect(make('Edison Bell Winner')).toMatchObject({ rpm: 78, weight: 200, look: { text: 'Shellac' } }); expect(make('Edison Bell Winner').spin).toBeUndefined();
  });
  it('挑歌名命名的那份录音，读得出“3:29”和“209.6”两种时长', () => {
    const f = [{ name: '_78_x_a_01_3.5_ET.mp3', length: '10' }, { name: 'Africa - Band.mp3', length: '3:29', size: '6593608' }, { name: 'x_itemimage.jpg', format: 'Item Image' }, { name: 'x.jpg', format: 'JPEG' }];
    expect(readItem(f)).toEqual({ audio: 'Africa - Band.mp3', size: 6593608, time: 209, photo: 'x_itemimage.jpg' }); expect(readItem([{ name: '78_x.mp3', length: '209.6' }])).toMatchObject({ audio: '78_x.mp3', time: 209.6, photo: undefined }); expect(readItem([])).toMatchObject({ audio: undefined, time: 0 });
  });
  it('打开时才去问两面的录音；一面没有录音也照样能打开', async () => {
    const a = toOld([7, 's1', 's2', 'One', 'Two', 'Who', '', 'L', '1', 1920, 10, -1]), ask: string[] = [];
    vi.stubGlobal('fetch', async (u: string) => { ask.push(u); return { ok: true, json: async () => ({ result: u.includes('0007a') ? [{ name: 'One #1.mp3', length: '180', size: '5' }] : [] }) }; });
    const p = await fillOld(a, a.pressings[0]); expect(ask).toEqual(['https://archive.org/metadata/78_s1_gbia0000007a/files', 'https://archive.org/metadata/78_s2_gbia0000007b/files']);
    expect(p.sides.map(s => s.tracks[0].full?.url)).toEqual(['https://archive.org/download/78_s1_gbia0000007a/One%20%231.mp3', undefined]); expect(p.sides[0].tracks[0].duration).toBe(180); expect(p.sides[1].tracks[0].assumed).toBe(true);
  });
  it('录音整个取下来，报告进度；断了会再试', async () => {
    let n = 0; const body = () => new ReadableStream({ start(c) { c.enqueue(new Uint8Array(4)); c.enqueue(new Uint8Array(6)); c.close(); } });
    vi.stubGlobal('fetch', async () => { if (!n++) throw new TypeError('Failed to fetch'); return new Response(body(), { headers: { 'content-type': 'audio/mpeg' } }); });
    const seen: number[] = [], t = { id: 'a', title: 'x', duration: 1, full: { url: 'https://x/a.mp3', size: 10 } }, u = await fetchFull(t, k => seen.push(k), new AbortController().signal); expect(u.startsWith('blob:')).toBe(true); expect(seen).toEqual([0.4, 0.99]); expect(n).toBe(2);
    const c = new AbortController(); c.abort(); n = 0; await expect(fetchFull(t, () => {}, c.signal)).rejects.toThrow();
  });
});
describe('从照片里找标芯', () => {
  const N = 192, draw = (cx: number, cy: number, r: number, paper: number[], wax: number[]) => { const d = new Uint8ClampedArray(N * N * 4); for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const q = Math.hypot(x - cx, y - cy), c = q < 9 ? [200, 200, 200] : q > r - 6 && q < r - 4.6 ? [215, 185, 110] : q < r ? paper : wax; d.set([...c, 255], (y * N + x) * 4); } return d; };
  it('大小不一、略有偏心，里面印着金圈，也找得到纸边', () => { for (const [cx, cy, r] of [[96, 96, 62], [98, 94, 72], [94, 97, 84]]) { const c = findLabel(draw(cx, cy, r, [150, 25, 30], [22, 20, 19]), N); expect(Math.abs(c.r - r)).toBeLessThan(3); expect(Math.hypot(c.x - cx, c.y - cy)).toBeLessThan(3); } });
  it('压印在盘面上、没有纸标芯的，按常见大小', () => { expect(findLabel(draw(96, 96, 70, [24, 23, 22], [22, 20, 19]).fill(20), N)).toEqual({ x: 96, y: 96, r: N * 0.38 }); });
});
