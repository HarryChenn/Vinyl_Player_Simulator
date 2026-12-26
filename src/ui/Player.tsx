import type React from 'react';
import { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ExternalLink, Heart, Library, Lightbulb, ListMusic, MonitorPlay, Play, Plus, RotateCw, SkipForward, Square, SwitchCamera, Turntable, Volume2, X } from 'lucide-react';
import { getAlbum, getPressing, type Source } from '../catalog';
import type { Album, Pressing } from '../catalog/types';
import { loadCovers, loadPreviews, untitled } from '../catalog/apple';
import { picks } from '../catalog/picks';
import { audioOnly, filesIn, lengthOf, listFrom, planFiles, restoreAudio, saveAudio, saveList, saveLong, spread } from '../catalog/localAudio';
import { fetchFull } from '../catalog/old';
import { addRecent, isSaved, readShelf, toggleSaved } from '../catalog/shelf';
import { deepVideos } from '../catalog/deep';
import { fmt } from '../audio/groove';
import { consent } from '../audio/tube';
import { Stage, type Cue, type StageState, type View } from '../scene/stage';
import { carried, carry, fetchModels } from '../scene/models';
import { deckName, savedTurntable, TURNTABLES } from '../scene/turntables';
import { caa } from '../catalog/all';
import { credits, nobody, tongues } from '../catalog/words';
import { L, tr, useLang } from '../i18n';
import { useMedia } from './media';
import { Cover, errText, IconBtn, Moving, place, rpmText, useOnline } from './bits';
import { leave } from './trail';

const VIEWS: View[] = ['auto', 'top', 'needle'];
const THUMB = import.meta.glob<string>('./tt/*.webp', { eager: true, query: '?url', import: 'default' });
const spinText = (r: number) => L(`${rpmText(r)} 转`, `${rpmText(r)} rpm`);

/** 还没进唱机页就先把模型取下来 */
function Haul({ done }: { done: boolean }) { const [part, set] = useState(0); useEffect(() => { if (done) return set(1); const t = setInterval(() => set(carried()), 150); return () => clearInterval(t); }, [done]); return <Moving done={done} part={part} />; }
export const warm = () => fetchModels(savedTurntable().id);

