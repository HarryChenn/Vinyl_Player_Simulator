import type { Holo, Shape } from './types';

/** 外形从格式文字里认：只认写明了的；登记为异形却没写是什么形状的，返回 unknown，按圆形显示并注明 */
const WORDS: [RegExp, Shape][] = [[/heart/, 'heart'], [/saw|\bbuzz/, 'saw'], [/hexagon/, 'hexagon'], [/octagon/, 'octagon'], [/nonagon/, 'nonagon'], [/decagon/, 'decagon'], [/triang/, 'triangle'], [/square/, 'square'], [/pumpkin/, 'pumpkin'], [/flower|daisy/, 'flower'], [/cloud(?!y)/, 'cloud'], [/\begg/, 'egg'], [/\bcross\b/, 'cross'], [/\bstar\b(?! of)/, 'star']];
export function parseShape(f: string, text = f): Shape | 'unknown' | undefined {
  // “Shape (1 of 3)” 是套装里只有一部分异形，不能整套都切
  if (/\bShape \(\d/.test(f) || (!/(^|,\s*)Shape\s*(,|$)/.test(f) && !/[- ]shaped\b/i.test(text))) return undefined;
  const t = text.toLowerCase(); return WORDS.find(([re]) => re.test(t))?.[1] ?? 'unknown';
}

export const SHAPE: Record<Shape, [string, string]> = { heart: ['心形', 'Heart'], star: ['星形', 'Star'], square: ['方形', 'Square'], triangle: ['三角形', 'Triangle'], hexagon: ['六边形', 'Hexagon'], octagon: ['八边形', 'Octagon'], nonagon: ['九边形', 'Nonagon'], decagon: ['十边形', 'Decagon'], saw: ['锯片形', 'Saw blade'], pumpkin: ['南瓜形', 'Pumpkin'], egg: ['蛋形', 'Egg'], flower: ['花形', 'Flower'], cloud: ['云形', 'Cloud'], cross: ['十字形', 'Cross'] };
/** 说的是封套、贴纸，不是唱片 */
const NOT_DISC = /cover|sleeve|gatefold|jacket|sticker|wallet|\bobi\b|insert|label|box/i;
/** 从格式文字里认盘面图案；blank：有没有整面空白的一面 */
export function parseHolo(f: string, blank = false): Holo | undefined {
  const t = f.split(/[,;]/).filter(x => !NOT_DISC.test(x)).join(',').toLowerCase();
  return /hologra(m|ph\b)|hologroove|holograph(ic)? etch/.test(t) ? { kind: 'hologram' } : /laser[- ]?etch/.test(t) ? { kind: 'laser' } : /holographic|holofoil/.test(t) ? { kind: 'foil' } : blank && /\betched\b/.test(t) ? { kind: 'etched' } : undefined;
}
/** 版本备注里常写明全息在哪一面，格式文字里没有 */
export function holoNotes(notes: string): Holo | undefined {
  for (const x of notes.split(/(?<=[.!?])\s|[\n·•]/)) {
    if (!/hologra(m|ph)/i.test(x) || NOT_DISC.test(x) || !/\bside|dead ?wax|run-?out|vinyl|etch/i.test(x)) continue;
    const m = /\bside[- ]?(one|two|three|four|[A-H]|[1-8])\b/i.exec(x)?.[1].toLowerCase(), w = m ? ['one', 'two', 'three', 'four'].indexOf(m) : -1, side = !m ? undefined : w >= 0 ? w : /\d/.test(m) ? Number(m) - 1 : m.charCodeAt(0) - 97;
    return { kind: /rainbow|laser/i.test(x) ? 'laser' : 'hologram', ...(side === undefined ? {} : { side }) };
  }
  return undefined;
}

type P = [number, number];
/** 每个角换成一小段弧 */
const soft = (v: P[], k: number): P[] => v.flatMap((b, i) => { const a = v[(i + v.length - 1) % v.length], c = v[(i + 1) % v.length], p = (q: P): P => [b[0] + (q[0] - b[0]) * k, b[1] + (q[1] - b[1]) * k], s = p(a), e = p(c); return Array.from({ length: 9 }, (_, j): P => { const t = j / 8, u = 1 - t; return [u * u * s[0] + 2 * u * t * b[0] + t * t * e[0], u * u * s[1] + 2 * u * t * b[1] + t * t * e[1]]; }); });
/** 从正上方起顺着角度走一圈 */
const polar = (n: number, r: (a: number) => number): P[] => Array.from({ length: n }, (_, i) => { const a = i / n * Math.PI * 2; return [-Math.sin(a) * r(a), Math.cos(a) * r(a)]; });
const gon = (n: number, turn = 0) => soft(polar(n, () => 1).map(([x, y]): P => [x * Math.cos(turn) - y * Math.sin(turn), x * Math.sin(turn) + y * Math.cos(turn)]), 0.06);
const DRAW: Record<Shape, () => P[]> = {
  // 两个圆瓣各自收到同一个小圆尖上
  heart: () => { const bx = 0.44, by = 1.1, R = 0.52, t = 0.13, L = Math.hypot(bx, by), b = (t - R) / L, c = Math.sqrt(1 - b * b);
    const out = (x: number, y: number) => { const h = (x * bx + y * by) / L, w = Math.abs(x * by - y * bx) / L, k = h * c - w * b; return (k < 0 ? Math.hypot(w, h) - t : k > c * L ? Math.hypot(w, h - L) - R : w * c + h * b - t) > 0; };
    return polar(360, a => { let lo = 0.3, hi = 1.6; while (hi - lo > 1e-6) { const m = (lo + hi) / 2; if (out(Math.abs(Math.sin(a)) * m, Math.cos(a) * m + 0.8)) hi = m; else lo = m; } return lo; }); },
  star: () => soft(polar(10, a => Math.round(a / Math.PI * 5) % 2 ? 0.63 : 1), 0.2), square: () => gon(4, Math.PI / 4), triangle: () => soft(polar(3, () => 1), 0.16), hexagon: () => gon(6, Math.PI / 6), octagon: () => gon(8, Math.PI / 8), nonagon: () => gon(9), decagon: () => gon(10),
  saw: () => polar(24 * 14, a => { const t = a / Math.PI * 12 % 1; return t < 0.86 ? 0.9 + 0.1 * (t / 0.86) ** 1.4 : 1 - 0.1 * (t - 0.86) / 0.14; }),
  // 南瓜：扁圆，上下有瓜棱的凹口，顶上一个瓜蒂
  pumpkin: () => polar(360, a => { const x = Math.abs(Math.sin(a)), y = Math.cos(a), body = (0.93 + 0.1 * Math.abs(Math.sin(a * 3)) ** 0.7 * Math.abs(y)) / Math.hypot(x, y / 0.86); return y > 0 ? Math.max(body, Math.min(1.02 / y, x > 1e-6 ? 0.115 / x : 9)) : body; }),
  egg: () => Array.from({ length: 180 }, (_, i): P => { const a = i / 180 * Math.PI * 2, y = Math.cos(a); return [-Math.sin(a) * 0.8 * (1 - 0.13 * y), y]; }),
  flower: () => polar(360, a => 0.8 + 0.2 * Math.abs(Math.cos(a * 3)) ** 0.75), cloud: () => polar(360, a => { const w = [0, 0.95, 1.9, 2.75, 3.53, 4.38, 5.33].map(c => { const d = Math.atan2(Math.sin(a - c), Math.cos(a - c)); return Math.cos(Math.min(1.5, Math.abs(d))) * 0.62 + Math.sqrt(Math.max(0, 0.36 ** 2 - (0.62 * Math.sin(d)) ** 2)); }); return Math.max(0.74, ...w); }),
  cross: () => { const w = 0.5; return soft([[w, 1], [-w, 1], [-w, w], [-1, w], [-1, -w], [-w, -w], [-w, -1], [w, -1], [w, -w], [1, -w], [1, w], [w, w]], 0.08); },
};
/** 一圈边缘：角度（逆时针，y 朝上）、到主轴的距离（最远处为 1）、朝外的法线 */
export interface Rim { a: number; r: number; nx: number; ny: number }
export interface Outline { rim: Rim[]; /** 主轴到最近边缘的距离 */ inner: number }
/** 圆周至少分成这么多段 */
export const SEG = 256;
const TAU = Math.PI * 2, done = new Map<Shape, Outline>();
export function outline(s: Shape): Outline {
  let o = done.get(s); if (o) return o; const raw = DRAW[s](), H = Math.max(...raw.map(p => Math.abs(p[1])));
  // 边上补点，再上下挪主轴，让能刻槽的圆尽量大
  const v = raw.flatMap((a, i) => { const b = raw[(i + 1) % raw.length], n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / H / 0.03)); return Array.from({ length: n }, (_, j): P => [a[0] + (b[0] - a[0]) * j / n, a[1] + (b[1] - a[1]) * j / n]); });
  let best = { k: -1, dy: 0, far: 1 }; for (let dy = -0.4; dy <= 0.4; dy += 0.01) { const d = v.map(p => Math.hypot(p[0], p[1] - dy * H)), far = Math.max(...d), k = Math.min(...d) / far; if (k > best.k + 1e-6) best = { k, dy: dy * H, far }; }
  const at = v.map(([x, y]): [number, number] => { const X = x / best.far, Y = (y - best.dy) / best.far; return [(Math.atan2(Y, X) + TAU) % TAU, Math.hypot(X, Y)]; }).sort((p, q) => p[0] - q[0]), n = at.length;
  // 两点之间是直线，不是圆弧
  const cut = (a: number): [number, number] => { let i = at.findIndex(p => p[0] > a); if (i < 0) i = 0; const [a0, r0] = at[(i + n - 1) % n], [a1, r1] = at[i], x0 = r0 * Math.cos(a0), y0 = r0 * Math.sin(a0), dx = r1 * Math.cos(a1) - x0, dy = r1 * Math.sin(a1) - y0; return [a, (x0 * dy - y0 * dx) / (Math.cos(a) * dy - Math.sin(a) * dx)]; };
  const all = [...Array.from({ length: SEG }, (_, i) => cut(i / SEG * TAU)), ...at].sort((p, q) => p[0] - q[0]).filter((p, i, l) => !i || p[0] - l[i - 1][0] > 1e-5), xy = all.map(([a, r]): P => [r * Math.cos(a), r * Math.sin(a)]);
  const side = (p: P, q: P): P => { const x = q[1] - p[1], y = p[0] - q[0], l = Math.hypot(x, y) || 1; return [x / l, y / l]; };
  const rim = all.map(([a, r], i): Rim => { const p = side(xy[(i + all.length - 1) % all.length], xy[i]), q = side(xy[i], xy[(i + 1) % all.length]), x = p[0] + q[0], y = p[1] + q[1], l = Math.hypot(x, y) || 1; return { a, r, nx: x / l, ny: y / l }; });
  o = { rim, inner: Math.min(...rim.map(p => p.r)) }; done.set(s, o); return o;
}
