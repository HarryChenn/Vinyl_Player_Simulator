import * as THREE from 'three';

/** 卡纸和纸袋的形体：一张能鼓、能压折痕的圆角方纸。z(x, y) 是纸面此处的高度 */
export type Lift = (x: number, y: number) => number;
export interface Rim { x: number; y: number; nx: number; ny: number }
const RINGS = [0, 0.18, 0.36, 0.54, 0.7, 0.8, 0.87, 0.91, 0.935, 0.95, 0.958, 0.966, 0.974, 0.984, 1];

/** 圆角方形的一圈点，逆时针；四角半径依次是右下、右上、左上、左下 */
export function rimOf(w: number, r: [number, number, number, number], per = 27): Rim[] {
  const h = w / 2, out: Rim[] = [], c = [[1, -1, -Math.PI / 2], [1, 1, 0], [-1, 1, Math.PI / 2], [-1, -1, Math.PI]] as const;
  c.forEach(([sx, sy, a0], i) => {
    const q = r[i]; for (let k = 0; k <= 5; k++) { const a = a0 + k / 5 * Math.PI / 2, nx = Math.cos(a), ny = Math.sin(a); out.push({ x: sx * (h - q) + nx * q, y: sy * (h - q) + ny * q, nx, ny }); }
    // 到下一个角之间的直边，两头不重复
    const n = c[(i + 1) % 4], e = out[out.length - 1], q2 = r[(i + 1) % 4], bx = n[0] * (h - q2) + Math.cos(n[2]) * q2, by = n[1] * (h - q2) + Math.sin(n[2]) * q2; for (let k = 1; k < per; k++) out.push({ x: e.x + (bx - e.x) * k / per, y: e.y + (by - e.y) * k / per, nx: e.nx, ny: e.ny });
  });
  return out;
}
const build = (pos: number[], nor: number[], uv: number[], idx: number[]) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); return g; };