export default function Player({ src, id, pid }: { src: Source; id: string; pid: string }) {
  useLang();
  const host = useRef<HTMLDivElement>(null), [st, setSt] = useState<Stage | null>(null), [a, setA] = useState<Album>(), [p, setP] = useState<Pressing>(), [s, setS] = useState<StageState>(), [err, setErr] = useState(''), [seek, setSeek] = useState(false), [lost, setLost] = useState(false), [part, setPart] = useState(0), [again, setAgain] = useState(0), [panel, setPanel] = useState<'' | 'tracks' | 'table' | 'crate'>(''), [msg, setMsg] = useState(''), [store, setStore] = useState(''), [ready, setReady] = useState(false), [full, setFull] = useState(consent.get), [vids, setVids] = useState(0), [open, setOpen] = useState(false), [, setKept] = useState(0), tube = useRef<HTMLDivElement>(null);
  // 房间和唱机只搭一次；换唱片时留着，只换手里那张
  useEffect(() => {
    let on = true, x: Stage; carry(); try { x = new Stage(host.current!); } catch { setErr(L('这个浏览器打不开 3D（WebGL）。换一个浏览器，或打开硬件加速。', 'This browser cannot show 3D (WebGL). Try another browser or turn on hardware acceleration.')); return; }
    setSt(x); if (import.meta.env.DEV || location.search.includes('debug')) (window as unknown as { stage: Stage }).stage = x; const un = x.subscribe(v => { if (on) setS(v); });
    return () => { on = false; un(); x.dispose(); setSt(null); };
  }, []);
  useOnline(!!err && !!st, () => setAgain(n => n + 1));
  const want = useRef<typeof place.cue>(undefined);
  useEffect(() => {
    if (!st) return; let on = true; const x = st, quit = new AbortController(); setPart(0); setErr(''); setStore(''); setMsg(''); setReady(false); setSeek(false); setLost(false); setVids(0);
    // 在专辑页点了某一首进来的：直接上唱机，针落到那首
    if (place.cue) want.current = place.cue; place.cue = undefined; const cue = want.current?.pid === pid ? want.current : undefined, start = (pr: Pressing) => { want.current = undefined; if (cue && pr.sides[cue.side]?.tracks[cue.track]) void x.playAt(cue.side, cue.track, true); };
    (async () => {
      const get = async () => { const al = await getAlbum(src, id, again > 0); return [al, await getPressing(al, pid)] as const; }, [[al, pr]] = await Promise.all([get(), x.away()]); if (!on) return; const art = al.source === 'picks' ? Promise.race([picks().then(loadCovers), new Promise(r => setTimeout(r, 3500))]) : null; await restoreAudio(`${src}/${id}`, pr, untitled(pr)).catch(() => {}); await art; if (!on) return; setA(al); setP(pr); setReady(false); addRecent(al, pr); setSeek(true);
      if (al.source === 'archive') {
        x.coming = true; const full = (async () => { for (const [i, sd] of pr.sides.entries()) for (const [j, t] of sd.tracks.entries()) if (t.full && !t.audioUrl) { setPart(0); const u = await fetchFull(t, k => { if (on) setPart(k); }, quit.signal); if (!on) return; x.setTrackAudio(i, j, u); } })().then(() => true, () => false);
        await x.load(al, pr); if (!on) return; setS(x.state()); setReady(true); start(pr); const ok = await full; if (!on) return; x.coming = false; setSeek(false); setLost(!ok); return;
      }
      x.coming = true; const clips = loadPreviews(al, pr).catch(() => null), songs = pr.sides.flatMap(sd => sd.tracks);
      // 整首的视频：编号跟着版本资料一起存着，有就先记在曲目上；没写时长的也按它的长度刻槽
      const find = al.source === 'musicbrainz' ? undefined : await Promise.race([deepVideos(al.id).catch(() => undefined), new Promise<undefined>(ok => setTimeout(() => ok(undefined), 2500))]); if (!on) return;
      for (const t of songs) { t.video = find?.(t.title); if (t.video && t.assumed) t.duration = t.video.len; } setVids(songs.filter(t => t.video && (!t.audioUrl || t.clip)).length);
      // 唱片上没写时长的，等一等 Apple 上同一首的长度，槽宽和唱针走多久才对得上；不当成这一版的资料显示
      if (!untitled(pr) && songs.some(t => t.assumed && !t.video)) { const r = await Promise.race([clips, new Promise<null>(ok => setTimeout(() => ok(null), 2500))]); if (!on) return; let k = 0; for (const sd of pr.sides) for (const t of sd.tracks) { const n = r?.lens[k++]; if (n && t.assumed && !t.video) t.duration = n; } }
      await x.load(al, pr, al.source === 'picks' ? undefined : Promise.race([clips.then(r => r?.cover ?? (al.mb && caa(al.mb))), new Promise<string | undefined>(r => setTimeout(() => r(al.mb && caa(al.mb)), 3500))])); if (!on) return; setS(x.state()); setReady(true); start(pr); const r = await clips; if (!on) return; setSeek(false); if (r) apply(x, pr, r); else setLost(true); x.coming = false;
    })().catch(e => { if (on) { x.coming = false; setErr(errText(e)); } });
    return () => { on = false; x.coming = false; quit.abort(); };
  }, [st, src, id, pid, again]);
  useEffect(() => {
    if (!st) return;
    const f = (e: KeyboardEvent) => { const el = e.target as HTMLElement; if (e.key === 'Escape') setPanel(''); if (e.metaKey || e.ctrlKey || e.altKey || /^(INPUT|SELECT|TEXTAREA)$/.test(el.tagName)) return; /* 焦点停在刚点过的按钮上时，只有空格归它，换歌、音量照样管用 */ if (e.key === ' ' && el.closest('button,a')) return; const d = st.state().T >= 3; if (e.key === ' ') { e.preventDefault(); if (d && !st.deck.atRest) st.toggleCue(); else st.doNext(); } else if (e.key === 's' && d) st.toggleMotor(); else if (e.key === 'f') st.flipDisc(); else if (d && e.key === 'ArrowRight') st.nextTrack(); else if (d && e.key === 'ArrowLeft') st.prevTrack(); else if ((e.key === 'ArrowUp' || e.key === 'ArrowDown') && !el.closest('.panel')) { e.preventDefault(); st.nudge(e.key === 'ArrowUp' ? 0.05 : -0.05); } else if (/^[1-9]$/.test(e.key) && d && st.deck.groove?.bands[+e.key - 1]) { st.stopAuto(); st.cueTrack(+e.key - 1); } };
    addEventListener('keydown', f); return () => removeEventListener('keydown', f);
  }, [st]);
  // 放整首的小窗：同意过、这张又有视频才开；开了就留着，换唱片时不用重新连
  useEffect(() => { if (full === 'yes' && vids && ready) setOpen(true); else if (full !== 'yes') setOpen(false); }, [full, vids, ready]);
  useEffect(() => { if (!st || !open || !tube.current) return; st.setTube(tube.current); return () => st.setTube(null); }, [st, open]);
  useEffect(() => { st?.setOffer(full !== 'no'); }, [st, full]);
  const tubed = !!s?.tube && vids > 0, choose = (v: 'yes' | 'no') => { consent.set(v); setFull(v); st?.setOffer(v === 'yes'); if (v === 'yes') st?.goOn(); if (v === 'yes' && open) { setOpen(false); setTimeout(() => setOpen(true)); } };
  // 面板打开时，画面让到没被挡住的那一边；竖屏上小窗在上面，画面往下让；小屏幕上问要不要放整首的卡片也一样
  const asking = ready && !full && !panel && !!s?.offer && (s.down || s.offer.over);
  const box = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!st) return; const el = box.current, f = () => { const r = panel || innerWidth < 900 || innerHeight < 560 ? el?.getBoundingClientRect() : undefined, sheet = !!r && r.width > innerWidth * 0.9, top = tubed && innerWidth < 800 && innerHeight > 560 ? host.current?.parentElement?.querySelector('.tube')?.getBoundingClientRect().bottom ?? 0 : 0, low = tubed && innerWidth >= 800 && innerHeight > 560 ? 210 : -Math.max(0, top - 100); st.inset(r && !sheet ? innerWidth - r.left : 0, r && sheet ? innerHeight - r.top : low); }, o = new ResizeObserver(f); o.observe(host.current!); if (el) o.observe(el); f(); return () => o.disconnect();
  }, [st, panel, p, ready, tubed, asking]);
  const apply = (x: Stage, pr: Pressing, r: { urls: (string | undefined)[]; other?: boolean[]; link?: string }) => { let k = 0, n = 0; pr.sides.forEach((sd, i) => sd.tracks.forEach((t, j) => { const o = r.other?.[k], u = r.urls[k++]; if (u && !t.audioUrl) { x.setTrackAudio(i, j, u, true); t.other = o; n++; } })); if (r.link) setStore(r.link); return n; };
  const flash = (m: string) => { setMsg(m); setTimeout(() => setMsg(''), 4000); };
  const add = async (files: File[]) => {
    if (!files.length || !p || !st) return; const key = `${src}/${id}`, say = (m: string) => { flash(m); st.say(m); }; setMsg(L('正在读文件…', 'Reading files…'));
    const names = files.map(f => f.name), lens = await Promise.all(files.map(lengthOf));
    if (untitled(p) && files.length > p.sides.length) { const { sides, order } = listFrom(names, lens, Math.ceil(p.sides.length / 2)); let k = 0; try { await saveList(key, sides); for (const [i, x] of sides.entries()) for (const j of x.tracks.keys()) await saveAudio(key, i, j, files[order[k++]]); setAgain(n => n + 1); setPanel(''); } catch { say(L('这台设备存不下这些文件', 'These files could not be stored on this device')); } return; }
    const { long, songs } = planFiles(names, lens, p.sides), by = new Map<number, typeof long>(); for (const l of long) by.set(l.file, [...by.get(l.file) ?? [], l]);
    for (const [f, l] of by) { const url = URL.createObjectURL(files[f]); for (const x of l) { spread(p.sides[x.side], url, x.from, x.dur); st.relay(x.side); } void saveLong(key, files[f], l, p.sides).catch(() => {}); }
    for (const x of songs) { st.setTrackAudio(x.side, x.track, URL.createObjectURL(files[x.file])); void saveAudio(key, x.side, x.track, files[x.file]).catch(() => {}); }
    const n = songs.length, m = long.length; say([m && L(`配上 ${m} 整面`, `${m} full ${m === 1 ? 'side' : 'sides'} matched`), n && L(`配上 ${n} 首`, `${n} ${n === 1 ? 'track' : 'tracks'} matched`)].filter(Boolean).join(L('，', ', ')) || L('没有配上', 'Nothing matched')); setStore('');
  };
  // 文件、文件夹直接拖到唱机上
  const [over, setOver] = useState(false), drop = { onDragOver: (e: React.DragEvent) => { if (e.dataTransfer.types.includes('Files')) { e.preventDefault(); setOver(true); } }, onDragLeave: (e: React.DragEvent) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(false); }, onDrop: (e: React.DragEvent) => { if (!e.dataTransfer.types.includes('Files')) return; e.preventDefault(); setOver(false); void filesIn(e.dataTransfer).then(l => { if (l.length) void add(l); else st?.say(L('没有认出音频文件', 'No audio files found')); }); } };
  const previews = async () => {
    if (!a || !p || !st || seek) return; if (untitled(p)) return setAgain(x => x + 1); setMsg(L('正在找试听…', 'Looking for previews…')); setLost(false);
    try { const n = apply(st, p, await loadPreviews(a, p)); flash(n ? L(`找到 ${n} 首，每首约 30 秒`, `Found ${n}, about 30 seconds each`) : L('没有找到对得上的试听', 'No matching previews')); } catch { flash(L('连不上 Apple 的试听服务，稍后再试。', 'Could not reach Apple previews. Try again later.')); }
  };
  const T = s?.T ?? 0, onDeck = T >= 3, side = p?.sides[s?.sideIndex ?? 0], sound = side?.tracks.some(t => t.audioUrl || t.video && (s?.full || s?.tube && !seek)), old = src === 'archive', track = onDeck && s && s.spot.track >= 0 && s.down ? side?.tracks[s.spot.track] : undefined, running = !!s && (s.auto || (onDeck && (s.motor || !s.atRest)));
  const mine = TOUCH ? ['在曲目里可以换上自己的音频', 'You can add your own audio under Tracks'] : ['把自己的音频拖到唱机上就能放', 'Drop your own audio files on the turntable to play them'];
  const note = !s || !p ? '' : s.message || (s.buffering ? L('正在缓冲…', 'Buffering…') : '') || (s.offer?.over ? s.offer.none ? L('这首没有试听，可以用 YouTube 放整首', 'No preview for this one; YouTube has the full song') : L('试听放完了，可以接着放整首，或者选下一首', 'Preview finished. Play the full song from here, or pick another') : onDeck && !s.table.speeds.includes(p.rpm) ? L(`唱片是 ${spinText(p.spin ?? p.rpm)}，这台唱机没有这一档`, `${spinText(p.spin ?? p.rpm)} record: this turntable cannot play it`) : s.down && s.speed !== p.rpm ? L(`唱片是 ${spinText(p.rpm)}，现在是 ${spinText(s.speed)}`, `This record is ${spinText(p.rpm)}, playing at ${spinText(s.speed)}`) : (s.down || onDeck && s.auto && s.motor) && !sound && seek ? old ? L(`正在取整首录音… ${Math.floor(part * 100)}%`, `Loading the full recording… ${Math.floor(part * 100)}%`) : L('正在取试听…', 'Loading previews…') : s.down && !sound ? old ? L('录音没有取到，Internet Archive 没有回应。在曲目里点“再取一次”', 'The recording did not load; the Internet Archive did not respond. Tap “Try again” under Tracks') : untitled(p) ? L(`没查到这张的曲目，配不上试听。${mine[0]}`, `No track list found, so no previews. ${mine[1]}`) : lost ? L('Apple 的试听服务没有回应，稍后在曲目里点“30 秒试听”', 'Apple previews did not respond. Try “30-second previews” under Tracks later') : L(`Apple Music 上没有这一面的试听。${mine[0]}`, `Apple Music has no previews for this side. ${mine[1]}`) : '');
  useMedia(st, a, p, track ?? (s?.offer?.over || onDeck && s && !s.atRest ? side?.tracks[s.aim] : undefined), !!track, s);
  const view = s?.view ?? 'auto', toggle = (k: 'tracks' | 'table' | 'crate') => setPanel(panel === k ? '' : k);
  // 唱针底下的，或者正要落到的那首：小窗里的就是它
  const aimed = s && s.aim >= 0 ? side?.tracks[s.aim] : undefined, goOn = s?.offer?.none ? L('放整首', 'Play in full') : L('接着放整首', 'Keep playing');
  // 画面上看得到的进展，念给用读屏的人
  const at = Math.floor(T + 0.001), up = side && L(`${side.name} 面`, `side ${side.name}`), say = !ready || !s ? '' : track ? L(`正在播放 ${side!.name}${s.spot.track + 1} ${track.title}`, `Playing ${side!.name}${s.spot.track + 1}, ${track.title}`) : onDeck ? L(`唱片在唱盘上，${up}朝上${s.motor ? '，唱盘在转' : ''}`, `The record is on the platter, ${up} up${s.motor ? ', spinning' : ''}`) : at === 2 ? L(`唱片拿出来了，${up}朝前`, `The record is out, ${up} facing you`) : at === 1 ? L('内袋拿出来了', 'The inner sleeve is out') : L('封套拿在手里', 'You are holding the sleeve');
  return <div role="main" className={['player', s?.dark && 'dark', panel && 'open', tubed && 'tubed', s?.staged && 'staged'].filter(Boolean).join(' ')} data-t={T.toFixed(2)} data-zone={s?.spot.zone} {...drop}><div className="gl" ref={host} />
    {!err && <Haul done={!!s?.staged} />}
    {st && ready && <Overlay st={st} p={p!} onShelf={() => setPanel('crate')} />}
    <header role="group" aria-label={L('唱机页工具', 'Player tools')} className="top"><a className="ic" href={`#/album/${src}/${encodeURIComponent(id)}/${encodeURIComponent(pid)}`} onClick={e => { if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return; e.preventDefault(); leave(e.currentTarget.hash); }} aria-label={L('返回', 'Back')} title={L('返回', 'Back')}><ChevronLeft /></a>
      <div className="cluster">
        {s?.glow && <IconBtn label={L('开关灯', 'Lights')} on={s.dark} onClick={() => st!.toggleDark()}><Lightbulb /></IconBtn>}
        <IconBtn label={L('换视角', 'Change view')} onClick={() => st?.setView(view === 'free' ? 'auto' : VIEWS[(VIEWS.indexOf(view) + 1) % 3])}><SwitchCamera /></IconBtn>
        <IconBtn label={L('换唱片', 'Records')} on={panel === 'crate'} onClick={() => toggle('crate')}><Library /></IconBtn>
        <IconBtn label={L('换唱机', 'Turntables')} on={panel === 'table'} onClick={() => toggle('table')}><Turntable /></IconBtn>
        <IconBtn label={L('曲目', 'Tracks')} on={panel === 'tracks'} onClick={() => toggle('tracks')}><ListMusic /></IconBtn>
      </div></header>
    {err && <div className="sheet" role="alert"><p>{err}</p>{st && <button onClick={() => setAgain(n => n + 1)}><RotateCw />{L('再试一次', 'Try again')}</button>}</div>}
    {panel === 'crate' && <aside ref={box} className="panel" aria-label={L('换唱片', 'Records')}>
      <div className="head"><h2>{L('换一张', 'Pick another')}</h2><IconBtn label={L('关闭', 'Close')} onClick={() => setPanel('')}><X /></IconBtn></div>
      <Crate now={`${src}/${id}`} by={a?.artist} go={() => setPanel('')} />
    </aside>}
    {panel && panel !== 'crate' && p && s && <aside ref={box} className={panel === 'tracks' ? 'panel list' : 'panel'} aria-label={panel === 'table' ? L('换唱机', 'Turntables') : L('曲目', 'Tracks')}>
      <div className="head"><h2>{panel === 'table' ? L('唱机', 'Turntable') : L('曲目', 'Tracks')}</h2><IconBtn label={L('关闭', 'Close')} onClick={() => setPanel('')}><X /></IconBtn></div>
      {panel === 'table' ? <ul className="decks">{TURNTABLES.map(t => <li key={t.id}><button aria-pressed={s.table.id === t.id} aria-busy={s.fetching && s.table.id === t.id} className={t.speeds.includes(p.rpm) ? undefined : 'no'} onClick={() => void st!.setTurntable(t.id)}><img src={THUMB[`./tt/${t.id}.webp`]} alt="" width="320" height="220" /><span>{tr(t.name)}{!t.speeds.includes(p.rpm) && <small>{L(`没有 ${rpmText(p.rpm)} 转`, `No ${rpmText(p.rpm)} rpm`)}</small>}</span></button></li>)}</ul> : <>
        <Songs p={p} s={s} play={(i, j) => void st!.playAt(i, j)} />
        <label className="vol"><Volume2 aria-label={L('音量', 'Volume')} /><input type="range" min="0" max="1" step="0.01" value={s.volume} onChange={e => st!.setVolume(+e.target.value)} /></label>
        <div className="own"><label><Plus />{L('用自己的音频', 'Use your own audio')}<input type="file" accept="audio/*" multiple onChange={e => { void add(audioOnly([...e.target.files ?? []])); e.target.value = ''; }} /></label>{old ? lost && <button onClick={() => setAgain(n => n + 1)}><RotateCw />{L('再取一次', 'Try again')}</button> : !store && <button onClick={() => void previews()}><Play />{L('30 秒试听', '30-second previews')}</button>}</div>
        {vids > 0 && <div className="own"><button onClick={() => choose(s.tube ? 'no' : 'yes')}><MonitorPlay />{s.tube ? L('不用 YouTube，只放 30 秒试听', 'Leave YouTube, 30-second previews only') : L('用 YouTube 放整首', 'Full songs from YouTube')}</button></div>}
        <p role="status">{msg || (TOUCH ? L('一首一个文件或整面一个文件，只留在这台设备上。', 'One file per track or side, kept on this device.') : L('一首一个文件，或整面一个文件都行，也可以直接拖到唱机上。文件只留在这台设备上。', 'One file per track or per side. You can also drop them on the turntable. Files stay on this device.'))}</p>
        {old && <a className="store" href={a?.link} target="_blank" rel="noreferrer">{L('整首录音和标芯照片来自 Internet Archive', 'Full recording and label photo from the Internet Archive')}<ExternalLink /></a>}
        {store && <a className="store" href={store} target="_blank" rel="noreferrer">{L('试听由 Apple Music 提供', 'Previews from Apple Music')}<ExternalLink /></a>}</>}
    </aside>}
    {open && <aside className="tube" hidden={!s?.tube || !vids || T < 2.98} aria-label={L('YouTube 视频', 'YouTube video')}><div ref={tube} />
      <div className="row">{s?.offer ? <button className={s.offer.over ? 'on wait' : 'on'} onClick={() => st!.goOn()}><Play />{goOn}</button> : <span>{!s || !onDeck || s.atRest && !s.moving ? L('先放试听，想听整首随时点视频', 'Previews first. Tap the video for the full song') : aimed && !aimed.video ? L('这首没有整首，只放试听', 'Preview only for this one') : aimed?.title}</span>}
        {s?.more && <IconBtn label={L('下一首', 'Next track')} onClick={() => st!.nextTrack()}><SkipForward /></IconBtn>}<button className="x" aria-label={L('关掉视频，只放 30 秒试听', 'Close the video, 30-second previews only')} title={L('关掉视频，只放 30 秒试听', 'Close the video, 30-second previews only')} onClick={() => choose('no')}><X /></button></div><p><Terms /></p></aside>}
    {asking && s?.offer && <aside ref={box} className="ask" aria-label={L('放整首', 'Full songs')}><strong>{s.offer.none ? L('这首能放整首', 'This one plays in full') : L('想接着听整首？', 'Want the full song?')}</strong>
      <p>{s.offer.none ? L('由 YouTube 播放，唱机旁会开一个小视频窗，可能有广告。', 'Played by YouTube in a small video window beside the turntable. There may be ads.') : L('试听只有 30 秒。YouTube 从停下的地方接着放，会开一个小视频窗，可能有广告。', 'Previews are 30 seconds. YouTube picks up where they stop, in a small video window. There may be ads.')}</p>
      <div><button className="yes" onClick={() => choose('yes')}><Play />{goOn}</button><button onClick={() => choose('no')}>{L('只听试听', 'Previews only')}</button></div>
      <p className="tiny">{L(`选“${goOn}”表示同意 YouTube 的条款，YouTube 会按 Google 的隐私政策收集数据。本站不收集数据，收藏和记录只存在这台设备上。`, `Choosing “${goOn}” means you agree to YouTube’s terms; YouTube collects data under Google’s privacy policy. This site collects nothing: your shelf and history stay on this device.`)} <Terms /></p></aside>}
    <footer role="group" aria-label={L('播放', 'Playback')} className="deck">
      {ready && s && <button className="go" aria-label={running ? L('停下', 'Stop') : L('自动播放', 'Play for me')} title={running ? L('停下', 'Stop') : L('自动播放', 'Play for me')} onClick={() => { if (running) st!.stop(); else void st!.autoplay(); }}>{running ? <Square /> : <Play />}</button>}
      <div className={track ? 'info on' : 'info'} hidden={!!err && !track && !a}><strong>{track?.title ?? (s?.offer?.over ? aimed?.title : a?.title) ?? (err ? '' : L('正在取唱片…', 'Fetching the record…'))}</strong><span>{track && s ? `${side!.name}${s.spot.track + 1}  ${s.clip ? `${L('试听', 'Preview')} ${fmt(s.clip.at)} / ${fmt(s.clip.len)}` : `${fmt(s.spot.time)} / ${fmt(s.plays[s.spot.track] ?? track.duration)}`}` : s?.offer?.over ? `${side!.name}${s.aim + 1}  ${s.offer.none ? L('没有试听', 'No preview') : L('试听放完了', 'Preview finished')}` : a?.artist}</span>{ready && a && p && <IconBtn label={isSaved(a, p) ? L('取消收藏', 'Remove from collection') : L('收藏', 'Save')} on={isSaved(a, p)} onClick={() => { toggleSaved(a, p); setKept(n => n + 1); }}><Heart /></IconBtn>}</div>
      {ready && T === 0 && p && p.sides.length > 2 && <div className="seg discs" role="group" aria-label={L('第几张', 'Disc')}>{p.sides.filter((_, i) => i % 2 === 0).map((x, i) => <button key={i} aria-pressed={s?.disc === i} onClick={() => st!.pickDisc(i)}>{x.name}/{p.sides[i * 2 + 1]?.name ?? ''}</button>)}</div>}
    </footer>
    {over && <div className="dropzone"><p>{L('松手，放到这张唱片上', 'Drop to play on this record')}</p></div>}
    <p className="toast" role="status">{note}</p><p className="sr" role="status">{say}</p>
  </div>;
}

