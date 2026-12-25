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
export function buildDust(radius: number, label: number, y: number, seed: string): THREE.Group {
  const g = new THREE.Group(), R = rng('dust' + seed), n = 420;
  for (const s of [1, -1]) { const p = new Float32Array(n * 3); for (let i = 0; i < n; i++) { const a = R() * 7, r = Math.sqrt(label ** 2 + R() * (radius ** 2 - label ** 2)); p.set([Math.cos(a) * r, s * (y + 0.004), Math.sin(a) * r], i * 3); } const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.add(new THREE.Points(geo, new THREE.PointsMaterial({ color: '#e9e6df', size: 0.013, transparent: true, depthWrite: false }))); }
  return g;
}

/** 碳纤维刷，沿半径放，毛尖在 y=0 */
export function buildBrush(): THREE.Group {
  const g = new THREE.Group(), body = new THREE.Mesh(new THREE.BoxGeometry(1.02, 0.16, 0.2), new THREE.MeshPhysicalMaterial({ color: '#d9dadb', metalness: 0.9, roughness: 0.35 })), hair = new THREE.MeshStandardMaterial({ color: '#17181a', roughness: 0.8 }); body.position.y = 0.23; g.add(body);
  for (const z of [-0.045, 0.045]) { const h = new THREE.Mesh(new THREE.BoxGeometry(0.98, 0.15, 0.03), hair); h.position.set(0, 0.075, z); g.add(h); } g.traverse(o => { o.castShadow = true; }); return g;
}

/** 塑封膜：k 从 1 到 0 时由右向左卷走 */
export function buildWrap(w: number, depth: number) {
  const root = new THREE.Group(), [c, g] = canvas(512), R = rng('film'); g.fillStyle = 'rgb(128,128,255)'; g.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 90; i++) { const x = R() * 512, y = R() * 512, a = R() * 7, l = 30 + R() * 150, q = g.createLinearGradient(-4, 0, 4, 0), v = 20 + R() * 45; q.addColorStop(0, 'rgba(128,128,255,0)'); q.addColorStop(0.35, `rgb(${128 + v},128,250)`); q.addColorStop(0.65, `rgb(${128 - v},128,250)`); q.addColorStop(1, 'rgba(128,128,255,0)'); g.save(); g.translate(x, y); g.rotate(a); g.fillStyle = q; g.fillRect(-4, -l / 2, 8, l); g.restore(); }
  const nm = new THREE.CanvasTexture(c), clip = new THREE.Plane(new THREE.Vector3(-1, 0, 0), 0), mat = new THREE.MeshPhysicalMaterial({ color: '#ffffff', transparent: true, opacity: 0.2, roughness: 0.12, clearcoat: 1, clearcoatRoughness: 0.06, normalMap: nm, normalScale: new THREE.Vector2(0.7, 0.7), clearcoatNormalMap: nm, envMapIntensity: 2.2, depthWrite: false, clippingPlanes: [clip] });
  const film = new THREE.Mesh(new THREE.BoxGeometry(w + 0.02, w + 0.02, depth), mat), rm = mat.clone(); rm.clippingPlanes = []; rm.opacity = 0.42; const roll = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, w + 0.06, 24, 1, true), rm); film.renderOrder = roll.renderOrder = 5; root.add(film, roll);
  return { root, set(k: number) { const x = (k - 0.5) * (w + 0.1), r = 0.02 + (1 - k) * 0.09; roll.visible = k < 0.999; roll.scale.set(r, 1, r); roll.position.set(x, 0, depth / 2 + r * 0.7); rm.opacity = 0.42 * Math.min(1, k * 6); root.updateWorldMatrix(true, false); clip.setFromNormalAndCoplanarPoint(new THREE.Vector3(-1, 0, 0), new THREE.Vector3(x, 0, 0)).applyMatrix4(root.matrixWorld); } };
}
