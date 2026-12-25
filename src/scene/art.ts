import { L } from '../i18n';
import type { Album, CoverArt, Pressing, Side, VinylLook } from '../catalog/types';
import { rng } from '../audio/synth';
import { fmt, type GrooveMap } from '../audio/groove';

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

/** 程序绘制的示例封面，坐标系 1000×1000 */
export function drawCover(g: Ctx, size: number, a: Pick<Album, 'title' | 'artist' | 'art'>, inside = false) {
  const art: CoverArt = a.art ?? { kind: 'plain', palette: ['#d5d2c6', '#2b3a3a', '#b5472f', '#8b9a92'], seed: a.title.length * 7 + a.artist.length };
  const [p0, p1, p2, p3] = art.palette, R = rng(art.kind + art.seed);
  g.save(); g.scale(size / 1000, size / 1000); g.beginPath(); g.rect(0, 0, 1000, 1000); g.clip();
  g.fillStyle = p0; g.fillRect(0, 0, 1000, 1000);
  const title = (x: number, y: number, max: number, s: number, f: string, w = 800, st = 100) => { if (inside) return; g.fillStyle = f; fit(g, a.title, max, s, w, st); g.fillText(a.title, x, y); };
  const who = (x: number, y: number, max: number, s: number, f: string) => { if (inside) return; g.fillStyle = f; fit(g, a.artist, max, s, 500); g.fillText(a.artist, x, y); };
  switch (art.kind) {
    case 'tram': {
      for (let i = 0; i < 9; i++) { g.fillStyle = i % 2 ? '#1c3d59' : '#14293d'; const x = i * 118 - 20, h = 260 + R() * 330; g.fillRect(x, 720 - h, 112, h); for (let k = 0; k < 14; k++) if (R() < 0.34) { g.fillStyle = R() < 0.8 ? p1 : p2; const wx = x + 14 + (k % 3) * 32, wy = 735 - h + Math.floor(k / 3) * 52; if (wy > 285 || (wx > 460 && wy > 190)) g.fillRect(wx, wy, 17, 26); } }
      g.fillStyle = '#0d1b28'; g.fillRect(0, 720, 1000, 280);
      g.fillStyle = p3; g.beginPath(); g.roundRect(150, 520, 1000, 250, 34); g.fill(); g.fillStyle = p2; g.fillRect(150, 660, 900, 16);
      for (let i = 0; i < 6; i++) { g.fillStyle = i === 2 ? '#6d5a2a' : p1; g.beginPath(); g.roundRect(196 + i * 142, 560, 112, 82, 8); g.fill(); }
      disc(g, 440, 612, 19, '#1a1410'); g.fillStyle = '#1a1410'; g.fillRect(420, 624, 42, 18);
      disc(g, 300, 780, 34, '#0a1118'); disc(g, 760, 780, 34, '#0a1118'); g.strokeStyle = p2; g.lineWidth = 3; g.beginPath(); g.moveTo(0, 440); g.lineTo(1000, 395); g.moveTo(520, 520); g.lineTo(590, 415); g.stroke();
      for (const x of [205, 340, 480, 620, 770]) { const q = g.createLinearGradient(0, 820, 0, 1000); q.addColorStop(0, 'rgba(242,182,50,.55)'); q.addColorStop(1, 'rgba(242,182,50,0)'); g.fillStyle = q; g.fillRect(x, 820, 88, 180); }
      title(60, 170, 880, 170, p2); who(66, 256, 700, 46, p1); break;
    }
    case 'garden': {
      for (let i = 0; i < 26; i++) { g.strokeStyle = i % 2 ? '#eab4c1' : '#f7d9e0'; g.lineWidth = 9; g.beginPath(); for (let x = 0; x <= 1000; x += 8) g.lineTo(x, 70 + i * 40 + Math.sin(x * 0.021 + i * 0.8) * 12 * Math.sin(x * 0.0031)); g.stroke(); }
      for (let i = 0; i < 7; i++) { const x = 110 + i * 130, h = 260 + R() * 300, y = 930 - h; g.strokeStyle = p1; g.lineWidth = 15; g.beginPath(); g.moveTo(x, 1000); g.lineTo(x, y + 60); g.stroke(); g.fillStyle = p1; g.beginPath(); g.ellipse(x + 36, 900 - h * 0.25, 52, 17, -0.7, 0, 7); g.fill(); g.fillStyle = i % 3 === 1 ? p3 : p2; g.beginPath(); g.moveTo(x - 56, y - 40); g.lineTo(x - 26, y + 6); g.lineTo(x, y - 52); g.lineTo(x + 26, y + 6); g.lineTo(x + 56, y - 40); g.lineTo(x + 50, y + 42); g.quadraticCurveTo(x, y + 104, x - 50, y + 42); g.fill(); }
      title(56, 190, 888, 190, p3, 900, 125); who(62, 272, 700, 44, p1); break;
    }
    case 'tide': {
      const q = g.createLinearGradient(0, 0, 0, 1000); q.addColorStop(0, '#e6e8e0'); q.addColorStop(0.55, '#b7c7c4'); g.fillStyle = q; g.fillRect(0, 0, 1000, 1000);
      disc(g, 660, 370, 120, p3);
      for (let i = 0; i < 17; i++) { const k = i / 16; g.fillStyle = `rgba(${35 + 90 * (1 - k)},${64 + 90 * (1 - k)},${74 + 90 * (1 - k)},${0.35 + k * 0.5})`; g.beginPath(); g.moveTo(0, 1000); for (let x = 0; x <= 1000; x += 10) g.lineTo(x, 430 + i * 33 + Math.sin(x * (0.004 + i * 0.0007) + i * 1.7) * (10 + i * 2.3)); g.lineTo(1000, 1000); g.fill(); }
      title(70, 120, 500, 58, p2, 500); who(70, 164, 500, 30, p2); break;
    }
    case 'sun': {
      for (let i = 0; i < 40; i++) { g.fillStyle = i % 2 ? p0 : p3; g.beginPath(); g.moveTo(500, 520); g.arc(500, 520, 900, i * Math.PI / 20, (i + 1) * Math.PI / 20); g.fill(); }
      disc(g, 500, 520, 300, p1); g.fillStyle = p2;
      g.beginPath(); g.moveTo(0, 780); g.lineTo(1000, 690); g.lineTo(1000, 1000); g.lineTo(0, 1000); g.fill();
      for (let i = 0; i < 11; i++) { g.strokeStyle = '#4b2c22'; g.lineWidth = 7; g.beginPath(); g.moveTo(505, 735); g.quadraticCurveTo(500 + (i - 5) * 60, 850, 500 + (i - 5) * 210, 1010); g.stroke(); }
      g.fillStyle = p2; g.beginPath(); g.moveTo(330, 640); g.lineTo(560, 480); g.lineTo(600, 500); g.lineTo(520, 610); g.lineTo(640, 640); g.lineTo(610, 735); g.lineTo(420, 700); g.fill(); g.fillRect(585, 330, 22, 200);
      title(500 - 430, 170, 860, 180, p2, 900, 75); who(74, 246, 600, 48, p1); break;
    }
    case 'stamp': {
      g.fillStyle = p1; g.fillRect(90, 90, 820, 820); g.fillStyle = p0; for (let i = 0; i <= 20; i++) for (const [x, y] of [[90 + i * 41, 90], [90 + i * 41, 910], [90, 90 + i * 41], [910, 90 + i * 41]]) { g.beginPath(); g.arc(x, y, 13, 0, 7); g.fill(); }
      disc(g, 640, 360, 130, p2); g.fillStyle = p3; g.beginPath(); g.moveTo(130, 700); g.quadraticCurveTo(330, 470, 520, 660); g.quadraticCurveTo(690, 540, 870, 680); g.lineTo(870, 780); g.lineTo(130, 780); g.fill();
      g.strokeStyle = p0; g.lineWidth = 16; g.beginPath(); g.moveTo(300, 780); g.quadraticCurveTo(290, 560, 360, 400); g.stroke(); for (let i = 0; i < 7; i++) { g.save(); g.translate(360, 400); g.rotate(-2.9 + i * 0.52); g.fillStyle = p0; g.beginPath(); g.ellipse(88, 0, 92, 18, 0.15, 0, 7); g.fill(); g.restore(); }
      title(140, 235, 560, 130, p0); who(146, 300, 400, 40, p0); if (!inside) { g.fillStyle = p0; fit(g, '航空 · 1967', 700, 52, 700); g.fillText('航空 · 1967', 140, 858); } break;
    }
    case 'road': {
      const q = g.createLinearGradient(0, 0, 0, 600); q.addColorStop(0, p0); q.addColorStop(1, p1); g.fillStyle = q; g.fillRect(0, 0, 1000, 620); g.fillStyle = p2; disc(g, 500, 600, 110, p2);
      g.fillStyle = p3; g.fillRect(0, 600, 1000, 400); g.fillStyle = p0; g.beginPath(); g.moveTo(485, 600); g.lineTo(515, 600); g.lineTo(860, 1000); g.lineTo(140, 1000); g.fill();
      g.fillStyle = p2; for (let i = 0; i < 6; i++) { const y = 615 + i * i * 13, h = 6 + i * 11, w = 1.5 + i * 3; g.fillRect(500 - w, y, w * 2, h); }
      for (let i = 0; i < 5; i++) { const s = 0.3 + i * i * 0.13, x = 500 + 70 * s * 6; g.fillStyle = '#17161b'; g.fillRect(x, 600 - 150 * s, 8 * s, 190 * s); g.fillRect(x - 60 * s, 600 - 150 * s, 64 * s, 6 * s); }
      title(60, 200, 880, 200, p2, 800); who(66, 284, 600, 44, p2); break;
    }
    case 'soda': {
      for (let i = 0; i < 12; i++) { g.fillStyle = i % 2 ? p0 : '#f9dd7c'; g.fillRect(i * 84, 0, 84, 1000); }
      g.fillStyle = p3; g.beginPath(); g.moveTo(420, 200); g.lineTo(580, 200); g.lineTo(588, 400); g.quadraticCurveTo(680, 470, 680, 580); g.lineTo(680, 930); g.lineTo(320, 930); g.lineTo(320, 580); g.quadraticCurveTo(320, 470, 412, 400); g.fill(); g.fillStyle = p1; g.fillRect(405, 160, 190, 60); g.fillStyle = p2; g.fillRect(320, 620, 360, 180);
      for (let i = 0; i < 40; i++) disc(g, 340 + R() * 320, 480 + R() * 430, 4 + R() * 10, 'rgba(255,255,255,.45)'); g.fillStyle = p2; g.fillRect(320, 620, 360, 180);
      g.textAlign = 'center'; if (!inside) { g.fillStyle = p1; fit(g, a.title, 320, 150, 900); g.fillText(a.title, 500, 762); } g.textAlign = 'left'; who(50, 90, 400, 56, p1); break;
    }
    case 'shellac': {
      g.fillStyle = '#ad8d5e'; for (let i = 0; i < 300; i++) g.fillRect(R() * 1000, R() * 1000, 30 + R() * 90, 1.5);
      g.strokeStyle = p1; g.lineWidth = 8; g.strokeRect(50, 50, 900, 900); g.strokeRect(68, 68, 864, 864);
      g.textAlign = 'center'; if (!inside) { g.fillStyle = p2; fit(g, 'PELICAN', 700, 170, 900, 75); g.fillText('PELICAN', 500, 240); g.fillStyle = p1; fit(g, 'Electrically Recorded', 700, 46, 500); g.fillText('Electrically Recorded', 500, 865); } g.textAlign = 'left'; break;
    }
    default: {
      // 没有封面图时的占位：纯排版，不假装是真封面
      g.fillStyle = p1; g.fillRect(0, 0, 1000, 34); title(60, 180, 880, 120, p1, 700); who(62, 250, 880, 52, p1); disc(g, 720, 700, 200, p1); disc(g, 720, 700, 68, p2); disc(g, 720, 700, 9, p0);
    }
  }
  // 纸张颗粒
  g.globalAlpha = 0.05; for (let i = 0; i < 2600; i++) { g.fillStyle = i % 2 ? '#fff' : '#000'; g.fillRect(R() * 1000, R() * 1000, 2.2, 2.2); }
  g.restore();
}