/** 手机、平板没法把文件拖进网页，不提这个 */
const TOUCH = matchMedia('(hover: none)').matches;
/** YouTube 要求页面上能找到的两份条款 */
const Terms = () => <><a href="https://www.youtube.com/t/terms" target="_blank" rel="noopener">{L('YouTube 服务条款', 'YouTube Terms')}</a> <a href="https://policies.google.com/privacy" target="_blank" rel="noopener">{L('Google 隐私政策', 'Google Privacy Policy')}</a></>;

/** 整套的曲目，一面一段。点哪首就翻面、换碟、落针到那首 */
function Songs({ p, s, play }: { p: Pressing; s: StageState; play: (side: number, track: number) => void }) {
  const box = useRef<HTMLDivElement>(null), here = s.sideIndex, deck = s.T >= 3;
  useEffect(() => { const b = box.current, e = b?.children[here] as HTMLElement | undefined; if (b && e) b.scrollTo({ top: here ? e.offsetTop - b.offsetTop : 0 }); }, [here]);
  // 放到的那首不在看得见的地方时，滚到它；下面还有没露出来的，底边渐隐
  useEffect(() => { box.current?.querySelector('.now')?.scrollIntoView({ block: 'nearest' }); }, [s.spot.track, s.down]);
  useEffect(() => { const b = box.current; if (!b) return; const f = () => b.classList.toggle('more', b.scrollHeight - b.scrollTop - b.clientHeight > 6), o = new ResizeObserver(f); f(); o.observe(b); b.addEventListener('scroll', f, { passive: true }); return () => { o.disconnect(); b.removeEventListener('scroll', f); }; }, [p]);
  return <div ref={box} className="sides">{p.sides.map((sd, i) => <section key={i} aria-label={L(`${sd.name} 面`, `Side ${sd.name}`)}>{p.sides.length > 1 && sd.tracks.length > 0 && <h3>{L(`${sd.name} 面`, `Side ${sd.name}`)}</h3>}
    <ol className="tracks">{sd.tracks.map((t, j) => { const mine = deck && i === here, now = mine && s.spot.track === j && s.down; return <li key={t.id} className={now ? 'now' : ''}><button aria-current={now || undefined} onClick={() => play(i, j)}><i>{j + 1}</i><span>{t.title}{t.by && <small>{t.by}</small>}{t.clip && t.audioUrl && !(s.tube && t.video) && (t.other ? <small>{L('试听是另一个版本', 'Preview is a different version')}</small> : s.tube && <small>{L('30 秒试听', '30-second preview')}</small>)}</span><span className="num">{now ? fmt(s.clip?.at ?? s.spot.time) : t.assumed ? mine && s.plays[j] ? fmt(s.plays[j]) : '' : fmt(t.duration)}</span></button></li>; })}</ol></section>)}</div>;
}

