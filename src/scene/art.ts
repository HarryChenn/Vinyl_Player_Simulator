import { L } from '../i18n';
import type { Album, Pressing, Side, VinylLook } from '../catalog/types';
import { rng } from '../rng';
import { dimsOf, fmt, type GrooveMap } from '../audio/groove';
import { outline } from '../catalog/shape';

export const FONT = '"Archivo Variable", "Noto Sans SC Variable", "Noto Sans SC", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", "Noto Sans CJK SC", "WenQuanYi Zen Hei", sans-serif';
/** 中文字体按字分包，画进画布前要先把用到的字载入 */
export const loadArtFont = (text: string) => Promise.race([Promise.resolve(document.fonts?.load(`700 40px ${FONT}`, text + '面转正反')).catch(() => []), new Promise(r => setTimeout(r, 4000))]);
type Ctx = CanvasRenderingContext2D;
export function canvas(w: number, h = w): [HTMLCanvasElement, Ctx] { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d')!]; }
const rgb = (hex: string) => { const n = parseInt(hex.slice(1), 16); return [n >> 16, (n >> 8) & 255, n & 255]; };
export const lum = (hex: string) => { const [r, g, b] = rgb(hex); return (0.299 * r + 0.587 * g + 0.114 * b) / 255; };
const disc = (g: Ctx, x: number, y: number, r: number, f: string) => { g.fillStyle = f; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); };
function fit(g: Ctx, text: string, max: number, size: number, weight = 700, stretch = 100) {
  let s = size; do { g.font = `${weight} ${s}px ${FONT}`; (g as unknown as { fontStretch: string }).fontStretch = stretch < 90 ? 'condensed' : stretch > 110 ? 'expanded' : 'normal'; s *= 0.94; } while (g.measureText(text).width > max && s > 8);
}

const PALETTES = [['#e6e1d5', '#22302f', '#b5472f', '#8b9a92'], ['#dfe3e6', '#1d2b45', '#c98a2b', '#8a97a6'], ['#efe6da', '#3a2430', '#2f7a78', '#c0a08a'], ['#e3e6dc', '#26331f', '#a8442f', '#9aa886']];
/** 封面取色；没有封面时按标题固定挑一组 */
export const paletteOf = (a?: Pick<Album, 'title' | 'palette' | 'plain'>) => a?.plain ? ['#c4a474', '#3b2a1d', '#7a2a1e', '#e9dcc0'] : a?.palette ?? PALETTES[(a?.title.length ?? 0) % PALETTES.length];
/** 从封面像素里挑四种颜色：最多的在前，彼此拉开距离，鲜艳的优先 */
export function paletteFrom(d: ArrayLike<number>): string[] {
  const m = new Map<number, number[]>(); for (let i = 0; i < d.length; i += 4) { const k = (d[i] >> 5) << 10 | (d[i + 1] >> 5) << 5 | d[i + 2] >> 5, v = m.get(k) ?? [0, 0, 0, 0]; v[0] += d[i]; v[1] += d[i + 1]; v[2] += d[i + 2]; v[3]++; m.set(k, v); }
  const all = [...m.values()].map(v => ({ c: [v[0] / v[3], v[1] / v[3], v[2] / v[3]], n: v[3] })).sort((a, b) => b.n - a.n), out = [all[0].c], far = (a: number[], b: number[]) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  while (out.length < 4) { let best = all[0], top = -1; for (const x of all) { const s = Math.sqrt(x.n) * (0.35 + (Math.max(...x.c) - Math.min(...x.c)) / 255) * Math.min(1, Math.min(...out.map(o => far(o, x.c))) / 130) ** 2; if (s > top) { top = s; best = x; } } out.push(best.c); }
  return out.map(c => '#' + c.map(v => Math.round(v).toString(16).padStart(2, '0')).join(''));
}
export const inkOn = (bg: string, pal: string[]) => { const x = [...pal].sort((a, b) => Math.abs(lum(b) - lum(bg)) - Math.abs(lum(a) - lum(bg)))[0]; return Math.abs(lum(x) - lum(bg)) > 0.42 ? x : lum(bg) > 0.5 ? '#161616' : '#f5f1e6'; };

