import * as THREE from 'three';
import { ARM_LEN, armAngle, strobeAngle, type Deck } from '../audio/deck';
import { HALF } from './record';
import { contactShadow } from './extras';
import { model, surface, tile, type Look } from './models';

import type { TurntableSpec } from './turntables';

/** 唱盘垫表面高度 */
export const Y0 = 1.3;
const PIVOT = new THREE.Vector3(1.75, 0, -1.25), BASE = Math.atan2(PIVOT.z * -1, PIVOT.x * -1), BETA = 0.37;
const ARM_Y = 0.2;
/** 音量旋钮从头到尾转多少 */
export const TURN = Math.PI * 1.5;

export interface TurntableRig { root: THREE.Group; /** 模型装好了 */ ready: Promise<void>; /** 会投影的零件此刻摆成什么样，变了就要重画影子 */ parts: number; platter: THREE.Group; stylus: THREE.Object3D; hits: THREE.Object3D[]; controls: Record<string, THREE.Object3D>; light(id: string, k: number): void; /** 键按一下就弹回；hold 是手指还压着哪个键 */ press(id: string): void; hold(id: string): void; /** ride：针尖处盘面的起伏高度，唱臂跟着走 */ update(d: Deck, power: boolean, adaptor: boolean, ride?: number, dt?: number, volume?: number): void; radiusFromPoint(p: THREE.Vector3): number; armPlaneY: number }

export const std = (color: string, metalness = 0, roughness = 0.5, extra: THREE.MeshPhysicalMaterialParameters = {}) => new THREE.MeshPhysicalMaterial({ color, metalness, roughness, ...extra });
export function mesh(geo: THREE.BufferGeometry, mat: THREE.Material, x = 0, y = 0, z = 0) { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; return m; }
export const cyl = (r0: number, r1: number, h: number, s = 48) => new THREE.CylinderGeometry(r0, r1, h, s);

