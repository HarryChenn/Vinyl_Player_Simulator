import { useEffect, useRef, useState } from 'react';
import { getAlbum, getPressing, type Source } from '../catalog';
import type { Album, Grade, Pressing } from '../catalog/types';
import { matchFiles, restoreAudio, saveAudio } from '../catalog/localAudio';
import { fmt } from '../audio/groove';
import { Stage, type StageState, type View } from '../scene/stage';
import { addRecent } from '../catalog/shelf';
import { errText, rpmText } from './bits';

const GRADES: [Grade, string][] = [['M', '全新 M'], ['NM', '近新 NM'], ['VG+', '很好 VG+'], ['VG', '一般 VG'], ['G', '老旧 G']];
export default function Player({ src, id, pid }: { src: Source; id: string; pid: string }) {
  const host = useRef<HTMLDivElement>(null), stage = useRef<Stage | null>(null), [a, setA] = useState<Album>(), [p, setP] = useState<Pressing>(), [s, setS] = useState<StageState>(), [err, setErr] = useState(''), [panel, setPanel] = useState(false), [vol, setVol] = useState(0.8), [grade, setGrade] = useState<Grade>('NM'), [msg, setMsg] = useState('');
  useEffect(() => {
    let on = true, st: Stage; try { st = new Stage(host.current!); } catch { setErr('这个浏览器打不开 3D（WebGL）。换一个浏览器，或打开硬件加速。'); return; }
    stage.current = st; if (import.meta.env.DEV || location.search.includes('debug')) (window as unknown as { stage: Stage }).stage = st; const un = st.subscribe(x => { if (on) setS(x); });
    (async () => { const al = await getAlbum(src, id), pr = await getPressing(al, pid); await restoreAudio(`${src}/${id}`, pr).catch(() => {}); if (!on) return; setA(al); setP(pr); addRecent(al, pr); await st.load(al, pr); })().catch(e => { if (on) setErr(errText(e)); });
    return () => { on = false; un(); st.dispose(); stage.current = null; };
  }, [src, id, pid]);
  const st = stage.current, back = `#/album/${src}/${encodeURIComponent(id)}`;
  const add = async (files: FileList | null) => {
    if (!files?.length || !p || !st) return; const all = p.sides.flatMap((x, i) => x.tracks.map((t, j) => ({ i, j, title: t.title }))), m = matchFiles([...files].map(f => f.name), all.map(x => x.title)); let n = 0;
    for (const [k, x] of all.entries()) { const f = files[m[k]]; if (!f) continue; st.setTrackAudio(x.i, x.j, URL.createObjectURL(f)); void saveAudio(`${src}/${id}`, x.i, x.j, f).catch(() => {}); n++; } setMsg(`已配上 ${n} 首`); setTimeout(() => setMsg(''), 3000);
  };
  const T = s?.T ?? 0, onDeck = T >= 3, side = p?.sides[s?.sideIndex ?? 0], sound = side?.tracks.some(t => t.audioUrl || t.synth);
  let hint = '', acts: [string, () => void, boolean?][] = [];
  if (st && s && p) {
    if (s.auto) { hint = onDeck ? '自动演示：开机、放针' : '自动演示中'; acts = [['停下，我自己来', () => st.stopAuto(), true]]; }
    else if (T < 0.5) { hint = s.gate ? '折门打开了' : '拖封套可以转着看，点一下抽出内袋'; acts = [['抽出内袋', () => st.goto(1), true], ['翻过来看', () => st.turnSleeve()], ...(s.gatefold ? [[s.gate ? '合上折门' : '打开折门', () => st.toggleGate()] as [string, () => void]] : [])]; }
    else if (T < 1.5) { hint = '往右拖内袋，或点一下，取出唱片'; acts = [['取出唱片', () => st.goto(2), true], ['推回封套', () => st.goto(0)]]; }
    else if (!onDeck) { hint = '往下拖，或点一下，放上唱盘'; acts = [['放上唱盘', () => st.goto(3), true], [`翻到 ${p.sides[s.sideIndex ^ 1]?.name ?? ''} 面`, () => st.flipDisc()], ['装回内袋', () => st.goto(1)]]; }
    else {
      const z = s.spot.zone, cue: [string, () => void, boolean?] = [s.cueUp ? '落针' : '抬针', () => st.toggleCue(), s.overDisc], home: [string, () => void] = ['唱臂归位', () => st.park()], flip: [string, () => void] = [`翻到 ${p.sides[s.sideIndex ^ 1]?.name ?? ''} 面`, () => st.flipDisc()], bag: [string, () => void] = ['收回包装', () => void st.putAway()], motor: [string, () => void, boolean?] = [s.motor ? '停转' : '开始转动', () => st.toggleMotor(), !s.motor];
      if (!s.motor && s.atRest) { hint = '按 START·STOP，让唱盘转起来'; acts = [motor, flip, bag]; }
      else if (s.atRest) { hint = '拖着唱臂移到唱片边缘，或让它自己放针'; acts = [['从头放针', () => st.cueTrack(0), true], motor, flip, bag]; }
      else if (z === 'locked') { hint = '到尾槽了，针在原地打转'; acts = [['唱臂归位', () => st.park(), true], flip]; }
      else if (s.down) { hint = !s.motor ? '唱盘没有转，听不到声音' : s.speed !== p.rpm ? `这张是 ${rpmText(p.rpm)} 转，现在是 ${rpmText(s.speed)} 转` : !sound ? '这一面还没有音频，现在只有底噪。可以在曲目里加入自己的文件。' : ''; acts = [cue, home, motor]; }
      else { hint = s.moving ? '' : s.overDisc ? '对准了就落针' : '继续往唱片上移'; acts = [...(s.overDisc ? [cue] : []), home, motor]; }
    }
  }
  const views: [View, string][] = [['auto', '唱机'], ['top', '俯视'], ['needle', '针尖'], ['free', '自由']];
  return <div className="player" data-t={T.toFixed(2)} data-zone={s?.spot.zone}><div className="gl" ref={host} />
    <div className="top"><a className="back" href={back}>返回</a>{a && p && <div className="now"><strong>{a.title}</strong><span>{a.artist}</span></div>}<button aria-expanded={panel} className="text" onClick={() => setPanel(!panel)}>曲目与声音</button></div>
    {err && <p className="sheet bad" role="alert">{err}</p>}{!p && !err && <p className="sheet" role="status">正在取唱片…</p>}
    {panel && p && s && <aside className="panel">
      {p.sides.length > 2 && T < 0.02 && <div className="row">{p.sides.filter((_, i) => i % 2 === 0).map((x, i) => <button key={i} aria-pressed={s.disc === i} onClick={() => st!.pickDisc(i)}>第 {i + 1} 张（{x.name}/{p.sides[i * 2 + 1]?.name}）</button>)}</div>}
      <h2>{side?.name} 面</h2><ol>{side?.tracks.map((t, i) => { const now = onDeck && s.spot.track === i; return <li key={t.id} className={now ? 'now' : ''}><button disabled={!onDeck} onClick={() => { st!.stopAuto(); st!.cueTrack(i); }}><span>{t.title}</span><span>{now ? `${fmt(s.spot.time)} / ` : ''}{fmt(onDeck ? s.plays[i] ?? t.duration : t.duration)}</span></button></li>; })}</ol>
      {!onDeck && <p>唱片放上唱盘后，点曲目可以把针移过去。</p>}
      <label className="file">加入自己的音频文件<input type="file" accept="audio/*" multiple onChange={e => { void add(e.target.files); e.target.value = ''; }} /></label><p>{msg || '按曲名配对，配不上的按文件名顺序填。文件只留在这台设备上。'}</p>
      <label>音量<input type="range" min="0" max="1" step="0.01" value={vol} onChange={e => { const v = +e.target.value; setVol(v); st!.audio.volume = v; }} /></label>
      <label>唱片品相<select value={grade} onChange={e => { const g = e.target.value as Grade; setGrade(g); st!.audio.grade = g; }}>{GRADES.map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select></label>
    </aside>}
    {s && p && <div className="dock">
      <p className="hint" aria-live="polite">{s.message || hint}</p>
      <div className="acts">{acts.map(([n, f, m]) => <button key={n} className={m ? 'primary' : ''} disabled={s.busy && !s.auto} onClick={() => { st!.unlock(); f(); }}>{n}</button>)}{!s.auto && !s.down && !s.moving && T < 3 && <button onClick={() => void st!.autoplay()}>自动演示</button>}</div>
    </div>}
    {s && p && <div className="tools">
      {onDeck ? <div className="deckbar"><div className="seg" role="group" aria-label="转速">{([33, 45, 78] as const).map(r => <button key={r} aria-pressed={s.speed === r} onClick={() => st!.setSpeed(r)}>{rpmText(r)}</button>)}</div><label>音高<input type="range" min="-0.08" max="0.08" step="0.001" value={s.pitch} onChange={e => st!.setPitch(+e.target.value)} /><span>{s.pitch > 0 ? '+' : ''}{(s.pitch * 100).toFixed(1)}%</span></label></div> : <span />}
      <div className="seg" role="group" aria-label="镜头">{views.map(([v, n]) => <button key={v} aria-pressed={s.view === v} onClick={() => st!.setView(v)}>{n}</button>)}</div>
    </div>}</div>;
}
