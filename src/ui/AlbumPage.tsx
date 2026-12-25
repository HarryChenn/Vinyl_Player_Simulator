import { useEffect, useMemo, useState } from 'react';
import { ExternalLink, Heart, Play } from 'lucide-react';
import { enrich, getAlbum, type Source } from '../catalog';
import type { Album, Pressing } from '../catalog/types';
import { countryName } from '../catalog/country';
import { isSaved, toggleSaved } from '../catalog/shelf';
import { L, tr, useLang } from '../i18n';
import { DiscIcon, errText, IconBtn, Nav, packName, rpmText, Sleeve, styleName } from './bits';

type Key = 'style' | 'size' | 'country';
/** 筛选用原始值，换语言不会丢 */
const raw = (p: Pressing, k: Key) => k === 'size' ? String(p.size) : k === 'style' ? p.look.style : p.country;
const show = (k: Key, v: string) => k === 'size' ? `${v}″` : k === 'style' ? styleName(v as Pressing['look']['style']) : countryName(v) || L('未知', 'Unknown');
export function AlbumPage({ src, id }: { src: Source; id: string }) {
  useLang();
  const [a, setA] = useState<Album>(), [err, setErr] = useState(''), [f, setF] = useState<Partial<Record<Key, string>>>({}), [tick, setTick] = useState(0), [sel, setSel] = useState(''), [hover, setHover] = useState('');
  useEffect(() => { if (!a) return; const c = new AbortController(); void enrich(a, () => setTick(n => n + 1), c.signal, () => [...document.querySelectorAll<HTMLElement>('.versions li')].filter(e => { const b = e.getBoundingClientRect(); return b.bottom > 0 && b.top < innerHeight; }).map(e => e.dataset.id!)); return () => c.abort(); }, [a]);
  useEffect(() => { let on = true; getAlbum(src, id).then(x => { if (on) setA(x); }, e => { if (on) setErr(errText(e)); }); return () => { on = false; }; }, [src, id]);
  const rows = useMemo(() => (a?.pressings ?? []).filter(p => (Object.keys(f) as Key[]).every(k => !f[k] || raw(p, k) === f[k])).sort((x, y) => (x.year || '9999').localeCompare(y.year || '9999')), [a, f, tick]);
  if (err || !a) return <main><Nav /><p className={err ? 'note bad' : 'note'} role={err ? 'alert' : 'status'}>{err || L('正在读取版本…', 'Loading pressings…')}</p></main>;
  const names: Record<Key, string> = { style: L('胶色', 'Color'), size: L('尺寸', 'Size'), country: L('国家', 'Country') }, unread = (p: Pressing) => src === 'discogs' && !p.sides.length;
  const facets = a.pressings.length > 8 ? (Object.keys(names) as Key[]).map(k => [k, [...new Set(a.pressings.map(p => raw(p, k)))].sort()] as const).filter(([, v]) => v.length > 1) : [];
  const picked = a.pressings.find(p => p.id === sel) ?? rows[0], cur = a.pressings.find(p => p.id === hover) ?? picked, kept = !!picked && isSaved(a, picked), href = picked && `#/play/${src}/${encodeURIComponent(id)}/${encodeURIComponent(picked.id)}`, play = L('放上唱机', 'Play on the turntable');
  return <main><Nav />
    <div className="album"><section className="stand">{href ? <a href={href} tabIndex={-1} aria-hidden="true"><Sleeve a={a} p={cur} out={1} size={800} /></a> : <Sleeve a={a} size={800} />}</section>
      <section className="about"><h1 className="title">{a.title}</h1><p className="by">{a.artist}</p><p className="meta">{[a.year, tr(a.genre)].filter(Boolean).join(' · ')}{a.link && <a href={a.link} target="_blank" rel="noreferrer">{a.source === 'discogs' ? 'Discogs' : 'MusicBrainz'}<ExternalLink /></a>}</p>
        {picked && <div className="pick"><a className="go" href={href} aria-label={play} title={play}><Play /></a><IconBtn label={kept ? L('取消收藏', 'Remove from collection') : L('收藏', 'Save')} on={kept} onClick={() => { toggleSaved(a, picked); setTick(n => n + 1); }}><Heart /></IconBtn></div>}
        {cur && <div className="spec"><h2>{unread(cur) ? L('正在读取胶色…', 'Reading color…') : cur.look.text}</h2>
          <p>{[cur.year, countryName(cur.country), [cur.label, cur.catno].filter(Boolean).join(' ')].filter(Boolean).join(' · ')}</p>
          <p>{[`${cur.size}″`, L(`${rpmText(cur.rpm)} 转`, `${rpmText(cur.rpm)} rpm`), `${cur.weight} g`, packName(cur.packaging)].join(' · ')}</p>
          {cur.notes && <p>{tr(cur.notes)}</p>}{!!cur.assumed?.length && !unread(cur) && <p>{L(`资料未注明${cur.assumed.join('、')}，按常见规格显示`, `Not listed in the database: ${cur.assumed.map(tr).join(', ')}. Showing a typical value.`)}</p>}</div>}
        {a.pressings.length > 0 && <div className="bar"><h2>{L(`${rows.length} 个版本`, `${rows.length} ${rows.length === 1 ? 'pressing' : 'pressings'}`)}</h2>{facets.map(([k, vs]) => <select key={k} aria-label={names[k]} value={f[k] ?? ''} onChange={e => setF({ ...f, [k]: e.target.value })}><option value="">{names[k]}</option>{vs.map(v => <option key={v} value={v}>{show(k, v)}</option>)}</select>)}</div>}
        {!rows.length && <p className="note">{a.pressings.length ? L('没有符合条件的版本。', 'No pressings match.') : L('这张专辑没有登记黑胶版本。', 'No vinyl pressings are listed for this album.')}</p>}
        <ul className="versions">{rows.map(p => <li key={p.id} data-id={p.id}><button className={unread(p) ? 'unread' : ''} aria-pressed={picked?.id === p.id} aria-label={[p.look.text, p.year, countryName(p.country)].filter(Boolean).join(', ')} onClick={() => setSel(p.id)} onPointerEnter={e => { if (e.pointerType === 'mouse') setHover(p.id); }} onPointerLeave={() => setHover('')}><DiscIcon p={p} a={a} size={72} /><span>{p.year || '—'}</span></button></li>)}</ul>
      </section></div></main>;
}
