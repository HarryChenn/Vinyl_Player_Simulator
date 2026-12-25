import { useEffect, useRef, useState } from 'react';
import { getAlbum, getPressing, type Source } from '../catalog';
import type { Album, Grade, Pressing } from '../catalog/types';
import { loadPreviews } from '../catalog/previews';
import { matchFiles, restoreAudio, saveAudio } from '../catalog/localAudio';
import { fmt } from '../audio/groove';
import { Stage, type StageState, type View } from '../scene/stage';
import { addRecent, readShelf } from '../catalog/shelf';
import { TURNTABLES } from '../scene/turntables';
import { CARTRIDGES } from '../audio/cartridges';
import { errText, rpmText } from './bits';

const GRADES: [Grade, string][] = [['M', '全新 M'], ['NM', '近新 NM'], ['VG+', '很好 VG+'], ['VG', '一般 VG'], ['G', '老旧 G']];
export default function Player({ src, id, pid }: { src: Source; id: string; pid: string }) {
  const host = useRef<HTMLDivElement>(null), stage = useRef<Stage | null>(null), [a, setA] = useState<Album>(), [p, setP] = useState<Pressing>(), [s, setS] = useState<StageState>(), [err, setErr] = useState(''), [panel, setPanel] = useState<'' | 'tracks' | 'table'>(''), [vol, setVol] = useState(0.8), [room, setRoom] = useState(0.1), [msg, setMsg] = useState(''), [store, setStore] = useState(''), [ready, setReady] = useState(false);
  useEffect(() => {
    let on = true, st: Stage; try { st = new Stage(host.current!); } catch { setErr('这个浏览器打不开 3D（WebGL）。换一个浏览器，或打开硬件加速。'); return; }
    stage.current = st; if (import.meta.env.DEV || location.search.includes('debug')) (window as unknown as { stage: Stage }).stage = st; const un = st.subscribe(x => { if (on) setS(x); });
    (async () => { const al = await getAlbum(src, id), pr = await getPressing(al, pid); await restoreAudio(`${src}/${id}`, pr).catch(() => {}); if (!on) return; setA(al); setP(pr); setReady(false); const sealed = !readShelf('recent').some(x => x.src === src && x.id === id && x.pid === pid); addRecent(al, pr); await st.load(al, pr, sealed); if (on) { setS(st.state()); setReady(true); } })().catch(e => { if (on) setErr(errText(e)); });
    return () => { on = false; un(); st.dispose(); stage.current = null; };
  }, [src, id, pid]);
  const st = stage.current, back = `#/album/${src}/${encodeURIComponent(id)}`;
  const add = async (files: FileList | null) => {
    if (!files?.length || !p || !st) return; const all = p.sides.flatMap((x, i) => x.tracks.map((t, j) => ({ i, j, title: t.title }))), m = matchFiles([...files].map(f => f.name), all.map(x => x.title)); let n = 0;
    for (const [k, x] of all.entries()) { const f = files[m[k]]; if (!f) continue; st.setTrackAudio(x.i, x.j, URL.createObjectURL(f)); void saveAudio(`${src}/${id}`, x.i, x.j, f).catch(() => {}); n++; } setMsg(`已配上 ${n} 首`); setTimeout(() => setMsg(''), 3000);
  };
  const previews = async () => {
    if (!a || !p || !st) return; setMsg('正在找试听…');
    try { const r = await loadPreviews(a.artist, a.title, p); let k = 0, n = 0; p.sides.forEach((sd, i) => sd.tracks.forEach((t, j) => { const u = r.urls[k++]; if (u && !t.audioUrl) { st.setTrackAudio(i, j, u); n++; } })); setStore(r.link ?? ''); setMsg(n ? `找到 ${n} 首，每首约 30 秒` : '没有找到对得上的试听'); } catch { setMsg('连不上 Apple 的试听服务，稍后再试。'); }
  };
  useEffect(() => {
    const f = (e: KeyboardEvent) => { const x = stage.current, el = e.target as HTMLElement; if (!x || e.metaKey || e.ctrlKey || e.altKey || /INPUT|SELECT|BUTTON|A/.test(el.tagName)) return; const d = x.state().T >= 3; if (e.key === ' ' && d) { e.preventDefault(); x.toggleCue(); } else if (e.key === 's' && d) x.toggleMotor(); else if (e.key === 'f') x.flipDisc(); else if (e.key === 'l') x.toggleDark(); else if (e.key === 'Escape') setPanel(''); else if (/^[1-9]$/.test(e.key) && d) { x.stopAuto(); x.cueTrack(+e.key - 1); } };
    addEventListener('keydown', f); return () => removeEventListener('keydown', f);
  }, []);
  const T = s?.T ?? 0, onDeck = T >= 3, side = p?.sides[s?.sideIndex ?? 0], sound = side?.tracks.some(t => t.audioUrl || t.synth);
  let hint = '', acts: [string, () => void, boolean?][] = [];
  if (!ready) hint = '正在准备唱片';
  else if (st && s && p) {
    if (s.auto) { hint = onDeck ? '自动演示：开机、放针' : '自动演示中'; acts = [['停下，我自己来', () => st.stopAuto(), true]]; }
    else if (s.wrapped) { hint = '第一次打开，还带着塑封'; acts = [['拆开塑封', () => st.unwrap(), true], ['翻过来看', () => st.turnSleeve()]]; }
    else if (T < 0.5) { hint = s.gate ? '折门打开了' : '拖封套可以转着看，点一下抽出内袋'; acts = [['抽出内袋', () => st.goto(1), true], ['翻过来看', () => st.turnSleeve()], ...(p.sides.length > 2 ? [[`换第 ${(s.disc + 1) % (p.sides.length / 2) + 1} 张`, () => st.pickDisc((s.disc + 1) % (p.sides.length / 2))] as [string, () => void]] : []), ...(s.gatefold ? [[s.gate ? '合上折门' : '打开折门', () => st.toggleGate()] as [string, () => void]] : [])]; }
    else if (T < 1.5) { hint = '往右拖内袋，或点一下，取出唱片'; acts = [['取出唱片', () => st.goto(2), true], ['推回封套', () => st.goto(0)]]; }
    else if (!onDeck) { hint = '往下拖，或点一下，放上唱盘'; acts = [['放上唱盘', () => st.goto(3), true], [`翻到 ${p.sides[s.sideIndex ^ 1]?.name ?? ''} 面`, () => st.flipDisc()], ['装回内袋', () => st.goto(1)]]; }
    else {
      const z = s.spot.zone, cue: [string, () => void, boolean?] = [s.cueUp ? '落针' : '抬针', () => st.toggleCue(), s.overDisc], home: [string, () => void] = ['唱臂归位', () => st.park()], flip: [string, () => void] = [`翻到 ${p.sides[s.sideIndex ^ 1]?.name ?? ''} 面`, () => st.flipDisc()], bag: [string, () => void] = ['收回包装', () => void st.putAway()], dusty: [string, () => void][] = s.dust > 0.25 ? [['刷掉灰尘', () => st.startBrush()]] : [], motor: [string, () => void, boolean?] = [s.motor ? '停转' : '开始转动', () => st.toggleMotor(), !s.motor];
      if (!s.motor && s.atRest) { hint = '开始转动，再把唱臂移过去'; acts = [motor, ...dusty, flip, bag]; }
      else if (s.brushing) { hint = '碳刷沿着沟槽带走灰尘'; }
      else if (s.atRest) { hint = '拖着唱臂移到唱片边缘，或让它自己放针'; acts = [['从头放针', () => st.cueTrack(0), true], motor, ...dusty, flip, bag]; }
      else if (z === 'locked') { hint = '到尾槽了，针在原地打转'; acts = [['唱臂归位', () => st.park(), true], flip]; }
      else if (s.down) { hint = !s.motor ? '唱盘没有转，听不到声音' : s.speed !== p.rpm ? !s.table.speeds.includes(p.rpm) ? `这台唱机放不了 ${rpmText(p.rpm)} 转的唱片，换一台试试` : `这张是 ${rpmText(p.rpm)} 转，现在是 ${rpmText(s.speed)} 转` : !sound ? '这一面还没有音频，现在只有底噪。可以在曲目里加入自己的文件。' : ''; acts = [cue, home, motor]; }
      else { hint = s.moving ? '' : s.overDisc ? '对准了就落针' : '继续往唱片上移'; acts = [...(s.overDisc ? [cue] : []), home, motor]; }
    }
  }
  const views: [View, string][] = [['auto', '唱机'], ['top', '俯视'], ['needle', '针尖'], ['free', '自由']];
  return <div className={s?.dark ? 'player dark' : 'player'} data-t={T.toFixed(2)} data-zone={s?.spot.zone}><div className="gl" ref={host} />
    <div className="top"><a className="back" href={back}>返回</a>{a && p && <div className="now"><strong>{a.title}</strong><span>{a.artist}</span></div>}<div className="right"><button aria-expanded={panel === 'table'} className="text" onClick={() => setPanel(panel === 'table' ? '' : 'table')}>唱机</button><button aria-expanded={panel === 'tracks'} className="text" onClick={() => setPanel(panel === 'tracks' ? '' : 'tracks')}>曲目与声音</button></div></div>
    {err && <p className="sheet bad" role="alert">{err}</p>}{!p && !err && <p className="sheet" role="status">正在取唱片…</p>}
    {panel === 'table' && s && <aside className="panel"><h2>选一台唱机</h2><ul className="tables">{TURNTABLES.map(t => <li key={t.id}><button aria-pressed={s.table.id === t.id} onClick={() => st!.setTurntable(t.id)}><strong>{t.name}</strong><span>{t.note}</span></button></li>)}</ul>
      <h2>唱头</h2><ul className="tables">{CARTRIDGES.map(c => <li key={c.id}><button aria-pressed={s.cart === c.id} onClick={() => st!.setCart(c.id)}><strong>{c.name}</strong><span>{c.note}</span></button></li>)}</ul>
      <label>针压 {s.force.toFixed(1)} 克<input type="range" min="0.8" max="4" step="0.1" value={s.force} onChange={e => st!.setForce(+e.target.value)} /></label><p>建议 {CARTRIDGES.find(c => c.id === s.cart)!.force} 克。太轻会滑槽，太重声音发闷。</p></aside>}
    {panel === 'tracks' && p && s && <aside className="panel">
      {p.sides.length > 2 && T < 0.02 && <div className="row">{p.sides.filter((_, i) => i % 2 === 0).map((x, i) => <button key={i} aria-pressed={s.disc === i} onClick={() => st!.pickDisc(i)}>第 {i + 1} 张（{x.name}/{p.sides[i * 2 + 1]?.name}）</button>)}</div>}
      <h2>{side?.name} 面</h2><ol>{side?.tracks.map((t, i) => { const now = onDeck && s.spot.track === i; return <li key={t.id} className={now ? 'now' : ''}><button disabled={!onDeck} onClick={() => { st!.stopAuto(); st!.cueTrack(i); }}><span>{t.title}</span><span>{now ? `${fmt(s.spot.time)} / ` : ''}{fmt(onDeck ? s.plays[i] ?? t.duration : t.duration)}</span></button></li>; })}</ol>
      {!onDeck && <p>唱片放上唱盘后，点曲目可以把针移过去。</p>}
      <label className="file">加入自己的音频文件<input type="file" accept="audio/*" multiple onChange={e => { void add(e.target.files); e.target.value = ''; }} /></label><p>{msg || '按曲名配对，配不上的按文件名顺序填。文件只留在这台设备上。'}</p>
      {src !== 'demo' && <button onClick={() => void previews()}>载入 30 秒试听</button>}{store && <p><a href={store} target="_blank" rel="noreferrer">在 Apple Music 查看这张专辑</a>，试听由 Apple 提供。</p>}
      <label>音量<input type="range" min="0" max="1" step="0.01" value={vol} onChange={e => { const v = +e.target.value; setVol(v); st!.audio.volume = v; }} /></label>
      <label>房间感<input type="range" min="0" max="0.5" step="0.01" value={room} onChange={e => { const v = +e.target.value; setRoom(v); st!.audio.room = v; }} /></label>
      <label>唱片品相<select value={s.grade} onChange={e => st!.setGrade(e.target.value as Grade)}>{GRADES.map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select></label>
      <p>键盘：空格抬针或落针，S 启停，1–9 选曲，F 翻面，L 开关灯。</p>
    </aside>}
    {s && p && <div className="dock">
      <p className="hint" aria-live="polite">{s.message || hint}</p>
      <div className="acts">{acts.map(([n, f, m]) => <button key={n} className={m ? 'primary' : ''} disabled={s.busy && !s.auto} onClick={() => { st!.unlock(); f(); }}>{n}</button>)}{ready && !s.auto && !s.down && !s.moving && T < 3 && <button onClick={() => void st!.autoplay()}>自动演示</button>}</div>
    </div>}
    {s && p && <div className="tools">
      {onDeck ? <div className="deckbar"><div className="seg" role="group" aria-label="转速">{s.table.speeds.map(r => <button key={r} aria-pressed={s.speed === r} onClick={() => st!.setSpeed(r)}>{rpmText(r)}</button>)}</div>{s.table.pitch && <label>音高<input type="range" min="-0.08" max="0.08" step="0.001" value={s.pitch} onChange={e => st!.setPitch(+e.target.value)} /><span>{s.pitch > 0 ? '+' : ''}{(s.pitch * 100).toFixed(1)}%</span></label>}</div> : <span />}
      <div className="looks"><button aria-pressed={s.dark} onClick={() => st!.toggleDark()}>{s.dark ? '开灯' : '关灯'}</button><div className="seg" role="group" aria-label="镜头">{views.map(([v, n]) => <button key={v} aria-pressed={s.view === v} onClick={() => st!.setView(v)}>{n}</button>)}</div></div>
    </div>}</div>;
}
