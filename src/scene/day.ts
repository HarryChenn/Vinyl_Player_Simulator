import * as THREE from 'three';

/** 某一刻的光。太阳从左前方的窗照进来，天黑后换成右上方的暖光灯；两者交接时亮度都是 0，所以只要一盏投影灯 */
export interface Light {
  /** 0 白天走太阳，1 灯全亮 */ lamp: number; /** 主光朝向（指向光源）*/ dir: THREE.Vector3; key: THREE.Color; keyI: number; /** 窗影的浓度 */ pane: number; /** 窗影横移 */ drift: number;
  sky: THREE.Color; skyI: number; /** 天光：白天从镜头后面来，天色暗下来就只剩窗那边 */ fill: THREE.Color; fillI: number; fillAt: THREE.Vector3; spot: THREE.Color; spotI: number; /** 窗和天花板在反光里的样子 */ win: THREE.Color; winI: number; /** 总体亮度，1 是大白天 */ level: number; back: THREE.Color;
}
type Row = [hour: number, elev: number, az: number, sun: string, sunI: number, pane: number, sky: string, skyI: number, fill: number, spot: number, win: string, winI: number, lamp: number, level: number];
// 高度角、方位角（从正左往镜头这边量）。10:30 就是原来调好的白天
const DAY: Row[] = [
  [5.2, 14, 54, '#ffb27a', 0, 0.9, '#8fa4d8', 0.26, 0.4, 16, '#5a70a8', 1.6, 1, 0.4],
  [6.1, 14, 54, '#ffb27a', 0, 0.9, '#aebfe8', 0.55, 1.15, 5, '#a3b8e8', 5, 0, 0.55],
  [7, 19, 52, '#ffc48c', 3, 0.88, '#c6d4f0', 0.5, 0.6, 11, '#ffd9b0', 7.5, 0, 0.8],
  [8.6, 34, 47, '#ffe4c4', 2.7, 0.62, '#dbe5ea', 0.57, 0.85, 22, '#ffeeda', 8.5, 0, 0.95],
  [10.5, 47.4, 39.8, '#fff3e4', 2.3, 0.35, '#dfe9e4', 0.6, 0.95, 26, '#fff3e0', 9, 0, 1],
  [14, 48, 34, '#fff5e8', 2.35, 0.35, '#dfe9e4', 0.6, 0.95, 26, '#fff3e0', 9, 0, 1],
  [16.4, 32, 30, '#ffdcae', 3, 0.7, '#d6deea', 0.5, 0.72, 17, '#ffe6c4', 8.5, 0, 0.92],
  [17.8, 20, 27, '#ffa35c', 4.2, 0.92, '#aebbe4', 0.42, 0.4, 6, '#ffbd80', 9, 0, 0.72],
  [18.6, 14, 25, '#ff8c52', 0, 0.95, '#a4b0e4', 0.5, 1.2, 4, '#a9a6e0', 5, 0, 0.52],
  [19.6, 14, 25, '#ff8c52', 0, 0.95, '#8499da', 0.26, 0.5, 15, '#5f78bb', 2.2, 1, 0.42],
  [21.5, 14, 25, '#ff8c52', 0, 0.95, '#7d93d8', 0.2, 0.22, 16, '#3c4f80', 1.1, 1, 0.38],
];
const lerpHex = (a: string, b: string, k: number) => new THREE.Color(a).lerp(new THREE.Color(b), k), mix = THREE.MathUtils.lerp;
const LAMP = new THREE.Vector3(2.8, 9.4, 4.4).normalize();
export const wrapHour = (h: number) => ((h % 24) + 24) % 24;
export const hourNow = () => { const d = new Date(); return d.getHours() + d.getMinutes() / 60; };
export const clockText = (h: number) => { const m = Math.round(wrapHour(h) * 60) % 1440; return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`; };
/** 从 a 走到 b 的最短路，可以跨过零点 */
export const hourGap = (a: number, b: number) => wrapHour(b - a + 12) - 12;

/** 钟点的纯函数，拖到哪一刻都能直接算出来 */
export function daylight(hour: number): Light {
  const h = wrapHour(hour), n = DAY.length, i = DAY.filter(r => r[0] <= h).length - 1, A = DAY[(i + n) % n], B = DAY[(i + 1) % n], span = wrapHour(B[0] - A[0]), k = wrapHour(h - A[0]) / span, m = (c: number) => mix(A[c] as number, B[c] as number, k), hex = (c: number) => lerpHex(A[c] as string, B[c] as string, k);
  const lamp = m(12), day = lamp <= 0, e = THREE.MathUtils.degToRad(m(1)), z = THREE.MathUtils.degToRad(m(2)), level = m(13), side = THREE.MathUtils.smoothstep(1 - level, 0.1, 0.45);
  return {
    lamp, dir: day ? new THREE.Vector3(-Math.cos(e) * Math.cos(z), Math.sin(e), Math.cos(e) * Math.sin(z)) : LAMP.clone(), key: day ? hex(3) : new THREE.Color('#ffd3a4'), keyI: day ? m(4) : 3.1 * lamp, pane: day ? m(5) : 0, drift: (h - 12) * 0.45,
    sky: hex(6), skyI: m(7), fill: lerpHex('#eef3f0', '#' + hex(10).getHexString(), side), fillI: m(8), fillAt: new THREE.Vector3(1.5, 4, 10).lerp(new THREE.Vector3(-9, 5, 4.5), side), spot: lerpHex('#ffeedb', '#ffc48a', lamp), spotI: m(9), win: hex(10), winI: m(11), level, back: lerpHex('#17191f', '#dddbd5', Math.max(0, (level - 0.3) / 0.7)),
  };
}