/** 没有封面图时的占位：纯排版，不假装是真封面。inside 是折门内页，只留底色。坐标系 1000×1000 */
export function drawCover(g: Ctx, size: number, a: Pick<Album, 'title' | 'artist' | 'palette' | 'plain'>, inside = false) {
  const pal = paletteOf(a), [p0, p1, p2] = pal, R = rng(a.title + a.artist), ink = inkOn(p0, pal), pair = (y: number, s: number) => { g.fillStyle = ink; fit(g, a.title, 876, s, 700); g.fillText(a.title, 62, y); fit(g, a.artist, 876, 46, 500); g.fillText(a.artist, 64, y + 68); };
  g.save(); g.scale(size / 1000, size / 1000); g.beginPath(); g.rect(0, 0, 1000, 1000); g.clip(); g.fillStyle = p0; g.fillRect(0, 0, 1000, 1000);
  if (a.plain) { g.strokeStyle = p1; g.lineWidth = 6; g.strokeRect(46, 46, 908, 908); g.strokeRect(62, 62, 876, 876); if (!inside) { g.textAlign = 'center'; g.fillStyle = p2; fit(g, a.title, 760, 84, 800); g.fillText(a.title, 500, 200); g.fillStyle = p1; fit(g, a.artist, 760, 44, 500); g.fillText(a.artist, 500, 262); g.textAlign = 'left'; } }
  else if (!inside) { const q = Math.abs(lum(p1) - lum(p0)) > 0.12 ? p1 : ink; disc(g, 690, 690, 250, q); disc(g, 690, 690, 86, p2); disc(g, 690, 690, 10, p0); pair(166, 112); }
  // 纸张颗粒
  g.globalAlpha = 0.05; for (let i = 0; i < 2600; i++) { g.fillStyle = i % 2 ? '#fff' : '#000'; g.fillRect(R() * 1000, R() * 1000, 2.2, 2.2); }
  g.restore();
}

export function drawBack(g: Ctx, size: number, a: Album, p: Pressing) {
  const pal = paletteOf(a), bg = pal[0], ink = inkOn(bg, pal);
  g.save(); g.scale(size / 1000, size / 1000); g.fillStyle = bg; g.fillRect(0, 0, 1000, 1000); g.fillStyle = ink;
  fit(g, a.title, 880, 64, 800); g.fillText(a.title, 60, 110); fit(g, a.artist, 880, 34, 500); g.fillText(a.artist, 60, 156); g.fillRect(60, 186, 880, 3);
  const cols = 2, rows = Math.ceil(p.sides.length / cols), rh = 600 / rows;
  p.sides.forEach((s, i) => {
    const x = 60 + (i % cols) * 450, y = 246 + Math.floor(i / cols) * rh, lh = Math.min(38, (rh - 60) / Math.max(1, s.tracks.length));
    g.font = `800 26px ${FONT}`; g.fillText(L(`${s.name} 面`, `Side ${s.name}`), x, y);
    s.tracks.forEach((t, k) => { g.font = `500 ${Math.min(24, lh * 0.72)}px ${FONT}`; let n = `${k + 1}  ${t.title}`; while (g.measureText(n).width > 330 && n.length > 4) n = n.slice(0, -2) + '…'; g.fillText(n, x, y + 14 + lh * (k + 1)); g.textAlign = 'right'; g.fillText(t.duration && !t.assumed ? fmt(t.duration) : '', x + 410, y + 14 + lh * (k + 1)); g.textAlign = 'left'; });
  });
  g.font = `600 20px ${FONT}`; g.fillText([p.label, p.catno, p.year, p.country].filter(Boolean).join('   '), 60, 920);
  if (p.barcode) { g.fillStyle = '#fff'; g.fillRect(740, 850, 200, 92); g.fillStyle = '#111'; const R = rng(p.barcode); let x = 754; while (x < 924) { const w = 1.5 + R() * 4; g.fillRect(x, 860, w, 62); x += w + 1.5 + R() * 4; } g.font = `500 13px ${FONT}`; g.fillText(p.barcode, 754, 938); }
  g.restore();
}