export function drawBack(g: Ctx, size: number, a: Album, p: Pressing) {
  const pal = a.art?.palette ?? ['#e4e2da', '#24302f', '#b5472f', '#8b9a92'], bg = [...pal].sort((x, y) => lum(y) - lum(x))[0], ink = [...pal].sort((x, y) => lum(x) - lum(y))[0];
  g.save(); g.scale(size / 1000, size / 1000); g.fillStyle = bg; g.fillRect(0, 0, 1000, 1000); g.fillStyle = ink;
  fit(g, a.title, 880, 64, 800); g.fillText(a.title, 60, 110); fit(g, a.artist, 880, 34, 500); g.fillText(a.artist, 60, 156); g.fillRect(60, 186, 880, 3);
  const cols = 2, rows = Math.ceil(p.sides.length / cols), rh = 600 / rows;
  p.sides.forEach((s, i) => {
    const x = 60 + (i % cols) * 450, y = 246 + Math.floor(i / cols) * rh, lh = Math.min(38, (rh - 60) / Math.max(1, s.tracks.length));
    g.font = `800 26px ${FONT}`; g.fillText(L(`${s.name} 面`, `Side ${s.name}`), x, y);
    s.tracks.forEach((t, k) => { g.font = `500 ${Math.min(24, lh * 0.72)}px ${FONT}`; let n = `${k + 1}  ${t.title}`; while (g.measureText(n).width > 330 && n.length > 4) n = n.slice(0, -2) + '…'; g.fillText(n, x, y + 14 + lh * (k + 1)); g.textAlign = 'right'; g.fillText(t.duration ? fmt(t.duration) : '', x + 410, y + 14 + lh * (k + 1)); g.textAlign = 'left'; });
  });
  g.font = `600 20px ${FONT}`; g.fillText([p.label, p.catno, p.year, p.country].filter(Boolean).join('   '), 60, 920);
  g.fillStyle = '#fff'; g.fillRect(740, 850, 200, 92); g.fillStyle = '#111'; const R = rng(p.barcode ?? p.catno + p.id); let x = 754; while (x < 924) { const w = 1.5 + R() * 4; g.fillRect(x, 860, w, 62); x += w + 1.5 + R() * 4; } g.font = `500 13px ${FONT}`; g.fillText(p.barcode ?? p.catno, 754, 938);
  g.restore();
}

