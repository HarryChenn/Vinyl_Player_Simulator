import * as THREE from 'three';
import type { Album, Grade, Pressing } from '../catalog/types';
import { rng } from '../audio/synth';
import { canvas, FONT, lum } from './art';
import { canvasTex } from './record';

/** 0 = 全新，1 = 很旧 */
export const WORN: Record<Grade, number> = { M: 0, NM: 0.12, 'VG+': 0.35, VG: 0.65, G: 1 };

/** 日版侧标：绕过左侧书脊的纸条 */
export function obiCanvas(a: Album, p: Pressing): HTMLCanvasElement {
  const [c, g] = canvas(220, 1400), pal = a.art?.palette ?? ['#f3f1ec', '#b3260b', '#1b1b1b'], bg = [...pal].sort((x, y) => lum(y) - lum(x))[0], ink = [...pal].sort((x, y) => lum(x) - lum(y))[0], band = pal[2] === bg ? pal[1] : pal[2];
  g.fillStyle = bg; g.fillRect(0, 0, 220, 1400); g.fillStyle = band; g.fillRect(0, 0, 220, 150); g.fillRect(0, 1290, 220, 110); g.fillStyle = ink; g.textAlign = 'center';
  const vert = (t: string, x: number, y: number, s: number, w: number, max: number) => { const cjk = /[\u3000-\u9fff]/.test(t); if (cjk) { const k = Math.min(s, max / t.length); g.font = `${w} ${k * 0.92}px ${FONT}`; [...t].forEach((ch, i) => g.fillText(ch, x, y + k * (i + 0.85))); } else { g.save(); g.translate(x, y); g.rotate(Math.PI / 2); g.textAlign = 'left'; let k = s; do { g.font = `${w} ${k}px ${FONT}`; k *= 0.94; } while (g.measureText(t).width > max); g.fillText(t, 0, k * 0.35); g.restore(); } };
  vert(a.title, 130, 200, 130, 800, 640); vert(a.artist, 130, 880, 62, 600, 360); g.fillStyle = lum(band) > 0.5 ? '#111' : '#fff'; g.font = `700 30px ${FONT}`; g.fillText(p.label.slice(0, 10), 110, 90, 200); g.font = `600 28px ${FONT}`; g.fillText(p.catno, 110, 1356, 200); return c;
}

/** 封面磨损：唱片压出的圈痕和边角发白 */
export function wearTexture(seed: string): THREE.Texture {
  const [c, g] = canvas(1024), R = rng('wear' + seed);
  for (let i = 0; i < 900; i++) { const a = R() * 7, r = 470 + (R() - 0.5) * 14; g.strokeStyle = `rgba(255,253,246,${R() * 0.35})`; g.lineWidth = 1 + R() * 4; g.beginPath(); g.arc(512, 512, r, a, a + R() * 0.12); g.stroke(); }
  for (let i = 0; i < 700; i++) { const e = R() ** 3 * 34, t = R() * 1024, l = 4 + R() * 26, s = Math.floor(R() * 4); g.fillStyle = `rgba(250,246,236,${0.25 + R() * 0.5})`; if (s < 2) g.fillRect(t, s ? 1024 - e - 3 : e, l, 1 + R() * 4); else g.fillRect(s === 2 ? e : 1024 - e - 3, t, 1 + R() * 4, l); }
  for (const [x, y] of [[0, 0], [1024, 0], [0, 1024], [1024, 1024]]) { g.fillStyle = 'rgba(240,234,220,.8)'; g.beginPath(); g.arc(x, y, 12 + R() * 20, 0, 7); g.fill(); }
  return canvasTex(c);
}
export function scratchTexture(seed: string): THREE.Texture {
  const [c, g] = canvas(1024), R = rng('scr' + seed); g.translate(512, 512);
  for (let i = 0; i < 46; i++) { const a = R() * 7, r = 190 + R() * 300, b = a + (R() - 0.5) * 0.9, q = 190 + R() * 310, m = (a + b) / 2, k = (r + q) / 2 * (1.02 + R() * 0.12); g.strokeStyle = `rgba(235,235,235,${0.08 + R() * 0.3})`; g.lineWidth = 0.4 + R() ** 3 * 1.6; g.beginPath(); g.moveTo(Math.cos(a) * r, Math.sin(a) * r); g.quadraticCurveTo(Math.cos(m) * k, Math.sin(m) * k, Math.cos(b) * q, Math.sin(b) * q); g.stroke(); }
  return canvasTex(c);
}

