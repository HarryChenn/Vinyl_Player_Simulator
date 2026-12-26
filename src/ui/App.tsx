import { lazy, Suspense, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { Source } from '../catalog';
import { useLang } from '../i18n';
import { again } from '../again';
import { Browse } from './Browse';
import { Shared, Shelf } from './Shelf';
import { AlbumPage } from './AlbumPage';
import { Moving } from './bits';
import { arrive, restore } from './trail';
const Player = lazy(() => again(() => import('./Player')));

const read = () => location.hash.replace(/^#\/?/, '').split('/').map(decodeURIComponent);
export function App() {
  useLang();
  const [r, set] = useState(read), back = useRef(0);
  useEffect(() => { arrive(); const f = () => { back.current = arrive(); set(read()); if (!location.hash.startsWith('#/play')) scrollTo(0, 0); }; addEventListener('hashchange', f); return () => removeEventListener('hashchange', f); }, []);
  // 退回专辑页、收藏时还在原来的位置；找唱片那页自己会记
  useLayoutEffect(() => { const y = back.current; back.current = 0; if (y && (r[0] === 'album' || r[0] === 'shelf' || r[0] === 'by')) return restore(y); }, [r]);
  if (r[0] === 'album' && r[2]) return <AlbumPage key={r[1] + r[2]} src={r[1] as Source} id={r[2]} pid={r[3]} />;
  if (r[0] === 'play' && r[3]) return <Suspense fallback={<Moving />}><Player src={r[1] as Source} id={r[2]} pid={r[3]} /></Suspense>;
  if (r[0] === 'shelf') return r[1] ? <Shared key={r[1]} data={r[1]} /> : <Shelf />;
  return r[0] === 'by' && r[1]?.trim() ? <Browse key={r[1]} who={r[1].trim()} /> : <Browse key="" />;
}