export function drawLabel(a: Album, p: Pressing, side: Side, sideIndex: number): HTMLCanvasElement {
  const S = 1024, [c, g] = canvas(S), h = S / 2, pal = a.art?.palette ?? ['#e4e2da', '#24302f', '#b5472f', '#8b9a92'];
  const R = rng(p.label), bg = pal[Math.floor(R() * pal.length)], ink = lum(bg) > 0.5 ? '#161616' : '#f5f1e6', acc = pal.find(x => Math.abs(lum(x) - lum(bg)) > 0.28 && x !== bg) ?? ink;
  disc(g, h, h, h, bg);
  const kind = Math.floor(R() * 3);
  if (kind === 0) { g.save(); g.beginPath(); g.arc(h, h, h, 0, 7); g.clip(); g.fillStyle = acc; g.fillRect(0, h - 26, S, 52); g.restore(); } else if (kind === 1) { g.strokeStyle = acc; g.lineWidth = 40; g.beginPath(); g.arc(h, h, h - 46, 0, 7); g.stroke(); } else { g.save(); g.beginPath(); g.arc(h, h, h, 0, 7); g.clip(); g.fillStyle = acc; g.fillRect(0, 0, S, 300); g.restore(); }
  g.textAlign = 'center'; const topInk = kind === 2 ? (lum(acc) > 0.5 ? '#161616' : '#f5f1e6') : ink;
  g.fillStyle = topInk; const lb = p.label || L('自主发行', 'Self-released'); fit(g, lb, 560, 104, 900, 120); g.fillText(lb, h, 232);
  g.fillStyle = ink; g.font = `600 30px ${FONT}`; g.fillText(p.catno, 190, h - 52); g.fillText(`${p.rpm === 33 ? '33⅓' : p.rpm} ${L('转', 'RPM')}`, 836, h - 52); g.font = `800 58px ${FONT}`; g.fillText(side.name, 836, h + 92); g.font = `500 24px ${FONT}`; g.fillText(sideIndex % 2 ? '反面' : '正面', 836, h + 126); g.fillText(p.year, 190, h + 84);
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
    case 'smoke': { const N = noise(seed); pixels((x, y) => { const w = N(x * 1.6 + 3, y * 1.6) * 3, k = sm(0.35, 0.75, N(x * 1.8 + w, y * 1.8 + w)); return [mix(rgb('#c9cfcd'), rgb('#0c0c0d'), k), 0.36 + k * 0.56]; }); break; }
    case 'swirl': { const N = noise(seed); pixels((x, y, r, th) => { const v = Math.sin(th * 2 + r * 9 + N(x * 3, y * 3) * 5); return [mix(A, B, sm(-0.35, 0.35, v)), look.opacity]; }); break; }
    case 'galaxy': { const N = noise(seed); pixels((x, y, _r, th) => { const w = N(x * 2, y * 2 + 7) * 3, k = N(x * 2 + w, y * 2 - w), s = N(x * 40 + th, y * 40) > 0.8 ? 1 : 0; return [mix(mix(mix([14, 12, 34], A, sm(0.3, 0.55, k)), B, sm(0.5, 0.75, k)), [235, 232, 250], s), 1]; }); for (let i = 0; i < 260; i++) disc(g, R() * S, R() * S, S * 0.0006 + R() ** 4 * S * 0.003, 'rgba(240,238,255,.9)'); break; }
    case 'half': { const N = noise(seed); pixels((x, y) => [mix(A, B, sm(-0.012, 0.012, x + (N(y * 7, 1) - 0.5) * 0.13)), look.opacity]); break; }
    case 'tri': { const N = noise(seed); pixels((x, y) => { const e = x + (N(y * 6, 2) - 0.5) * 0.1; return [mix(mix(A, B, sm(-0.35, -0.32, e)), D, sm(0.32, 0.35, e)), look.opacity]; }); break; }
    case 'colorInColor': { const N = noise(seed); pixels((_x, _y, r, th) => { const e = 0.7 + (N(Math.cos(th) * 2 + 4, Math.sin(th) * 2 + 4) - 0.5) * 0.34; return [mix(A, B, sm(e - 0.03, e + 0.03, r)), look.opacity]; }); break; }
    case 'splatter': {
      fill(c0, al(c0)); const drops = C.slice(1);
      for (let i = 0; i < 520; i++) {
        const th = R() * 7, r0 = (0.2 + R() ** 0.6 * 0.8) * h, len = (0.01 + R() ** 3 * 0.24) * h, w = (0.0025 + R() ** 4 * 0.03) * h; g.save(); g.translate(h, h); g.rotate(th); g.fillStyle = drops[i % drops.length];
        g.beginPath(); g.moveTo(r0 - len, 0); g.quadraticCurveTo(r0, -w * 1.3, r0 + w, 0); g.quadraticCurveTo(r0, w * 1.3, r0 - len, 0); g.fill(); if (R() < 0.4) disc(g, r0 + w + R() * 0.03 * h, 0, w * 0.6, drops[i % drops.length]); g.restore();
      } break;
    }
    case 'picture': if (cover) g.drawImage(cover, 0, 0, S, S); else drawCover(g, S, a ?? { title: '', artist: '' }, true); break;
  }
  return c;
}

