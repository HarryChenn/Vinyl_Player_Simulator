import type React from 'react';
import { Heart, Search } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { Album, Packaging, Pressing, VinylStyle } from '../catalog/types';
import { DIMS, dimsOf } from '../audio/groove';
import { drawCover, drawDiscIcon, loadArtFont } from '../scene/art';
import { getLang, L, setLang, tr } from '../i18n';

export function Cover({ a, size = 480, url }: { a: Album; size?: number; url?: string }) {
  const ref = useRef<HTMLCanvasElement>(null), src = url ?? a.coverUrl, [bad, setBad] = useState(false), alt = L(`${a.title} 封面`, `${a.title} cover`);
  useEffect(() => { const c = ref.current; if (!c) return; const go = () => { c.width = c.height = size; drawCover(c.getContext('2d')!, size, a); }; go(); void loadArtFont(a.title + a.artist).then(go); }, [a, size, bad, src]);
  return src && !bad ? <img className="cover" src={src} alt={alt} loading="lazy" onError={() => setBad(true)} /> : <canvas ref={ref} className="cover" role="img" aria-label={alt} />;
}
export function DiscIcon({ p, a, size = 56 }: { p: Pressing; a: Album; size?: number }) {
  const ref = useRef<HTMLCanvasElement>(null), look = p.look;
  useEffect(() => { const c = ref.current!, s = size * 2; c.width = c.height = s; c.getContext('2d')!.drawImage(drawDiscIcon(s, p, a), 0, 0); }, [p, look, a, size]);
  const k = Math.max(0.64, dimsOf(p).far / DIMS[12].radius); return <span className={p.shape ? 'disc-icon cut' : 'disc-icon'} style={{ width: size, height: size }}><canvas ref={ref} style={{ width: size * k, height: size * k }} /></span>;
}
const STYLE: Record<VinylStyle, [string, string]> = { black: ['黑胶', 'Black'], solid: ['纯色', 'Solid'], translucent: ['半透明', 'Translucent'], clear: ['透明', 'Clear'], marble: ['大理石纹', 'Marble'], splatter: ['泼溅', 'Splatter'], swirl: ['漩涡', 'Swirl'], half: ['双拼', 'Split'], tri: ['三色', 'Tri-color'], colorInColor: ['套色', 'Color in color'], smoke: ['烟雾', 'Smoke'], picture: ['画胶', 'Picture disc'], glow: ['夜光', 'Glow'], galaxy: ['星云', 'Galaxy'] };
const PACK: Record<Packaging, [string, string]> = { single: ['单封套', 'Single sleeve'], gatefold: ['折门封套', 'Gatefold'], paper: ['开窗纸套', 'Paper sleeve'] };
export const styleName = (s: VinylStyle) => L(...STYLE[s]), packName = (s: Packaging) => L(...PACK[s]);
export const rpmText = (r: number) => r === 33 ? '33⅓' : String(r);
export function errText(e: unknown) {
  const m = e instanceof Error ? e.message : '';
  return m === 'HTTP 401' ? L('Discogs 没有接受这个 token，请检查后重新填写。', 'Discogs did not accept this token. Check it and try again.') : m === 'HTTP 503' || m === 'HTTP 429' ? L('数据库那边请求太多，等几秒再试。', 'The database is busy. Wait a few seconds and try again.') : m.startsWith('HTTP') ? L(`数据库返回了错误（${m}），稍后再试。`, `The database returned an error (${m}). Try again later.`) : m === 'Failed to fetch' ? L('连不上数据库。检查网络，或先看“精选”里的唱片。', 'Could not reach the database. Check your connection, or stay with Picks for now.') : tr(m) || L('出错了', 'Something went wrong');
}
export function IconBtn({ label, on, children, ...x }: { label: string; on?: boolean } & React.ButtonHTMLAttributes<HTMLButtonElement>) { return <button className="ic" aria-label={label} title={label} aria-pressed={on} {...x}>{children}</button>; }

/** 封套里露出半张唱片；胶色跟着版本走 */
export function Sleeve({ a, p, out = 0, size = 480 }: { a: Album; p?: Pressing; out?: number; size?: number }) {
  return <div className="sleeve" style={{ '--out': out } as React.CSSProperties}>{p && <DiscIcon p={p} a={a} size={size / 2} />}<Cover a={a} size={size} url={p?.coverUrl} /></div>;
}
export function Nav({ on }: { on?: 'find' | 'shelf' }) {
  const zh = getLang() === 'zh', find = L('找唱片', 'Find records'), shelf = L('收藏', 'Collection');
  return <nav className="nav"><a className="mark" href="#/" aria-label={L('黑胶模拟器', 'Vinyl Simulator')}><svg viewBox="0 0 32 32" aria-hidden="true"><circle cx="16" cy="16" r="15" fill="#111" /><circle cx="16" cy="16" r="11.5" fill="none" stroke="#fff" strokeOpacity=".22" /><circle cx="16" cy="16" r="8.5" fill="none" stroke="#fff" strokeOpacity=".22" /><circle cx="16" cy="16" r="5" fill="#fff" /><circle cx="16" cy="16" r="1.2" fill="#111" /></svg></a>
    <div><a className="ic" href="#/" aria-label={find} title={find} aria-current={on === 'find' ? 'page' : undefined}><Search /></a><a className="ic" href="#/shelf" aria-label={shelf} title={shelf} aria-current={on === 'shelf' ? 'page' : undefined}><Heart /></a><button className="ic lang" lang={zh ? 'en' : 'zh-CN'} aria-label={zh ? 'Switch to English' : '切换到中文'} onClick={() => setLang(zh ? 'en' : 'zh')}>{zh ? 'EN' : '中'}</button></div></nav>;
}
