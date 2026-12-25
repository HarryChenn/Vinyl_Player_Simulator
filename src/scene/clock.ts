import * as THREE from 'three';
import { contactShadow } from './extras';
import { canvas } from './art';
import { canvasTex } from './record';
import { cyl, mesh, std } from './turntable';
import type { TurntableSpec } from './turntables';

export interface DeskClock { root: THREE.Group; face: THREE.Object3D; place(spec: TurntableSpec): void; light(k: number): void; show(hour: number): void }
/** 桌上的小座钟，拖指针换时间 */
export function buildClock(): DeskClock {
  const root = new THREE.Group(), R = 0.58, body = std('#d9d9d6', 0.6, 0.3), dark = std('#17181a', 0.1, 0.5), head = new THREE.Group(); head.position.y = 1.4; head.rotation.x = -0.16; root.add(head);
  const turn = <T extends THREE.Object3D>(o: T) => { o.rotation.x = Math.PI / 2; return o; };
  const [c, g] = canvas(512), X = 256; g.fillStyle = '#f6f5f1'; g.fillRect(0, 0, 512, 512); g.fillStyle = '#17181a'; g.translate(X, X);
  for (let i = 0; i < 60; i++) { g.save(); g.rotate(i / 60 * Math.PI * 2); const five = i % 5 === 0; g.fillRect(five ? -4 : -1.5, -236, five ? 8 : 3, five ? 34 : 12); g.restore(); }
  const dial = new THREE.Mesh(new THREE.CircleGeometry(R - 0.03, 72), new THREE.MeshPhysicalMaterial({ map: canvasTex(c), roughness: 0.55, clearcoat: 1, clearcoatRoughness: 0.03 })); dial.position.z = 0.115; dial.receiveShadow = true;
  const rim = mesh(new THREE.TorusGeometry(R - 0.012, 0.03, 14, 80), body, 0, 0, 0.12); head.add(turn(mesh(cyl(R, R, 0.22, 80), body)), rim, dial);
  const hand = (w: number, len: number, z: number) => { const p = new THREE.Group(), m = mesh(new THREE.BoxGeometry(w, len, 0.008), dark, 0, len / 2 - 0.06, 0); m.castShadow = false; p.position.z = z; p.add(m); head.add(p); return p; };
  const h = hand(0.042, 0.36, 0.126), m = hand(0.028, 0.5, 0.136); head.add(turn(mesh(cyl(0.035, 0.035, 0.03, 24), dark, 0, 0, 0.136)));
  root.add(mesh(cyl(0.05, 0.05, 0.86, 20), body, 0, 0.44, -0.03), mesh(cyl(0.34, 0.36, 0.06, 64), body, 0, 0.03, 0), contactShadow(1.3, 1.3, 0.5));
  const grab = turn(new THREE.Mesh(cyl(R + 0.1, R + 0.1, 0.3, 24), new THREE.MeshBasicMaterial({ visible: false }))); head.add(grab); root.traverse(o => { o.userData.hit = 'clock'; });
  return {
    root, face: head,
    // 平时在唱机后面；手提箱的箱盖和留声机的喇叭会挡住，挪到左边
    place(spec) { if (spec.body === 'case') root.position.set(-2.95, 0, -1.5); else if (spec.body === 'horn') root.position.set(-2.8, 0, -1.6); else root.position.set(-0.2, 0, -2.72); root.rotation.y = spec.body === 'case' || spec.body === 'horn' ? 0.3 : 0; },
    light(k) { body.emissive.set('#ffffff'); body.emissiveIntensity = k; },
    show(hour) { h.rotation.z = -hour / 12 * Math.PI * 2; m.rotation.z = -(hour % 1) * Math.PI * 2; },
  };
}