export function drawLabel(a: Album, p: Pressing, side: Side): HTMLCanvasElement {
  const S = 1024, [c, g] = canvas(S), h = S / 2, pal = paletteOf(a);
  const R = rng(p.label), bg = pal[Math.floor(R() * pal.length)], ink = lum(bg) > 0.5 ? '#161616' : '#f5f1e6', acc = pal.find(x => Math.abs(lum(x) - lum(bg)) > 0.28 && x !== bg) ?? ink;
  disc(g, h, h, h, bg);
  const kind = Math.floor(R() * 3);
  if (kind === 0) { g.save(); g.beginPath(); g.arc(h, h, h, 0, 7); g.clip(); g.fillStyle = acc; g.fillRect(0, h - 26, S, 52); g.restore(); } else if (kind === 1) { g.strokeStyle = acc; g.lineWidth = 40; g.beginPath(); g.arc(h, h, h - 46, 0, 7); g.stroke(); } else { g.save(); g.beginPath(); g.arc(h, h, h, 0, 7); g.clip(); g.fillStyle = acc; g.fillRect(0, 0, S, 300); g.restore(); }
  g.textAlign = 'center'; const topInk = kind === 2 ? (lum(acc) > 0.5 ? '#161616' : '#f5f1e6') : ink;
  g.fillStyle = topInk; const lb = p.label || L('自主发行', 'Self-released'); fit(g, lb, 560, 104, 900, 120); g.fillText(lb, h, 232);
  g.fillStyle = ink; g.font = `600 30px ${FONT}`; g.fillText(p.catno, 190, h - 52); g.fillText(`${p.rpm === 33 ? '33⅓' : p.rpm} RPM`, 836, h - 52); g.font = `800 58px ${FONT}`; g.fillText(side.name, 836, h + 92); g.font = `500 24px ${FONT}`; g.fillText(p.year, 190, h + 84);
  const n = side.tracks.length, lh = Math.min(32, 150 / n); g.font = `500 ${lh * 0.84}px ${FONT}`; side.tracks.forEach((t, i) => { let s = `${i + 1}. ${t.title}`; while (g.measureText(s).width > 520) s = s.slice(0, -2) + '…'; g.fillText(s, h, 672 + i * lh); });
  fit(g, a.title, 560, 44, 800); g.fillText(a.title, h, 866); fit(g, a.artist, 430, 32, 500); g.fillText(a.artist, h, 910);
  // 压制留下的浅圈
  g.strokeStyle = 'rgba(0,0,0,.16)'; g.lineWidth = 5; g.beginPath(); g.arc(h, h, 150, 0, 7); g.stroke(); g.strokeStyle = 'rgba(255,255,255,.14)'; g.beginPath(); g.arc(h, h, 155, 0, 7); g.stroke();
  return c;
}

/** 值噪声 fbm */
function noise(seed: string) {
  const R = rng(seed), P = new Float32Array(4096).map(() => R());
  const v = (x: number, y: number) => { const xi = Math.floor(x), yi = Math.floor(y), a = x - xi, b = y - yi, u = a * a * (3 - 2 * a), w = b * b * (3 - 2 * b), q = (i: number, j: number) => P[((i * 73 + j * 179) % 4096 + 4096) % 4096]; return (q(xi, yi) * (1 - u) + q(xi + 1, yi) * u) * (1 - w) + (q(xi, yi + 1) * (1 - u) + q(xi + 1, yi + 1) * u) * w; };
  return (x: number, y: number) => v(x, y) * 0.5 + v(x * 2.1 + 9, y * 2.1) * 0.27 + v(x * 4.3, y * 4.3 + 5) * 0.15 + v(x * 8.9, y * 8.9) * 0.08;
}

