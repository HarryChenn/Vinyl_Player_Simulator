import type React from 'react';
import { Heart, Search } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { Album, Packaging, Pressing, VinylStyle } from '../catalog/types';
import { DIMS, dimsOf } from '../audio/groove';
import { drawCover, drawDiscIcon, drawDiscPair, kraftSheet, loadArtFont } from '../scene/art';
import { getLang, L, setLang, tr } from '../i18n';
import { queueCover, spareCovers } from '../catalog';
import { discogsToken } from '../catalog/discogs';

/** 首页滚到了哪里：从专辑页退回来还在原处，点左上角的标志才回到顶上 */
export const place = { y: 0, /** 从歌曲点进专辑页的：是哪首 */ song: '', /** 在专辑页点了哪首：进唱机页后就放它 */ cue: undefined as { pid: string; side: number; track: number } | undefined };
/** 已经显示出来的封面：画胶的盘面就是这张图 */
const faces = new WeakMap<Album, HTMLImageElement>(), waiting = new Set<(a: Album) => void>();
/** seek：封面库里没有图时去 Apple 找一张；slow 用在长列表里，看得见的才排队慢慢问 */
type CoverProps = { a: Album; size?: number; url?: string; seek?: boolean | 'slow' };
export const Cover = (x: CoverProps) => x.a.source === 'archive' ? <Bag a={x.a} url={x.url} /> : <Art {...x} />;
/** 老唱片没有封面，是一只中间开孔的牛皮纸套，孔里露出真标芯的照片 */
function Bag({ a, url }: { a: Album; url?: string }) {
  const [bad, setBad] = useState<string[]>([]), src = [url, a.coverUrl].find(u => u && !bad.includes(u)); useEffect(kraftSheet, []);
  return <div className="cover bag"><span>{src && <img src={src} alt={L(`${a.title} 的标芯`, `${a.title} label`)} loading="lazy" onError={() => setBad(l => [...l, src])} />}</span></div>;
}
function Art({ a, size = 480, url, seek }: CoverProps) {
  const ref = useRef<HTMLCanvasElement>(null), [bad, setBad] = useState<string[]>([]), src = [url, a.coverUrl, a.spareUrl].find(u => u && !bad.includes(u)), alt = L(`${a.title} 封面`, `${a.title} cover`), [, redraw] = useState(0);
  useEffect(() => {
    if (!seek || src) return; let on = true, leave = () => {}; const done = () => { if (on) redraw(n => n + 1); }; if (seek !== 'slow') { void spareCovers([a]).then(ok => { if (ok) done(); }, () => {}); return () => { on = false; }; }
    const o = new IntersectionObserver(e => { leave(); if (e.some(x => x.isIntersecting)) leave = queueCover(a, done); }); if (ref.current) o.observe(ref.current); return () => { on = false; leave(); o.disconnect(); };
  }, [seek, !src, a]);
  useEffect(() => { const c = ref.current; if (!c) return; const go = () => { c.width = c.height = size; drawCover(c.getContext('2d')!, size, a); }; go(); void loadArtFont(a.title + a.artist).then(go); }, [a, size, src]);
  return src ? <img className="cover" src={src} alt={alt} loading="lazy" onLoad={e => { if (!faces.has(a)) { faces.set(a, e.currentTarget); waiting.forEach(f => f(a)); } }} onError={() => setBad(l => [...l, src])} /> : <canvas ref={ref} className="cover" role="img" aria-label={alt} />;
}
export function DiscIcon({ p, a, size = 56, pair }: { p: Pressing; a: Album; size?: number; pair?: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null), look = p.look, pic = [look, ...p.looks ?? []].some(l => l.style === 'picture'), [face, setFace] = useState<HTMLImageElement>();
  useEffect(() => { if (!pic) return; const f = (x: Album) => { if (x === a) setFace(faces.get(a)); }; f(a); waiting.add(f); return () => { waiting.delete(f); }; }, [a, pic]);
  useEffect(() => { const c = ref.current!, s = size * 2; c.width = c.height = s; c.getContext('2d')!.drawImage((pair ? drawDiscPair : drawDiscIcon)(s, p, a, pic ? face : undefined), 0, 0); }, [p, look, a, size, pair, pic, face]);
  const k = Math.max(0.64, dimsOf(p).far / DIMS[12].radius); return <span className={p.shape ? 'disc-icon cut' : 'disc-icon'} style={{ width: size, height: size }}><canvas ref={ref} style={{ width: size * k, height: size * k }} /></span>;
}
const STYLE: Record<VinylStyle, [string, string]> = { black: ['黑胶', 'Black'], solid: ['纯色', 'Solid'], translucent: ['半透明', 'Translucent'], clear: ['透明', 'Clear'], marble: ['大理石纹', 'Marble'], splatter: ['泼溅', 'Splatter'], swirl: ['漩涡', 'Swirl'], half: ['双拼', 'Split'], tri: ['三色', 'Tri-color'], colorInColor: ['套色', 'Color in color'], smoke: ['烟雾', 'Smoke'], picture: ['画胶', 'Picture disc'], glow: ['夜光', 'Glow'], galaxy: ['星云', 'Galaxy'], merge: ['交融', 'Merge'], pinwheel: ['风车', 'Pinwheel'], burst: ['放射', 'Burst'], quad: ['四拼', 'Quad'], sides: ['两面异色', 'A-side/B-side'] };
const PACK: Record<Packaging, [string, string]> = { single: ['单封套', 'Single sleeve'], gatefold: ['折门封套', 'Gatefold'], paper: ['开窗纸套', 'Paper sleeve'] };
export const styleName = (s: VinylStyle) => L(...STYLE[s]), packName = (s: Packaging) => L(...PACK[s]);
export { rpmText } from '../scene/turntables';
/** 没取到的，网一通自己再取 */
export const useOnline = (on: boolean, f: () => void) => useEffect(() => { if (!on) return; addEventListener('online', f); return () => removeEventListener('online', f); }, [on]);
export function errText(e: unknown) {
  // 断网、超时在各家浏览器里的说法都不一样
  const said = e instanceof Error ? e.message : '', m = /fetch|network|load failed|timed? ?out|connection/i.test(said) ? '断网' : said;
  return m === '要 token' ? L('免登录的数据库里没有这张唱片的资料。它在 Discogs 上有，连接后就能看版本和播放。', 'The open databases have no data for this record. Discogs does; connect it to see pressings and play it.') : m === 'HTTP 401' ? L('Discogs 没有接受这个 token，请检查后重新填写。', 'Discogs did not accept this token. Check it and try again.') : m === 'HTTP 503' || m === 'HTTP 429' ? L('数据库那边请求太多，等几秒再试。', 'The database is busy. Wait a few seconds and try again.') : m.startsWith('HTTP') ? L(`数据库返回了错误（${m}），稍后再试。`, `The database returned an error (${m}). Try again later.`) : m === '断网' ? L('连不上数据库。检查网络，或先放“精选”里的唱片。', 'Could not reach the database. Check your connection, or stay with Picks for now.') : tr(m) || L('出错了', 'Something went wrong');
}
export function IconBtn({ label, on, children, ...x }: { label: string; on?: boolean } & React.ButtonHTMLAttributes<HTMLButtonElement>) { return <button className="ic" aria-label={label} title={label} aria-pressed={on} {...x}>{children}</button>; }

