import { useEffect, useRef, useState } from 'react';
import { search, type Source } from '../catalog';
import { discogsToken } from '../catalog/discogs';
import type { Album } from '../catalog/types';
import { Cover, errText } from './bits';

const TABS: [Source, string][] = [['demo', '示例唱片'], ['musicbrainz', 'MusicBrainz'], ['discogs', 'Discogs']];
const memo = { src: 'demo' as Source, q: '', list: [] as Album[] };
export function Browse() {
  const [src, setSrc] = useState<Source>(memo.src), [q, setQ] = useState(memo.q), [list, setList] = useState<Album[]>(memo.list), [state, setState] = useState<'idle' | 'busy' | 'done' | string>(memo.list.length ? 'done' : 'idle'), [tok, setTok] = useState(discogsToken.get()), run = useRef(0);
  const go = async (s: Source, text: string) => { const id = ++run.current; Object.assign(memo, { src: s, q: text }); if (s === 'discogs' && !discogsToken.get()) { setList([]); setState('idle'); return; } setState('busy'); try { const r = await search(s, text); if (id !== run.current) return; memo.list = r; setList(r); setState(s !== 'demo' && !text.trim() ? 'idle' : 'done'); } catch (e) { if (id === run.current) { setList([]); setState(errText(e)); } } };
  useEffect(() => { if (src === 'demo') void go('demo', q); }, [q, src]);
  const pick = (s: Source) => { setSrc(s); setList([]); setState('idle'); if (s !== 'demo') void go(s, q); };
  return <main className="browse">
    <header><h1>黑胶模拟器</h1><p>挑一张唱片，挑一个版本，再亲手把它放上唱机。</p></header>
    <form className="search" onSubmit={e => { e.preventDefault(); void go(src, q); }}>
      <div className="tabs" role="tablist" aria-label="数据来源">{TABS.map(([k, n]) => <button type="button" role="tab" key={k} aria-selected={src === k} onClick={() => pick(k)}>{n}</button>)}</div>
      <div className="field"><input type="search" value={q} onChange={e => setQ(e.target.value)} placeholder={src === 'demo' ? '专辑、艺人、厂牌、胶色' : '专辑或艺人'} aria-label="搜索唱片" /><button className="primary">搜索</button></div>
    </form>
    {src === 'discogs' && <form className="token" onSubmit={e => { e.preventDefault(); discogsToken.set(tok); void go(src, q); }}><label>Discogs 个人 token<input type="password" value={tok} onChange={e => setTok(e.target.value)} autoComplete="off" /></label><button>保存</button><p>在 Discogs 的 Settings → Developers 里生成。只存在这台设备上。</p></form>}
    {state === 'busy' && <p className="note" role="status">正在翻箱子…</p>}
    {state === 'idle' && src !== 'demo' && <p className="note">输入专辑或艺人名，按回车搜索。</p>}
    {state === 'done' && !list.length && <p className="note">没有找到。换个写法，或试试另一个来源。</p>}
    {!['busy', 'idle', 'done'].includes(state) && <p className="note bad" role="alert">{state}</p>}
    <ul className="crate">{list.map(a => <li key={a.id}><a href={`#/album/${a.source}/${encodeURIComponent(a.id)}`}><Cover a={a} /><strong>{a.title}</strong><span>{a.artist}</span><small>{[a.year, a.genre, a.pressings.length ? `${a.pressings.length} 个版本` : ''].filter(Boolean).join(' · ')}</small></a></li>)}</ul>
    {src === 'demo' && <p className="fine">示例唱片的专辑、艺人和厂牌都是虚构的，乐曲由程序生成。</p>}
  </main>;
}
