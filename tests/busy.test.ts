import { afterEach, beforeEach, expect, it, vi } from 'vitest';
const url = (u: unknown) => decodeURIComponent(String(u)), json = (x: unknown, status = 200) => new Response(JSON.stringify(x), { status });
beforeEach(() => { vi.resetModules(); vi.useFakeTimers(); vi.stubGlobal('localStorage', { getItem: () => null, setItem() {}, removeItem() {} }); });
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });
/** 时间走快一点，直到有结果 */
const run = async <T,>(p: Promise<T>) => { let done = false; const q = p.then(v => { done = true; return { v }; }, e => { done = true; return { e }; }); for (let i = 0; i < 400 && !done; i++) await vi.advanceTimersByTimeAsync(250); const r = await q as { v?: T; e?: Error }; if (r.e) throw r.e; return r.v as T; };
it('MusicBrainz 忙时浏览器只看到网络错误，也要再问；4xx 不再问', async () => {
  const { getJson } = await import('../src/catalog/musicbrainz'); let n = 0;
  vi.stubGlobal('fetch', vi.fn(async () => { n++; if (n < 3) throw new TypeError('Failed to fetch'); return n === 3 ? json({}, 502) : json({ ok: 1 }); })); expect(await run(getJson('https://musicbrainz.org/a'))).toEqual({ ok: 1 }); expect(n).toBe(4);
  n = 0; vi.stubGlobal('fetch', vi.fn(async () => { n++; return json({}, 404); })); await expect(run(getJson('https://musicbrainz.org/b'))).rejects.toThrow('404'); expect(n).toBe(1);
});
it('没问到曲目不说成“没有”，也不记下来', async () => {
  const { getPressing } = await import('../src/catalog'), { fromRow } = await import('../src/catalog/discogs'), album = () => ({ id: '9', mb: 'x', source: 'discogs' as const, title: 'T', artist: 'A', year: '2000', genre: '摇滚', pressings: [fromRow(['1', '2000', 'US', 'L', 'C', '1||LP'])] });
  let up = false; vi.stubGlobal('fetch', vi.fn(async (u: unknown) => { if (!up) throw new TypeError('Failed to fetch'); return url(u).includes('itunes') ? json({ results: [] }) : json({ releases: [], 'release-count': 0 }); }));
  const a = album(), p = await run(getPressing(a, '1')); expect(p.borrowed).toBe('missed'); expect(p.sides).toHaveLength(2); expect(a.pressings[0].sides).toHaveLength(0);
  up = true; const q = await run(getPressing(a, '1')); expect(q.borrowed).toBe('none'); expect(a.pressings[0]).toBe(q);
});