/** 封套里露出半张唱片；胶色跟着版本走 */
export function Sleeve({ a, p, out = 0, size = 480, seek }: { a: Album; p?: Pressing; out?: number; size?: number; seek?: boolean | 'slow' }) {
  return <div className="sleeve" style={{ '--out': out } as React.CSSProperties}>{p && <DiscIcon p={p} a={a} size={size / 2} />}<Cover a={a} size={size} url={a.source === 'archive' ? p?.sides[0]?.label : p?.coverUrl} seek={seek} /></div>;
}
export function Nav({ on }: { on?: 'find' | 'shelf' }) {
  const zh = getLang() === 'zh', find = L('找唱片', 'Find records'), shelf = L('收藏', 'Collection');
  return <nav className="nav"><a className="mark" href="#/" onClick={() => { place.y = 0; }} aria-label={L('黑胶模拟器', 'Vinyl Simulator')}><svg viewBox="0 0 32 32" aria-hidden="true"><circle cx="16" cy="16" r="15" fill="#111" /><circle cx="16" cy="16" r="11.5" fill="none" stroke="#fff" strokeOpacity=".22" /><circle cx="16" cy="16" r="8.5" fill="none" stroke="#fff" strokeOpacity=".22" /><circle cx="16" cy="16" r="5" fill="#fff" /><circle cx="16" cy="16" r="1.2" fill="#111" /></svg></a>
    <div><a className="ic" href="#/" aria-label={find} title={find} aria-current={on === 'find' ? 'page' : undefined}><Search /></a><a className="ic" href="#/shelf" aria-label={shelf} title={shelf} aria-current={on === 'shelf' ? 'page' : undefined}><Heart /></a><button className="ic lang" lang={zh ? 'en' : 'zh-CN'} aria-label={zh ? 'Switch to English' : '切换到中文'} onClick={() => setLang(zh ? 'en' : 'zh')}>{zh ? 'EN' : '中'}</button></div></nav>;
}
/** Discogs 的 token 是可选的：不填也能找、能放，填了版本更全、有胶色 */
export function Token({ onChange }: { onChange: () => void }) {
  const [open, setOpen] = useState(false), [v, setV] = useState(''), has = !!discogsToken.get(), save = (t: string) => { discogsToken.set(t); setV(''); setOpen(false); onChange(); };
  if (!open) return <p>{has ? L('已连接 Discogs，版本、曲目和封面从那里取。', 'Connected to Discogs for pressings, tracks and covers.') : L('连接 Discogs 后，还能看到每一版自己的封面。', 'Connect Discogs to see the cover of each pressing.')} <button className="text" onClick={() => setOpen(true)}>{has ? L('更换 token', 'Change token') : L('连接 Discogs', 'Connect Discogs')}</button>{has && <> <button className="text" onClick={() => save('')}>{L('断开', 'Disconnect')}</button></>}</p>;
  return <form className="token" onSubmit={e => { e.preventDefault(); if (v.trim()) save(v); }}><label htmlFor="tok">{L('Discogs 个人 token', 'Discogs personal token')}</label><div><input id="tok" type="password" value={v} onChange={e => setV(e.target.value)} autoComplete="off" autoFocus /><button className="primary">{L('保存', 'Save')}</button></div><p>{L('在 ', 'Create one at ')}<a href="https://www.discogs.com/settings/developers" target="_blank" rel="noreferrer">discogs.com/settings/developers</a>{L(' 里生成，要有 Discogs 账号。只存在这台设备上。', '. You need a Discogs account. It stays on this device.')}</p></form>;
}

/** 房间和唱机还没搬好时挡在前面的幕布 */
/** 等模型时转着的小唱片，外面一圈是搬到了几成 */
export const Moving = ({ done, part = 0 }: { done?: boolean; part?: number }) => <div className={done ? 'moving done' : 'moving'} aria-hidden={done}><div><i /><svg viewBox="0 0 92 92" aria-hidden><circle cx="46" cy="46" r="44" stroke="#ddd5c7" /><circle cx="46" cy="46" r="44" pathLength="1" stroke="#2b2824" strokeDasharray="1" style={{ strokeDashoffset: 1 - part }} /></svg></div><p>{L('正在搬唱机…', 'Setting up the turntable…')}</p></div>;