/** 柜子里的唱片：收藏的、最近放过的，再加上精选 */
function Crate({ now, by = '', go }: { now: string; by?: string; go: () => void }) {
  const [pk, setPk] = useState<Album[]>([]); useEffect(() => { let on = true; void picks().then(l => { if (on) setPk(l); void loadCovers(l).then(() => { if (on) setPk([...l]); }); }); return () => { on = false; }; }, []);
  const seen = new Set([now]), once = (k: string) => !seen.has(k) && !!seen.add(k);
  const mine = [...readShelf('saved'), ...readShelf('recent')].filter(x => once(`${x.src}/${x.id}`)).slice(0, 30).map(x => ({ a: { ...x, source: x.src, year: '', genre: '', pressings: [] } as Album, pid: x.pid, url: x.pressing.coverUrl }));
  const rest = pk.filter(a => once(`picks/${a.id}`)).map(a => ({ a, pid: a.star ?? a.pressings[0].id, url: undefined }));
  const who = credits(by).filter((x, i) => i % 2 === 0 && !nobody(x)).slice(0, 2);
  return <><p className="more">{who.map(x => <a key={x} href={`#/by/${encodeURIComponent(x.trim())}`}>{L(`${tongues(x)[0]} 的其他唱片`, `More by ${tongues(x)[0]}`)}</a>)}<a href="#/">{L('全部唱片', 'All records')}</a></p>
    <ul className="crates">{[...mine, ...rest].map(({ a, pid, url }) => <li key={a.source + a.id}><a href={`#/play/${a.source}/${encodeURIComponent(a.id)}/${encodeURIComponent(pid)}`} onClick={go}><Cover a={a} size={240} url={url} /><strong>{a.title}</strong><span>{a.artist}</span></a></li>)}</ul></>;
}

