import { useEffect, useMemo, useState } from 'react';
import { enrich, getAlbum, type Source } from '../catalog';
import type { Album, Pressing } from '../catalog/types';
import { countryName } from '../catalog/country';
import { isSaved, toggleSaved } from '../catalog/shelf';
import { DiscIcon, errText, Nav, Sleeve, PACK_NAME, rpmText, STYLE_NAME } from './bits';

type Key = 'size' | 'style' | 'country' | 'weight';
const val = (p: Pressing, k: Key) => k === 'size' ? `${p.size} 寸` : k === 'style' ? STYLE_NAME[p.look.style] : k === 'country' ? countryName(p.country) || '未知' : p.weight >= 180 ? '180 克以上' : '普通克重';
const NAMES: Record<Key, string> = { size: '尺寸', style: '胶色', country: '国家', weight: '克重' };
export function AlbumPage({ src, id }: { src: Source; id: string }) {
  const [a, setA] = useState<Album>(), [err, setErr] = useState(''), [f, setF] = useState<Partial<Record<Key, string>>>({}), [asc, setAsc] = useState(true), [tick, setTick] = useState(0), [sel, setSel] = useState(''), [hover, setHover] = useState('');
  useEffect(() => { if (!a) return; const c = new AbortController(); void enrich(a, () => setTick(n => n + 1), c.signal, () => [...document.querySelectorAll<HTMLElement>('.versions li')].filter(e => { const b = e.getBoundingClientRect(); return b.bottom > 0 && b.top < innerHeight; }).map(e => e.dataset.id!)); return () => c.abort(); }, [a]);
  useEffect(() => { let on = true; getAlbum(src, id).then(x => { if (on) setA(x); }, e => { if (on) setErr(errText(e)); }); return () => { on = false; }; }, [src, id]);
  const rows = useMemo(() => (a?.pressings ?? []).filter(p => (Object.keys(f) as Key[]).every(k => !f[k] || val(p, k) === f[k])).sort((x, y) => (asc ? 1 : -1) * (x.year || '9999').localeCompare(y.year || '9999')), [a, f, asc, tick]);
  if (err || !a) return <main><Nav /><p className={err ? 'note bad' : 'note'} role={err ? 'alert' : 'status'}>{err || '正在读取版本…'}</p></main>;
  const waiting = src === 'discogs' ? a.pressings.filter(p => !p.sides.length).length : 0, facets = (Object.keys(NAMES) as Key[]).map(k => [k, [...new Set(a.pressings.map(p => val(p, k)))].sort()] as const).filter(([, v]) => v.length > 1);
  const unread = (p: Pressing) => src === 'discogs' && !p.sides.length, cur = a.pressings.find(p => p.id === sel) ?? rows[0], show = a.pressings.find(p => p.id === hover) ?? cur, kept = !!cur && isSaved(a, cur);
  return <main><Nav />
    <div className="album"><section className="stand"><Sleeve a={a} p={show} out={1} size={800} />
      {cur && <div className="pick"><a className="primary" href={`#/play/${src}/${encodeURIComponent(id)}/${encodeURIComponent(cur.id)}`}>放上唱机</a><button aria-pressed={kept} onClick={() => { toggleSaved(a, cur); setTick(n => n + 1); }}>{kept ? '已收藏' : '收藏'}</button></div>}</section>
    <section><h1 className="title">{a.title}</h1><p className="by">{a.artist}</p><p className="meta">{[a.year, a.genre].filter(Boolean).join('，')}{a.link && <a href={a.link} target="_blank" rel="noreferrer">在 {a.source === 'discogs' ? 'Discogs' : 'MusicBrainz'} 查看</a>}</p>
      <div className="bar"><h2>{rows.length === a.pressings.length ? `${rows.length} 个版本` : `${rows.length} / ${a.pressings.length} 个版本`}</h2>{facets.map(([k, vs]) => <select key={k} aria-label={NAMES[k]} value={f[k] ?? ''} onChange={e => setF({ ...f, [k]: e.target.value })}><option value="">{NAMES[k]}</option>{vs.map(v => <option key={v}>{v}</option>)}</select>)}<button className="text" onClick={() => setAsc(!asc)}>{asc ? '从早到晚' : '从晚到早'}</button></div>
      {waiting > 0 && <p className="fine" role="status">还有 {waiting} 个版本的胶色在读取，大约每秒一个。</p>}
      {!rows.length && <p className="note">{a.pressings.length ? '没有符合条件的版本。' : '这张专辑没有登记黑胶版本。'}</p>}
      <ul className="versions">{rows.map(p => <li key={p.id} data-id={p.id}><button aria-pressed={cur?.id === p.id} onClick={() => setSel(p.id)} onPointerEnter={e => { if (e.pointerType === 'mouse') setHover(p.id); }} onPointerLeave={() => setHover('')}>
        <DiscIcon p={p} a={a} size={44} /><span className="what"><strong>{unread(p) ? '胶色读取中' : p.look.text}</strong><span>{p.size} 寸，{rpmText(p.rpm)} 转，{p.weight} 克，{PACK_NAME[p.packaging]}</span>{p.notes && <span>{p.notes}</span>}{!!p.assumed?.length && !unread(p) && <span>资料未注明{p.assumed.join('、')}，按常见规格显示</span>}</span>
        <span className="where"><strong>{p.year || '年份不详'}</strong><span>{countryName(p.country)}</span><span>{[p.label, p.catno].filter(Boolean).join(' ')}</span></span></button></li>)}</ul></section></div></main>;
}
