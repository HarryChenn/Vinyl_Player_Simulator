import * as THREE from 'three';
import type { Album, Pressing, Side } from '../catalog/types';
import { fmt } from '../audio/groove';
import { L } from '../i18n';
import { rng } from '../rng';
import { canvas, type Ctx, fit, FONT, lum, paletteOf, rgb } from './art';

/** 标芯：纸贴在唱片中间。版式都是自己画的，按年代换，同一家厂牌同一时期用同一种；颜色跟着封面走 */
const S = 1024, H = S / 2, TAU = Math.PI * 2;
const hex = (c: number[]) => '#' + c.map(v => Math.round(Math.min(255, Math.max(0, v))).toString(16).padStart(2, '0')).join('');
const mix = (a: string, b: string, k: number) => { const x = rgb(a), y = rgb(b); return hex(x.map((v, i) => v + (y[i] - v) * k)); };
/** 压到够深、提到够浅，印在纸上才像油墨 */
const deep = (c: string, to = 0.24) => { const l = lum(c); return l <= to ? mix(c, '#000000', 0.06) : mix(c, '#0b0a0c', 1 - to / l); };
const pale = (c: string, to = 0.84) => { const l = lum(c); return l >= to ? c : mix(c, '#fffaf0', (to - l) / (0.985 - l)); };
const vivid = (c: string) => { const v = rgb(c); return Math.max(...v) - Math.min(...v); };

/** 沿圆周写一行，字头朝外。mid 是正中在哪个角度（-90° 是正上方） */
function arc(g: Ctx, text: string, r: number, mid: number, gap = 0) {
  const ch = [...text], w = ch.map(c => g.measureText(c).width + gap), all = w.reduce((a, b) => a + b, 0) - gap; let a = mid - all / r / 2; g.save(); g.textAlign = 'center';
  ch.forEach((c, i) => { const q = a + (w[i] - gap) / r / 2; g.save(); g.translate(H + Math.cos(q) * r, H + Math.sin(q) * r); g.rotate(q + Math.PI / 2); g.fillText(c, 0, 0); g.restore(); a += w[i] / r; }); g.restore();
}
/** 弧形字放不下就缩小 */
function arcFit(g: Ctx, text: string, r: number, mid: number, max: number, size: number, weight: number, stretch: number) { let s = size; for (; s > 16; s *= 0.95) { fit(g, 'x', 999, s, weight, stretch); if (g.measureText(text).width / r < max) break; } arc(g, text, r, mid); }
/** 这个高度上，圆里能写多宽 */
const chord = (y: number, edge = 46) => 2 * Math.sqrt(Math.max(0, (H - edge) ** 2 - (y - H) ** 2));
const cut = (g: Ctx, s: string, w: number) => { if (g.measureText(s).width <= w) return s; while (s.length > 2 && g.measureText(s + '…').width > w) s = s.slice(0, -1); return s.trimEnd() + '…'; };
const RIGHTS = 'ALL RIGHTS RESERVED  ·  UNAUTHORISED COPYING, HIRING, LENDING, PUBLIC PERFORMANCE AND BROADCASTING OF THIS RECORD PROHIBITED  ·  ';