/** 纸：纤维、边缘泛黄、唱片压出的圆痕。返回颜色和凹凸两张图 */
export function paperMaps(color: string, seed: string, ringR: number): { map: THREE.Texture; bump: THREE.Texture } {
  const N = 1024, [c, g] = canvas(N), [d, h] = canvas(N), R = rng('paper' + seed), dark = lum(color) < 0.3; g.fillStyle = color; g.fillRect(0, 0, N, N); h.fillStyle = '#808080'; h.fillRect(0, 0, N, N);
  for (let i = 0; i < 5200; i++) { const x = R() * N, y = R() * N, a = R() * 7, l = 3 + R() * 13, w = R() < 0.5, k = (dark ? 0.05 : 0.07) * R(); g.strokeStyle = w ? `rgba(255,255,255,${k})` : `rgba(60,40,20,${k})`; g.lineWidth = 0.6 + R(); g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke(); }
  for (let i = 0; i < 26; i++) { const x = R() * N, y = R() * N, r = 60 + R() * 190, q = h.createRadialGradient(x, y, 0, x, y, r), v = R() < 0.5 ? 255 : 0; q.addColorStop(0, `rgba(${v},${v},${v},.13)`); q.addColorStop(1, `rgba(${v},${v},${v},0)`); h.fillStyle = q; h.fillRect(0, 0, N, N); }
  const e = g.createRadialGradient(N / 2, N / 2, N * 0.42, N / 2, N / 2, N * 0.72); e.addColorStop(0, 'rgba(120,80,30,0)'); e.addColorStop(1, dark ? 'rgba(0,0,0,.25)' : 'rgba(120,80,30,.2)'); g.fillStyle = e; g.fillRect(0, 0, N, N);
  for (const [w, k] of [[16, 0.05], [7, 0.07], [2, 0.1]]) { g.strokeStyle = `rgba(70,45,20,${k * 0.55})`; g.lineWidth = w; g.beginPath(); g.arc(N / 2, N / 2, ringR * N, 0, 7); g.stroke(); h.strokeStyle = `rgba(255,255,255,${k * 5})`; h.lineWidth = w * 1.4; h.beginPath(); h.arc(N / 2, N / 2, ringR * N, 0, 7); h.stroke(); }
  // 两侧的糊边
  for (const y of [26, N - 26]) { g.fillStyle = 'rgba(60,40,20,.1)'; g.fillRect(0, y, N, 2); h.fillStyle = 'rgba(255,255,255,.5)'; h.fillRect(0, y < N / 2 ? 0 : y, N, 26); }
  const bump = new THREE.CanvasTexture(d); return { map: canvasTex(c), bump };
}
/** 物体压在桌面上的一圈暗影 */
export function contactShadow(w: number, d: number, strength: number): THREE.Mesh {
  const [c, g] = canvas(256), im = g.createImageData(256, 256), s = (x: number, a: number) => { const t = Math.min(1, Math.max(0, x / a)); return t * t * (3 - 2 * t); };
  for (let y = 0; y < 256; y++) for (let x = 0; x < 256; x++) im.data[(y * 256 + x) * 4 + 3] = 255 * strength * s(Math.min(x, 255 - x), 62) * s(Math.min(y, 255 - y), 62);
  g.putImageData(im, 0, 0); const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false })); m.rotation.x = -Math.PI / 2; m.position.y = 0.004; m.renderOrder = 1; return m;
}
