import { useEffect, useMemo, useState } from 'react';
import { enrich, getAlbum, type Source } from '../catalog';
import type { Album, Pressing } from '../catalog/types';
import { Cover, DiscIcon, errText, PACK_NAME, rpmText, STYLE_NAME } from './bits';

type Key = 'size' | 'style' | 'country' | 'weight';
const val = (p: Pressing, k: Key) => k === 'size' ? `${p.size} 寸` : k === 'style' ? STYLE_NAME[p.look.style] : k === 'country' ? p.country || '未知' : p.weight >= 180 ? '180 克以上' : '普通克重';
const NAMES: Record<Key, string> = { size: '尺寸', style: '胶色', country: '国家', weight: '克重' };
export function AlbumPage({ src, id }: { src: Source; id: string }) {
  const [a, setA] = useState<Album>(), [err, setErr] = useState(''), [f, setF] = useState<Partial<Record<Key, string>>>({}), [asc, setAsc] = useState(true), [tick, setTick] = useState(0);
  useEffect(() => { if (!a) return; const c = new AbortController(); void enrich(a, () => setTick(n => n + 1), c.signal); return () => c.abort(); }, [a]);
  useEffect(() => { let on = true; getAlbum(src, id).then(x => { if (on) setA(x); }, e => { if (on) setErr(errText(e)); }); return () => { on = false; }; }, [src, id]);
  const rows = useMemo(() => (a?.pressings ?? []).filter(p => (Object.keys(f) as Key[]).every(k => !f[k] || val(p, k) === f[k])).sort((x, y) => (asc ? 1 : -1) * (x.year || '9999').localeCompare(y.year || '9999')), [a, f, asc, tick]);
  if (err) return <main className="album"><a className="back" href="#/">返回唱片箱</a><p className="note bad" role="alert">{err}</p></main>;
  if (!a) return <main className="album"><a className="back" href="#/">返回唱片箱</a><p className="note" role="status">正在读取版本…</p></main>;
  const waiting = src === 'discogs' ? a.pressings.filter(p => !p.sides.length).length : 0;
  const facets = (Object.keys(NAMES) as Key[]).map(k => [k, [...new Set(a.pressings.map(p => val(p, k)))].sort()] as const).filter(([, v]) => v.length > 1);
  return <main className="album"><a className="back" href="#/">返回唱片箱</a>
    <section className="head"><Cover a={a} size={720} /><div><h1>{a.title}</h1><p className="by">{a.artist}</p><p>{[a.year, a.genre].filter(Boolean).join(' · ')}</p>{a.link && <p><a href={a.link} target="_blank" rel="noreferrer">在 {a.source === 'discogs' ? 'Discogs' : 'MusicBrainz'} 查看</a></p>}</div></section>
    <section><div className="bar"><h2>{rows.length === a.pressings.length ? `${rows.length} 个黑胶版本` : `${rows.length} / ${a.pressings.length} 个版本`}</h2>{facets.map(([k, vs]) => <label key={k}>{NAMES[k]}<select value={f[k] ?? ''} onChange={e => setF({ ...f, [k]: e.target.value })}><option value="">全部</option>{vs.map(v => <option key={v}>{v}</option>)}</select></label>)}<button onClick={() => setAsc(!asc)}>年份{asc ? '从早到晚' : '从晚到早'}</button></div>
      {waiting > 0 && <p className="note" role="status">还有 {waiting} 个版本的胶色在读取，大约每秒一个。</p>}
      {!rows.length && <p className="note">{a.pressings.length ? '没有符合条件的版本。' : '这张专辑没有登记黑胶版本。'}</p>}
      <ul className="versions">{rows.map(p => <li key={p.id}><a href={`#/play/${src}/${encodeURIComponent(id)}/${encodeURIComponent(p.id)}`}>
        <DiscIcon p={p} a={a} size={72} /><div className="what"><strong>{src === 'discogs' && !p.sides.length ? '胶色读取中' : p.look.text}</strong><span>{p.size} 寸 · {rpmText(p.rpm)} 转 · {p.weight} 克 · {PACK_NAME[p.packaging]}</span>{p.notes && <span className="notes">{p.notes}</span>}{!!p.assumed?.length && (src !== 'discogs' || p.sides.length > 0) && <span className="notes">资料未注明{p.assumed.join('、')}，按常见规格显示</span>}</div>
        <div className="where"><span>{p.label}</span><span>{p.catno}</span></div><div className="when"><span>{p.year || '年份不详'}</span><span>{p.country}</span></div></a></li>)}</ul></section></main>;
}
