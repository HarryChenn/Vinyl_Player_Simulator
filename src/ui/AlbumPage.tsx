import { useEffect, useMemo, useState } from 'react';
import { ExternalLink, Heart, Play } from 'lucide-react';
import { getAlbum, type Source } from '../catalog';
import { loadCovers } from '../catalog/apple';
import { discogsToken } from '../catalog/discogs';
import { picks } from '../catalog/picks';
import type { Album, Pressing, Holo, Shape } from '../catalog/types';
import { SHAPE } from '../catalog/shape';
import { countryName } from '../catalog/country';
import { isSaved, toggleSaved } from '../catalog/shelf';
import { L, tr, useLang } from '../i18n';
import { DiscIcon, errText, IconBtn, Nav, packName, rpmText, Sleeve, styleName } from './bits';

type Key = 'style' | 'size' | 'shape' | 'country';
/** 筛选用原始值，换语言不会丢 */
const raw = (p: Pressing, k: Key) => k === 'size' ? p.inch ?? String(p.size) : k === 'shape' ? p.shape ?? 'round' : k === 'style' ? p.look.style : p.country;
const show = (k: Key, v: string) => k === 'size' ? `${v}″` : k === 'shape' ? v === 'round' ? L('圆形', 'Round') : L(...SHAPE[v as Shape]) : k === 'style' ? styleName(v as Pressing['look']['style']) : countryName(v) || L('未知', 'Unknown');
/** 盘面上有什么、在哪一面；图案不是照原唱片画的，要说明 */
function holoText(p: Pressing, h: Holo) {
  const n = h.side === undefined ? '' : p.sides[h.side]?.name ?? String.fromCharCode(65 + h.side), [zh, en] = { hologram: ['全息图像', 'Hologram'], laser: ['激光刻纹', 'Laser etching'], foil: ['镭射膜', 'Holographic foil'], etched: ['蚀刻', 'Etching'] }[h.kind];
  return L(n ? `${n} 面有${zh}，图案是示意，不是原图` : h.kind === 'foil' ? `盘面是${zh}，花纹是示意` : `有${zh}，资料未注明在哪一面；图案是示意，不是原图`, n ? `${en} on side ${n}. The image is a stand-in, not the original artwork.` : h.kind === 'foil' ? `${en} surface. The pattern is a stand-in.` : `${en}; the database does not say which side. The image is a stand-in, not the original artwork.`);
}
export function AlbumPage({ src, id }: { src: Source; id: string }) {
  useLang();
  const [a, setA] = useState<Album>(), [err, setErr] = useState(''), [f, setF] = useState<Partial<Record<Key, string>>>({}), [tick, setTick] = useState(0), [sel, setSel] = useState(''), [hover, setHover] = useState('');
  useEffect(() => { let on = true; if (a?.source === 'picks') void picks().then(loadCovers).then(() => { if (on) setTick(n => n + 1); }); return () => { on = false; }; }, [a]);
  useEffect(() => { let on = true; getAlbum(src, id).then(x => { if (on) setA(x); }, e => { if (on) setErr(errText(e)); }); return () => { on = false; }; }, [src, id]);
  const rows = useMemo(() => (a?.pressings ?? []).filter(p => (Object.keys(f) as Key[]).every(k => !f[k] || raw(p, k) === f[k])).sort((x, y) => (x.year || '9999').localeCompare(y.year || '9999')), [a, f, tick]);
  if (err || !a) return <main><Nav /><p className={err ? 'note bad' : 'note'} role={err ? 'alert' : 'status'}>{err || L('正在读取版本…', 'Loading pressings…')}</p></main>;
  const names: Record<Key, string> = { style: L('胶色', 'Color'), size: L('尺寸', 'Size'), shape: L('外形', 'Shape'), country: L('国家', 'Country') };
  const facets = a.pressings.length > 8 ? (Object.keys(names) as Key[]).map(k => [k, [...new Set(a.pressings.map(p => raw(p, k)))].sort()] as const).filter(([, v]) => v.length > 1) : [];
  const picked = a.pressings.find(p => p.id === sel) ?? rows.find(p => p.id === a.star) ?? rows[0], cur = a.pressings.find(p => p.id === hover) ?? picked, kept = !!picked && isSaved(a, picked), href = picked && `#/play/${src}/${encodeURIComponent(id)}/${encodeURIComponent(picked.id)}`, play = L('放上唱机', 'Play on the turntable');
  return <main><Nav />
    <div className="album"><section className="stand">{href ? <a href={href} tabIndex={-1} aria-hidden="true"><Sleeve a={a} p={cur} out={1} size={800} /></a> : <Sleeve a={a} size={800} />}</section>
      <section className="about"><h1 className="title">{a.title}</h1><p className="by">{a.artist}</p><p className="meta">{[a.year, tr(a.genre)].filter(Boolean).join(' · ')}{a.link && <a href={a.link} target="_blank" rel="noreferrer">{a.source === 'musicbrainz' ? 'MusicBrainz' : 'Discogs'}<ExternalLink /></a>}{src === 'picks' && discogsToken.get() && <a href={`#/album/discogs/${id}`}>{L('全部版本', 'All pressings')}</a>}</p>
        {picked && <div className="pick"><a className="go" href={href} aria-label={play} title={play}><Play /></a><IconBtn label={kept ? L('取消收藏', 'Remove from collection') : L('收藏', 'Save')} on={kept} onClick={() => { toggleSaved(a, picked); setTick(n => n + 1); }}><Heart /></IconBtn></div>}
        {cur && <div className="spec"><h2>{cur.look.text}</h2>
          <p>{[cur.year, countryName(cur.country), [cur.label, cur.catno].filter(Boolean).join(' ')].filter(Boolean).join(' · ')}</p>
          <p>{[`${cur.inch ?? cur.size}″`, cur.shape && L(...SHAPE[cur.shape]), L(`${rpmText(cur.rpm)} 转`, `${rpmText(cur.rpm)} rpm`), `${cur.weight} g`, packName(cur.packaging)].filter(Boolean).join(' · ')}</p>
          {cur.holo && <p>{holoText(cur, cur.holo)}</p>}{cur.notes && <p>{tr(cur.notes)}</p>}{!!cur.assumed?.length && <p>{L(`资料未注明${cur.assumed.join('、')}，按常见规格显示`, `Not listed in the database: ${cur.assumed.map(tr).join(', ')}. Showing a typical value.`)}</p>}</div>}
        {a.pressings.length > 0 && <div className="bar"><h2>{L(`${rows.length} 个版本`, `${rows.length} ${rows.length === 1 ? 'pressing' : 'pressings'}`)}</h2>{facets.map(([k, vs]) => <select key={k} aria-label={names[k]} value={f[k] ?? ''} onChange={e => setF({ ...f, [k]: e.target.value })}><option value="">{names[k]}</option>{vs.map(v => <option key={v} value={v}>{show(k, v)}</option>)}</select>)}</div>}
        {!rows.length && <p className="note">{a.pressings.length ? L('没有符合条件的版本。', 'No pressings match.') : L('这张专辑没有登记黑胶版本。', 'No vinyl pressings are listed for this album.')}</p>}
        <ul className="versions">{rows.map(p => <li key={p.id} data-id={p.id}><button aria-pressed={picked?.id === p.id} aria-label={[p.look.text, p.year, countryName(p.country)].filter(Boolean).join(', ')} onClick={() => setSel(p.id)} onPointerEnter={e => { if (e.pointerType === 'mouse') setHover(p.id); }} onPointerLeave={() => setHover('')}><DiscIcon p={p} a={a} size={72} /><span>{p.year || '—'}</span></button></li>)}</ul>
      </section></div></main>;
}
