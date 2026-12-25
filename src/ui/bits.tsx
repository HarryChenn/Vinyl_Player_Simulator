import type React from 'react';
import { useEffect, useRef, useState } from 'react';
import type { Album, Pressing } from '../catalog/types';
import { drawCover, drawDiscIcon, loadArtFont } from '../scene/art';

export function Cover({ a, size = 480, url }: { a: Album; size?: number; url?: string }) {
  const ref = useRef<HTMLCanvasElement>(null), src = url ?? a.coverUrl, [bad, setBad] = useState(false);
  useEffect(() => { const c = ref.current; if (!c) return; const go = () => { c.width = c.height = size; drawCover(c.getContext('2d')!, size, a); }; go(); void loadArtFont(a.title + a.artist).then(go); }, [a, size, bad, src]);
  return src && !bad ? <img className="cover" src={src} alt={`${a.title} 封面`} loading="lazy" onError={() => setBad(true)} /> : <canvas ref={ref} className="cover" role="img" aria-label={`${a.title} 封面`} />;
}
export function DiscIcon({ p, a, size = 56 }: { p: Pressing; a: Album; size?: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => { const c = ref.current!, s = size * 2; c.width = c.height = s; c.getContext('2d')!.drawImage(drawDiscIcon(s, p, a), 0, 0); }, [p, a, size]);
  const k = p.size === 12 ? 1 : p.size === 10 ? 0.86 : 0.64; return <span className="disc-icon" style={{ width: size, height: size }}><canvas ref={ref} style={{ width: size * k, height: size * k }} /></span>;
}
export const STYLE_NAME = { black: '黑胶', solid: '纯色', translucent: '半透明', clear: '透明', marble: '大理石纹', splatter: '泼溅', swirl: '漩涡', half: '双拼', tri: '三色', colorInColor: '套色', smoke: '烟雾', picture: '画胶', glow: '夜光', galaxy: '星云' } as const;
export const PACK_NAME = { single: '单封套', gatefold: '折门封套', paper: '开窗纸套' } as const;
export const rpmText = (r: number) => r === 33 ? '33⅓' : String(r);
export function errText(e: unknown) { const m = e instanceof Error ? e.message : ''; return m === 'HTTP 401' ? 'Discogs 没有接受这个 token，请检查后重新填写。' : m === 'HTTP 503' || m === 'HTTP 429' ? '数据库那边请求太多，等几秒再试。' : m.startsWith('HTTP') ? `数据库返回了错误（${m}），稍后再试。` : m === 'Failed to fetch' ? '连不上数据库。检查网络，或先用示例目录。' : m || '出错了'; }

/** 封套里露出半张唱片；胶色跟着版本走 */
export function Sleeve({ a, p, out = 0, size = 480 }: { a: Album; p?: Pressing; out?: number; size?: number }) {
  return <div className="sleeve" style={{ '--out': out } as React.CSSProperties}>{p && <DiscIcon p={p} a={a} size={size / 2} />}<Cover a={a} size={size} url={p?.coverUrl} /></div>;
}
export function Nav({ on }: { on?: 'find' | 'shelf' }) {
  return <nav className="nav"><a className="mark" href="#/">黑胶</a><div><a href="#/" aria-current={on === 'find' ? 'page' : undefined}>找唱片</a><a href="#/shelf" aria-current={on === 'shelf' ? 'page' : undefined}>收藏</a></div></nav>;
}