interface Sheet { g: Ctx; name: string; cat: string; year: string; rpm: string; side: string; title: string; artist: string; tracks: Side['tracks']; pal: string[]; R: () => number }
/** 大孔唱片中间挖掉一大块，字往上下让开。画之前定好 */
let wide = false; const dodge = (y: number) => !wide ? y : y > H + 100 ? 766 + (y - 640) * 0.8 : y > 240 && y < 400 ? 240 + (y - 240) * 0.35 : y;
/** 曲目：center 居中一行一首；否则歌名靠左、时长靠右 */
function songs(s: Sheet, x: number, y: number, w: number, h: number, ink: string, center = false) {
  y = dodge(y); if (wide) h = Math.min(h, 936 - y); const { g, tracks } = s, lh = Math.min(34, h / Math.max(1, tracks.length)), z = Math.min(25, lh * 0.8); g.fillStyle = ink; g.font = `500 ${z}px ${FONT}`;
  // 靠左靠右的那种，宽度按最窄的一行算，时长才对得齐
  const room = Math.min(w, H + chord(y + lh * (tracks.length - 0.2), 64) / 2 - x);
  tracks.forEach((t, i) => {
    const b = y + lh * (i + 0.8), time = t.assumed || !t.duration ? '' : fmt(t.duration), tw = time ? g.measureText(time).width + 18 : 0, n = `${i + 1}. `;
    if (center) { g.textAlign = 'center'; g.fillText(cut(g, n + t.title, Math.min(w, chord(b)) - tw) + (time ? `  ${time}` : ''), x, b); return; }
    const nw = z * 1.35; g.textAlign = 'left'; g.fillText(`${i + 1}`, x, b); g.fillText(cut(g, t.title, room - nw - tw), x + nw, b); g.textAlign = 'right'; g.fillText(time, x + room, b);
  }); g.textAlign = 'left'; return y + lh * tracks.length;
}
const line = (g: Ctx, text: string, x: number, y: number, max: number, size: number, weight: number, align: CanvasTextAlign = 'center', stretch = 100) => { fit(g, text, max, size, weight, stretch); g.textAlign = align; g.fillText(text, x, dodge(y)); };
const ring = (g: Ctx, r: number, w: number, c: string) => { g.strokeStyle = c; g.lineWidth = w; g.beginPath(); g.arc(H, H, r, 0, TAU); g.stroke(); };
const rim = (g: Ctx, r: number, size: number, c: string) => { g.fillStyle = c; g.font = `500 ${size}px ${FONT}`; const w = [...RIGHTS].reduce((a, x) => a + g.measureText(x).width, 0), n = Math.max(1, Math.round(TAU * r / (w * 1.12))), t = RIGHTS.repeat(n); arc(g, t, r, Math.PI / 2, (TAU * r - w * n) / (t.length)); };
/** 中间两边：左边编号、年份，右边转速、面 */
function flank(s: Sheet, ink: string, y = H, big = 60, inset = 0) {
  const { g } = s; g.fillStyle = ink; const l = 176 + inset, r = 846 - inset, w = 2 * (l - 62 - inset * 1.35); line(g, s.cat, l, y - 8, w, 30, 600); line(g, s.year, l, y + 30, 160, 24, 500); line(g, s.side, r, y + 4, 120, big, 800); line(g, `${s.rpm} RPM`, r, y + 42, w, 24, 500);
}

