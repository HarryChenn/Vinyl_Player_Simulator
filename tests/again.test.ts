import { afterEach, expect, it, vi } from 'vitest';
import { again, own } from '../src/again';
afterEach(() => vi.unstubAllGlobals());
it('托管偶尔回 503 或断线，自动再取；404 不再取', async () => {
  const seq = (l: (number | Error)[]) => { const f = vi.fn(async () => { const x = l.shift()!; if (x instanceof Error) throw x; return new Response('ok', { status: x }); }); vi.stubGlobal('fetch', f); return f; };
  let f = seq([503, new TypeError('断线'), 200]); expect((await own('a', 1)).status).toBe(200); expect(f).toHaveBeenCalledTimes(3);
  f = seq([404]); expect((await own('a', 1)).status).toBe(404); expect(f).toHaveBeenCalledTimes(1);
  f = seq([503, 503, 503, 503, 200]); await expect(own('a', 1)).rejects.toThrow('503'); expect(f).toHaveBeenCalledTimes(4);
  let n = 0; expect(await again(async () => { if (++n < 2) throw new Error('x'); return n; }, 1)).toBe(2);
});
