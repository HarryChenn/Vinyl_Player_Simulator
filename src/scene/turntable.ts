import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { ARM_LEN, armAngle, strobeAngle, type Deck } from '../audio/deck';
import { rng } from '../audio/synth';
import { HALF } from './record';
import { contactShadow } from './extras';

import type { TurntableSpec } from './turntables';

/** 唱盘垫表面高度 */
export const Y0 = 1.3;
const PIVOT = new THREE.Vector3(1.75, 0, -1.25), BASE = Math.atan2(PIVOT.z * -1, PIVOT.x * -1);
const ARM_Y = 0.2;

export interface TurntableRig { root: THREE.Group; platter: THREE.Group; stylus: THREE.Object3D; hits: THREE.Object3D[]; controls: Record<string, THREE.Object3D>; light(id: string, k: number): void; /** ride：针尖处盘面的起伏高度，唱臂跟着走 */ update(d: Deck, power: boolean, adaptor: boolean, ride?: number): void; radiusFromPoint(p: THREE.Vector3): number; armPlaneY: number }

const std = (color: string, metalness = 0, roughness = 0.5, extra: THREE.MeshPhysicalMaterialParameters = {}) => new THREE.MeshPhysicalMaterial({ color, metalness, roughness, ...extra });
function mesh(geo: THREE.BufferGeometry, mat: THREE.Material, x = 0, y = 0, z = 0) { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; return m; }
const cyl = (r0: number, r1: number, h: number, s = 48) => new THREE.CylinderGeometry(r0, r1, h, s);