type Draw = (s: Sheet) => void;
const LOOKS: Record<string, Draw> = {
  /** 深色底、银字，厂牌名沿着上沿 */
  classic(s) {
    const { g, pal, R } = s, base = [...pal].sort((a, b) => vivid(b) - vivid(a))[0], bg = deep(base, 0.2), ink = R() < 0.35 ? '#dcc184' : '#d8d8d3'; g.fillStyle = bg; g.fillRect(0, 0, S, S); ring(g, 484, 3, ink);
    g.fillStyle = ink; arcFit(g, s.name.toUpperCase(), 372, -Math.PI / 2, 2.35, 96, 800, 120); g.font = `600 22px ${FONT}`; arc(g, s.rpm === '45' ? '45 R.P.M.' : s.rpm === '78' ? '78 R.P.M.' : 'LONG PLAYING  ·  33⅓ R.P.M.', 316, -Math.PI / 2, 5); flank(s, ink);
    g.fillStyle = ink; line(g, s.title, H, 716, 620, 46, 700); line(g, s.artist, H, 760, 560, 30, 500); songs(s, H, 780, 700, 150, ink, true);
  },
  /** 上下两色，中间一条宽带 */
  band(s) {
    const { g, pal, R } = s, light = R() < 0.55, bg = light ? pale(pal[0]) : deep(pal[0], 0.3), acc = pal.find(c => Math.abs(lum(c) - lum(bg)) > 0.3 && vivid(c) > 30) ?? (light ? deep(pal[1]) : pale(pal[1])), ink = light ? '#1a1817' : '#f2ede0', on = lum(acc) > 0.55 ? '#1a1817' : '#f7f2e6'; g.fillStyle = bg; g.fillRect(0, 0, S, S);
    g.fillStyle = acc; g.fillRect(0, H - 66, S, 132); g.fillStyle = ink; line(g, s.name, H, 300, 640, 118, 900, 'center', 120); g.fillRect(H - 250, dodge(338), 500, 3); flank(s, on, H - 2, 56);
    g.fillStyle = ink; line(g, s.title, H, 648, 700, 44, 700); line(g, s.artist, H, 690, 600, 28, 500); songs(s, H, 712, 720, 200, ink, true);
  },
  /** 天色渐变，一组由粗到细的横条 */
  horizon(s) {
    const { g, pal } = s, l = [...pal].sort((a, b) => lum(a) - lum(b)), low = deep(l[0], 0.2), hot = [...pal].sort((a, b) => vivid(b) - vivid(a))[0], sky = g.createLinearGradient(0, 0, 0, H + 20); sky.addColorStop(0, deep(hot, 0.34)); sky.addColorStop(1, pale(hot, 0.72)); g.fillStyle = low; g.fillRect(0, 0, S, S); g.fillStyle = sky; g.fillRect(0, 0, S, H + 20);
    for (let i = 0; i < 6; i++) { g.fillStyle = pale(hot, 0.72 - i * 0.06); g.fillRect(0, H + 34 + i * 24 - i, S, 15 - i * 2.2); } const ink = '#f6f0e2'; g.fillStyle = ink; line(g, s.name, H, 268, 660, 120, 800, 'center', 120); line(g, s.artist, H, 340, 560, 32, 600);
    g.fillStyle = '#191614'; line(g, s.cat, 178, H - 6, 200, 28, 600); line(g, `${s.side}`, 850, H - 4, 100, 60, 800); g.fillStyle = ink; line(g, s.title, H, 736, 660, 46, 700); songs(s, H, 758, 700, 160, ink, true);
  },
  /** 外沿几道彩色同心圈 */
  rings(s) {
    const { g, pal, R } = s, bg = R() < 0.5 ? pale(pal[0], 0.88) : deep(pal[0], 0.16), ink = lum(bg) > 0.5 ? '#1b1918' : '#f3eee1', cs = [...pal].filter(c => Math.abs(lum(c) - lum(bg)) > 0.12).sort((a, b) => lum(a) - lum(b)); g.fillStyle = bg; g.fillRect(0, 0, S, S);
    const q = cs.length > 1 ? cs : [ink, mix(ink, bg, 0.5)]; q.slice(0, 4).forEach((c, i) => ring(g, 494 - i * 26, 20, c)); const edge = 512 - q.slice(0, 4).length * 26 - 24; g.fillStyle = ink; line(g, s.name, H, 268, chord(230, 512 - edge) - 60, 108, 900, 'center', 80); flank(s, ink, H, 64, (512 - edge) * 0.42);
    g.fillStyle = ink; line(g, s.title, H, 690, 600, 46, 800); line(g, s.artist, H, 730, 560, 28, 600); songs(s, H, 748, 620, 140, ink, true);
  },
  /** 放射状的两种近色 */
  burst(s) {
    const { g, pal } = s, hot = [...pal].sort((a, b) => vivid(b) - vivid(a))[0], a = lum(hot) > 0.45 ? mix(hot, '#fff6e2', 0.25) : mix(hot, '#ffffff', 0.12), b = mix(a, lum(a) > 0.45 ? '#7a3b16' : '#000000', 0.2), ink = lum(a) > 0.5 ? '#1d1613' : '#f8f2e2', n = 36; g.fillStyle = a; g.fillRect(0, 0, S, S); g.fillStyle = b; for (let i = 0; i < n; i++) { g.beginPath(); g.moveTo(H, H); g.arc(H, H, 740, i / n * TAU, (i + 0.5) / n * TAU); g.fill(); }
    // 中间留一块素的写字
    const f = g.createRadialGradient(H, H, 300, H, H, 470); f.addColorStop(0, a); f.addColorStop(1, a + '00'); g.fillStyle = f; g.fillRect(0, 0, S, S); g.fillStyle = ink; arcFit(g, s.name, 372, -Math.PI / 2, 2.1, 110, 900, 120); flank(s, ink); g.fillStyle = ink; line(g, s.title, H, 690, 620, 46, 800); line(g, s.artist, H, 732, 560, 28, 500); songs(s, H, 752, 600, 160, ink, true); ring(g, 490, 4, ink);
  },
  /** 外圈一行小字，左边厂牌、右边曲目 */
  rim(s) {
    const { g, pal, R } = s, base = pal[Math.floor(R() * 2)], bg = lum(base) > 0.5 ? pale(base, 0.78) : deep(base, 0.17), ink = lum(bg) > 0.5 ? '#181716' : '#f1ede4'; g.fillStyle = bg; g.fillRect(0, 0, S, S); rim(g, 474, 15.5, mix(ink, bg, 0.25)); g.fillStyle = ink;
    line(g, s.name, H, 236, 620, 92, 800, 'center', 100); line(g, s.title, H, 328, 660, 38, 600); line(g, s.artist, H, 368, 600, 26, 500); g.fillRect(92, H - 1, 232, 2); g.fillRect(700, H - 1, 232, 2); line(g, s.cat, 100, H - 18, 220, 28, 600, 'left'); line(g, `${s.rpm} RPM`, 100, H + 36, 200, 24, 500, 'left'); line(g, s.side, 924, H - 16, 100, 62, 800, 'right'); line(g, s.year, 924, H + 36, 160, 24, 500, 'right'); songs(s, 244, 640, 536, 200, ink);
  },
  /** 素白纸，一个大面号 */
  paper(s) {
    const { g, pal, R } = s, dark = R() < 0.3, bg = dark ? '#171716' : '#f3f0e8', ink = dark ? '#efece4' : '#171716', acc = [...pal].sort((a, b) => vivid(b) - vivid(a))[0], hue = vivid(acc) > 40 ? (dark ? pale(acc, 0.55) : lum(acc) > 0.6 ? deep(acc, 0.5) : acc) : ink; g.fillStyle = bg; g.fillRect(0, 0, S, S);
    g.fillStyle = hue; line(g, s.side, 246, 408, 260, 300, 900, 'center', 120); g.fillStyle = ink; line(g, s.name, 420, 236, 430, 50, 800, 'left'); line(g, s.cat, 420, 280, 400, 28, 500, 'left'); line(g, [s.year, `${s.rpm} RPM`].filter(Boolean).join('   '), 420, 318, 400, 28, 500, 'left');
    g.fillRect(110, dodge(660), 804, 3); line(g, s.title, 150, 712, 430, 38, 700, 'left'); line(g, s.artist, 874, 712, 270, 26, 500, 'right'); songs(s, 206, 732, 612, 190, ink);
  },
  /** 满版封面色，下方小字 */
  flood(s) {
    const { g, pal, R } = s, i = Math.floor(R() * 2), bg = pal[i], ink = lum(bg) > 0.52 ? '#151414' : '#f8f4ea', acc = pal.filter(c => c !== bg).sort((a, b) => Math.abs(lum(b) - lum(bg)) - Math.abs(lum(a) - lum(bg)))[0]; g.fillStyle = bg; g.fillRect(0, 0, S, S); g.fillStyle = acc; g.beginPath(); g.arc(H, H, 262, 0, TAU); g.fill(); g.fillStyle = bg; g.beginPath(); g.arc(H, H, 176, 0, TAU); g.fill();
    g.fillStyle = ink; line(g, s.title, H, 156, chord(130) - 60, 62, 800, 'center', 120); line(g, s.artist, H, 206, chord(180) - 80, 30, 500); line(g, s.side, 120, H + 24, 110, 74, 900); line(g, s.cat, 902, H - 4, 170, 24, 600); line(g, `${s.rpm} RPM`, 902, H + 30, 170, 22, 500); songs(s, H, 792, 640, 120, ink, true); g.fillStyle = ink; line(g, s.name, H, 948, 300, 24, 700);
  },
};
/** 各年代常见的版式 */
const ERA: [number, (keyof typeof LOOKS)[]][] = [[1965, ['classic', 'classic', 'band']], [1976, ['classic', 'rings', 'burst', 'band', 'horizon']], [1990, ['horizon', 'band', 'rim', 'rings', 'paper']], [9999, ['rim', 'paper', 'flood', 'band', 'paper', 'flood', 'rings']]];
const yearOf = (p: Pressing) => +/^\d{4}/.exec(p.year)?.[0]! || 9000;

