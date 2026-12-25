import * as THREE from 'three';
import { contactShadow } from './extras';
import { model, surface } from './models';
import type { TurntableSpec } from './turntables';

export interface DeskClock { root: THREE.Group; ready: Promise<void>; place(spec: TurntableSpec): void; show(hour: number): void }
/** 桌上的小座钟，走的是本地时间。形体来自 `src/models/clock.glb`（`tools/models/hifi.py`） */
export function buildClock(): DeskClock {
  const root = new THREE.Group(), head = new THREE.Group(), hands = Object.fromEntries(['hour', 'minute', 'second'].map(n => { const g = new THREE.Group(); head.add(g); return [n, g]; })) as Record<string, THREE.Group>; head.position.y = 1.4; head.rotation.x = -0.16; root.add(head, contactShadow(1.3, 1.3, 0.5));
  const mats = surface({ rim: { color: '#d3d5d4', metalness: 1, roughness: 0.3, brush: true }, steel: { color: '#e4e6e6', metalness: 1, roughness: 0.12 }, rubber: { color: '#161616', roughness: 0.85 }, dial: { color: '#f4f3ee', roughness: 0.75 }, ink: { color: '#1b1c1e', roughness: 0.6 }, hand: { color: '#1b1c1e', roughness: 0.42 }, sweep: { color: '#7d8078', metalness: 0.6, roughness: 0.4 }, clear: { color: '#ffffff', transparent: true, opacity: 0.05, roughness: 0.02, clearcoat: 1, clearcoatRoughness: 0.02, depthWrite: false } });
  const ready = model('clock').then(({ scene, ao }) => { for (const o of [...scene.children]) { const n = o.name.replace('~', ''); mats.dress(o, '', ao); if (n === 'stand') root.add(o); else { o.position.y -= 1.4; (hands[n] ?? head).add(o); } } });
  return {
    root, ready,
    // 平时在唱机后面；手提箱的箱盖和留声机的喇叭会挡住，挪到左边
    place(spec) { if (spec.body === 'case') root.position.set(-2.95, 0, -1.5); else if (spec.body === 'horn') root.position.set(-2.8, 0, -1.6); else root.position.set(-0.2, 0, -2.72); root.rotation.y = spec.body === 'case' || spec.body === 'horn' ? 0.3 : 0; },
    show(hour) { const s = new Date().getSeconds(); hands.hour.rotation.z = -hour / 12 * Math.PI * 2; hands.minute.rotation.z = -(hour % 1) * Math.PI * 2; hands.second.rotation.z = -s / 60 * Math.PI * 2; },
  };
}
