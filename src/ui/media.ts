import { useEffect } from 'react';
import type { Album, Pressing, Track } from '../catalog/types';
import type { Stage, StageState } from '../scene/stage';
import { getLang, L } from '../i18n';

/** 标签页的标题；历史记录、书签里靠它认出是哪一页。不写就是网站的名字 */
export function useTitle(text = '') { const l = getLang(); useEffect(() => { document.title = text || L('黑胶模拟器', 'Vinyl Simulator'); return () => { document.title = L('黑胶模拟器', 'Vinyl Simulator'); }; }, [text, l]); }

/** 锁屏、耳机和键盘上的播放键，还有标签页的标题：放的是哪首、怎么停、怎么换 */
export function useMedia(st: Stage | null, a: Album | undefined, p: Pressing | undefined, t: Track | undefined, on: boolean, s: StageState | undefined) {
  const m = typeof navigator === 'undefined' ? undefined : navigator.mediaSession, title = t?.title, artist = t?.by || a?.artist, art = p?.coverUrl ?? a?.coverUrl;
  useEffect(() => {
    if (!st || !m) return; const l: [MediaSessionAction, () => void][] = [['play', () => st.resume()], ['pause', () => st.pause()], ['stop', () => st.stop()], ['nexttrack', () => st.nextTrack()], ['previoustrack', () => st.prevTrack()]];
    const set = (k: MediaSessionAction, f: (() => void) | null) => { try { m.setActionHandler(k, f); } catch { /* 这个浏览器没有这个键 */ } }; for (const [k, f] of l) set(k, f);
    return () => { for (const [k] of l) set(k, null); m.metadata = null; m.playbackState = 'none'; };
  }, [st, m]);
  useEffect(() => { if (m && title && typeof MediaMetadata !== 'undefined') m.metadata = new MediaMetadata({ title, artist: artist ?? '', album: a?.title ?? '', artwork: art ? [{ src: art }] : [] }); }, [m, title, artist, a, art]);
  useEffect(() => { if (m) m.playbackState = on ? 'playing' : title ? 'paused' : 'none'; }, [m, on, title]);
  const len = s?.clip?.len ?? (s && t ? s.plays[s.spot.track] : 0) ?? 0, at = s?.clip?.at ?? s?.spot.time ?? 0;
  useEffect(() => { if (!m || !on || !(len > 0)) return; try { m.setPositionState({ duration: len, position: Math.min(len, Math.max(0, at)) }); } catch { /* 旧浏览器 */ } /* 只在换歌、停放时报一次，中间它自己会走 */ }, [m, on, title, len]);
  useTitle(title && on ? `${title} · ${artist ?? ''}` : a && `${a.title} · ${a.artist}`);
}
