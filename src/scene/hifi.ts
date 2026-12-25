import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { contactShadow } from './extras';
import { canvas } from './art';
import { canvasTex } from './record';
import { mesh, std } from './turntable';
import { model, surface, tile, type Look } from './models';
import type { TurntableSpec } from './turntables';

/** 功放旋钮从最小到最大转 270° */
const TURN = Math.PI * 1.5;
export interface Meter { l: number; r: number; kick: number }
export interface Hifi { root: THREE.Group; ready: Promise<void>; knob: THREE.Object3D; light(k: number): void; update(m: Meter, volume: number, dt: number): void }

/** 三种外壳：胡桃木、白漆、黑 */
function looks(spec: TurntableSpec): Record<string, Look> {
  const wood = spec.body === 'wood' || spec.body === 'auto', white = spec.body === 'slab';
  return {
    shell: wood ? { map: tile('walnut'), color: spec.body === 'auto' ? '#f0cda6' : '#ffffff', roughness: 0.45, clearcoat: 0.3, clearcoatRoughness: 0.3 } : white ? { color: '#f1f0ec', roughness: 0.28, clearcoat: 0.7, clearcoatRoughness: 0.1 } : { color: '#232425', roughness: 0.56 }, baffle: { color: white ? '#e6e5e1' : '#17181a', roughness: 0.55 },
    rim: { color: white ? '#d5d7d7' : '#8d9192', metalness: 1, roughness: 0.34, brush: true }, rubber: { color: '#151516', roughness: 0.62 }, dark: { color: '#141516', roughness: 0.6 }, black: { color: '#17181a', metalness: 0.35, roughness: 0.36 }, paper: { color: '#2c2d2f', roughness: 0.85 }, cap: { color: '#232426', roughness: 0.5 }, guide: { color: white ? '#dcdbd7' : '#1f2022', roughness: 0.42 },
    dome: { color: '#34373a', roughness: 0.38, metalness: 0.5 }, steel: { color: '#e4e6e6', metalness: 1, roughness: 0.12 }, brass: { color: '#c9a052', metalness: 1, roughness: 0.24 }, ink: { color: '#26241f', roughness: 0.6 }, inkb: { color: white ? '#3a3a38' : '#a9a69c', roughness: 0.6 }, inkl: { color: '#e4ded0', roughness: 0.6 }, red: { color: '#b5322a', roughness: 0.4 }, white: { color: '#efefeb', roughness: 0.3 },
    face: white ? { color: '#efeeea', roughness: 0.3, clearcoat: 0.6, clearcoatRoughness: 0.1 } : { color: '#d3cfc4', metalness: 0.85, roughness: 0.36, brush: true }, knob: { color: '#dcd9d0', metalness: 1, roughness: 0.28, brush: true }, led: { color: '#300', emissive: '#ff7a3a', emissiveIntensity: 2.4 },
  };
}

