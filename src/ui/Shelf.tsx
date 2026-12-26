import { Heart } from 'lucide-react';
import { readShelf, type ShelfItem } from '../catalog/shelf';
import { lookText } from '../catalog/terms';
import type { Album } from '../catalog/types';
import { L } from '../i18n';
import { Nav, Sleeve } from './bits';
import { useTitle } from './media';
// 只替前几张找备用封面，Apple 那边一分钟只让问二十来次
/** 点开先到专辑页，停在收藏的那个版本上。收藏的是哪一版要看得出来：彩胶露一点边，写上颜色 */
const tint = (x: ShelfItem) => { const l = x.pressing?.look; return l && l.style !== 'black' && x.src !== 'archive' ? lookText(l.text, true) : ''; };
const Row = ({ list }: { list: ShelfItem[] }) => <ul className="crate">{list.map((x, i) => { const a = { ...x, source: x.src, year: '', genre: '', pressings: [] } as Album; return <li key={x.src + x.id + x.pid}><a href={`#/album/${x.src}/${encodeURIComponent(x.id)}/${encodeURIComponent(x.pid)}`}><Sleeve a={a} p={x.pressing} out={tint(x) ? 0.28 : 0} seek={i < 8} /><strong>{x.title}</strong><span>{[x.artist, tint(x)].filter(Boolean).join(' · ')}</span></a></li>; })}</ul>;
export function Shelf() {
  useTitle(L('收藏', 'Collection')); const saved = readShelf('saved'), recent = readShelf('recent');
  return <main><Nav on="shelf" /><h1 className="title">{L('收藏', 'Collection')}</h1>
    {saved.length ? <Row list={saved} /> : <p className="note"><Heart />{L('在专辑页点心形，唱片就会放到这里。', 'Tap the heart on an album and it will show up here.')}</p>}
    {recent.length > 0 && <><h2 className="sub">{L('最近播放', 'Recently played')}</h2><Row list={recent} /></>}</main>;
}