/** 唱机：骨架、手能碰的范围和动作在这里；形体来自 `src/models/tt-*.glb`（`tools/models/turntables.py`），按部件名字挂上来 */
export function buildTurntable(spec: TurntableSpec): TurntableRig {
  const root = new THREE.Group(), hits: THREE.Object3D[] = [], { body: B } = spec, parts: Record<string, THREE.Group> = {}, ghost = new THREE.MeshBasicMaterial({ visible: false });
  const part = (n: string, parent: THREE.Object3D = root, x = 0, y = 0, z = 0) => { const g = new THREE.Group(); g.position.set(x, y, z); parent.add(g); return parts[n] = g; };
  /** 手能碰到的范围，比看见的大一圈 */
  const zone = (id: string, to: THREE.Object3D, geo: THREE.BufferGeometry, x: number, y: number, z: number) => { const m = new THREE.Mesh(geo, ghost); m.position.set(x, y, z); m.userData.hit = id; to.add(m); hits.push(m); return m; };
  const box = (w: number, h: number, d: number) => new THREE.BoxGeometry(w, h, d), controls: Record<string, THREE.Object3D> = {}, mark = (n: string, to: THREE.Object3D, x: number, y: number, z: number) => { const o = new THREE.Object3D(); o.position.set(x, y, z); to.add(o); return controls[n] = o; };

  part('static'); const platter = part('platter'), adaptor = part('adaptor', platter); zone('platter', platter, cyl(B === 'case' ? 1.32 : 1.6, B === 'case' ? 1.32 : 1.66, 0.15, 48), 0, 1.22, 0);
  const start = part('start'); zone('start', start, box(0.56, 0.24, 0.46), -1.42, 1.2, 1.5); mark('start', start, -1.42, 1.19, 1.5);
  spec.speeds.forEach((r, i) => { const x = 1.12 + i * 0.27, g = part(`rpm${r}`); zone(`rpm${r}`, g, box(0.27, 0.18, 0.42), x, 1.17, 1.56); mark(`rpm${r}`, g, x, 1.19, 1.575); });
  const CUE = new THREE.Vector3(2.32, 1.24, -0.98), cue = part('cue', root, CUE.x, CUE.y, CUE.z); zone('cue', cue, box(0.3, 0.3, 0.7), 0, 0, 0.24); mark('cue', cue, 0, 0.03, 0.42);
  const tower = part('power', root, -1.55, 0, 1.02); if (B === 'dj') zone('power', tower, cyl(0.17, 0.17, 0.28, 16), 0, 1.26, 0); const crank = part('crank', root, 0, 0.66, 0.5);
  // 手提箱自己出声，音量旋钮就在台面上；其余几台的在功放上（hifi.ts），留声机没有
  const VOL = new THREE.Vector3(2.32, 1.14, 1.46), dial = part('vol', root, VOL.x, VOL.y, VOL.z); if (B === 'case') { zone('vol', dial, box(0.56, 0.3, 0.52), 0, 0.08, 0); mark('vol', dial, 0, 0.13, 0); }
  if (B === 'horn') zone('start', crank, box(0.6, 0.9, 0.3), 3.2, -0.3, 0);

  // 唱臂：swing 绕立柱转，arm 还会抬
  const armTop = Y0 + HALF + ARM_Y, swing = part('yoke', root, PIVOT.x, armTop, PIVOT.z), arm = part('arm', swing), nx = ARM_LEN - 0.52 * Math.cos(BETA), nz = -0.52 * Math.sin(BETA);
  const head = new THREE.Group(); head.position.set(nx, 0, nz); head.rotation.y = -BETA; arm.add(head); controls.arm = head; const stylus = new THREE.Object3D(); stylus.position.set(0.52, -ARM_Y, 0); head.add(stylus);
  zone('arm', head, box(0.95, 0.42, 0.55), 0.3, 0, 0); zone('arm', arm, box(nx - 0.2, 0.2, 0.2), nx / 2 + 0.1, 0, nz / 3);

  // 唱盘侧边的频闪点阵
  let blur: THREE.MeshStandardMaterial | null = null, still: THREE.Texture | null = null, stillMat: THREE.MeshBasicMaterial | null = null; const LAMP = Math.atan2(-1.5, 1.02), SPAN = 1.15;
  if (spec.platter === 'strobe') {
  const c = document.createElement('canvas'); c.width = 2048; c.height = 64; const g = c.getContext('2d')!; g.fillStyle = '#5b5e5f'; g.fillRect(0, 0, 2048, 64); g.fillStyle = '#f2f4f4';
  for (const [n, y, s] of [[186, 10, 4], [180, 26, 7], [174, 41, 4], [170, 54, 4]]) for (let i = 0; i < n; i++) g.fillRect(i / n * 2048, y - s / 2, 6, s);
  const dots = new THREE.CanvasTexture(c); dots.colorSpace = THREE.SRGBColorSpace; dots.anisotropy = 16;
  // 转起来以后点阵糊成灰带，只有频闪灯照到的一段还看得清
  const k = document.createElement('canvas'); k.width = 4; k.height = 64; const q = k.getContext('2d')!; q.fillStyle = '#5b5e5f'; q.fillRect(0, 0, 4, 64); q.fillStyle = '#9a9d9d'; for (const [y, h] of [[10, 4], [26, 7], [41, 4], [54, 4]]) q.fillRect(0, y - h / 2, 4, h);
  const bt = new THREE.CanvasTexture(k); bt.colorSpace = THREE.SRGBColorSpace; blur = new THREE.MeshStandardMaterial({ map: bt, metalness: 0.55, roughness: 0.35, transparent: true, opacity: 0 }); root.add(new THREE.Mesh(new THREE.CylinderGeometry(1.601, 1.666, 0.13, 128, 1, true), blur).translateY(1.205));
  const f = document.createElement('canvas'); f.width = 128; f.height = 4; const fg = f.getContext('2d')!, gr = fg.createLinearGradient(0, 0, 128, 0); gr.addColorStop(0, '#000'); gr.addColorStop(0.5, '#fff'); gr.addColorStop(1, '#000'); fg.fillStyle = gr; fg.fillRect(0, 0, 128, 4);
  still = new THREE.CanvasTexture(c); still.colorSpace = THREE.SRGBColorSpace; still.anisotropy = 16; still.wrapS = THREE.RepeatWrapping; still.repeat.x = SPAN / Math.PI / 2; stillMat = new THREE.MeshBasicMaterial({ map: still, alphaMap: new THREE.CanvasTexture(f), color: '#ffb49a', transparent: true, opacity: 0, depthWrite: false });
  const lit = new THREE.Mesh(new THREE.CylinderGeometry(1.6025, 1.6675, 0.13, 48, 1, true, LAMP - SPAN / 2, SPAN), stillMat); lit.position.y = 1.205; lit.renderOrder = 2; root.add(lit);
  platter.add(mesh(new THREE.CylinderGeometry(1.6, 1.665, 0.13, 160, 1, true), new THREE.MeshStandardMaterial({ map: dots, metalness: 0.55, roughness: 0.35 }), 0, 1.205, 0));
  }
  const glow = new THREE.PointLight('#ff5a30', 0, 1.4, 2); glow.position.set(-1.36, 1.28, 0.88); root.add(glow);
  root.add((() => { const m = contactShadow(5.9, 4.9, 0.5); m.position.x = 0.5; return m; })());
  // 电源线；留声机靠发条，没有。信号线跟着功放走，在 hifi.ts
  const cables = new THREE.Group(); cables.name = 'cables'; root.add(cables);
  if (B !== 'horn' && B !== 'case') cables.add(mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([[1.27, 0.43, -1.8], [1.28, 0.36, -2.05], [1.5, 0.05, -2.3], [2.7, 0.03, -2.5], [4.6, 0.03, -2.75], [5.6, 0.03, -3.15], [5.9, -0.02, -3.36]].map(v => new THREE.Vector3(...(v as [number, number, number])))), 90, 0.03, 10), std('#1a1a1a', 0, 0.6)));

  const mats = surface(looks(spec)), glowing: Record<string, THREE.MeshPhysicalMaterial[]> = {}, live = /^(start|rpm\d+|cue|vol|arm|yoke)$/;
  const ready = model(`tt-${spec.id}`).then(({ scene, ao }) => {
    for (const o of [...scene.children]) {
      const name = o.name.replace('~', ''), to = parts[name]; if (!to) continue; const id = name === 'yoke' ? 'arm' : name; o.userData.name = name;
      // 模型按唱机整体的坐标做；自己会转的部件，原点在转轴上
      if (to === cue) o.position.sub(CUE); if (to === crank || to === tower || to === dial) o.position.sub(to.position); to.add(o);
      const own = live.test(name) ? id : ''; const got = mats.dress(o, own, ao); if (own) (glowing[own] ??= []).push(...got);
    }
  });
  void ready.then(() => { rev++; }, () => {});
  const pressed: Record<string, number> = {}; let rev = 0, held = '', turn = 0, wind = 0, was = false;
  return {
    root, ready, get parts() { return (rev + cue.rotation.x + start.position.y * 8 + tower.rotation.y + crank.rotation.x) || 0; }, platter, stylus, hits, controls, armPlaneY: armTop,
    light(id, k) { for (const m of glowing[id] ?? []) if (!/^lamp/.test(m.name)) { m.emissive.set('#ffffff'); m.emissiveIntensity = k; } },
    press(id) { pressed[id] = 1; }, hold(id) { if (held) pressed[held] = 1; held = id; },
    radiusFromPoint(p) { const a = Math.atan2(p.z - PIVOT.z, p.x - PIVOT.x); let t = BASE - a; if (t < -Math.PI) t += Math.PI * 2; const th = Math.min(armAngle(2.04), Math.max(armAngle(0.52), t)); return Math.sqrt(2.15 ** 2 + ARM_LEN ** 2 - 2 * 2.15 * ARM_LEN * Math.cos(th)); },
    update(d, power, ad, ride = 0, dt = 0, volume = 0.5) {
      dial.rotation.y = TURN / 2 - volume * TURN;
      platter.rotation.y = -d.angle; swing.rotation.y = -(BASE - armAngle(d.armR)); arm.rotation.z = d.lift * 0.042 + ride / ARM_LEN;
      if (blur && still && stillMat) { const k = Math.min(1, Math.max(0, (d.rpm - 6) / 16)), a = strobeAngle(d.angle, d.rpm, d.time, d.speed); blur.opacity = k; stillMat.opacity = power ? k * 0.95 : 0; still.offset.x = (((LAMP - SPAN / 2 + a) / Math.PI / 2) % 1 + 1) % 1; }
      // 键按下去马上到底，松开弹回来；选中的转速键停在低一点的位置
      const dip = (id: string) => { const v = held === id ? 1 : pressed[id] ?? 0; if (v > 0) pressed[id] = Math.max(0, v - dt * 5); const t = Math.min(1, v * 1.6); return t * t * (3 - 2 * t); };
      start.position.y = -0.02 * dip('start') - (d.motor ? 0.006 : 0); for (const r of spec.speeds) parts[`rpm${r}`].position.y = -0.012 * dip(`rpm${r}`) - (d.speed === r ? 0.009 : 0);
      cue.rotation.x += ((d.cueUp ? -0.35 : 0.12) - cue.rotation.x) * (dt ? 1 - Math.exp(-dt * 16) : 1); adaptor.visible = ad;
      turn += ((power ? 0 : 0.7) - turn) * (dt ? 1 - Math.exp(-dt * 14) : 1); tower.rotation.y = turn;
      // 留声机：开的时候摇柄转两圈上弦
      if (d.motor && !was) wind = Math.PI * 4; was = d.motor; if (wind > 0) { const q = Math.min(wind, dt * 9); wind -= q; crank.rotation.x -= q; }
      for (const r of [33, 45, 78] as const) mats.lamp(`lamp${r}`, power && d.speed === r ? 3 : 0); mats.lamp('lampP', power ? 3 : 0); glow.intensity = power && B === 'dj' ? 0.55 : 0;
    },
  };
}