export function drawLabel(a: Album, p: Pressing, side: Side, force?: string): HTMLCanvasElement {
  const [c, g] = canvas(S), y = yearOf(p), era = ERA.findIndex(e => y < e[0]), name = p.label.replace(/\s*\(\d+\)$/, '') || L('自主发行', 'Self-released'), R = rng(`${name}${era}`), list = ERA[era][1].filter(k => !p.largeHole || !['rim', 'paper', 'horizon'].includes(k)), pal = paletteOf(a), kind = force ? force : p.rpm === 78 ? 'classic' : list[Math.floor(R() * list.length)];
  wide = !!p.largeHole; g.save(); g.beginPath(); g.arc(H, H, H, 0, TAU); g.clip(); LOOKS[kind]({ g, name, cat: p.catno, year: /^\d{4}/.test(p.year) ? p.year.slice(0, 4) : '', rpm: p.rpm === 33 ? '33⅓' : String(p.rpm), side: side.name, title: a.title, artist: a.artist, tracks: side.tracks, pal, R });
  // 纸的颗粒，和印刷时墨色的深浅
  const N = rng(p.id + side.name); for (let i = 0; i < 5200; i++) { g.fillStyle = i % 2 ? 'rgba(255,255,255,.05)' : 'rgba(0,0,0,.055)'; const q = 1 + N() * 2.4; g.fillRect(N() * S, N() * S, q, q); }
  g.restore(); return c;
}