/** 胶体颜色（平面俯视图，alpha 即不透明度） */
export function drawVinyl(S: number, look: VinylLook, seed: string, a?: Album, cover?: CanvasImageSource): HTMLCanvasElement {
  const [c, g] = canvas(S), h = S / 2, R = rng(seed + look.text), C = look.colors, c0 = C[0], c1 = C[1] ?? C[0], c2 = C[2] ?? c1;
  const clear = '#dfe6e4';
  const fill = (hex: string, al: number) => { const [r, gg, b] = rgb(hex); g.fillStyle = `rgba(${r},${gg},${b},${al})`; g.fillRect(0, 0, S, S); };
  const pixels = (f: (x: number, y: number, r: number, th: number) => [number[], number]) => {
    const n = Math.min(S, 640), [t, q] = canvas(n), im = q.createImageData(n, n);
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const X = x / n * 2 - 1, Y = y / n * 2 - 1, r = Math.hypot(X, Y); if (r > 1.02) continue; const [col, al] = f(X, Y, r, Math.atan2(Y, X)), i = (y * n + x) * 4; im.data[i] = col[0]; im.data[i + 1] = col[1]; im.data[i + 2] = col[2]; im.data[i + 3] = al * 255; }
    q.putImageData(im, 0, 0); g.drawImage(t, 0, 0, S, S);
  };
  const mix = (p: number[], q: number[], k: number) => p.map((v, i) => v + (q[i] - v) * k), sm = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  const A = rgb(c0), B = rgb(c1), D = rgb(c2), al = (hex: string) => hex === clear ? 0.18 : look.opacity;
  switch (look.style) {
    case 'black': fill('#0b0b0c', 1); break;
    case 'solid': case 'clear': case 'translucent': case 'glow': fill(c0, look.opacity); break;
    case 'marble': { const N = noise(seed); pixels((x, y) => { const w = N(x * 2 + 3, y * 2 + 3) * 3.4, k = sm(0.42, 0.62, N(x * 2.2 + w, y * 2.2 - w)); return [mix(A, B, k), al(c0) + (al(c1) - al(c0)) * k]; }); break; }
    case 'smoke': { const N = noise(seed), base = c0 === clear ? rgb('#c9cfcd') : A, thin = c0 === clear ? 0.36 : 0.66; pixels((x, y) => { const w = N(x * 1.6 + 3, y * 1.6) * 3, k = sm(0.35, 0.75, N(x * 1.8 + w, y * 1.8 + w)); return [mix(base, B, k), thin + k * (0.92 - thin)]; }); break; }
    // 两块料压在一起，交界处互相渗进去
    case 'merge': { const N = noise(seed), n = C.length, V = C.slice(0, 4).map(rgb), O = C.map(al); pixels((x, y) => { const w = N(x * 1.4 + 5, y * 1.4) * 2.2, u = Math.min(n - 1, Math.max(0, (x * 0.62 + (N(x * 2 + w, y * 2 - w) - 0.5) * 1.5) * n / 2 + (n - 1) / 2)), i = Math.min(V.length - 2, Math.floor(u)), k = sm(0.3, 0.7, u - i); return [mix(V[i], V[i + 1], k), O[i] + (O[i + 1] - O[i]) * k]; }); break; }
    // 风车是弯的，cornetto 是直的楔形；写了几辐就画几辐
    case 'pinwheel': { const N = noise(seed), said = /(\w+)[- ]spoke/i.exec(look.text)?.[1].toLowerCase() ?? '', arms = ({ three: 3, four: 4, five: 5, six: 6, eight: 8 } as Record<string, number>)[said] ?? 6, bend = /cornetto|spoke/i.test(look.text) ? 0.5 : 3.4, thin = /spinner/i.test(look.text) ? 0.55 : 0, V = C.map(rgb), O = C.map(al), n = Math.max(1, C.length - 1); pixels((x, y, r, th) => { const a = th + r * bend + (N(x * 2.5, y * 2.5) - 0.5) * 0.45, v = Math.sin(a * arms), i = C.length > 2 ? 1 + ((Math.floor(a * arms / (Math.PI * 2)) % n) + n) % n : 1, k = sm(thin - 0.12, thin + 0.12, v); return [mix(A, V[i] ?? B, k), O[0] + ((O[i] ?? O[0]) - O[0]) * k]; }); break; }
    case 'burst': { const N = noise(seed); pixels((x, y, r, th) => { const e = 0.6 + (N(Math.cos(th) * 7 + 9, Math.sin(th) * 7 + 9) - 0.5) * 1.5 + (N(x * 3, y * 3) - 0.5) * 0.2, k = sm(e - 0.09, e + 0.09, r), q = C.length > 2 ? sm(0.24, 0.3, r - e) : 0; return [mix(mix(B, A, k), D, q), al(c1) + (al(c0) - al(c1)) * k]; }); break; }
    case 'quad': { const N = noise(seed), V = C.map(rgb), O = C.map(al), n = C.length > 3 ? 4 : 2; pixels((x, y) => { const w = (N(x * 6, y * 6) - 0.5) * 0.12, kx = sm(-0.015, 0.015, x + w), ky = sm(-0.015, 0.015, y + w), at = n === 4 ? [0, 1, 3, 2] : [0, 1, C.length > 2 ? 2 : 1, 0], m = (p: number, q: number, k: number): [number[], number] => [mix(V[p], V[q], k), O[p] + (O[q] - O[p]) * k], [u, a1] = m(at[0], at[1], kx), [v, a2] = m(at[2], at[3], kx); return [mix(u, v, ky), a1 + (a2 - a1) * ky]; }); break; }
    case 'sides': fill(c0, al(c0)); break;
    case 'swirl': { const N = noise(seed); pixels((x, y, r, th) => { const v = Math.sin(th * 2 + r * 9 + N(x * 3, y * 3) * 5); return [mix(A, B, sm(-0.35, 0.35, v)), look.opacity]; }); break; }
    case 'galaxy': { const N = noise(seed); pixels((x, y, _r, th) => { const w = N(x * 2, y * 2 + 7) * 3, k = N(x * 2 + w, y * 2 - w), s = N(x * 40 + th, y * 40) > 0.8 ? 1 : 0; return [mix(mix(mix([14, 12, 34], A, sm(0.3, 0.55, k)), B, sm(0.5, 0.75, k)), [235, 232, 250], s), 1]; }); for (let i = 0; i < 260; i++) disc(g, R() * S, R() * S, S * 0.0006 + R() ** 4 * S * 0.003, 'rgba(240,238,255,.9)'); break; }
    case 'half': { const N = noise(seed); pixels((x, y) => [mix(A, B, sm(-0.012, 0.012, x + (N(y * 7, 1) - 0.5) * 0.13)), look.opacity]); break; }
    case 'tri': { const N = noise(seed); pixels((x, y) => { const e = x + (N(y * 6, 2) - 0.5) * 0.1; return [mix(mix(A, B, sm(-0.35, -0.32, e)), D, sm(0.32, 0.35, e)), look.opacity]; }); break; }
    case 'colorInColor': { const N = noise(seed); pixels((_x, _y, r, th) => { const e = 0.7 + (N(Math.cos(th) * 2 + 4, Math.sin(th) * 2 + 4) - 0.5) * 0.34; return [mix(A, B, sm(e - 0.03, e + 0.03, r)), look.opacity]; }); break; }
    case 'splatter': {
      fill(c0, al(c0)); splash(C.slice(1), 520); break;
    }
    case 'picture': if (cover) g.drawImage(cover, 0, 0, S, S); else drawCover(g, S, a ?? { title: '', artist: '' }, true); break;
  }
  if (look.drops) splash(look.drops, 360);
  return c;
  function splash(drops: string[], n: number) {
      for (let i = 0; i < n; i++) {
        const th = R() * 7, r0 = (0.2 + R() ** 0.6 * 0.8) * h, len = (0.01 + R() ** 3 * 0.24) * h, w = (0.0025 + R() ** 4 * 0.03) * h; g.save(); g.translate(h, h); g.rotate(th); g.fillStyle = drops[i % drops.length];
        g.beginPath(); g.moveTo(r0 - len, 0); g.quadraticCurveTo(r0, -w * 1.3, r0 + w, 0); g.quadraticCurveTo(r0, w * 1.3, r0 - len, 0); g.fill(); if (R() < 0.4) disc(g, r0 + w + R() * 0.03 * h, 0, w * 0.6, drops[i % drops.length]); g.restore();
      }
  }
}

