import * as THREE from 'three';
import { Y0 } from './turntable';
import { HALF } from './record';

/**
 * 仪式时间轴 T ∈ [0,3]，所有位姿都是 T 的纯函数，所以可以任意拖拽、倒放（= 收回包装）。
 * 0 拿着封套 → 1 内袋拿在手里、封套靠墙 → 2 唱片拿在手里、内袋靠墙 → 3 唱片放上唱盘
 * 前两步一样：前 PULL 这一段是往右抽，跟着手走；剩下的一段自己走完，把空的那个放到墙边，手里的回到中间。
 */
export interface Pose { p: THREE.Vector3; q: THREE.Quaternion }
export interface RitualInput { T: number; flip: number; gate: number; yaw: number; pitch: number; platter: number; /** 主轴到唱片最远处的边 */ R: number; aspect: number; /** 手拿着唱片偏离原位多少（世界单位），越接近唱盘越不起作用 */ shift?: [number, number]; /** 套装里这张内袋在封套里的前后位置 */ slot?: number }
export interface RitualPose { sleeve: Pose; inner: Pose; disc: Pose; gate: number }

const X = new THREE.Vector3(1, 0, 0), Yv = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(0, 0, 1);
const clamp = (x: number) => Math.min(1, Math.max(0, x)), ease = (x: number) => { const t = clamp(x); return t * t * (3 - 2 * t); }, seg = (x: number, a: number, b: number) => ease((x - a) / (b - a));
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z), rot = (ax: THREE.Vector3, a: number) => new THREE.Quaternion().setFromAxisAngle(ax, a);
const blend = (a: Pose, b: Pose, k: number): Pose => ({ p: a.p.clone().lerp(b.p, k), q: a.q.clone().slerp(b.q, k) });

/** 一步里“抽”占的比例，和抽出的距离 */
export const PULL = 0.55, reach = (R: number) => R * 1.12;
/** ease 的反函数：想抽到几成，时间轴该在哪 */
export const unease = (y: number) => 0.5 - Math.sin(Math.asin(1 - 2 * clamp(y)) / 3);
export const HELD = V(0, 2.55, 2.6);
const TILT = -0.12;
export const WALL_Z = -3.4;

export function ritualPose(i: RitualInput): RitualPose {
  const { T, R } = i, near = (1.508 - R) * 2.6, C = HELD.clone().add(V(0, 0, near)), off = reach(R);
  const a = seg(T, 0, PULL), b = seg(T, 1, 1 + PULL), c = seg(T, 1 + PULL, 2), away = seg(T, PULL, 1), d = clamp(T - 2);
  const face = rot(X, TILT), look = rot(Yv, i.yaw).multiply(rot(X, i.pitch));
  const stand = (x: number, z: number): Pose => ({ p: V(x, R * 0.99 + 0.02, WALL_Z + 0.42 + z), q: rot(X, -0.17) });

  const sHeld: Pose = { p: C.clone().add(V(-off * a + R * 0.98 * i.gate * (1 - a), 0, 0)), q: face.clone().multiply(look) };
  const sleeve = blend(sHeld, stand(4.35, 0.12), away); sleeve.p.y += Math.sin(away * Math.PI) * 0.9;

  // 内袋随封套一起转动，抽出后才独立
  const slide = V(2 * off * a, 0, i.slot ?? 0).applyQuaternion(sHeld.q), iHeld: Pose = { p: sHeld.p.clone().add(slide), q: sHeld.q.clone() };
  const iMid: Pose = { p: C.clone().add(V(-off * b, 0, 0)), q: face.clone() };
  const inHand = T <= PULL ? iHeld : blend(iHeld, iMid, away);
  const inner = blend(inHand, stand(5.05, -0.02), c); inner.p.y += Math.sin(c * Math.PI) * 0.4;

  // 唱片
  const spin = Math.atan2(Math.sin(i.platter), Math.cos(i.platter));
  const down = ease(d), dq = rot(X, (Math.PI / 2 + TILT) * (1 - seg(d, 0.05, 0.72))).multiply(rot(Z, i.flip)).multiply(rot(Yv, -(Math.cos(i.flip) >= 0 ? 1 : -1) * spin * seg(d, 0.72, 1)));
  const inBag: Pose = { p: inHand.p.clone(), q: inHand.q.clone().multiply(rot(X, Math.PI / 2)).multiply(rot(Z, i.flip)) };
  const [sx, sy] = i.shift ?? [0, 0]; let disc: Pose;
  if (T <= 1) disc = inBag;
  else if (T < 2) disc = { p: C.clone().add(V(off * b * (1 - c) + sx * c, sy * c, 0)), q: rot(X, Math.PI / 2 + TILT).multiply(rot(Z, i.flip)) };
  else {
    const travel = seg(d, 0, 0.74), drop = seg(d, 0.7, 1), top = Y0 + 0.62;
    disc = { p: V(C.x * (1 - travel), C.y + (top - C.y) * travel + Math.sin(travel * Math.PI) * 0.35 - drop * (0.62 - HALF), C.z * (1 - travel)), q: dq };
    const free = (1 - travel) ** 1.5; disc.p.x += sx * free; disc.p.y += sy * free;
    // 翻面时抬高，边缘才不会碰到唱盘
    disc.p.y += Math.abs(Math.sin(i.flip)) * R * 1.02 * down;
  }
  return { sleeve, inner, disc, gate: i.gate };
}

/** 套装里一张碟占多厚；封套里最多画四张内袋 */
export const LEAF = 0.038, MAX_BAGS = 4;
export const bagsOf = (sides: number) => Math.min(MAX_BAGS, Math.max(1, Math.ceil(sides / 2)));
/** 第 i 张内袋在封套里的前后位置，第一张在最前面 */
export const slotZ = (i: number, n: number) => ((n - 1) / 2 - i) * LEAF;
/** 没拿出来的内袋：跟着封套走。拿在手里时只露一点边，越靠后露得越多，才看得见；封套靠墙以后多滑出来一些，好点 */
export function matePeek(i: number, now: number, T: number, tuck: number) {
  const held = Math.max(0.05, 0.18 + 0.05 * (i - now)) * tuck, wall = 0.24 + 0.17 * (i < now ? i : i - 1); return held + (wall - held) * seg(T, 0.35, 1);
}
export const matePose = (sleeve: Pose, x: number, z: number): Pose => ({ p: V(x, 0, z).applyQuaternion(sleeve.q).add(sleeve.p), q: sleeve.q });
