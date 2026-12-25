import { describe, expect, it } from 'vitest';
import { buildGroove, DIMS, dimsOf } from '../src/audio/groove';
import { Deck } from '../src/audio/deck';
import { findHolo, fitSides, fromFormat, readFormats, seeNotes } from '../src/catalog/discogs';
import { holoNotes, outline, parseHolo, parseShape, SEG, SHAPE } from '../src/catalog/shape';
import type { DiscSize, Shape, Side } from '../src/catalog/types';
import PICKS from '../src/catalog/picks.json';

const b = { id: '1', year: '', country: '', label: '', catno: '' }, ALL = Object.keys(SHAPE) as Shape[];
describe('异形唱片', () => {
  it('外形只认资料写明的', () => {
    const f = (t: string) => parseShape(`${t}, 7", 45 RPM, Shape`);
    expect(['Red Heart', 'Circular Saw Blade', 'Hexagonal', 'Ghost White, Pumpkin-Shaped', 'Yellow Star', 'Cross Shaped, Hot Pink', 'Colored Egg Shape'].map(f)).toEqual(['heart', 'saw', 'hexagon', 'pumpkin', 'star', 'cross', 'egg']);
    expect(f('Pink Marbled')).toBe('unknown'); expect(f('Blue Translucent, Star Of David')).toBe('unknown'); expect(parseShape('LP, Album, Pumpkin Patch Splatter')).toBeUndefined(); expect(parseShape('7" Vinyl', 'heart-shaped picture disc')).toBe('heart');
    const u = fromFormat(b, 'Pink Marbled, 8", Shape', 'Pink Marbled'); expect([u.shape, u.size, u.inch]).toEqual([undefined, 10, '8']); expect(u.assumed).toContain('外形');
    const h = fromFormat({ ...b, country: 'US' }, 'Red Heart, 7", 45 RPM, Shape', 'Red Heart'); expect([h.shape, h.largeHole, h.look.colors[0]]).toEqual(['heart', undefined, '#b9151f']); expect(fromFormat(b, 'LP, 2 x 10"').inch).toBeUndefined();
  });
  it('套装里只有一张是异形时，不把别的也切成异形', () => {
    const v = (text: string, ...descriptions: string[]) => ({ name: 'Vinyl', qty: '1', text, descriptions });
    expect(readFormats([v('Blue', 'LP'), v('Yellow Star', '7"', 'Shape')]).full).toMatch(/Shape \(1 of 2\)/); expect(parseShape(readFormats([v('Blue', 'LP'), v('Star Shaped', '7"', 'Shape')]).full)).toBeUndefined(); expect(readFormats([v('Red Heart', '7"', 'Shape')]).full).toMatch(/Shape/);
  });
  it('每种外形：一圈不断、法线朝外、装得下标芯和声槽、放得进唱盘', () => {
    for (const s of ALL) {
      const o = outline(s); expect(o.rim.length).toBeGreaterThanOrEqual(SEG); expect(Math.max(...o.rim.map(p => p.r))).toBeCloseTo(1, 3);
      o.rim.forEach((p, i) => { if (i) expect(p.a).toBeGreaterThan(o.rim[i - 1].a); expect(Math.hypot(p.nx, p.ny)).toBeCloseTo(1, 5); expect(p.nx * Math.cos(p.a) + p.ny * Math.sin(p.a)).toBeGreaterThan(-0.05); });
      for (const size of [7, 10, 12] as DiscSize[]) { const d = dimsOf({ size, shape: s }); expect(d.far).toBeLessThanOrEqual(DIMS[12].radius); expect(d.radius).toBeLessThan(d.far * o.inner); expect(d.outer - d.inner).toBeGreaterThan(0.12); }
    }
    expect(dimsOf({ size: 12 }).far).toBe(DIMS[12].radius);
  });
  it('声槽只在圆里；针放在圆外的胶边上不落', () => {
    const side: Side = { name: 'A', tracks: [{ id: 'a', title: '', duration: 210 }] }, g = buildGroove(side, 7, 'heart'), d = new Deck(), run = (s: number) => { for (let i = 0; i < s * 60; i++) d.step(1 / 60); };
    expect(g.bands[0].r0).toBeLessThan(g.dims.radius); expect(g.end).toBeGreaterThanOrEqual(g.dims.inner - 1e-9); d.groove = g; d.grab(); run(0.5); d.drag(1.1); d.release(); run(3); expect(d.down).toBe(false); d.grab(); run(0.5); d.drag(0.72); d.release(); run(3); expect(d.down).toBe(true);
  });
});
it('没登记时长的曲目不会把一面撑爆', () => {
  const t = (duration: number, assumed?: boolean) => ({ id: 'x', title: '', duration, ...(assumed ? { assumed } : {}) }), sum = (s: Side[]) => s[0].tracks.reduce((n, x) => n + x.duration, 0);
  expect(sum(fitSides([{ name: 'A', tracks: [t(300), ...Array.from({ length: 12 }, () => t(210, true))] }], 12))).toBeLessThanOrEqual(1330); expect(sum(fitSides([{ name: 'A', tracks: [t(200), t(210, true)] }], 12))).toBe(410);
});
describe('盘面图案', () => {
  it('分清唱片上的全息和封套上的全息', () => {
    expect(['Hologram Edition, 200 Gram', 'Gatefold, Laser Etched', 'Laser-Etched Hologram', 'Hologroove Hologram', 'Light Blue Holographic Broken Glass'].map(t => parseHolo(t)?.kind)).toEqual(['hologram', 'laser', 'hologram', 'hologram', 'foil']);
    expect(['Hologram Cover', 'Holographic Gatefold', 'Silver Holographic Sleeve', 'Hologram Sticker', 'LP, Etched', 'Green Marbled'].map(t => parseHolo(t))).toEqual(Array(6).fill(undefined)); expect(parseHolo('LP, Etched', true)?.kind).toBe('etched');
  });
  it('在哪一面看备注', () => {
    expect(holoNotes('DMM pressing. Hologram of a star (etched on the dead wax of side B) by an artist.')).toEqual({ kind: 'hologram', side: 1 }); expect(holoNotes('Side Two shows a rainbow hologram on the vinyl surface.')).toEqual({ kind: 'laser', side: 1 });
    expect(holoNotes('Hologram sticker on the cover. Side A plays at 45.')).toBeUndefined(); expect(holoNotes('Insert shows info about the hologram.')).toBeUndefined();
    const s = (n: number): Side => ({ name: 'x', tracks: Array.from({ length: n }, (_, i) => ({ id: String(i), title: '', duration: 1 })) }), p = (f: string) => fromFormat(b, f);
    expect(findHolo(p('LP, Single Sided, Etched'), [s(3), s(0)])).toEqual({ kind: 'etched', side: 1 }); expect(findHolo(p('LP, Etched'), [s(3), s(3)])).toBeUndefined(); expect(findHolo(p('Hologram Edition, LP'), [s(3), s(3)])).toEqual({ kind: 'hologram' });
  });
  it('备注写明透明的彩胶按透明显示', () => {
    const red = fromFormat(b, 'Red Heart, 7"', 'Red Heart').look; expect(seeNotes(red, 'Limited heart-shaped 7" in clear red vinyl.')).toBe('clear red vinyl'); expect(seeNotes(red, 'Also available on clear blue vinyl.')).toBeUndefined(); expect(seeNotes(red, 'Clear vinyl sleeve.')).toBeUndefined();
  });
  it('精选里异形和全息都有，先展示的版本在名单里', () => { const ps = PICKS.flatMap(a => a.ps as { f: string; h?: { kind: string } }[]); expect(new Set(ps.map(p => parseShape(p.f)))).toEqual(new Set([undefined, 'heart', 'pumpkin', 'hexagon'])); expect(new Set(ps.map(p => p.h?.kind))).toEqual(new Set([undefined, 'hologram', 'laser'])); for (const a of PICKS) if ('star' in a && a.star) expect(a.ps.some(p => p.id === String(a.star))).toBe(true); });
});
