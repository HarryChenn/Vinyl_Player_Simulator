import { Check, Heart, HeartPlus, Share } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { missing, openShelf, packShelf, readShelf, takeAll, type ShelfItem } from '../catalog/shelf';
import { lookText } from '../catalog/terms';
import type { Album } from '../catalog/types';
import { L } from '../i18n';
import { IconBtn, Nav, Sleeve } from './bits';
import { useTitle } from './media';
// 只替前几张找备用封面，Apple 那边一分钟只让问二十来次
/** 点开先到专辑页，停在收藏的那个版本上。收藏的是哪一版要看得出来：彩胶露一点边，写上颜色 */
const tint = (x: ShelfItem) => { const l = x.pressing?.look; return l && l.style !== 'black' && x.src !== 'archive' ? lookText(l.text, true) : ''; };
const Row = ({ list }: { list: ShelfItem[] }) => <ul className="crate">{list.map((x, i) => { const a = { ...x, source: x.src, year: '', genre: '', pressings: [] } as Album; return <li key={x.src + x.id + x.pid}><a href={`#/album/${x.src}/${encodeURIComponent(x.id)}/${encodeURIComponent(x.pid)}`}><Sleeve a={a} p={x.pressing} out={tint(x) ? 0.28 : 0} seek={i < 8} /><strong>{x.title}</strong><span>{[x.artist, tint(x)].filter(Boolean).join(' · ')}</span></a></li>; })}</ul>;
/** 收藏的链接：手机上叫出系统的分享，电脑上复制。链接要先备好，点下去那一刻才来得及复制 */
function Send({ list }: { list: ShelfItem[] }) {
  const [url, setUrl] = useState(''), [ok, setOk] = useState(false), label = L('分享收藏的链接', 'Share a link to this collection');
  useEffect(() => { let on = true; packShelf(list).then(s => { if (on) setUrl(`${location.href.split('#')[0]}#/shelf/${s}`); }, () => {}); return () => { on = false; }; }, [list]);
  useEffect(() => { if (!ok) return; const t = setTimeout(() => setOk(false), 2600); return () => clearTimeout(t); }, [ok]);
  const go = () => { if (navigator.share && matchMedia('(pointer:coarse)').matches) return void navigator.share({ title: L('我的黑胶收藏', 'My vinyl collection'), url }).catch(() => {}); void navigator.clipboard.writeText(url).then(() => setOk(true), () => prompt(label, url)); };
  return <>{url && <IconBtn label={label} onClick={go}>{ok ? <Check /> : <Share />}</IconBtn>}<span className="said" role="status">{ok && L('链接已复制', 'Link copied')}</span></>;
}
export function Shelf() {
  useTitle(L('收藏', 'Collection')); const [saved] = useState(() => readShelf('saved')), [recent] = useState(() => readShelf('recent'));
  return <main><Nav on="shelf" /><div className="topline"><h1 className="title">{L('收藏', 'Collection')}</h1>{saved.length > 0 && <Send list={saved} />}</div>
    {saved.length ? <Row list={saved} /> : <p className="note"><Heart />{L('在专辑页点心形，唱片就会放到这里。', 'Tap the heart on an album and it will show up here.')}</p>}
    {recent.length > 0 && <><h2 className="sub">{L('最近播放', 'Recently played')}</h2><Row list={recent} /></>}</main>;
}
/** 打开别人发来的收藏（或者自己从另一台设备带过来的）：先看，想要再一次收下 */
export function Shared({ data }: { data: string }) {
  useTitle(L('分享的收藏', 'Shared collection')); const [list, setList] = useState<ShelfItem[]>(), fresh = useMemo(() => missing(list ?? []), [list]);
  useEffect(() => { let on = true; openShelf(data).catch(() => []).then(l => { if (on) setList(l); }); return () => { on = false; }; }, [data]);
  const label = L('全部加入我的收藏', 'Add all to my collection'), n = list?.length ?? 0;
  if (!list) return <main><Nav on="shelf" /></main>;
  return <main><Nav on="shelf" /><div className="topline"><h1 className="title">{L('分享的收藏', 'Shared collection')}</h1></div>
    {n ? <><div className="pick">{fresh.length > 0 && <button className="go" aria-label={label} title={label} onClick={() => { takeAll(list); location.hash = '#/shelf'; }}><HeartPlus /></button>}<span className="said">{fresh.length ? L(`${n} 张唱片`, `${n} record${n > 1 ? 's' : ''}`) + (fresh.length < n ? L(`，其中 ${n - fresh.length} 张你已经有了`, `, ${n - fresh.length} already in yours`) : '') : L(`${n} 张唱片，都在你的收藏里了`, `${n} record${n > 1 ? 's' : ''}, all in your collection already`)}</span></div><Row list={list} /></>
      : <p className="note">{L('这个链接不完整，打不开。请对方重新发一次。', 'This link is incomplete. Ask for it to be sent again.')}</p>}</main>;
}
