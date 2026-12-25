declare const process: { env: Record<string, string | undefined> };
import { describe, expect, it } from 'vitest';
import { fillMusicBrainz, loadMusicBrainz, searchMusicBrainz } from '../src/catalog/musicbrainz';
// 联网检查，平时跳过：LIVE=1 NODE_USE_ENV_PROXY=1 npx vitest run tests/live.test.ts
// MusicBrainz 要求标明应用；浏览器会带自己的 User-Agent，Node 要手动加
const raw = globalThis.fetch; if (process.env.LIVE) globalThis.fetch = (u, i) => raw(u, { ...i, headers: { ...i?.headers, 'User-Agent': 'VinylPlayerSimulator/0.1' } });
describe.skipIf(!process.env.LIVE)('MusicBrainz 实测', () => {
  it('搜索 → 版本 → 曲目', async () => {
    const list = await searchMusicBrainz('random access memories daft punk'); expect(list.length).toBeGreaterThan(0); console.log(list.slice(0, 4).map(a => `${a.title} / ${a.artist} / ${a.year} / ${a.genre}`));
    const a = await loadMusicBrainz(list[0].id); expect(a.pressings.length).toBeGreaterThan(0);
    console.log(a.pressings.map(p => [p.year, p.country, p.label, p.catno, p.size, p.rpm, p.weight, p.look.style, p.look.text, p.packaging, p.notes, p.assumed].join(' | ')).join('\n'));
    const p = await fillMusicBrainz(a.pressings[0]); console.log(p.sides.map(s => s.name + ': ' + s.tracks.map(t => `${t.title} ${Math.round(t.duration)}`).join(', ')).join('\n'), p.coverUrl, p.backUrl);
    expect(p.sides.length % 2).toBe(0); expect(p.sides.every(s => s.tracks.length > 0)).toBe(true);
  }, 50000);
});

// 云端由代理注入 token，这里不需要真实值
describe.skipIf(!process.env.LIVE)('Discogs 实测', () => {
  it('搜索 → 版本 → 单个版本', async () => {
    const mem = new Map<string, string>(); Object.assign(globalThis, { localStorage: { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => mem.set(k, v), removeItem: (k: string) => mem.delete(k) } });
    const { searchDiscogs, loadDiscogs, fillDiscogs } = await import('../src/catalog/discogs');
    const list = await searchDiscogs(process.env.Q ?? 'random access memories daft punk'); expect(list.length).toBeGreaterThan(0);
    const a = await loadDiscogs(list[0].id); expect(a.pressings.length).toBeGreaterThan(0); console.log(a.title, a.artist, a.year, a.pressings.length, a.coverUrl);
    for (const p of a.pressings.slice(0, 3)) console.log([p.year, p.country, p.catno, p.size, p.rpm, p.weight, p.look.style, p.look.colors, p.packaging, p.notes].join(' | '));
    const pick = a.pressings.slice(-14);
    for (const x of pick) { const p = await fillDiscogs(x); console.log('版本', p.year, p.look.style, p.look.colors.join(), p.look.text, '|', p.notes, '|', p.assumed?.join()); expect(p.sides.length % 2).toBe(0); expect(p.sides.length).toBeGreaterThan(0); }
  }, 50000);
});
