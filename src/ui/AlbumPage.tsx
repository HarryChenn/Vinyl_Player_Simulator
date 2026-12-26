import type React from 'react';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ExternalLink, Heart, MonitorPlay, Play } from 'lucide-react';
import { getAlbum, getPressing, peekAlbum, type Source } from '../catalog';
import { loadCovers } from '../catalog/apple';
import { deepSpot, deepVideos } from '../catalog/deep';
import { picks } from '../catalog/picks';
import type { Album, Pressing, Holo } from '../catalog/types';
import { SHAPE } from '../catalog/shape';
import { countryName } from '../catalog/country';
import { detail, lookText } from '../catalog/terms';
import { credits, nobody } from '../catalog/words';
import { isSaved, toggleSaved } from '../catalog/shelf';
import { getLang, L, tr, useLang } from '../i18n';
import { fmt } from '../audio/groove';
import { DiscIcon, errText, IconBtn, Nav, packName, place, rpmText, Sleeve, Token, useOnline } from './bits';
import { settle } from './trail';
import { useTitle } from './media';
import { prime } from '../audio/prime';

/** 署名里的每个名字都能点，去看这个人的其他唱片；合辑和佚名没有这样的一页 */
const Credit = ({ a }: { a: Album }) => <>{credits(a.artist).map((x, i) => i % 2 || nobody(x) ? x : <a key={i} href={`#/by/${encodeURIComponent(x.trim())}`}>{x}</a>)}</>;
/** 看上去一样的压片放在一起：胶色、尺寸、外形、盘面图案都相同 */
const alike = (p: Pressing) => [p.look.style, p.look.colors, p.look.drops, p.size, p.shape, p.holo?.kind, p.looks?.map(l => [l.style, l.colors])].join('|');
const many = (n: number) => L(`${n} 个版本`, `${n} ${n === 1 ? 'pressing' : 'pressings'}`), MORE = 12;
const HOLO: Record<Holo['kind'], [string, string]> = { hologram: ['全息图像', 'Hologram'], laser: ['激光刻纹', 'Laser etching'], foil: ['镭射膜', 'Holographic foil'], etched: ['蚀刻', 'Etching'] };
/** 盘面上有什么、在哪一面；图案不是照原唱片画的，要说明 */
function holoText(p: Pressing, h: Holo) {
  const n = h.side === undefined ? '' : p.sides[h.side]?.name ?? String.fromCharCode(65 + h.side), [zh, en] = HOLO[h.kind];
  return L(n ? `${n} 面有${zh}，图案是示意，不是原图` : h.kind === 'foil' ? `盘面是${zh}，花纹是示意` : `有${zh}，资料未注明在哪一面；图案是示意，不是原图`, n ? `${en} on side ${n}. The image is a stand-in, not the original artwork.` : h.kind === 'foil' ? `${en} surface. The pattern is a stand-in.` : `${en}; the database does not say which side. The image is a stand-in, not the original artwork.`);
}
/** 选中这一版的曲目，一面一列 */
type Find = Awaited<ReturnType<typeof deepVideos>>; type Spot = Awaited<ReturnType<typeof deepSpot>>;
const Songs = ({ p, old, find, spot, href }: { p: Pressing; old?: boolean; find?: Find; spot?: Spot; /** 这一版的唱机页 */ href?: string }) => { const all = p.sides.flatMap(s => s.tracks), n = all.filter(t => find?.(t.title)).length, name = place.song.toLowerCase(), mine = name ? all.find(t => t.title.toLowerCase() === name) ?? (spot?.n === all.length ? all[spot.i] : undefined) : undefined; return <><div className={old ? 'songs old' : 'songs'} aria-busy={old}>{p.sides.map((s, k) => s.tracks.length > 0 && <ol key={s.name} aria-label={L(`${s.name} 面`, `Side ${s.name}`)}>{s.tracks.map((t, i) => <li key={t.id} className={t === mine ? 'mine' : undefined}><a href={href} onClick={() => { prime(); place.cue = { pid: p.id, side: k, track: i }; }}><i>{s.name}{i + 1}</i><span>{t.title}{t.by && <small>{t.by}</small>}</span><i>{find?.(t.title) && <MonitorPlay role="img" aria-label={L('能放整首', 'Plays in full')} />}<b>{t.assumed ? '' : fmt(t.duration)}</b></i></a></li>)}</ol>)}</div>
  <p className="key"><span>{L('点一首，唱机就放它。', 'Tap a track to play it.')}</span>{n > 0 && <span><MonitorPlay />{n < all.length ? L('能用 YouTube 放整首，其余放 30 秒试听', 'Plays in full from YouTube; the rest are 30-second previews') : L('每一首都能用 YouTube 放整首', 'Every track plays in full from YouTube')}</span>}</p></>; };
