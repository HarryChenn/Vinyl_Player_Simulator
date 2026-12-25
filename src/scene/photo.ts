/** 标芯照片：在照片里找出标芯那个圆，裁下来贴到唱片上。照片以中心轴为中心，标芯半径占半张图的六成到九成 */
export interface Circle { x: number; y: number; r: number }
/** d 是 n×n 的 RGBA。拿一圈内外两侧的平均色比，差得最多、又最靠外的那圈就是纸边 */
export function findLabel(d: Uint8ClampedArray, n: number): Circle {
  const A = 72, cs = Array.from({ length: A }, (_, i) => [Math.cos(i / A * 2 * Math.PI), Math.sin(i / A * 2 * Math.PI)]);
  const ring = (cx: number, cy: number, r: number) => { const s = [0, 0, 0]; let k = 0; for (const [c, v] of cs) { const x = Math.round(cx + c * r), y = Math.round(cy + v * r); if (x < 0 || y < 0 || x >= n || y >= n) continue; const q = (y * n + x) * 4; s[0] += d[q]; s[1] += d[q + 1]; s[2] += d[q + 2]; k++; } return s.map(v => v / Math.max(1, k)); };
  const step = n / 64, lo = n * 0.27 - step * 3, w = Math.round(step * 2), from = Math.ceil(step * 3), diff = (a: number[], b: number[]) => a.reduce((t, v, c) => t + Math.abs(v - b[c]), 0); let best: Circle = { x: n / 2, y: n / 2, r: n * 0.38 }, top = 0;
  for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) {
    const cx = n / 2 + dx * step * 0.8, cy = n / 2 + dy * step * 0.8, l: number[][] = []; for (let r = lo; r <= n * 0.47 + step * 3; r++) l.push(ring(cx, cy, r));
    const mean = (i: number, j: number) => { const m = l.slice(Math.max(0, i), j), s = [0, 0, 0]; for (const v of m) for (let c = 0; c < 3; c++) s[c] += v[c]; return s.map(v => v / m.length); }, score = l.map((_, i) => i < from || i >= l.length - w ? 0 : (diff(mean(i - w, i), mean(i + 1, i + 1 + w)) + diff(l[i - 1], l[i + 1]) * 0.6) * (0.55 + 0.9 * i / l.length));
    let i = score.indexOf(Math.max(...score)), s = score[i]; if (s <= top) continue; top = s;
    // 最显眼的可能是标芯边上印的金圈，纸边还在它外面一点
    for (let q = i + 3; q < Math.min(l.length - w, i + (lo + i) * 0.16); q++) if (score[q] > s * 0.5 && score[q] > score[q - 1] && score[q] >= score[q + 1] && score[q] > score[q - 2] && score[q] >= (score[q + 2] ?? 0)) i = q;
    best = { x: cx, y: cy, r: lo + i };
  }
  return top > 18 ? best : { x: n / 2, y: n / 2, r: n * 0.38 };
}
/** 裁成正好铺满 size×size 的圆 */
export function cropLabel(photo: HTMLImageElement, size: number): HTMLCanvasElement | undefined {
  const c = document.createElement('canvas'), N = 192, m = Math.min(photo.naturalWidth, photo.naturalHeight), ox = (photo.naturalWidth - m) / 2, oy = (photo.naturalHeight - m) / 2; c.width = c.height = N; let g = c.getContext('2d', { willReadFrequently: true })!; g.drawImage(photo, ox, oy, m, m, 0, 0, N, N);
  let at: Circle; try { at = findLabel(g.getImageData(0, 0, N, N).data, N); } catch { return; }
  const o = document.createElement('canvas'), k = m / N, r = (at.r - 0.5) * k; o.width = o.height = size; g = o.getContext('2d')!; g.imageSmoothingQuality = 'high'; g.drawImage(photo, ox + at.x * k - r, oy + at.y * k - r, r * 2, r * 2, 0, 0, size, size); return o;
}
