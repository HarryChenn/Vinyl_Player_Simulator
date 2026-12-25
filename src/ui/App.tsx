import { lazy, Suspense, useEffect, useState } from 'react';
import type { Source } from '../catalog';
import { L, useLang } from '../i18n';
import { again } from '../again';
import { Browse } from './Browse';
import { Shelf } from './Shelf';
import { AlbumPage } from './AlbumPage';
const Player = lazy(() => again(() => import('./Player')));

const read = () => location.hash.replace(/^#\/?/, '').split('/').map(decodeURIComponent);
export function App() {
  useLang();
  const [r, set] = useState(read);
  useEffect(() => { const f = () => { set(read()); if (!location.hash.startsWith('#/play')) scrollTo(0, 0); }; addEventListener('hashchange', f); return () => removeEventListener('hashchange', f); }, []);
  if (r[0] === 'album' && r[2]) return <AlbumPage key={r[1] + r[2]} src={r[1] as Source} id={r[2]} pid={r[3]} />;
  if (r[0] === 'play' && r[3]) return <Suspense fallback={<p className="note pad">{L('正在搬唱机…', 'Setting up the turntable…')}</p>}><Player src={r[1] as Source} id={r[2]} pid={r[3]} /></Suspense>;
  if (r[0] === 'shelf') return <Shelf />;
  return <Browse />;
}