/** 数据库里用的平面小图：唱片俯视 */
export function drawDiscIcon(S: number, p: Pressing, a?: Album): HTMLCanvasElement {
  const [c, g] = canvas(S), h = S / 2; g.beginPath(); g.arc(h, h, h - 1, 0, 7); g.clip(); g.drawImage(drawVinyl(S, p.look, p.id, a), 0, 0);
  g.strokeStyle = lum(p.look.colors[0]) > 0.4 ? 'rgba(0,0,0,.13)' : 'rgba(255,255,255,.10)'; g.lineWidth = Math.max(0.6, S / 220); for (let r = 0.42; r < 0.96; r += 0.09) { g.beginPath(); g.arc(h, h, h * r, 0, 7); g.stroke(); }
  g.globalAlpha = 0.28; g.globalCompositeOperation = 'screen'; for (const t of [-0.9, 2.24]) { const q = g.createConicGradient(t - 0.3, h, h); q.addColorStop(0, 'transparent'); q.addColorStop(0.05, '#fff'); q.addColorStop(0.1, 'transparent'); g.fillStyle = q; g.fillRect(0, 0, S, S); } g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
  const pal = a?.art?.palette ?? ['#e4e2da', '#b5472f'], R = rng(p.label); disc(g, h, h, h * (p.size === 7 ? 0.5 : p.size === 10 ? 0.4 : 0.335), pal[Math.floor(R() * pal.length)]); disc(g, h, h, h * (p.largeHole ? 0.2 : 0.035), '#e6e8e1'); return c;
}