/** 几张碟颜色不同：第二张从后面露出来 */
export function drawDiscPair(S: number, p: Pressing, a?: Album, cover?: HTMLImageElement): HTMLCanvasElement {
  const o = p.looks?.find(l => l.colors.join() + l.style !== p.looks![0].colors.join() + p.looks![0].style); if (!o || p.shape) return drawDiscIcon(S, p, a, cover);
  const [c, g] = canvas(S), s = Math.round(S * 0.8), d = S - s; g.drawImage(drawDiscIcon(s, { ...p, look: o }, a, cover), d, d); g.globalCompositeOperation = 'destination-out'; disc(g, s / 2, s / 2, s / 2 + S * 0.022, '#000'); g.globalCompositeOperation = 'source-over'; g.drawImage(drawDiscIcon(s, p, a, cover), 0, 0); return c;
}
/** 数据库里用的平面小图：唱片俯视 */
export function drawDiscIcon(S: number, p: Pressing, a?: Album, cover?: HTMLImageElement): HTMLCanvasElement {
  const D = dimsOf(p), [c, g] = canvas(S), h = S / 2, k = (h - 1) / D.far, o = p.shape && outline(p.shape), q = D.radius * k; g.beginPath(); if (o) { for (const e of o.rim) g.lineTo(h + Math.cos(e.a) * e.r * (h - 1), h - Math.sin(e.a) * e.r * (h - 1)); g.closePath(); } else g.arc(h, h, h - 1, 0, 7); g.clip(); g.drawImage(drawVinyl(S, p.look.style === 'sides' ? { ...p.look, style: 'half' } : p.look, p.id, a, cover), 0, 0);
  g.strokeStyle = lum(p.look.colors[0]) > 0.4 ? 'rgba(0,0,0,.13)' : 'rgba(255,255,255,.10)'; g.lineWidth = Math.max(0.6, S / 220); for (let r = 0.42; r < 0.96; r += 0.09) { g.beginPath(); g.arc(h, h, q * r, 0, 7); g.stroke(); } if (o) { g.beginPath(); g.arc(h, h, q, 0, 7); g.stroke(); }
  g.globalAlpha = 0.28; g.globalCompositeOperation = 'screen'; for (const t of [-0.9, 2.24]) { const q = g.createConicGradient(t - 0.3, h, h); q.addColorStop(0, 'transparent'); q.addColorStop(0.05, '#fff'); q.addColorStop(0.1, 'transparent'); g.fillStyle = q; g.fillRect(0, 0, S, S); } if (p.holo && p.holo.kind !== 'etched') { const w = p.holo.kind === 'hologram' ? Math.min(q, D.label * k + h * 0.13) : q, z = g.createConicGradient(0.4, h, h); for (let i = 0; i <= 18; i++) z.addColorStop(i / 18, `hsl(${i * 100 % 360} 90% 60% / ${i % 3 ? 0.95 : 0.1})`); g.globalAlpha = 0.75; g.fillStyle = z; g.beginPath(); g.arc(h, h, w, 0, 7); g.fill(); }
  g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
  const pal = paletteOf(a), R = rng(p.label); if (p.look.style !== 'picture') disc(g, h, h, D.label * k, pal[Math.floor(R() * pal.length)]); disc(g, h, h, p.largeHole ? 0.2 * h : D.hole * 1.5 * k, '#e6e8e1'); return c;
}

