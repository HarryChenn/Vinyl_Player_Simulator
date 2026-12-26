import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { matchPick, searchOnline, spareCovers } from '../catalog';
import { addCovers, discogsQuery, type Entry, find, fold, GENRES, isBy, keep, loadAll, loadMore, state, useAll } from '../catalog/all';
import { loadCovers } from '../catalog/apple';
import { deepBy, deepMeta, findDeep, findSongs, type Song } from '../catalog/deep';
import { discogsToken, listCovers } from '../catalog/discogs';
import { joined, sounded, spelled } from '../catalog/near';
import { matchOld, OLD_KINDS, oldRecords } from '../catalog/old';
import { picks } from '../catalog/picks';
import type { Album } from '../catalog/types';
import { inYears, split, tongues } from '../catalog/words';
import { useTitle } from './media';
import { getLang, L, tr, useLang } from '../i18n';
import { Shuffle } from 'lucide-react';
import { Cover, errText, IconBtn, Nav, place, Sleeve, Token } from './bits';

/** 分类：全部、精选、能放整首的老唱片，其余是流派在 GENRES 里的位置 */
const TABS: ('all' | 'picks' | 'old' | number)[] = ['all', 'picks', 'old', 15, 16, 0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
/** 分类栏里用短一点的名字，一行放得下 */
const SHORT: Partial<Record<number, [string, string]>> = { 15: ['华语', 'Chinese pop'], 16: ['日本', 'Japanese pop'], 4: ['灵魂乐', 'Soul'], 7: ['民谣', 'Folk'], 11: ['影视', 'Screen'] };
const DECADES = [2020, 2010, 2000, 1990, 1980, 1970, 1960, 1950], STEP = 48;
const asked = new Set<string>(), short = (n: number) => new Intl.NumberFormat(getLang() === 'zh' ? 'zh-CN' : 'en', { notation: 'compact', maximumFractionDigits: 1 }).format(n);
/** 换个写法再找：of 是打进去的字，to 是猜的写法。same：只差空格或标点，排在前面；also：字面上也搜到几张，一起列 */
interface Fix { of: string; to: string; same: boolean; also: boolean; /** 是拼音认出来的 */ han: boolean; rows: Entry[] }
/** 看完一张退回来，还是原来的列表 */
const blank = (q: string) => ({ tab: 'all' as typeof TABS[number], q, dec: '', n: STEP, pk: [] as Album[], more: [] as Album[], deep: [] as Entry[], tunes: { of: '', l: [] as Song[] }, fix: undefined as Fix | undefined, old: [] as Album[], kind: '' }), memos = new Map<string, ReturnType<typeof blank>>();
/** who：从唱片上点了艺人名字来的，列出他的唱片；改了搜索框里的字就是平常的搜索 */
export function Browse({ who = '' }: { who?: string }) {
  useLang(); const [memo] = useState(() => { const m = memos.get(who) ?? blank(who); memos.set(who, m); return m; });
  const all = useAll(), [tab, setTab] = useState(memo.tab), [q, setQ] = useState(memo.q), [dec, setDec] = useState(memo.dec), [n, setN] = useState(memo.n), [pk, setPk] = useState(memo.pk), [more, setMore] = useState(memo.more), [deep, setDeep] = useState(memo.deep), [tunes, setTunes] = useState(memo.tunes), [fix, setFix] = useState(memo.fix), [old, setOld] = useState(memo.old), [lost, setLost] = useState(false), [kind, setKind] = useState(memo.kind), [total, setTotal] = useState(0), [net, setNet] = useState(''), [fin, setFin] = useState(''), [tok, setTok] = useState(!!discogsToken.get()), run = useRef(0), timer = useRef(0), end = useRef<HTMLDivElement>(null);
  Object.assign(memo, { tab, q, dec, n, pk, more, deep, tunes, fix, old, kind });
  useEffect(() => { const meta = deepMeta(); void loadAll(meta); let on = true; void meta.then(m => { if (on && m) setTotal(m.total); }, () => {}); void picks().then(l => { if (on) setPk(l); void loadCovers(l).then(() => { if (on) setPk([...l]); }); }); return () => { on = false; }; }, []);
  useLayoutEffect(() => { if (place.y && !who) scrollTo(0, place.y); }, []); const leave = () => { if (!who) place.y = scrollY; place.song = ''; };
  useTitle(who && tongues(who)[0]); const text = q.trim(), by = !!who && text === who, aged = !text && tab === 'old';
  // 老唱片的名单点开这一类、或开始搜索时才取
  const fetchOld = () => { setLost(false); oldRecords().then(setOld, () => setLost(true)); };
  useEffect(() => { if ((aged || text.length > 1) && !old.length) fetchOld(); }, [aged, text]);
  // 目录里有的马上出来，接着翻分片名单；停下来不打字了，再到数据库里找，顺便配上封面
  const deeper = async (t: string, put?: (l: Entry[]) => void) => {
    if (!by) return keep(await findDeep(t, undefined, l => put?.(keep(l))).catch(() => []));
    const ids = new Set<string>(), l = await Promise.all(tongues(t).map(x => deepBy(x, y => put?.(keep(y))).catch(() => []))); return keep(l.flat().filter(e => !ids.has(e.a.id) && ids.add(e.a.id)));
  };
  const known = async (id: number) => {
    // 歌曲排在唱片上面，两样都有了才一起露出来，免得把正在看的往下推
    const songs = by ? Promise.resolve([]) : findSongs(text).catch(() => []), show = async (part: Entry[]) => { const l = await songs; if (id !== run.current) return; setTunes({ of: text, l }); if (part.length) setDeep(part); };
    const rows = await deeper(text, l => void show(l)); await show(rows); await loadAll(deepMeta()); if (id !== run.current || by) return rows; const near = joined(state.list, text), hot = find(state.list, text), found = Math.max(rows.length, hot.length, pk.filter(x => matchPick(x, text)).length), said = near || found > 12 ? '' : await sounded(text, found > 0).catch(() => ''),
      // 拼错了又碰巧搜到几张冷门的（micheal jackson、madona）：没有艺人叫这个，改对了又正好是一位有名的，也列出来
      typo = near || said || hot.length > 3 || rows.filter(e => isBy(e.a, text)).length > 3 ? '' : spelled(state.list, text), to = near || said || (!found || state.list.slice(0, 6000).some(e => e.a.artist === typo) ? typo : ''), more = to ? await deeper(to) : [];
    if (id === run.current) setFix(to ? { of: text, to, same: !!near, also: !near && found > 0, han: !!said, rows: more } : undefined); return rows;
  };
  const online = async () => { clearTimeout(timer.current); const id = ++run.current; if (text.length < 2 && !/[^\x00-\x7f]/.test(text)) return; setNet('busy'); const rows = await known(id); if (id !== run.current) return; setDeep(rows);
    // 打的正好是一位艺人的名字，前面这些又没列完：把他其余的唱片接在后面
    if (!by && rows.length > 60 && rows.some(e => isBy(e.a, text))) void deepBy(text).then(l => { if (id === run.current) { const had = new Set(rows.map(e => e.a.id)); setDeep([...rows, ...keep(l.filter(e => !had.has(e.a.id)))]); } }, () => {});
    const s = split(text), ask = s.name && s.years.length && !rows.some(e => s.years.every(y => fold(e.a.title).includes(y.word))) ? s.name : joined(state.list, text) || text; try { await searchOnline(by ? tongues(text)[0] : ask, l => { if (id !== run.current) return false; setMore(l); return true; }, rows); if (id === run.current) { setNet(''); setFin(text); } } catch (e) { if (id === run.current) { setNet(errText(e)); setFin(text); } } };
  const first = useRef(true);
  useEffect(() => { if (first.current) { first.current = false; if (!text || memo.more.length) return; } const id = ++run.current; setMore([]); setNet(''); if (!text) { setDeep([]); setFix(undefined); return; } timer.current = window.setTimeout(() => { void known(id).then(l => { if (id === run.current) setDeep(l); }); timer.current = window.setTimeout(() => void online(), 600); }, 200); return () => clearTimeout(timer.current); }, [text, tok]);
  const { list, guess } = useMemo(() => {
    const mine = new Map(pk.map(a => [a.id, a])), rest = (l: Album[]) => l.filter(a => !mine.has(a.id)); let l: Album[], guess = false;
    if (by) { const ids = new Set<string | undefined>(); l = [...pk.filter(a => isBy(a, text)), ...all.list.filter(e => isBy(e.a, text)).map(e => e.a), ...deep.map(e => e.a), ...[...more, ...old].filter(a => isBy(a, text))].map(a => mine.get(a.id) ?? a).filter(x => { if (ids.has(x.id) || x.mb && ids.has(x.mb)) return false; ids.add(x.id); if (x.mb) ids.add(x.mb); return true; }); }
    else if (text) {
      const look = (t: string, d: Entry[]) => find(all.list, t, d).map(x => mine.get(x.id) ?? x), { years } = split(text), f = fix?.of === text ? fix : undefined, near = f ? look(f.to, f.rows) : [], words = fold(text).split(' ').filter(Boolean), ids = new Set<string | undefined>();
      const got = [...f?.same ? near : [], ...pk.filter(x => matchPick(x, text)), ...look(text, deep), ...more.filter(x => inYears(years, fold(x.title), x.year)), ...words.length ? old.filter(x => matchOld(x, words)) : []]; l = (f?.also ? got.filter(x => isBy(x, text)).length > (f.han ? 3 : 0) ? [...got, ...near] : [...near, ...got] : got.length ? got : near).filter(x => { if (ids.has(x.id) || x.mb && ids.has(x.mb)) return false; ids.add(x.id); if (x.mb) ids.add(x.mb); return true; }); guess = !!f && !got.length && !!near.length;
    }
    else if (tab === 'picks') l = pk; else if (tab === 'old') return { list: kind ? old.filter(a => a.genre === kind) : old, guess }; else if (tab === 'all') l = [...pk, ...rest(all.list.map(e => e.a))]; else l = all.list.filter(e => e.bits >> tab & 1).map(e => mine.get(e.a.id) ?? e.a);
    return { list: dec ? l.filter(a => dec === '1950' ? a.year && +a.year < 1960 : +a.year >= +dec && +a.year < +dec + 10) : l, guess };
  }, [text, tab, dec, pk, all, more, deep, fix, old, kind]);
  // 按分类、年代筛，或真的翻到底了，才去取排在后面的五万张
  useEffect(() => { if (all.part && !all.bad && !text && tab !== 'picks' && tab !== 'old' && (dec || tab !== 'all' || n >= list.length)) loadMore(); }, [all, text, tab, dec, n]);
  // 搜完以后，排在前面还没有封面的再去补一次
  useEffect(() => { if (!fin || fin !== text || tok) return; void spareCovers(list.slice(0, 24)).then(ok => { if (ok) setMore(l => [...l]); }, () => {}); }, [fin]);
  // 连了 Discogs 时，翻到哪里就把那一段的备用封面取来
  useEffect(() => { if (!tok || text || typeof tab !== 'number' || !all.done) return; for (let p = 1; p <= Math.ceil(n / 100); p++) for (const c of discogsQuery(tab)) { const k = `${c}/${p}`; if (asked.has(k)) continue; asked.add(k); listCovers(c, p).then(addCovers, () => asked.delete(k)); } }, [tok, text, tab, all.done, n]);
  useEffect(() => { const el = end.current; if (!el || n >= list.length) return; const o = new IntersectionObserver(e => { if (e.some(x => x.isIntersecting)) setN(k => k + STEP); }, { rootMargin: '1400px' }); o.observe(el); return () => o.disconnect(); }, [list, n]);
  // 从眼下这一类里抽；名单按收藏人数排，越靠前越容易抽到
  const lucky = () => { const a = list[Math.floor(list.length * Math.random() ** (list.length > 500 ? 2.2 : 1))]; leave(); location.hash = `#/album/${a.source}/${encodeURIComponent(a.id)}`; };
  const name = (t: typeof tab) => t === 'all' ? L('全部', 'All') : t === 'picks' ? L('精选', 'Picks') : t === 'old' ? L('整首', 'Full songs') : SHORT[t] ? L(...SHORT[t]) : tr(GENRES[t]), count = list.length.toLocaleString(getLang() === 'zh' ? 'zh-CN' : 'en'), waiting = aged ? !old.length && !lost : !all.done && tab !== 'picks', whole = !text && tab === 'all' && !dec && total > list.length;
  return <main><Nav on="find" /><h1 className="sr">{L('找唱片', 'Find records')}</h1>
    <form className="search" role="search" onSubmit={e => { e.preventDefault(); (document.activeElement as HTMLElement | null)?.blur(); void online(); }}>
      <input type="search" value={q} onChange={e => { setQ(e.target.value); setTab('all'); setN(STEP); }} placeholder={L('唱片、艺人或歌名', 'Album, artist or song')} aria-label={L('搜索唱片、艺人或歌曲', 'Search albums, artists or songs')} />
      <div className="tabs" role="tablist" aria-label={L('分类', 'Categories')} onKeyDown={e => { const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0, l = [...e.currentTarget.children] as HTMLElement[], i = l.indexOf(document.activeElement as HTMLElement); if (d && i >= 0) { e.preventDefault(); l[(i + d + l.length) % l.length].focus(); } }}>{TABS.map(t => <button type="button" role="tab" key={t} tabIndex={tab === t ? 0 : -1} aria-selected={!text && tab === t} onClick={() => { setTab(t); setQ(''); setN(STEP); }}>{name(t)}</button>)}</div>
    </form>
    {text && tunes.of === text && tunes.l.length > 0 && <section className="tunes"><h2>{L('歌曲', 'Songs')}</h2><ul>{tunes.l.map(x => <li key={x.a.id + x.title}><a href={`#/album/discogs/${x.a.id}`} onClick={() => { leave(); place.song = x.title; }}><Cover a={x.a} size={160} seek="slow" /><span><strong>{x.title}</strong><small>{tongues(x.artist)[0]} · {tongues(x.a.title)[0]}</small></span></a></li>)}</ul></section>}
    <div className="bar"><h2><span role="status">{waiting && !list.length ? L('正在取目录…', 'Loading the catalog…') : waiting ? L('正在取其余的唱片…', 'Loading the rest…') : whole ? L(`${short(total).replace(/(\D)$/, ' $1')}张`, `${short(total)} records`) : L(`${count} 张`, `${count} ${list.length === 1 ? 'record' : 'records'}`)}</span></h2>{aged ? <select aria-label={L('流派', 'Genre')} value={kind} onChange={e => { setKind(e.target.value); setN(STEP); }}><option value="">{L('流派', 'Genre')}</option>{OLD_KINDS.map(k => <option key={k} value={k}>{tr(k)}</option>)}</select> : <select aria-label={L('年代', 'Decade')} value={dec} onChange={e => { setDec(e.target.value); setN(STEP); }}><option value="">{L('年代', 'Decade')}</option>{DECADES.map(d => <option key={d} value={d}>{d === 1950 ? L('1950 年代及更早', '1950s and earlier') : L(`${d} 年代`, `${d}s`)}</option>)}</select>}{!text && list.length > 1 && <IconBtn label={L('随便来一张', 'Surprise me')} onClick={lucky}><Shuffle /></IconBtn>}</div>
    {aged && <p className="lead">{L('这里的唱片能从头放到尾。都是 1925 年中以前的 78 转，录音在美国已进入公有领域。录音和标芯照片来自 Internet Archive。', 'These records play from start to finish. All are 78s from before mid-1925, and the recordings are in the public domain in the United States. Recordings and label photos come from the Internet Archive.')}</p>}
    {!guess && fix?.also && fix.of === text && <p className="note guess">{L('也列出了', 'Also showing')}<button className="text" onClick={() => setQ(fix.to)}>{fix.to}</button></p>}
    {guess && fix && <p className="note guess">{L(`没有“${text}”，下面是`, `Nothing for “${text}”. Showing`)}<button className="text" onClick={() => setQ(fix.to)}>{fix.to}</button></p>}
    <ul className="crate" onClick={leave}>{list.slice(0, n).map(a => <li key={a.source + a.id}><a href={`#/album/${a.source}/${encodeURIComponent(a.id)}`}><Sleeve seek={tok ? undefined : 'slow'} a={a} p={a.pressings.find(p => p.id === a.star) ?? a.pressings.find(p => p.look.style !== 'black') ?? a.pressings[0]} /><strong>{a.title}</strong><span>{a.artist}{a.kind && ` · ${a.kind === 's' ? L('单曲', 'Single') : 'EP'}`}</span></a></li>)}</ul>
    <div ref={end} />
    {aged && lost && <p className="note bad" role="alert">{L('名单没有取到。', 'The list did not load.')}<button className="text" onClick={fetchOld}>{L('再试一次', 'Try again')}</button></p>}
    {all.bad && tab !== 'picks' && !aged && <p className="note bad" role="alert">{L('目录没有取到。', 'The catalog did not load.')}<button className="text" onClick={() => all.part ? loadMore() : void loadAll(deepMeta())}>{L('再试一次', 'Try again')}</button></p>}
    {text && net === 'busy' && <p className="note" role="status">{L(`正在 ${tok ? 'Discogs' : 'MusicBrainz'} 里找更多…`, `Searching ${tok ? 'Discogs' : 'MusicBrainz'} for more…`)}</p>}
    {text && net && net !== 'busy' && <p className="note bad" role="alert">{net}</p>}
    {text && !net && !list.length && <p className="note">{L('没有找到。换个写法，或只搜艺人。', 'Nothing found. Try another spelling, or just the artist.')}</p>}
    {n >= list.length && !waiting && !aged && <div className="fine foot"><p>{L('唱片资料来自 Discogs 每月公开的数据，按收藏人数排列。封面来自 Cover Art Archive 和 Apple Music，30 秒试听来自 Apple Music，整首由 YouTube 播放。', 'Record data comes from the monthly Discogs data release, sorted by how many members own each album. Covers from Cover Art Archive and Apple Music; 30-second previews from Apple Music; full songs from YouTube.')}</p><Token onChange={() => setTok(!!discogsToken.get())} /></div>}
  </main>;
}