/** 沿半径的一维法线 + 粗糙度，竖向为半径（0 = 标芯边缘，1 = 外缘） */
export function grooveProfile(map: GrooveMap, seed: string): { normal: Uint8Array; rough: Uint8Array; n: number } {
  const n = 4096, normal = new Uint8Array(n * 4), rough = new Uint8Array(n * 4), { label, radius, locked } = map.dims, R = rng(seed), N = noise(seed);
  for (let i = 0; i < n; i++) {
    const r = label + (i + 0.5) / n * (radius - label), inBand = map.bands.some(b => r <= b.r0 && r >= b.r1), wide = !inBand && r > locked && r < map.dims.outer;
    // 响度起伏在实物上是肉眼可见的深浅环纹
    const loud = N(r * 34, 3), fine = Math.sin(i * 1.45) * (0.35 + loud * 0.5) + (R() - 0.5) * 0.3;
    const ny = inBand ? fine * 0.55 : wide ? (Math.sin(i * 0.16) > 0.9 ? 0.5 : 0) : 0;
    normal[i * 4] = 128; normal[i * 4 + 1] = 128 + ny * 127; normal[i * 4 + 2] = Math.sqrt(1 - ny * ny) * 127 + 128; normal[i * 4 + 3] = 255;
    const ro = inBand ? 0.24 + loud * 0.26 : 0.1; rough[i * 4] = rough[i * 4 + 1] = rough[i * 4 + 2] = ro * 255; rough[i * 4 + 3] = 255;
  }
  return { normal, rough, n };
}
