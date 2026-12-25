import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { contactShadow } from './extras';
import { canvas } from './art';
import { canvasTex } from './record';
import { cyl, grain, mesh, std } from './turntable';
import type { TurntableSpec } from './turntables';

/** 功放旋钮从最小到最大转 270° */
const TURN = Math.PI * 1.5;
export interface Meter { l: number; r: number; kick: number }
export interface Hifi { root: THREE.Group; knob: THREE.Object3D; light(k: number): void; update(m: Meter, volume: number, dt: number): void }

/** 功放和一对书架箱，原创造型。手提箱自带喇叭，留声机靠号角发声，不配这一套 */
export function buildHifi(spec: TurntableSpec): Hifi | null {
  if (spec.body === 'case' || spec.body === 'horn') return null;
  const root = new THREE.Group(), wood = spec.body === 'wood' || spec.body === 'auto', white = spec.body === 'slab';
  const shell = wood ? std('#ffffff', 0, 0.45, { map: grain(spec.body === 'auto' ? '#6b4428' : '#5b3a25'), clearcoat: 0.3, clearcoatRoughness: 0.35 }) : white ? std('#f1f1ef', 0, 0.3, { clearcoat: 0.6, clearcoatRoughness: 0.15 }) : std('#2a2c2d', 0.1, 0.55);
  const baffle = std(white ? '#e4e4e1' : '#151617', 0, 0.6), rubber = std('#212223', 0, 0.62), paper = std('#4a4b4c', 0, 0.9, { side: THREE.DoubleSide }), rim = std(white ? '#c9cbcb' : '#7d8182', 1, 0.32), hole = std('#050505', 0, 1);

  // ---------- 音箱 ----------
  const cones: THREE.Group[] = [], W = 1.8, H = 2.9, D = 2;
  const flat = (r: number, h: number, m: THREE.Material, x: number, y: number, z: number, s = 64) => { const o = mesh(cyl(r, r, h, s), m, x, y, z); o.rotation.x = Math.PI / 2; return o; };
  const ring = (r: number, t: number, m: THREE.Material, y: number, z: number) => mesh(new THREE.TorusGeometry(r, t, 14, 72), m, 0, y, z);
  for (const [x, turn] of [[-4.25, 0.2], [7.75, -0.2]]) {
    const s = new THREE.Group(); s.position.set(x, 0, -2.2); s.rotation.y = turn; root.add(s); const f = D / 2;
    s.add(mesh(new RoundedBoxGeometry(W, H, D, 4, 0.05), shell, 0, H / 2 + 0.06, 0), mesh(new RoundedBoxGeometry(W - 0.12, H - 0.12, 0.05, 3, 0.02), baffle, 0, H / 2 + 0.06, f));
    for (const a of [-1, 1]) for (const b of [-1, 1]) s.add(mesh(cyl(0.1, 0.08, 0.07, 20), rubber, a * 0.7, 0.035, b * 0.78));
    const wy = 1.06, ty = 2.3, z = f + 0.028;
    // 盆架略高出面板；纸盆是往里收的喇叭口，中间是防尘帽，低频推着它前后动
    const lathe = (pts: number[][], m: THREE.Material) => { const o = mesh(new THREE.LatheGeometry(pts.map(p => new THREE.Vector2(...(p as [number, number]))), 80), m); o.rotation.x = Math.PI / 2; return o; };
    const frame = lathe([[0.73, 0], [0.72, 0.05], [0.69, 0.09], [0.63, 0.1], [0.6, 0.07]], rim); frame.position.set(0, wy, z); const cone = new THREE.Group(); cone.position.set(0, wy, z), cone.add(lathe([[0.14, 0.022], [0.2, 0.026], [0.32, 0.042], [0.42, 0.063], [0.5, 0.088]], paper));
    const cap = mesh(new THREE.SphereGeometry(0.2, 32, 12, 0, Math.PI * 2, 0, 0.85), paper, 0, 0, -0.1); cap.rotation.x = Math.PI / 2; cone.add(cap); s.add(frame, cone); cones.push(cone); s.add(ring(0.555, 0.048, rubber, wy, z + 0.072));
    s.add(flat(0.3, 0.02, rim, 0, ty, z - 0.004), flat(0.17, 0.024, hole, 0, ty, z - 0.003)); const dome = mesh(new THREE.SphereGeometry(0.13, 32, 12, 0, Math.PI * 2, 0, 1.1), std('#3a3c3d', 0.7, 0.35), 0, ty, z - 0.06); dome.rotation.x = Math.PI / 2; s.add(dome);
    s.add(contactShadow(W + 0.9, D + 0.9, 0.5));
  }

  // ---------- 功放 ----------
  const amp = new THREE.Group(); amp.position.set(-3.85, 0, 0.35); amp.rotation.y = 0.16; root.add(amp); const aw = 2.9, ah = 0.82, ad = 2.2, face = std(white ? '#f1f1ef' : '#c9c6bd', white ? 0 : 0.45, 0.42), F = ad / 2 + 0.04;
  amp.add(mesh(new RoundedBoxGeometry(aw - 0.08, ah - 0.08, ad, 4, 0.04), wood ? shell : std(white ? '#e4e4e1' : '#1b1c1d', 0.2, 0.5), 0, ah / 2 + 0.09, 0), mesh(new RoundedBoxGeometry(aw, ah, 0.08, 4, 0.025), face, 0, ah / 2 + 0.09, F - 0.04), contactShadow(aw + 0.9, ad + 0.9, 0.5));
  for (const a of [-1, 1]) for (const b of [-1, 1]) amp.add(mesh(cyl(0.14, 0.12, 0.1, 24), rubber, a * 1.15, 0.05, b * 0.8));
  for (let i = 0; i < 13; i++) amp.add(mesh(new THREE.BoxGeometry(0.05, 0.012, 0.9), hole, -0.72 + i * 0.12, ah + 0.052, -0.25));
  // 表头：暖光刻度盘和指针，按左右声道的响度走
  const vu = dialFace(), dials: { p: THREE.Group; v: number }[] = [], my = ah / 2 + 0.11, mw = 0.66, mh = 0.42;
  for (const x of [-1.02, -0.3]) {
    const m = mesh(new THREE.PlaneGeometry(mw, mh), new THREE.MeshPhysicalMaterial({ map: vu, emissiveMap: vu, emissive: '#ffffff', emissiveIntensity: 0.55, roughness: 0.5, clearcoat: 1, clearcoatRoughness: 0.04 }), x, my, F + 0.004); amp.add(m);
    amp.add(...([[mw + 0.05, 0.025, 0, mh / 2], [mw + 0.05, 0.025, 0, -mh / 2], [0.025, mh, mw / 2, 0], [0.025, mh, -mw / 2, 0]].map(([w, h, dx, dy]) => mesh(new THREE.BoxGeometry(w, h, 0.03), hole, x + dx, my + dy, F + 0.008))));
    const p = new THREE.Group(); p.position.set(x, my - mh * 0.42, F + 0.012); const n = mesh(new THREE.BoxGeometry(0.008, mh * 0.72, 0.003), std('#1a1a1a', 0, 0.6), 0, mh * 0.36, 0); n.castShadow = false; p.add(n); amp.add(p); dials.push({ p, v: 0 });
  }
  const led = mesh(new THREE.SphereGeometry(0.022, 14, 10), new THREE.MeshStandardMaterial({ color: '#200', emissive: '#ff7a3a', emissiveIntensity: 2.2 }), 0.34, my, F + 0.004); amp.add(led);
  // 音量旋钮
  const knob = new THREE.Group(); knob.position.set(0.92, my, F); amp.add(knob); const metal = std('#d8d5cd', 0.55, 0.3), body = mesh(cyl(0.25, 0.27, 0.24, 72), metal, 0, 0, 0.12); body.rotation.x = Math.PI / 2;
  knob.add(body, mesh(new THREE.BoxGeometry(0.02, 0.13, 0.008), std('#1a1a1a', 0, 0.5), 0, 0.155, 0.241)); const grab = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.75, 0.5), new THREE.MeshBasicMaterial({ visible: false })); grab.position.z = 0.2; knob.add(grab); knob.traverse(o => { o.userData.hit = 'vol'; });
  for (let i = 0; i <= 10; i++) { const a = TURN / 2 - i / 10 * TURN, t = mesh(new THREE.BoxGeometry(0.01, 0.045, 0.004), hole, 0.92 - Math.sin(a) * 0.335, my + Math.cos(a) * 0.335, F + 0.002); t.rotation.z = a; t.castShadow = false; amp.add(t); }

  // ---------- 接线：唱机到功放两根，功放到两只箱子各一根 ----------
  const wire = (pts: number[][], r: number, c = '#232323') => { root.add(mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(p => new THREE.Vector3(...(p as [number, number, number])))), 90, r, 10), std(c, 0, 0.6))); };
  for (const k of [0, 0.07]) wire([[2.1 + k, 0.5, -1.7], [2.0 + k, 0.3, -2.0], [1.4, 0.022, -2.35 - k], [-0.8, 0.022, -2.3 - k], [-2.15, 0.022, -1.55 - k], [-2.6 - k, 0.05, -1.0], [-3.3 - k, 0.32, -0.75]], 0.022);
  wire([[-4.35, 0.32, -0.75], [-4.6, 0.05, -0.95], [-5.35, 0.025, -1.6], [-5.3, 0.03, -2.9], [-4.5, 0.4, -3.06]], 0.026); wire([[-4.05, 0.32, -0.75], [-3.7, 0.03, -0.98], [-2.6, 0.026, -1.2], [-2.2, 0.026, -2.75], [0.5, 0.026, -3.1], [6, 0.026, -3.2], [7.5, 0.4, -3.06]], 0.026);

  // 薄片零件的影子看不出来，不参与投影
  amp.traverse(o => { if ((o as THREE.Mesh).geometry instanceof THREE.BoxGeometry && !(o as THREE.Mesh<RoundedBoxGeometry>).geometry.type.startsWith('Rounded')) o.castShadow = false; });
  return {
    root, knob,
    light(k) { metal.emissive.set('#ffffff'); metal.emissiveIntensity = k; },
    update(m, volume, dt) {
      knob.rotation.z = TURN / 2 - volume * TURN;
      dials.forEach((d, i) => { d.v += (Math.min(1.08, (i ? m.r : m.l) / 0.34) - d.v) * (1 - Math.exp(-dt / 0.13)); d.p.rotation.z = 0.82 - d.v * 1.64; });
      for (const c of cones) c.position.z = D / 2 + 0.028 + Math.max(-0.018, Math.min(0.018, m.kick * 0.04));
    },
  };
}
function dialFace() {
  const [c, g] = canvas(528, 336); g.fillStyle = '#f3dfae'; g.fillRect(0, 0, 528, 336); const q = g.createRadialGradient(264, 380, 60, 264, 300, 380); q.addColorStop(0, 'rgba(255,214,130,.9)'); q.addColorStop(1, 'rgba(120,70,20,.35)'); g.fillStyle = q; g.fillRect(0, 0, 528, 336);
  const X = 264, Y = 309, R = 222, at = (v: number) => -Math.PI / 2 - 0.82 + v * 1.64; g.lineWidth = 5; g.strokeStyle = '#1d1a16'; g.beginPath(); g.arc(X, Y, R, at(0), at(0.72)); g.stroke(); g.strokeStyle = '#c23a22'; g.lineWidth = 11; g.beginPath(); g.arc(X, Y, R, at(0.72), at(1)); g.stroke();
  g.textAlign = 'center'; g.font = '600 26px "Geist Variable", sans-serif';
  // VU 表按电压线性走，所以 dB 刻度越往左越挤
  for (const db of [-20, -10, -7, -5, -3, -1, 0, 1, 2, 3]) { const v = 10 ** (db / 20) * 0.72, a = at(v), red = db >= 0; if (v > 1.03) continue; g.strokeStyle = g.fillStyle = red ? '#c23a22' : '#1d1a16'; g.lineWidth = 4; g.beginPath(); g.moveTo(X + Math.cos(a) * R, Y + Math.sin(a) * R); g.lineTo(X + Math.cos(a) * (R + 16), Y + Math.sin(a) * (R + 16)); g.stroke(); if (![-1, 1, 2].includes(db)) g.fillText(String(Math.abs(db)), X + Math.cos(a) * (R + 34), Y + Math.sin(a) * (R + 34) + 8); }
  g.fillStyle = '#1d1a16'; g.font = '700 40px "Geist Variable", sans-serif'; g.fillText('VU', X, 210); return canvasTex(c);
}