function looks(spec: TurntableSpec): Record<string, Look> {
  const B = spec.body, wire = (c: string): Look => ({ color: c, roughness: 0.5 }), lamp = (c: string, on: string): Look => ({ color: c, emissive: on, emissiveIntensity: 0, roughness: 0.3 });
  return {
    body: B === 'slab' ? { color: '#f1f0ec', roughness: 0.22, clearcoat: 0.9, clearcoatRoughness: 0.06 } : { color: '#b9bcbc', metalness: 0.92, roughness: 0.42 }, body2: { color: '#c3c5c3', metalness: 1, roughness: 0.4, brush: true },
    alu: { color: '#cdd0d0', metalness: 1, roughness: 0.27, brush: true }, satin: { color: '#c6c9c9', metalness: 1, roughness: 0.31, brush: true }, steel: { color: '#e4e6e6', metalness: 1, roughness: 0.1 }, brass: { color: B === 'horn' ? '#cfa352' : '#c9a052', metalness: 1, roughness: B === 'horn' ? 0.2 : 0.24 }, gold: { color: '#dcb866', metalness: 1, roughness: 0.22 },
    black: { color: '#17181a', metalness: 0.35, roughness: 0.36 }, dark: { color: '#1c1d1f', roughness: 0.5 }, rubber: { color: '#161616', roughness: 0.88 }, wood: { map: tile('walnut'), color: B === 'horn' ? '#e0a488' : B === 'auto' ? '#f0cda6' : '#ffffff', roughness: 0.45, clearcoat: 0.3, clearcoatRoughness: 0.28 },
    felt: { color: B === 'slab' ? '#e6e5e0' : B === 'horn' ? '#33503c' : B === 'case' ? '#b9ad94' : '#3b3734', roughness: 1, map: B === 'slab' ? null : tile(B === 'case' ? 'cloth' : 'wool') }, glass: { color: '#d6ebe4', roughness: 0.06, transparent: true, opacity: 0.42, clearcoat: 1, clearcoatRoughness: 0.03 }, leather: { color: spec.color, roughness: 0.62, bumpMap: tile('wool', false), bumpScale: 0.35 }, cream: { color: '#ece5d2', roughness: 0.42 },
    white: { color: '#efefeb', roughness: 0.3, clearcoat: 0.5, clearcoatRoughness: 0.15 }, red: { color: '#b5322a', roughness: 0.4 }, accent: { color: spec.accent, roughness: 0.3, clearcoat: 0.6 }, ink: { color: B === 'case' || B === 'slab' ? '#3a3a38' : '#17181a', roughness: 0.6 }, inkl: { color: '#e4ded0', roughness: 0.6 },
    lamp33: lamp('#3a1410', B === 'dj' ? '#ff4326' : '#ffb24a'), lamp45: lamp('#3a1410', B === 'dj' ? '#ff4326' : '#ffb24a'), lamp78: lamp('#3a1410', B === 'dj' ? '#ff4326' : '#ffb24a'), lampP: lamp('#4a1510', '#ff4a26'), w1: wire('#d23b2f'), w2: wire('#f1f1ee'), w3: wire('#2f8f4e'), w4: wire('#3a68b8'),
  };
}