const KEY = 'vinyl-learned', learned = new Set<Cue>((() => { try { return JSON.parse(localStorage.getItem(KEY) ?? '[]') as Cue[]; } catch { return []; } })());
/** 跟着 3D 走的提示：下一步的光圈、拿着唱臂时的落点、鼠标下的部件名。做过一次的动作不再提示，停住不动才出现。 */
function Overlay({ st, p, onShelf }: { st: Stage; p: Pressing; onShelf: () => void }) {
  const ring = useRef<HTMLButtonElement>(null), tag = useRef<HTMLDivElement>(null), tip = useRef<HTMLDivElement>(null), [cue, setCue] = useState<Cue | null>(null);
  useEffect(() => {
    let cur: Cue | null = null, last: Cue | null = null, since = performance.now(); const learn = (c: Cue) => { if (c === 'change' || learned.has(c)) return; learned.add(c); try { localStorage.setItem(KEY, JSON.stringify([...learned])); } catch { /* 禁用存储 */ } };
    st.onFrame = () => {
      const n = st.next(), now = performance.now(), r = ring.current, t = tag.current; if (!r || !t) return;
      // 真的走到了下一步才算会了；拖到一半退回来，马上再提示一次
      if (st.auto) last = null; else if (!n && last && st.deck.down && (last === 'arm' || last === 'lever')) { learn(last); last = null; }
      if (n !== cur) { if (n) { if (last && n !== last) learn(last); last = n; } cur = n; since = now; setCue(n); }
      const show = !!n && now - since > (learned.has(n) ? 6000 : 350); r.classList.toggle('show', show); if (n) { const [x, y] = st.spotOf(n); r.style.transform = `translate(${x}px,${y}px)`; const w = innerWidth, h = r.lastElementChild as HTMLElement, half = h.offsetWidth / 2 + 12; h.style.marginLeft = `${Math.max(half - x, 0) + Math.min(w - half - x, 0)}px`; }
      const d = st.deck; let text = '', at: 'stylus' | 'vol' = 'stylus';
      // 对着外圈或两首之间的空隙，松手放的是接下来那首，就写那首
      if (d.held && d.overDisc) { const q = d.spot, side = p.sides[st.state().sideIndex], i = q.track < 0 ? st.audio.ahead(d) : q.track, t = side.tracks[i]; text = t ? `${side.name}${i + 1}  ${t.title}${q.track < 0 || t.clip && !st.audio.takes(t) ? '' : `  ${fmt(q.time)}`}` : L('这一面放完的地方', 'End of the side'); }
      else if (st.dragging === 'vol' || now - st.turned < 1100) { at = 'vol'; text = L(`音量 ${Math.round(st.state().volume * 100)}`, `Volume ${Math.round(st.state().volume * 100)}`); }
      t.classList.toggle('show', !!text); if (text) { t.textContent = text; const [x, y] = st.spotOf(at); t.style.transform = at === 'vol' ? `translate(${x}px,${y}px) translate(-50%,-3.6rem)` : `translate(${Math.max(8, x - t.offsetWidth - 22)}px,${y}px) translateY(-3.2rem)`; }
    };
    const disc = (i: number) => [p.sides[i * 2], p.sides[i * 2 + 1]].filter(Boolean).map(x => x.name).join('/');
    const names = (h: string) => h === 'start' ? L('启动 / 停止', 'Start / stop') : h.startsWith('rpm') ? spinText(+h.slice(3)) : h === 'cue' ? L('抬臂杆', 'Cue lever') : h === 'vol' ? L('音量，拖动旋转', 'Volume, drag to turn') : h === 'arm' ? L('唱臂', 'Tonearm') : h === 'power' ? L('电源', 'Power') : h === 'deck' ? L('放上唱盘', 'Place on the platter') : h === 'store' ? L('收回封套', 'Put the record away') : h.startsWith('mate') ? L(`拿 ${disc(+h.slice(4))} 这张`, `Take the disc with ${disc(+h.slice(4))}`) : h === 'platter' ? L('用手拨唱盘', 'Spin the platter by hand') : h === 'lamp' ? L('开关灯', 'Lights') : h === 'shelf' ? L('换一张唱片', 'Pick another record') : '';
    st.onHover = (h, x, y) => { const e = tip.current; if (!e) return; const n = h && names(h); e.classList.toggle('show', !!n); if (n) { e.textContent = n; e.style.transform = `translate(${x}px,${y}px) translate(-50%,1.6rem)`; } };
    st.onShelf = onShelf;
    return () => { st.onFrame = undefined; st.onHover = undefined; st.onShelf = undefined; };
  }, [st, p]);
  const text: Record<Cue, string> = { pull: L('往右拖出内袋', 'Drag right to pull out the inner sleeve'), take: L('往右抽出唱片', 'Drag right to slide the record out'), seat: L('往下拖，放到唱盘上；点一下翻面', 'Drag down onto the platter, tap to flip'), change: L(`点一下，换成${deckName(st.fitting(p.rpm))}`, `Tap to switch to the ${deckName(st.fitting(p.rpm))}`), start: L('按一下开机', 'Press to start'), speed: L(`切到 ${spinText(p.rpm)}`, `Set to ${spinText(p.rpm)}`), arm: L('拖到唱片上，松手落针', 'Drag over the record, let go to play'), lever: L('放下抬臂杆', 'Lower the cue lever'), lift: L('放完了，把唱臂拖回去', 'Side finished, drag the arm back'), flip: L('点一下唱片，翻面', 'Tap the record to flip it'), swap: L('这张放完了，换下一张', 'Disc finished, get the next one'), store: L('都放完了，收回封套', 'All done, put it away') };
  // 刚按过、焦点还在上面时不藏，等下一步的名字换上来
  const held = !!ring.current && document.activeElement === ring.current;
  return <><button ref={ring} className={`cue ${cue ?? ''}`} tabIndex={cue || held ? 0 : -1} aria-hidden={!cue && !held} aria-label={cue ? undefined : L('正在进行', 'In progress')} onClick={() => st.doNext()}><i /><span>{cue ? text[cue] : ''}</span></button><div ref={tag} className="tag" /><div ref={tip} className="tag tip" /></>;
}