/** 功放和一对书架箱。形体来自 `src/models/hifi.glb`（`tools/models/hifi.py`）。手提箱自带喇叭，留声机靠号角发声，不配这一套 */
export function buildHifi(spec: TurntableSpec): Hifi | null {
  if (spec.body === 'case' || spec.body === 'horn') return null;
  const root = new THREE.Group(), MY = 0.52, place = (x: number, z: number, turn: number, w: number, d: number) => { const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = turn; root.add(g); g.add(contactShadow(w, d, 0.5)); g.updateMatrixWorld(true); return g; };
  const boxes = [place(-4.25, -2.2, 0.2, 2.7, 2.9), place(7.75, -2.2, -0.2, 2.7, 2.9)], amp = place(-3.85, 0.35, 0.16, 3.8, 3.1), cones = boxes.map(b => { const c = new THREE.Group(); b.add(c); return c; });
  // 表头：暖光刻度盘和指针，按左右声道的响度走；前面盖一片玻璃
  const vu = dialFace(), dials: { p: THREE.Group; v: number }[] = [], mw = 0.68, mh = 0.43, F = 1.0935;
  for (const x of [-1.025, -0.315]) {
    const m = mesh(new THREE.PlaneGeometry(mw, mh), new THREE.MeshStandardMaterial({ map: vu, emissiveMap: vu, emissive: '#ffffff', emissiveIntensity: 0.62, roughness: 0.6 }), x, MY, F); m.castShadow = false; amp.add(m);
    const p = new THREE.Group(); p.position.set(x, MY - mh * 0.42, F + 0.012); const n = mesh(new THREE.BoxGeometry(0.007, mh * 0.72, 0.003), std('#1a1a1a', 0, 0.6), 0, mh * 0.36, 0); n.castShadow = false; p.add(n); amp.add(p); dials.push({ p, v: 0 });
  }
  const pane = mesh(new THREE.PlaneGeometry(1.45, 0.46), new THREE.MeshPhysicalMaterial({ color: '#ffffff', transparent: true, opacity: 0.07, roughness: 0.04, clearcoat: 1, clearcoatRoughness: 0.03, depthWrite: false }), -0.67, MY, 1.131); pane.castShadow = pane.receiveShadow = false; amp.add(pane);
  // 音量旋钮
  const knob = new THREE.Group(); knob.position.set(0.92, MY, 1.115); amp.add(knob); const grab = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.75, 0.5), new THREE.MeshBasicMaterial({ visible: false })); grab.position.z = 0.2; grab.userData.hit = 'vol'; knob.add(grab);

  // ---------- 接线：唱机到功放两根，功放到两只箱子各两股 ----------
  const wires = new THREE.Group(), v = (a: number[]) => new THREE.Vector3(...(a as [number, number, number])), at = (o: THREE.Object3D, x: number, y: number, z: number) => o.localToWorld(new THREE.Vector3(x, y, z)), black = std('#1d1d1e', 0, 0.55), gold = std('#c9a052', 1, 0.25), red = std('#8e2a24', 0, 0.5), white = std('#d9d8d3', 0, 0.45);
  /** 一根线，两头各一个插头：先直着出来一小段再弯下去 */
  const lead = (a: THREE.Vector3, da: THREE.Vector3, mid: number[][], b: THREE.Vector3, db: THREE.Vector3, r: number, c: THREE.Material) => {
    const tip = 0.2; for (const [p, d] of [[a, da], [b, db]] as const) { const g = new THREE.Group(); g.position.copy(p); g.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d); g.add(mesh(new THREE.LatheGeometry([[0, 0], [r * 1.9, 0], [r * 2, 0.01], [r * 2, 0.1], [r * 1.5, 0.12], [r * 1.35, tip]].map(q => new THREE.Vector2(...(q as [number, number]))), 20), black), mesh(new THREE.CylinderGeometry(r * 2.06, r * 2.06, 0.018, 20), c, 0, 0.075), mesh(new THREE.CylinderGeometry(r * 1.6, r * 1.6, 0.03, 20), gold, 0, -0.01)); wires.add(g); }
    const pts = [a.clone().addScaledVector(da, 0.12), a.clone().addScaledVector(da, tip + 0.06), ...mid.map(v), b.clone().addScaledVector(db, tip + 0.06), b.clone().addScaledVector(db, 0.12)]; wires.add(mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, false, 'centripetal'), 120, r, 10), black));
  };
  const back = new THREE.Vector3(0, 0, -1), ampBack = back.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), 0.16), [jy, jz] = { direct: [0.43, -1.767], walnut: [0.7, -1.812], glass: [1.005, -1.812], auto: [0.46, -1.772] }[spec.id] ?? [0.5, -1.8];
  [0, 1].forEach(i => { const k = i * 0.07; lead(new THREE.Vector3(1.67 + i * 0.17, jy, jz - 0.075), back, [[1.45 + k, 0.028, -2.3 - k], [0.3, 0.026, -2.16 - k], [-1.5, 0.026, -1.95 - k], [-2.7 - k, 0.026, -1.5 - k], [-3.45 + k, 0.09, -1.28 - k / 2]], at(amp, 0.12, i ? 0.4 : 0.62, -1.185), ampBack, 0.022, i ? red : white); });
  boxes.forEach((b, s) => [0, 1].forEach(i => { const o = i * 0.05, dir = back.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), s ? -0.2 : 0.2).multiplyScalar(0.25).add(new THREE.Vector3(0, -0.97, 0)).normalize(); lead(at(amp, [-0.92, -0.42][s] + i * 0.2, 0.5, -1.24), ampBack, s ? [[-3.95 - o, 0.05, -1.42], [-2.9, 0.026, -2.5 - o], [-1.4, 0.026, -3.17 - o], [0.6, 0.026, -3.2 - o], [6.4, 0.026, -3.2 - o], [7.45 + i * 0.28, 0.03, -3.2]] : [[-4.95 - o, 0.05, -1.35], [-5.42 - o, 0.026, -1.9], [-5.42 - o, 0.026, -2.8], [-4.75 + i * 0.28, 0.03, -3.18]], at(b, i ? 0.14 : -0.14, 0.7, -1.04), dir, 0.024, i ? black : red); }));

  // 几十个小零件按材质并成几个，少画很多次
  const heap = new Map<THREE.Material, THREE.BufferGeometry[]>(); wires.updateMatrixWorld(true); wires.traverse(o => { const m = o as THREE.Mesh; if (m.isMesh) { const k = m.material as THREE.Material; heap.set(k, [...heap.get(k) ?? [], m.geometry.applyMatrix4(m.matrixWorld)]); } });
  for (const [m, g] of heap) root.add(mesh(mergeGeometries(g), m));

  const mats = surface(looks(spec)); let metal: THREE.MeshPhysicalMaterial[] = [];
  const ready = model('hifi').then(({ scene, ao }) => {
    for (const o of [...scene.children]) {
      const n = o.name.replace('~', ''); if (n === 'amp') { mats.dress(o, '', ao); amp.add(o); }
      else if (n === 'knob') { metal = metal.concat(mats.dress(o, 'vol', ao)); o.position.sub(knob.position); o.traverse(x => { x.userData.hit = 'vol'; }); knob.add(o); }
      else { mats.dress(o, '', ao); boxes.forEach((b, i) => { const c = i ? o.clone() : o; (n === 'cone' ? cones[i] : b).add(c); }); }
    }
  });
  return {
    root, ready, knob,
    light(k) { for (const m of metal) { m.emissive.set('#ffffff'); m.emissiveIntensity = k; } },
    update(m, volume, dt) {
      knob.rotation.z = TURN / 2 - volume * TURN;
      dials.forEach((d, i) => { d.v += (Math.min(1.08, (i ? m.r : m.l) / 0.34) - d.v) * (1 - Math.exp(-dt / 0.13)); d.p.rotation.z = 0.82 - d.v * 1.64; });
      for (const c of cones) c.position.z = Math.max(-0.018, Math.min(0.018, m.kick * 0.04));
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