export function buildTurntable(spec: TurntableSpec): TurntableRig {
  const root = new THREE.Group(), hits: THREE.Object3D[] = [];
  const hit = (o: THREE.Object3D, id: string) => { o.traverse(n => { n.userData.hit = id; }); hits.push(o); return o; };
  const { body: B } = spec, wood = B === 'wood' || B === 'auto' || B === 'horn' ? grain(B === 'horn' ? '#5a2f1a' : B === 'auto' ? '#6b4428' : spec.color) : null;
  const body = std(spec.color, spec.metal, spec.rough), dark = std('#161718', 0.1, 0.55), steel = std('#d5d8d8', 1, 0.2), armMat = std(spec.armColor, spec.arm === 's' ? 1 : 0.35, spec.arm === 's' ? 0.2 : 0.4), black = std('#0e0f10', 0.2, 0.35), rubber = std('#141414', 0, 0.93);
  const box = (w: number, h: number, d: number, y: number, m: THREE.Material, rad = 0.06, z = 0) => root.add(mesh(new RoundedBoxGeometry(w, h, d, 5, rad), m, 0.5, y, z));
  const feet = (r0: number, r1: number, h: number, m: THREE.Material) => { for (const x of [-1.45, 2.45]) for (const z of [-1.42, 1.42]) root.add(mesh(cyl(r0, r1, h), m, x, h / 2, z)); };
  if (B === 'dj') { box(4.53, 0.42, 3.53, 0.93, body, 0.07); box(4.49, 0.56, 3.49, 0.47, dark, 0.09); feet(0.26, 0.22, 0.2, rubber); }
  else if (B === 'wood') { const m = std('#ffffff', 0, 0.42, { map: wood, clearcoat: 0.35, clearcoatRoughness: 0.3 }); box(4.5, 0.86, 3.6, 0.71, m, 0.03); feet(0.24, 0.24, 0.28, dark); }
  else if (B === 'horn') {
    const m = std('#ffffff', 0, 0.38, { map: wood, clearcoat: 0.5, clearcoatRoughness: 0.25 }), brass = std('#c79a45', 1, 0.24, { side: THREE.DoubleSide }); box(4.5, 0.8, 3.6, 0.74, m, 0.03); box(4.75, 0.14, 3.85, 0.27, m, 0.04); box(4.62, 0.08, 3.72, 1.09, m, 0.03); feet(0.2, 0.26, 0.2, dark);
    const pr = [0.09, 0.1, 0.13, 0.19, 0.3, 0.48, 0.78, 1.2, 1.55].map((x, i) => new THREE.Vector2(x, i * 0.3)), horn = new THREE.Group(); horn.add(mesh(new THREE.LatheGeometry(new THREE.SplineCurve(pr).getPoints(48), 72), brass), (() => { const q = mesh(new THREE.TorusGeometry(1.55, 0.03, 10, 90), brass, 0, 2.4, 0); q.rotation.x = Math.PI / 2; return q; })()); horn.position.set(1.72, 2.0, -1.55); horn.rotation.set(0.62, 0, 0.42); root.add(horn);
    const neck = new THREE.CatmullRomCurve3([[1.75, 1.15, -1.62], [1.8, 1.6, -1.78], [1.74, 1.85, -1.66], [1.66, 2.12, -1.47]].map(v => new THREE.Vector3(...(v as [number, number, number])))); root.add(mesh(new THREE.TubeGeometry(neck, 40, 0.095, 20), brass));
    const crank = new THREE.Group(); crank.position.set(2.78, 0.75, 0.5); const c1 = mesh(cyl(0.035, 0.035, 0.4), steel, 0.12); c1.rotation.z = Math.PI / 2; crank.add(c1, mesh(new RoundedBoxGeometry(0.06, 0.6, 0.09, 2, 0.02), steel, 0.32, -0.26, 0)); const c2 = mesh(cyl(0.06, 0.06, 0.32), dark, 0.5, -0.52, 0); c2.rotation.z = Math.PI / 2; crank.add(c2); root.add(crank);
  } else if (B === 'slab') { box(4.5, 0.26, 3.6, 1.01, std(spec.color, 0, 0.18, { clearcoat: 0.9, clearcoatRoughness: 0.08 }), 0.05); feet(0.2, 0.26, 0.88, std('#c9cbcb', 1, 0.3)); }
  else if (B === 'auto') { const m = std('#ffffff', 0, 0.5, { map: wood }); box(4.5, 0.62, 3.5, 0.52, m, 0.03); box(4.42, 0.32, 3.42, 0.98, body, 0.03); feet(0.24, 0.22, 0.22, rubber); }
  else {
    const cream = std('#ece5d2', 0, 0.7), brass = std('#d1a84a', 1, 0.3); box(4.6, 0.94, 3.7, 0.6, body, 0.1); box(4.36, 0.06, 3.46, 1.11, cream, 0.03); feet(0.16, 0.14, 0.14, rubber);
    const lid = new THREE.Group(); lid.position.set(0.5, 1.1, -1.86); lid.rotation.x = -0.2; const lm = mesh(new RoundedBoxGeometry(4.6, 3.3, 0.5, 5, 0.1), body, 0, 1.68, -0.25), li = mesh(new RoundedBoxGeometry(4.3, 3.0, 0.04, 3, 0.05), cream, 0, 1.68, 0.01); lid.add(lm, li); root.add(lid);
    for (const x of [-0.75, 1.75]) { const g0 = mesh(new RoundedBoxGeometry(1.5, 0.56, 0.03, 3, 0.02), cream, x, 0.6, 1.85); root.add(g0); for (let k = 0; k < 9; k++) root.add(mesh(new THREE.BoxGeometry(1.34, 0.018, 0.02), dark, x, 0.39 + k * 0.052, 1.868)); }
    const h = mesh(new THREE.TorusGeometry(0.24, 0.045, 10, 30, Math.PI), brass, 0.5, 0.62, 1.86); h.rotation.x = Math.PI; root.add(h); for (const x of [-1.72, 2.72]) for (const y of [0.22, 0.98]) root.add(mesh(new THREE.SphereGeometry(0.1, 16, 12), brass, x, y, 1.76));
  }

  // 唱盘：侧边频闪点阵
  const platter = new THREE.Group(); root.add(platter);
  const c = document.createElement('canvas'); c.width = 2048; c.height = 64; const g = c.getContext('2d')!; g.fillStyle = '#5b5e5f'; g.fillRect(0, 0, 2048, 64); g.fillStyle = '#f2f4f4';
  for (const [n, y, s] of [[186, 10, 4], [180, 26, 7], [174, 41, 4], [170, 54, 4]]) for (let i = 0; i < n; i++) g.fillRect(i / n * 2048, y - s / 2, 6, s);
  const dots = new THREE.CanvasTexture(c); dots.colorSpace = THREE.SRGBColorSpace; dots.anisotropy = 16;
  let blur: THREE.MeshStandardMaterial | null = null, still: THREE.Texture | null = null, stillMat: THREE.MeshBasicMaterial | null = null; const LAMP = Math.atan2(-1.5, 1.02), SPAN = 1.15;
  if (spec.platter === 'strobe') {
  // 转起来以后点阵糊成灰带，只有频闪灯照到的一段还看得清
  const k = document.createElement('canvas'); k.width = 4; k.height = 64; const q = k.getContext('2d')!; q.fillStyle = '#5b5e5f'; q.fillRect(0, 0, 4, 64); q.fillStyle = '#9a9d9d'; for (const [y, h] of [[10, 4], [26, 7], [41, 4], [54, 4]]) q.fillRect(0, y - h / 2, 4, h);
  const bt = new THREE.CanvasTexture(k); bt.colorSpace = THREE.SRGBColorSpace; blur = new THREE.MeshStandardMaterial({ map: bt, metalness: 0.55, roughness: 0.35, transparent: true, opacity: 0 }); root.add(new THREE.Mesh(new THREE.CylinderGeometry(1.601, 1.666, 0.13, 128, 1, true), blur).translateY(1.205));
  const f = document.createElement('canvas'); f.width = 128; f.height = 4; const fg = f.getContext('2d')!, gr = fg.createLinearGradient(0, 0, 128, 0); gr.addColorStop(0, '#000'); gr.addColorStop(0.5, '#fff'); gr.addColorStop(1, '#000'); fg.fillStyle = gr; fg.fillRect(0, 0, 128, 4);
  still = new THREE.CanvasTexture(c); still.colorSpace = THREE.SRGBColorSpace; still.anisotropy = 16; still.wrapS = THREE.RepeatWrapping; still.repeat.x = SPAN / Math.PI / 2; stillMat = new THREE.MeshBasicMaterial({ map: still, alphaMap: new THREE.CanvasTexture(f), color: '#ffb49a', transparent: true, opacity: 0, depthWrite: false });
  const lit = new THREE.Mesh(new THREE.CylinderGeometry(1.6025, 1.6675, 0.13, 48, 1, true, LAMP - SPAN / 2, SPAN), stillMat); lit.position.y = 1.205; lit.renderOrder = 2; root.add(lit);
  const edge = mesh(new THREE.CylinderGeometry(1.6, 1.665, 0.13, 128, 1, true), new THREE.MeshStandardMaterial({ map: dots, metalness: 0.55, roughness: 0.35 }), 0, 1.205, 0);
  platter.add(edge, mesh(cyl(1.6, 1.6, 0.012, 128), std('#c4c8c8', 1, 0.28), 0, 1.264, 0), mesh(cyl(1.5, 1.5, 0.03, 128), rubber, 0, 1.285, 0));
  } else if (spec.platter === 'glass') {
    platter.add(mesh(cyl(1.56, 1.56, 0.12, 128), std('#cfe6e0', 0, 0.12, { transparent: true, opacity: 0.55, clearcoat: 1 }), 0, 1.225, 0), mesh(cyl(1.5, 1.5, 0.014, 128), std('#e9e9e6', 0, 0.95), 0, 1.292, 0), mesh(cyl(0.6, 0.6, 0.05, 64), std('#2b2b2b', 0.2, 0.5), 0, 1.16, 0));
    root.add(mesh(cyl(0.13, 0.13, 0.16, 40), steel, -1.52, 1.22, -1.2)); const L = Math.hypot(1.52, 1.2); for (const q of [-1, 1]) { const b = mesh(new THREE.BoxGeometry(L, 0.03, 0.008), black, 0, 1.225, 0), aa = Math.atan2(-1.2, -1.52), off = Math.asin((1.56 - 0.13) / L), l2 = Math.sqrt(L * L - 1.43 * 1.43); b.scale.x = l2 / L; const n = aa + q * (Math.PI / 2 - off), cx = (Math.cos(n) * (1.56 + 0.13) - 1.52) / 2, cz = (Math.sin(n) * (1.56 + 0.13) - 1.2) / 2; b.position.set(cx, 1.225, cz); b.rotation.y = -(n + Math.PI / 2); root.add(b); }
  } else {
    const R0 = B === 'case' ? 1.32 : 1.56; platter.add(mesh(cyl(R0, R0, 0.12, 128), std(B === 'case' ? '#d8d3c4' : '#b9bcbc', 1, 0.24), 0, 1.215, 0), mesh(cyl(R0 - 0.05, R0 - 0.05, 0.026, 128), B === 'wood' ? std('#3a3633', 0, 1) : B === 'horn' ? std('#2f4a35', 0, 1) : rubber, 0, 1.287, 0));
  }
  platter.add(mesh(cyl(0.034, 0.036, 0.16, 24), steel, 0, Y0 + 0.07, 0));
  if (spec.platter === 'strobe' || B === 'auto') for (let i = 0; i < 9; i++) { const t = new THREE.Mesh(new THREE.TorusGeometry(0.55 + i * 0.105, 0.004, 5, 128), rubber); t.rotation.x = Math.PI / 2; t.position.y = Y0; platter.add(t); }
  const adaptor = mesh(cyl(0.185, 0.185, 0.05, 40), steel, 0, Y0 + 0.02, 0); platter.add(adaptor); hit(platter, 'platter');

  // 启停、转速、电源、频闪灯
  const lab = (t: string, w: number, h: number, x: number, z: number, px = 40, col = '#1c1d1d') => { const k = document.createElement('canvas'); k.width = 256; k.height = 256 * h / w; const q = k.getContext('2d')!; q.fillStyle = col; q.font = `650 ${px}px "Archivo Variable",sans-serif`; q.textAlign = 'center'; q.textBaseline = 'middle'; q.fillText(t, 128, k.height / 2); const x2 = new THREE.CanvasTexture(k); x2.colorSpace = THREE.SRGBColorSpace; x2.anisotropy = 8; const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: x2, transparent: true })); m.rotation.x = -Math.PI / 2; m.position.set(x, 1.1445, z); root.add(m); return m; };
  const round = B === 'slab' || B === 'wood' || B === 'case' || B === 'horn', btn = std(B === 'case' || B === 'horn' ? spec.accent : B === 'slab' ? '#dcdcda' : '#c9cccc', 0.9, 0.3), ink = B === 'wood' || B === 'horn' ? '#e9e0d2' : '#1c1d1d';
  const start = mesh(round ? cyl(0.17, 0.18, 0.08, 40) : new RoundedBoxGeometry(0.42, 0.07, 0.3, 4, 0.02), btn, -1.42, 1.16, 1.5); root.add(hit(start, 'start')); const sl = round ? lab('ON', 0.2, 0.09, -1.42, 1.5, 100) : lab('START·STOP', 0.4, 0.1, -1.42, 1.5, 34); sl.position.y = 1.203; start.attach(sl);
  const speed: Record<number, THREE.Mesh> = {}, lamps: Record<number, THREE.MeshStandardMaterial> = {};
  spec.speeds.forEach((r, i) => { const x = 1.12 + i * 0.27, m = mesh(round ? cyl(0.095, 0.1, 0.05, 32) : new RoundedBoxGeometry(0.2, 0.05, 0.15, 3, 0.015), btn, x, 1.155, 1.575); speed[r] = m; root.add(hit(m, `rpm${r}`)); const t = lab(String(r), 0.18, 0.1, x, 1.575, 88); t.position.y = 1.182; m.attach(t); const l = new THREE.MeshStandardMaterial({ color: '#3a1410', emissive: spec.accent, emissiveIntensity: 0 }); lamps[r] = l; root.add(mesh(new THREE.SphereGeometry(0.017, 12, 8), l, x, 1.147, 1.46)); });
  const zone = (o: THREE.Object3D, w: number, h: number, d: number) => { const z = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshBasicMaterial({ visible: false })); z.userData.hit = o.userData.hit; o.add(z); };
  zone(start, 0.56, 0.2, 0.46); for (const r of spec.speeds) zone(speed[r], 0.27, 0.16, 0.42);
  const strobe = new THREE.Group(); strobe.position.set(-1.55, 1.14, 1.02); strobe.add(mesh(cyl(0.11, 0.12, 0.2), steel, 0, 0.1, 0)); const lamp = new THREE.MeshStandardMaterial({ color: '#4a1510', emissive: '#ff4a26', emissiveIntensity: 0 }); const win = mesh(new RoundedBoxGeometry(0.1, 0.09, 0.03, 2, 0.01), lamp, 0.075, 0.11, -0.08); win.rotation.y = 0.8; strobe.add(win); if (B === 'dj') root.add(hit(strobe, 'power'));
  const glow = new THREE.PointLight('#ff5a30', 0, 1.4, 2); glow.position.set(-1.36, 1.28, 0.88); root.add(glow);

  // 音高推杆
  if (spec.pitch) { root.add(mesh(new RoundedBoxGeometry(0.34, 0.02, 1.5, 3, 0.008), black, 2.47, 1.146, 0.72)); lab('+8', 0.14, 0.08, 2.24, 1.36, 90); lab('0', 0.14, 0.08, 2.24, 0.72, 90); lab('−8', 0.14, 0.08, 2.24, 0.08, 90); }
  const pitch = mesh(new RoundedBoxGeometry(0.28, 0.09, 0.17, 3, 0.02), std('#d3d6d6', 0.9, 0.28), 2.47, 1.2, 0.72); if (spec.pitch) root.add(hit(pitch, 'pitch'));
  const plamp = new THREE.MeshStandardMaterial({ color: '#0f2a16', emissive: '#4be36d', emissiveIntensity: 0 }); if (spec.pitch) root.add(mesh(new THREE.SphereGeometry(0.017, 12, 8), plamp, 2.24, 1.147, 0.84));

  // 唱臂底座
  const armTop = Y0 + HALF + ARM_Y;
  root.add(mesh(cyl(0.43, 0.45, 0.09, 64), std(B === 'dj' || B === 'auto' ? '#8d9191' : spec.armColor, 0.6, 0.35), PIVOT.x, 1.18, PIVOT.z), mesh(cyl(0.3, 0.33, 0.1, 64), std('#c3c6c6', 1, 0.25), PIVOT.x, 1.26, PIVOT.z), mesh(cyl(0.1, 0.12, 0.2), steel, PIVOT.x, 1.36, PIVOT.z));
  const swing = new THREE.Group(); swing.position.set(PIVOT.x, armTop, PIVOT.z); root.add(swing);
  const yoke = mesh(new THREE.TorusGeometry(0.15, 0.028, 12, 40), steel); yoke.rotation.y = Math.PI / 2; swing.add(yoke);
  const arm = new THREE.Group(); swing.add(arm);
  const beta = 0.37, cb = Math.cos(beta), sb = Math.sin(beta), nx = ARM_LEN - 0.52 * cb, nz = -0.52 * sb;
  const curve = new THREE.CatmullRomCurve3((spec.arm === 'straight' ? [[0, 0, 0], [nx * 0.5, 0, nz * 0.5], [nx, 0, nz]] : [[0, 0, 0], [0.55, 0, 0], [0.92, 0, 0.015], [1.3, 0, -0.03], [nx - 0.24 * cb, 0, nz - 0.2 * sb - 0.01], [nx, 0, nz]]).map(v => new THREE.Vector3(...(v as [number, number, number]))), false, 'centripetal');
  arm.add(mesh(new THREE.TubeGeometry(curve, 90, spec.arm === 's' ? 0.034 : 0.028, 16), armMat), mesh(new THREE.SphereGeometry(0.085, 24, 16), armMat));
  const back = mesh(cyl(0.032, 0.032, 0.5), steel, -0.25); back.rotation.z = Math.PI / 2; const weight = mesh(cyl(0.165, 0.165, 0.24, 56), std('#b9bdbd', 1, 0.22), -0.38); weight.rotation.z = Math.PI / 2; const dial = mesh(cyl(0.155, 0.155, 0.04, 56), black, -0.235); dial.rotation.z = Math.PI / 2; arm.add(back, weight, dial);
  const head = new THREE.Group(); head.position.set(nx, 0, nz); head.rotation.y = -beta; arm.add(head);
  const collar = mesh(cyl(0.05, 0.05, 0.12), black, 0.02); collar.rotation.z = Math.PI / 2;
  // 唱头壳：开槽、两颗螺丝、四色引线
  const ss = new THREE.Shape(); ss.moveTo(-0.24, -0.055); ss.lineTo(-0.12, -0.095); ss.lineTo(0.2, -0.095); ss.quadraticCurveTo(0.25, -0.095, 0.25, -0.05); ss.lineTo(0.25, 0.05); ss.quadraticCurveTo(0.25, 0.095, 0.2, 0.095); ss.lineTo(-0.12, 0.095); ss.lineTo(-0.24, 0.055); ss.closePath();
  for (const q of [-0.052, 0.052]) { const sl2 = new THREE.Path(); sl2.moveTo(-0.02, q - 0.011); sl2.lineTo(0.15, q - 0.011); sl2.lineTo(0.15, q + 0.011); sl2.lineTo(-0.02, q + 0.011); sl2.closePath(); ss.holes.push(sl2); }
  const shell = mesh(new THREE.ExtrudeGeometry(ss, { depth: 0.014, bevelEnabled: true, bevelSize: 0.005, bevelThickness: 0.005, bevelSegments: 3, curveSegments: 10 }), black, 0.33, -0.007, 0); shell.rotation.x = -Math.PI / 2;
  for (const q of [-0.052, 0.052]) { head.add(mesh(cyl(0.02, 0.02, 0.016, 20), steel, 0.4, 0.02, q), mesh(new THREE.BoxGeometry(0.03, 0.004, 0.005), black, 0.4, 0.029, q)); }
  const plug = std(spec.accent, 0, 0.32, { clearcoat: 0.6 }), bodyC = std('#1a1b1c', 0.1, 0.42), cart = new THREE.Group(); cart.add(mesh(new RoundedBoxGeometry(0.27, 0.05, 0.17, 3, 0.012), bodyC, 0.36, -0.04, 0), mesh(new RoundedBoxGeometry(0.2, 0.062, 0.13, 3, 0.014), bodyC, 0.34, -0.088, 0));
  const nose = new THREE.Shape(); nose.moveTo(0, 0); nose.lineTo(0.13, 0); nose.lineTo(0.155, -0.03); nose.lineTo(0.12, -0.082); nose.lineTo(0.02, -0.088); nose.lineTo(0, -0.06); nose.closePath(); const ng = new THREE.ExtrudeGeometry(nose, { depth: 0.1, bevelEnabled: true, bevelSize: 0.006, bevelThickness: 0.006, bevelSegments: 3 }); cart.add(mesh(ng, plug, 0.375, -0.05, -0.05));
  ['#d23b2f', '#f1f1ee', '#2f8f4e', '#3a68b8'].forEach((col, n) => { const z = (n - 1.5) * 0.034; cart.add(mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([new THREE.Vector3(0.07, -0.012, z * 0.6), new THREE.Vector3(0.13, -0.045 - (n % 2) * 0.012, z), new THREE.Vector3(0.18, -0.05, z * 1.1), new THREE.Vector3(0.235, -0.062, z)]), 16, 0.0065, 7), std(col, 0, 0.5))); });
  const lift = mesh(new RoundedBoxGeometry(0.2, 0.014, 0.03, 2, 0.006), steel, 0.5, 0.012, -0.17); lift.rotation.y = 1.3;
  const cant = mesh(cyl(0.006, 0.006, 0.14, 10), steel, 0.488, -0.157, 0); cant.rotation.z = Math.PI / 2 - 0.42;
  const stylus = new THREE.Object3D(); const tip = mesh(new THREE.ConeGeometry(0.007, 0.022, 10), std('#f4f7ff', 0, 0.05), 0.52, -ARM_Y + 0.011, 0); tip.rotation.x = Math.PI; stylus.position.set(0.52, -ARM_Y, 0); head.add(collar, shell, cart, lift, cant, tip, stylus);
  const grabZone = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.42, 0.55), new THREE.MeshBasicMaterial({ visible: false })); grabZone.position.set(0.3, 0, 0); head.add(grabZone); hit(arm, 'arm');
  // 臂托
  const restA = BASE - armAngle(2.04), rd = 1.02, rx = PIVOT.x + Math.cos(restA) * rd, rz = PIVOT.z + Math.sin(restA) * rd;
  root.add(mesh(cyl(0.035, 0.045, 0.3), black, rx, 1.28, rz)); const clip = mesh(new THREE.TorusGeometry(0.052, 0.014, 10, 24, Math.PI), black, rx, armTop - 0.005, rz); clip.rotation.set(0, 0, Math.PI); root.add(clip);
  root.add((() => { const m = contactShadow(5.9, 4.9, 0.5); m.position.x = 0.5; return m; })());
  // 电源线和信号线：手提箱自带喇叭，只有电源线；留声机靠发条，一根都没有
  const cables = new THREE.Group(); cables.name = 'cables'; root.add(cables);
  for (const [x, z1, x1, t, col] of ([[1.9, -2.6, 9, 0.03, '#1a1a1a'], [2.1, -2.35, 9, 0.022, '#2b2b2b'], [2.17, -2.31, 9, 0.022, '#2b2b2b']] as const).slice(0, B === 'horn' ? 0 : B === 'case' ? 1 : 3)) cables.add(mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([new THREE.Vector3(x, 0.5, -1.7), new THREE.Vector3(x + 0.05, 0.34, -2.0), new THREE.Vector3(x + 0.3, t, z1), new THREE.Vector3(x + 1.6, t, z1 + 0.35), new THREE.Vector3(x1 * 0.6, t, z1 - 0.1), new THREE.Vector3(x1, t, z1 + 0.3)]), 90, t, 10), std(col, 0, 0.6)));
  // 抬臂杆
  const cue = new THREE.Group(); cue.position.set(2.32, 1.24, -0.98); const lev = mesh(cyl(0.02, 0.02, 0.42), steel, 0, 0, 0.2); lev.rotation.x = Math.PI / 2; cue.add(lev, mesh(new THREE.SphereGeometry(0.045, 16, 12), black, 0, 0, 0.42), mesh(cyl(0.05, 0.05, 0.14), steel, 0, -0.04, 0)); const cz = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.3, 0.7), new THREE.MeshBasicMaterial({ visible: false })); cz.position.z = 0.22; cue.add(cz); root.add(hit(cue, 'cue'));
  const lab2 = lab('CUE', 0.24, 0.1, 2.32, -0.42, 80, ink); void lab2;

  const controls: Record<string, THREE.Object3D> = { start, arm: head, cue: cue.children[1], pitch }; for (const r of spec.speeds) controls[`rpm${r}`] = speed[r];
  for (const o of hits) if (o !== platter && o !== strobe) { const own = new Map<THREE.Material, THREE.Material>(); o.traverse(n => { const m = n as THREE.Mesh, k = m.material as THREE.MeshPhysicalMaterial; if (!m.isMesh || !k.isMeshPhysicalMaterial) return; if (!own.has(k)) own.set(k, k.clone()); m.material = own.get(k)!; }); }
  const light = (id: string, k: number) => { for (const o of hits) if (o.userData.hit === id && o !== platter && o !== strobe) o.traverse(n => { const m = (n as THREE.Mesh).material as THREE.MeshPhysicalMaterial | undefined; if (m?.isMeshPhysicalMaterial) { m.emissive.set('#ffffff'); m.emissiveIntensity = k; } }); };
  return {
    root, platter, stylus, hits, controls, light, armPlaneY: armTop,
    radiusFromPoint(p) { const a = Math.atan2(p.z - PIVOT.z, p.x - PIVOT.x); let t = BASE - a; if (t < -Math.PI) t += Math.PI * 2; const th = Math.min(armAngle(2.04), Math.max(armAngle(0.52), t)); return Math.sqrt(2.15 ** 2 + ARM_LEN ** 2 - 2 * 2.15 * ARM_LEN * Math.cos(th)); },
    update(d, power, ad, ride = 0) {
      platter.rotation.y = -d.angle; swing.rotation.y = -(BASE - armAngle(d.armR)); arm.rotation.z = d.lift * 0.042 + ride / ARM_LEN;
      if (blur && still && stillMat) { const k = Math.min(1, Math.max(0, (d.rpm - 6) / 16)), a = strobeAngle(d.angle, d.rpm, d.time, d.speed); blur.opacity = k; stillMat.opacity = power ? k * 0.95 : 0; still.offset.x = (((LAMP - SPAN / 2 + a) / Math.PI / 2) % 1 + 1) % 1; }
      start.position.y = 1.16; cue.rotation.x = d.cueUp ? -0.35 : 0.12; pitch.position.z = 0.72 + d.pitch / 0.08 * 0.62; adaptor.visible = ad; plamp.emissiveIntensity = power && Math.abs(d.pitch) < 0.0015 ? 3 : 0;
      for (const r of spec.speeds) { lamps[r].emissiveIntensity = power && d.speed === r ? 3 : 0; speed[r].position.y = d.speed === r ? 1.147 : 1.155; }
      lamp.emissiveIntensity = power ? 3 : 0; glow.intensity = power && B === 'dj' ? 0.55 : 0;
    },
  };
}

function grain(base: string): THREE.Texture {
  const c = document.createElement('canvas'); c.width = 1024; c.height = 256; const g = c.getContext('2d')!; g.fillStyle = base; g.fillRect(0, 0, 1024, 256); const R = rng(base);
  for (let i = 0; i < 170; i++) { const y = R() * 256, a = 2 + R() * 6, f = 0.003 + R() * 0.004, ph = R() * 9; g.strokeStyle = R() < 0.6 ? `rgba(20,10,4,${0.06 + R() * 0.22})` : `rgba(214,160,110,${0.04 + R() * 0.12})`; g.lineWidth = 0.5 + R() * 2; g.beginPath(); for (let x = 0; x <= 1024; x += 16) g.lineTo(x, y + Math.sin(x * f + ph) * a); g.stroke(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.MirroredRepeatWrapping; t.repeat.set(0.25, 0.25); t.anisotropy = 8; return t;
}