const molds = new Map<string, THREE.Texture>();
/** 压片时模具留下的圈：老唱片是靠外的一道深槽，后来是靠里的浅台阶。全站共用 */
export function press(p: Pressing) {
  const old = yearOf(p) < 1966 && p.size !== 7, k = old ? 'deep' : 'step'; let t = molds.get(k); if (t) return t;
  const [c, g] = canvas(S), R = rng(k), at = (r: number) => old ? 128 - 90 * Math.exp(-(((r - 352) / 9) ** 2)) : 128 + 34 * (1 / (1 + Math.exp((r - 160) / 3))) - 22 * Math.exp(-(((r - 172) / 6) ** 2)); const f = g.createRadialGradient(H, H, 0, H, H, H); for (let i = 0; i <= 256; i++) { const v = Math.round(at(i / 256 * H)); f.addColorStop(i / 256, `rgb(${v},${v},${v})`); } g.fillStyle = f; g.fillRect(0, 0, S, S);
  for (let i = 0; i < 9000; i++) { const x = R() * S, y = R() * S, a = R() * 7, l = 3 + R() * 9; g.strokeStyle = i % 2 ? 'rgba(255,255,255,.07)' : 'rgba(0,0,0,.07)'; g.lineWidth = 1 + R(); g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke(); }
  t = new THREE.CanvasTexture(c); t.anisotropy = 8; t.channel = 1; t.userData.keep = true; molds.set(k, t); return t;
}
