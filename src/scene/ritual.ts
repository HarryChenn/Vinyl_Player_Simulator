import * as THREE from 'three';
import { DIMS } from '../audio/groove';
import type { DiscSize } from '../catalog/types';
import { Y0 } from './turntable';
import { HALF } from './record';

/**
 * 仪式时间轴 T ∈ [0,3]，所有位姿都是 T 的纯函数，所以可以任意拖拽、倒放（= 收回包装）。
 * 0 拿着封套 → 1 内袋抽出 → 2 唱片取出、包装靠墙 → 3 唱片放上唱盘
 */
export interface Pose { p: THREE.Vector3; q: THREE.Quaternion }
export interface RitualInput { T: number; flip: number; gate: number; yaw: number; pitch: number; platter: number; size: DiscSize; aspect: number }
export interface RitualPose { sleeve: Pose; inner: Pose; disc: Pose; gate: number }

const X = new THREE.Vector3(1, 0, 0), Yv = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(0, 0, 1);
const clamp = (x: number) => Math.min(1, Math.max(0, x)), ease = (x: number) => { const t = clamp(x); return t * t * (3 - 2 * t); }, seg = (x: number, a: number, b: number) => ease((x - a) / (b - a));
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z), rot = (ax: THREE.Vector3, a: number) => new THREE.Quaternion().setFromAxisAngle(ax, a);
const blend = (a: Pose, b: Pose, k: number): Pose => ({ p: a.p.clone().lerp(b.p, k), q: a.q.clone().slerp(b.q, k) });

export const HELD = V(0, 2.55, 2.6);
const TILT = -0.12;
export const WALL_Z = -3.4;

export function ritualPose(i: RitualInput): RitualPose {
  const { T, size } = i, R = DIMS[size].radius, near = (1.508 - R) * 2.6, C = HELD.clone().add(V(0, 0, near)), off = R * 1.12;
  const a = seg(T, 0, 1), b = seg(T, 1, 1.62), c = seg(T, 1.44, 2), away = seg(T, 0.98, 1.55), d = clamp(T - 2);
  const face = rot(X, TILT), look = rot(Yv, i.yaw).multiply(rot(X, i.pitch));
  const stand = (x: number, z: number): Pose => ({ p: V(x, R * 0.99 + 0.02, WALL_Z + 0.42 + z), q: rot(X, -0.17) });

  const sHeld: Pose = { p: C.clone().add(V(-off * a + R * 0.98 * i.gate * (1 - a), 0, 0)), q: face.clone().multiply(look) };
  const sleeve = blend(sHeld, stand(4.35, 0.12), away); sleeve.p.y += Math.sin(away * Math.PI) * 0.5;

  // 内袋随封套一起转动，抽出后才独立
  const slide = V(2 * off * a, 0, 0).applyQuaternion(sHeld.q), iHeld: Pose = { p: sHeld.p.clone().add(slide), q: sHeld.q.clone() };
  const iMid: Pose = { p: C.clone().add(V(-off * b + off * (1 - b), 0, 0)), q: face.clone() };
  const inHand = T <= 1 ? iHeld : blend(iHeld, iMid, seg(T, 1, 1.15));
  const inner = blend(inHand, stand(5.05, -0.02), c); inner.p.y += Math.sin(c * Math.PI) * 0.4;

  // 唱片
  const free = seg(T, 1, 1.62), dHeldP = C.clone().add(V(off * (1 - free) + off * free * (1 - c), 0, 0));
  const spin = Math.atan2(Math.sin(i.platter), Math.cos(i.platter));
  const down = ease(d), dq = rot(X, (Math.PI / 2 + TILT) * (1 - seg(d, 0.05, 0.72))).multiply(rot(Z, i.flip)).multiply(rot(Yv, -(Math.cos(i.flip) >= 0 ? 1 : -1) * spin * seg(d, 0.72, 1)));
  const inBag: Pose = { p: iHeld.p.clone(), q: iHeld.q.clone().multiply(rot(X, Math.PI / 2)).multiply(rot(Z, i.flip)) };
  let disc: Pose;
  if (T <= 1) disc = inBag;
  else if (T <= 2) disc = blend(inBag, { p: dHeldP, q: rot(X, Math.PI / 2 + TILT).multiply(rot(Z, i.flip)) }, seg(T, 1, 1.12));
  else {
    const travel = seg(d, 0, 0.74), drop = seg(d, 0.7, 1), top = Y0 + 0.62;
    disc = { p: V(C.x * (1 - travel), C.y + (top - C.y) * travel + Math.sin(travel * Math.PI) * 0.35 - drop * (0.62 - HALF), C.z * (1 - travel)), q: dq };
    // 翻面时抬高，边缘才不会碰到唱盘
    disc.p.y += Math.abs(Math.sin(i.flip)) * R * 1.02 * down;
  }
  return { sleeve, inner, disc, gate: i.gate };
}