/** 一面纸，朝 +z；back 是同一张纸的背面，往里收 inset。hole 是中间的圆孔 */
export function panel(rim: Rim[], w: number, z: Lift, o: { hole?: number; back?: boolean; inset?: number } = {}): THREE.BufferGeometry {
  const pos: number[] = [], nor: number[] = [], uv: number[] = [], idx: number[] = [], n = rim.length, s = o.back ? -1 : 1, d = 0.004;
  // 靠边几圈顺着外形走，往里慢慢变成均匀的圆，四角才不会拉出细长的三角
  const a0 = Math.atan2(rim[0].y, rim[0].x), K = 0.935, M = w * 0.34;
  const at = RINGS.map((k, r) => ({ k, step: o.hole ? 1 : [n, 8, 4, 2, 2][r] ?? 1, base: 0 }));
  for (const g of at) {
    g.base = pos.length / 3; const { k } = g;
    for (let i = 0; i < n; i += g.step) {
      const p = rim[i], t = Math.min(1, k / K), a = a0 + i / n * Math.PI * 2, c = k < K ? (1 - t) ** 2 * (o.hole ?? 0) + 2 * t * (1 - t) * M : 0, q = k < K ? t * t * K : k, x = Math.cos(a) * c + p.x * q, y = Math.sin(a) * c + p.y * q, dx = (z(x + d, y) - z(x - d, y)) / d / 2, dy = (z(x, y + d) - z(x, y - d)) / d / 2, m = Math.hypot(dx, dy, 1);
      pos.push(x, y, z(x, y) - (o.inset ?? 0)); nor.push(-dx / m * s, -dy / m * s, s / m); uv.push(x / w * s + 0.5, y / w + 0.5);
    }
  }
  const tri = (a: number, b: number, c: number) => { if (o.back) idx.push(a, c, b); else idx.push(a, b, c); };
  // 越往中心点越少，每圈减半，相邻两圈的顶点对得上，没有缝
  for (let r = 1; r < at.length; r++) {
    const a = at[r - 1], b = at[r], A = (i: number) => a.base + (i % n) / a.step, B = (i: number) => b.base + (i % n) / b.step;
    for (let i = 0; i < n; i += b.step) if (a.step === n) tri(a.base, B(i), B(i + b.step)); else if (a.step === b.step) { tri(A(i), B(i), A(i + a.step)); tri(A(i + a.step), B(i), B(i + b.step)); } else if (i % a.step === 0) { const j = i + b.step, e = i + a.step; tri(A(i), B(i), B(j)); tri(A(i), B(j), A(e)); tri(A(e), B(j), B(e)); }
  }
  return build(pos, nor, uv, idx);
}
/** 纸板的断面：从正面绕到背面的半圆边。印刷纸是包过来的，所以颜色取画面最边上那一圈 */
export function lip(rim: Rim[], w: number, z: Lift, t: number): THREE.BufferGeometry {
  const pos: number[] = [], nor: number[] = [], uv: number[] = [], idx: number[] = [], n = rim.length, A = 5;
  for (let j = 0; j <= A; j++) { const a = j / A * Math.PI, c = Math.cos(a), s = Math.sin(a); for (const p of rim) { pos.push(p.x + p.nx * t / 2 * s, p.y + p.ny * t / 2 * s, z(p.x, p.y) - t / 2 + c * t / 2); nor.push(p.nx * s, p.ny * s, c); uv.push(p.x / w * 0.996 + 0.5, p.y / w * 0.996 + 0.5); } }
  for (let j = 0; j < A; j++) for (let i = 0; i < n; i++) { const a = j * n + i, b = j * n + (i + 1) % n; idx.push(a, a + n, b, b, a + n, b + n); }
  return build(pos, nor, uv, idx);
}
/** 折边：从后片绕到前片的圆弧，out 是往外鼓多少。side 是哪条边；uv 的 u 顺着边走 */
export function fold(w: number, side: 'left' | 'top' | 'bottom', z0: Lift, z1: Lift, out: number, trim = 0): THREE.BufferGeometry {
  const pos: number[] = [], nor: number[] = [], uv: number[] = [], idx: number[] = [], N = 32, A = 8, h = w / 2, L = h - trim;
  for (let i = 0; i <= N; i++) for (let j = 0; j <= A; j++) {
    const q = -L + i / N * L * 2, x = side === 'left' ? -h : q, y = side === 'left' ? q : side === 'top' ? h : -h, a = j / A * Math.PI, lo = z0(x, y), hi = z1(x, y), m = (lo + hi) / 2, r = (hi - lo) / 2 + 0.0007, k = Math.sin(a) ** 0.6 * (out + 0.002) - 0.002, nz = -Math.cos(a), no = Math.sin(a), nl = Math.hypot(nz * out, no * r) || 1;
    const ox = side === 'left' ? -1 : 0, oy = side === 'top' ? 1 : side === 'bottom' ? -1 : 0; pos.push(x + ox * k, y + oy * k, m - Math.cos(a) * r); nor.push(ox * no * r / nl, oy * no * r / nl, nz * out / nl); uv.push(i / N, j / A);
  }
  // 三条边的走向不同，面要朝外
  for (let i = 0; i < N; i++) for (let j = 0; j < A; j++) { const a = i * (A + 1) + j, b = a + 1, c = a + A + 1, d = c + 1; if (side !== 'bottom') idx.push(a, b, c, c, b, d); else idx.push(a, c, b, b, c, d); }
  return build(pos, nor, uv, idx);
}
/** 贴在纸面上的东西（贴纸、侧标）：顺着纸面的起伏 */
export function lay(g: THREE.BufferGeometry, z: Lift, x: number, y: number, up: number) { const p = g.attributes.position; for (let i = 0; i < p.count; i++) p.setXYZ(i, p.getX(i) + x, p.getY(i) + y, z(p.getX(i) + x, p.getY(i) + y) + up); g.computeVertexNormals(); return g; }