/** 换版本时上面的说明和曲目会变长变短，这里让下面的版本格子留在原处：手机上补滚动（Safari 不会自己补），电脑上说明那块只增高不缩回；版本少了页面变短，也不让浏览器往上顶 */
function useSteady() {
  const grid = useRef<HTMLUListElement>(null), spec = useRef<HTMLDivElement>(null), was = useRef<{ top: number; w: number; tall: number } | null>(null), y = useRef(0);
  useEffect(() => { const f = () => { y.current = scrollY; }; f(); addEventListener('scroll', f, { passive: true }); return () => removeEventListener('scroll', f); }, []);
  useLayoutEffect(() => {
    const g = grid.current, s = spec.current, w = innerWidth; if (!g) { was.current = null; return; }
    // 这时还没重新排版，先按原来的滚动位置把页面撑住，再量
    const page = g.closest<HTMLElement>('.album')!; const need = y.current > 0 ? y.current + innerHeight : 0; page.style.minHeight = need ? need + 'px' : ''; if (need) page.style.minHeight = need - (document.documentElement.scrollHeight - page.offsetHeight) + 'px';
    const o = was.current?.w === w ? was.current : null; let tall = 0; if (s) { s.style.minHeight = ''; if (w > 820) { tall = Math.max(o?.tall ?? 0, s.offsetHeight); s.style.minHeight = tall + 'px'; } }
    const top = g.getBoundingClientRect().top + scrollY; if (o && Math.abs(top - o.top) > 0.5 && scrollY > 0 && o.top - scrollY < innerHeight / 2) scrollBy({ top: top - o.top, behavior: 'instant' }); was.current = { top, w, tall };
  });
  return { grid, spec };
}
/** 上面的播放键滑出去以后，右下角跟着一个，选完颜色不用滑回去 */
function Follow({ href, p, a }: { href: string; p: Pressing; a: Album }) {
  const mark = useRef<HTMLSpanElement>(null), [on, set] = useState(false);
  useEffect(() => { const o = new IntersectionObserver(([e]) => set(!e.isIntersecting && e.boundingClientRect.top < 0)); o.observe(mark.current!); return () => o.disconnect(); }, []);
  return <><span ref={mark} />{on && <a className="follow" href={href} tabIndex={-1} aria-hidden="true"><DiscIcon pair p={p} a={a} size={44} /><Play /></a>}</>;
}
export function AlbumPage({ src, id, pid = '' }: { src: Source; id: string; pid?: string }) {
  useLang();
  const [a, setA] = useState(() => peekAlbum(src, id, pid)), [busy, setBusy] = useState(true), [err, setErr] = useState(''), [land, setLand] = useState(''), [full, setFull] = useState(false), [tick, setTick] = useState(0), [sel, setSel] = useState(pid), [hover, setHover] = useState(''), [again, setAgain] = useState(0), [bad, setBad] = useState('');
  // 看版本的工夫，把唱机和房间的模型取好。省流量模式下不取
  useEffect(() => { if ((navigator as { connection?: { saveData?: boolean } }).connection?.saveData) return; const t = setTimeout(() => void import('./Player').then(m => m.warm()).catch(() => {}), 1200); return () => clearTimeout(t); }, []);
  useEffect(() => { let on = true; if (a?.source === 'picks') void picks().then(loadCovers).then(() => { if (on) setTick(n => n + 1); }); return () => { on = false; }; }, [a]);
  useEffect(() => { let on = true; setBusy(true); setErr(''); getAlbum(src, id, true).then(x => { if (on) { setA(x); setBusy(false); } }, e => { if (on) { setErr(errText(e)); setBusy(false); } }); return () => { on = false; }; }, [src, id, again]);
  useOnline(!!err || !!bad, () => setAgain(n => n + 1));
  const choose = (p: string) => { setSel(p); settle(`#/album/${src}/${encodeURIComponent(id)}/${encodeURIComponent(p)}`); };
  const rows = useMemo(() => (a?.pressings ?? []).filter(p => !land || p.country === land).sort((x, y) => (x.year || '9999').localeCompare(y.year || '9999')), [a, land, tick]);
  const picked = a?.pressings.find(p => p.id === sel) ?? rows.find(p => p.id === a?.star) ?? rows[0], want = !busy && picked && !picked.sides.length ? picked.id : '';
  // 哪几首有整首的视频，和版本资料存在一起
  const [find, setFind] = useState<{ id: string; f: Find; spot?: Spot }>(); useEffect(() => { let on = true; if (src === 'discogs' || src === 'picks') Promise.all([deepVideos(id), place.song ? deepSpot(id, place.song) : undefined]).then(([f, spot]) => { if (on) setFind({ id, f, spot }); }, () => {}); return () => { on = false; }; }, [src, id]); const vids = find?.id === id ? find.f : undefined, spot = find?.id === id ? find.spot : undefined;
  const { grid, spec } = useSteady(), songs = useRef<Pressing | undefined>(undefined); if (picked?.sides.length) songs.current = picked; else if (songs.current && !a?.pressings.includes(songs.current)) songs.current = undefined;
  // 停在哪一版，就去读那一版的曲目和详情
  useEffect(() => {
    setBad(''); if (!a || !want) return; let on = true, t = 0, left = 4;
    const ask = () => getPressing(a, want).then(p => {
      if (!on) return; if (p.borrowed !== 'missed') { setBad(''); setTick(n => n + 1); return; }
      // 答案可能只是来得慢：说明情况，再自己问几次
      setBad(L('曲目暂时没有取到，对方的数据库正忙。现在也能放上唱机，每面当一整段。', 'The track list did not load; the database is busy. You can still play it, with one long track per side.')); if (left-- > 0) t = window.setTimeout(ask, 6000);
    }, e => { if (on) setBad(errText(e)); });
    t = window.setTimeout(ask, 250); return () => { on = false; clearTimeout(t); };
  }, [a, want, again]);
  useTitle(a && `${a.title} · ${a.artist}`);
  if (!a) return <main><Nav /><p className={err ? 'note bad' : 'note'} role={err ? 'alert' : 'status'}>{err || L('正在读取专辑…', 'Loading the album…')}{err && <button className="text" onClick={() => setAgain(n => n + 1)}>{L('再试一次', 'Try again')}</button>}</p>{err.includes('Discogs') && <div className="fine"><Token onChange={() => setAgain(n => n + 1)} /></div>}</main>;
  const lands = a.pressings.length > 8 ? [...new Set(a.pressings.map(p => p.country))].sort() : [], groups = new Map<string, Pressing[]>(); for (const p of rows) groups.set(alike(p), [...groups.get(alike(p)) ?? [], p]);
  // 两种样子叫法一样时，带上方括号里的商品名区分
  const nameOf = (p: Pressing, short = true) => [lookText(p.look.text, short), p.shape && !lookText(p.look.text, short).includes(L(...SHAPE[p.shape])) && L(...SHAPE[p.shape]), p.size !== 12 && `${p.inch ?? p.size}″`].filter(Boolean).join(' '), named = [...groups.values()].map(l => nameOf(l[0])), twice = (l: string[], n: string) => l.filter(x => x === n).length > 1,
    // 名字一样、样子不一样的，把差在哪儿说出来：备注里才写半透明的、带蚀刻的、多碟各不相同的；还分不开就连商品名一起写
    differ = (p: Pressing) => { const n = nameOf(p), h = p.holo && HOLO[p.holo.kind]; return !twice(named, n) ? n : (p.look.style === 'translucent' && !/透明|trans|clear/i.test(n) ? L('半透明', 'Translucent ') : '') + n + (h ? L(` + ${h[0]}`, ` + ${h[1].toLowerCase()}`) : '') + (p.looks ? ` × ${p.looks.length}` : ''); },
    told = [...groups.values()].map(l => differ(l[0])), called = (l: Pressing[], p: Pressing) => twice(told, differ(l[0])) ? nameOf(l.find(x => /\[/.test(x.look.text)) ?? p, false) : differ(l[0]) === nameOf(l[0]) ? nameOf(p) : differ(p);
  const cur = a.pressings.find(p => p.id === hover) ?? picked, kept = !!picked && isSaved(a, picked), href = picked && `#/play/${a.source}/${encodeURIComponent(a.id)}/${encodeURIComponent(picked.id)}`, play = L('放上唱机', 'Play on the turntable'), same = picked && groups.get(alike(picked)) || [], discs = cur ? Number(/^(\d+) ?×/.exec(cur.notes ?? '')?.[1] ?? 1) : 1, more = cur ? detail(cur).join('，') : '';
  const peek = (id: string) => ({ onPointerEnter: (e: React.PointerEvent) => { if (e.pointerType === 'mouse') setHover(id); }, onPointerLeave: () => setHover('') });
  return <main><Nav />
    <div className="album"><section className="stand">{href ? <a href={href} tabIndex={-1} aria-hidden="true"><Sleeve seek a={a} p={cur} out={1} size={800} /></a> : <Sleeve seek a={a} size={800} />}
        {picked && (picked.sides.length ? <Songs p={picked} find={vids} spot={spot} href={href} /> : songs.current && !bad ? <Songs old p={songs.current} find={vids} /> : <p className={bad ? 'note bad' : 'note'} role={bad ? 'alert' : undefined}>{bad || L('正在读取曲目…', 'Loading tracks…')}{bad && <button className="text" onClick={() => setAgain(n => n + 1)}>{L('再试一次', 'Try again')}</button>}</p>)}</section>
      <section className="about"><div className="head-info"><h1 className="title">{a.title}</h1><p className="by"><Credit a={a} /></p><p className="meta">{[a.year, tr(a.genre)].filter(Boolean).join(' · ')}{a.link && <a href={a.link} target="_blank" rel="noreferrer">{a.source === 'archive' ? 'Internet Archive' : a.source === 'musicbrainz' ? 'MusicBrainz' : 'Discogs'}<ExternalLink /></a>}{a.source === 'picks' && <a href={`#/album/discogs/${id}`}>{L('全部版本', 'All pressings')}</a>}</p>
        {picked && <div className="pick"><a className="go" href={href} aria-label={play} title={play} onClick={() => prime()}><Play /></a><IconBtn label={kept ? L('取消收藏', 'Remove from collection') : L('收藏', 'Save')} on={kept} onClick={() => { toggleSaved(a, picked); setTick(n => n + 1); }}><Heart /></IconBtn><Follow href={href!} p={picked} a={a} /></div>}
        {cur && <div className="spec" ref={spec}><h2>{lookText(cur.look.text)}</h2>
          <p>{[cur.year, countryName(cur.country), [cur.label, cur.catno].filter(Boolean).join(' ')].filter(Boolean).join(' · ')}</p>
          <p>{[discs > 1 && L(`${discs} 张`, `${discs} discs`), `${cur.inch ?? cur.size}″`, cur.shape && L(...SHAPE[cur.shape]), L(`${rpmText(cur.spin ?? cur.rpm)} 转`, `${rpmText(cur.spin ?? cur.rpm)} rpm`), `${cur.weight} g`, packName(cur.packaging)].filter(Boolean).join(' · ')}</p>
          {cur.look.text === 'Diamond Disc' && <p>{L('Edison 的钻石唱片约 6 毫米厚，木粉压的芯，外面一层酚醛树脂，规定放 80 转。', 'Edison Diamond Discs are about 6 mm thick, with a wood-flour core under a phenolic surface, and were made to play at 80 rpm.')}</p>}
          {a.source === 'archive' && <p>{L('能从头放到尾。1925 年中以前的录音，在美国已进入公有领域；录音和标芯照片来自 Internet Archive。', 'Plays from start to finish. Recorded before mid-1925 and in the public domain in the United States. Recording and label photo from the Internet Archive.')}</p>}
          {a.guess === 'missed' && <p>{L('版本和曲目暂时没有取到，对方的数据库正忙。先按普通黑胶显示，每面当一整段。', 'Pressings and tracks did not load; the databases are busy. This shows a standard black record with one long track per side.')}<button className="text" onClick={() => setAgain(n => n + 1)}>{L('再试一次', 'Try again')}</button></p>}{a.guess && a.guess !== 'missed' && <p>{a.guess === 'none' ? L('免登录的数据库里没有这张唱片的曲目和版本，先按普通黑胶显示，每面当一整段。连接 Discogs 后能看到全部版本和曲目。', 'The open databases have no tracks or pressings for this record, so this shows a standard black record with one long track per side. Connect Discogs to see every pressing and track.') : L('没有查到这张黑胶的版本资料，先按普通黑胶显示。曲目来自 ' + a.guess + '，哪首在哪一面是估的。', 'No pressing data was found, so this shows a standard black record. Tracks come from ' + a.guess + '; the split between sides is a guess.')}</p>}{cur.borrowed && <p>{cur.borrowed === 'none' ? L('没有查到曲目，每面当一整段。', 'No track list was found, so each side plays as one long track.') : L(`曲目来自 ${cur.borrowed} 上的同一张专辑，这一版可能略有不同。`, `Tracks come from the same album on ${cur.borrowed}; this pressing may differ slightly.`)}</p>}{cur.holo && <p>{holoText(cur, cur.holo)}</p>}{more && <p>{getLang() === 'zh' ? more : more.replaceAll('，', ', ')}</p>}{!!cur.assumed?.length && <p>{L(`资料未注明${cur.assumed.join('、')}，按常见规格显示`, `Not listed in the database: ${cur.assumed.map(tr).join(', ')}. Showing a typical value.`)}</p>}</div>}</div>
        {a.source !== 'archive' && <div className="all"><div className="bar"><h2><span role="status">{busy ? L('正在读取版本…', 'Loading pressings…') : a.guess === 'none' || a.guess === 'missed' ? '' : many(rows.length)}</span></h2>{!busy && lands.length > 1 && <select aria-label={L('国家', 'Country')} value={land} onChange={e => { setLand(e.target.value); setFull(false); }}><option value="">{L('国家', 'Country')}</option>{lands.map(v => <option key={v} value={v}>{countryName(v) || L('未知', 'Unknown')}</option>)}</select>}</div>
        {err && <p className="note bad" role="alert">{err}<button className="text" onClick={() => setAgain(n => n + 1)}>{L('再试一次', 'Try again')}</button></p>}
        {!busy && !err && !rows.length && <p className="note">{a.pressings.length ? L('没有符合条件的版本。', 'No pressings match.') : a.source === 'musicbrainz' ? L('MusicBrainz 上还没有登记这张专辑的黑胶版本。', 'MusicBrainz lists no vinyl pressings for this album.') : L('这张专辑没有登记黑胶版本。', 'No vinyl pressings are listed for this album.')}</p>}
        <ul className="versions" ref={grid}>{a.guess !== 'none' && a.guess !== 'missed' && [...groups].map(([k, l]) => { const p = l.find(x => x.id === picked?.id) ?? l[0], on = same === l, name = called(l, p); return <li key={k} data-id={p.id}><button aria-pressed={on} aria-label={[name, l.length > 1 ? many(l.length) : p.year].filter(Boolean).join(', ')} onClick={() => { choose(p.id); setFull(false); }} {...peek(p.id)}><DiscIcon pair p={p} a={a} size={72} /><span>{name}</span><small>{l.length > 1 ? many(l.length) : p.year || '—'}</small></button></li>; })}</ul>
        {same.length > 1 && <ul className="prints" aria-label={L('这种胶色的各个版本', 'Pressings in this color')}>{same.filter((p, i) => full || i < MORE || p.id === picked?.id).map(p => <li key={p.id}><button aria-pressed={picked?.id === p.id} onClick={() => choose(p.id)} {...peek(p.id)}><b>{p.year || '—'}</b><span>{countryName(p.country)}</span><span>{p.label} <em>{p.catno}</em></span><i>{detail(p).slice(0, 3).join(L('，', ', '))}</i></button></li>)}</ul>}
        {same.length > MORE && !full && <button className="text rest" onClick={() => setFull(true)}>{L(`全部 ${same.length} 个`, `Show all ${same.length}`)}</button>}
        {!busy && src === 'discogs' && <div className="fine"><Token onChange={() => setAgain(n => n + 1)} /></div>}</div>}
      </section></div></main>;
}