/** 沿半径的一维法线 + 粗糙度（透明通道是声槽疏密；外缘略微隆起），竖向为半径（0 = 标芯边缘，1 = 外缘） */
export function grooveProfile(map: GrooveMap, seed: string): { normal: Uint8Array; rough: Uint8Array; n: number } {
  const n = 4096, normal = new Uint8Array(n * 4), rough = new Uint8Array(n * 4), { label, radius, locked } = map.dims, R = rng(seed), N = noise(seed);
  for (let i = 0; i < n; i++) {
    const r = label + (i + 0.5) / n * (radius - label), inBand = map.bands.some(b => r <= b.r0 && r >= b.r1), wide = !inBand && !!map.bands.length && r > locked && r < map.dims.outer;
    // 响度起伏在实物上是肉眼可见的深浅环纹
    const loud = N(r * 34, 3), fine = Math.sin(i * 1.45) * (0.35 + loud * 0.5) + (R() - 0.5) * 0.3;
    const lip = (r - map.dims.outer) / (radius - map.dims.outer), ny = inBand ? fine * 0.55 : wide ? (Math.sin(i * 0.16) > 0.9 ? 0.5 : 0) : lip > 0 && lip < 0.45 ? -0.2 * Math.sin(lip / 0.45 * Math.PI) : 0;
    normal[i * 4] = 128; normal[i * 4 + 1] = 128 + ny * 127; normal[i * 4 + 2] = Math.sqrt(1 - ny * ny) * 127 + 128; normal[i * 4 + 3] = 255;
    const ro = inBand ? 0.24 + loud * 0.26 : 0.1; rough[i * 4] = rough[i * 4 + 1] = rough[i * 4 + 2] = ro * 255; rough[i * 4 + 3] = (inBand ? 0.5 + loud * 0.5 : wide ? 0.15 : 0) * 255;
  }
  return { normal, rough, n };
}
