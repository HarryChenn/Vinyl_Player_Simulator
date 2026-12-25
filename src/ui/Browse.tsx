import { useEffect, useRef, useState } from 'react';
import { search, type Source } from '../catalog';
import { loadCovers } from '../catalog/apple';
import { discogsToken } from '../catalog/discogs';
import type { Album } from '../catalog/types';
import { L, useLang } from '../i18n';
import { errText, Nav, Sleeve } from './bits';

const tabs = (): [Source, string][] => [['picks', L('精选', 'Picks')], ['musicbrainz', 'MusicBrainz'], ['discogs', 'Discogs']];
const memo = { src: 'picks' as Source, q: '', list: [] as Album[] };
export function Browse() {
  useLang();
  const [src, setSrc] = useState<Source>(memo.src), [q, setQ] = useState(memo.q), [list, setList] = useState<Album[]>(memo.list), [state, setState] = useState<'idle' | 'busy' | 'done' | string>(memo.list.length ? 'done' : 'idle'), [tok, setTok] = useState(discogsToken.get()), [saved, setSaved] = useState(!!discogsToken.get()), [edit, setEdit] = useState(false), [, setCov] = useState(0), run = useRef(0);
  const go = async (s: Source, text: string) => { const id = ++run.current; Object.assign(memo, { src: s, q: text }); if (s === 'discogs' && !discogsToken.get()) { setList([]); setState('idle'); return; } setState('busy'); try { const r = await search(s, text); if (id !== run.current) return; memo.list = r; setList(r); setState(s !== 'picks' && !text.trim() ? 'idle' : 'done'); } catch (e) { if (id === run.current) { setList([]); setState(errText(e)); } } };
  useEffect(() => { if (src === 'picks') void go('picks', q); }, [q, src]);
  useEffect(() => { void search('picks', '').then(loadCovers).then(() => setCov(n => n + 1)); }, []);
  const pick = (s: Source) => { setSrc(s); setList([]); setState('idle'); if (s !== 'picks') void go(s, q); };
  return <main><Nav on="find" />
    <form className="search" onSubmit={e => { e.preventDefault(); void go(src, q); }}>
      <input type="search" value={q} onChange={e => setQ(e.target.value)} placeholder={src === 'picks' ? L('想听哪张唱片', 'What shall we play?') : L('专辑或艺人', 'Album or artist')} aria-label={L('搜索唱片', 'Search records')} />
      <div className="tabs" role="tablist" aria-label={L('数据来源', 'Source')}>{tabs().map(([k, n]) => <button type="button" role="tab" key={k} aria-selected={src === k} onClick={() => pick(k)}>{n}</button>)}</div>
    </form>
    {src === 'discogs' && (!saved || edit) && <form className="token" onSubmit={e => { e.preventDefault(); discogsToken.set(tok); setSaved(!!tok.trim()); setEdit(false); void go(src, q); }}><label htmlFor="tok">{L('Discogs 个人 token', 'Discogs personal token')}</label><div><input id="tok" type="password" value={tok} onChange={e => setTok(e.target.value)} autoComplete="off" /><button className="primary">{L('保存', 'Save')}</button></div><p>{L('在 Discogs 的 Settings → Developers 里生成，只存在这台设备上。', 'Create one in Discogs under Settings → Developers. It stays on this device.')}</p></form>}
    {src === 'discogs' && saved && !edit && <button className="text" onClick={() => setEdit(true)}>{L('更换 token', 'Change token')}</button>}
    {state === 'busy' && <p className="note" role="status">{L('正在找…', 'Searching…')}</p>}
    {state === 'idle' && src !== 'picks' && (src !== 'discogs' || saved) && <p className="note">{L('输入专辑或艺人名，按回车搜索。', 'Type an album or artist and press Enter.')}</p>}
    {state === 'done' && !list.length && <p className="note">{L('没有找到。换个写法，或试试另一个来源。', 'Nothing found. Try another spelling or source.')}</p>}
    {!['busy', 'idle', 'done'].includes(state) && <p className="note bad" role="alert">{state}</p>}
    <ul className="crate">{list.map(a => <li key={a.id}><a href={`#/album/${a.source}/${encodeURIComponent(a.id)}`}><Sleeve a={a} p={a.pressings.find(p => p.id === a.star) ?? a.pressings.find(p => p.look.style !== 'black') ?? a.pressings[0]} /><strong>{a.title}</strong><span>{a.artist}</span></a></li>)}</ul>
    {src === 'picks' && <p className="fine">{import.meta.env.MODE === 'artifact' ? L('版本资料来自 Discogs。这个试玩页不能连外网，所以没有真封面和试听；播放页的“曲目”里可以放自己的音频。', 'Pressing data from Discogs. This preview page cannot reach other sites, so real covers and song previews are missing. You can add your own audio under Tracks in the player.') : L('版本资料来自 Discogs，封面和 30 秒试听来自 Apple Music。', 'Pressing data from Discogs. Covers and 30-second previews from Apple Music.')}</p>}
  </main>;
}
