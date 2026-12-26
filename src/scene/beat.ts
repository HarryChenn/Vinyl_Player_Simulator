/** 后台标签页里的定时器会被浏览器拖慢，放进 Worker 里才准；开不了 Worker 就用普通的。返回停下的办法 */
export function beat(ms: number, f: () => void): () => void {
  let slow = 0, w: Worker | undefined, url = ''; const plain = () => { slow ||= window.setInterval(f, ms); };
  try { url = URL.createObjectURL(new Blob([`setInterval(() => postMessage(0), ${ms})`], { type: 'text/javascript' })); w = new Worker(url); w.onmessage = f; w.onerror = plain; } catch { plain(); }
  return () => { w?.terminate(); clearInterval(slow); if (url) URL.revokeObjectURL(url); };
}
