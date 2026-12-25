import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import type { Album, Grade, Pressing, Rpm } from '../catalog/types';
import { buildGroove, DIMS, radiusFor, type GrooveMap, type NeedleSpot } from '../audio/groove';
import { Deck, REST_R } from '../audio/deck';
import { DeckAudio, synthUrl } from '../audio/engine';
import { rng } from '../audio/synth';
import { buildInner, buildSleeve } from './sleeve';
import { buildRecord, canvasTex, disposeTree } from './record';
import { buildTurntable, Y0, type TurntableRig } from './turntable';
import { CARTRIDGES, forceEffect } from '../audio/cartridges';
import { savedTurntable, saveTurntable, TURNTABLES, type TurntableSpec } from './turntables';
import { buildBrush, buildWrap, WORN } from './extras';
import { HELD, ritualPose, WALL_Z } from './ritual';
import { canvas, loadArtFont } from './art';

export type View = 'auto' | 'top' | 'needle' | 'free';
export interface StageState {
  T: number; busy: boolean; auto: boolean; sideIndex: number; disc: number; gate: boolean; gatefold: boolean; power: boolean; motor: boolean; speed: Rpm; rpm: number; pitch: number;
  cueUp: boolean; down: boolean; atRest: boolean; moving: boolean; overDisc: boolean; spot: NeedleSpot; plays: number[]; view: View; message: string; wrapped: boolean; dust: number; brushing: boolean; dark: boolean; table: TurntableSpec; grade: Grade; cart: string; force: number;
}
const loadImg = (u?: string) => !u ? Promise.resolve(undefined) : new Promise<HTMLImageElement | undefined>(ok => { const i = new Image(); i.crossOrigin = 'anonymous'; i.onload = () => ok(i); i.onerror = () => ok(undefined); i.src = u.replace('https://i.discogs.com/', 'discogs-img/'); });
const wait = (ms: number) => new Promise(r => setTimeout(r, ms));

export class Stage {
  readonly deck = new Deck(); readonly audio = new DeckAudio();
  private r: THREE.WebGLRenderer; private scene = new THREE.Scene(); private cam = new THREE.PerspectiveCamera(34, 1, 0.05, 60); private ctl: OrbitControls; private rig: TurntableRig;
  private sleeve?: THREE.Group; private inner?: THREE.Group; private record?: THREE.Group; private grooves: GrooveMap[] = [];
  private album?: Album; private pressing?: Pressing;
  private T = 0; private Tgoal = 0; private flip = 0; private flipGoal = 0; private gate = 0; private gateGoal = 0; private yaw = 0; private pitchA = 0; private yawGoal = 0; private pitchGoal = 0;
  private discIndex = 0; private side = 0; private power = true; private auto = false; private autoRun = 0; private view: View = 'auto'; private message = ''; private msgT = 0;
  private raf = 0; private last = 0; private subs = new Set<(s: StageState) => void>(); private emitT = 0; private dead = false; private loadId = 0; private ro: ResizeObserver;
  private drag: { id: string; x: number; y: number; T: number; yaw: number; pitch: number; moved: boolean; dp: number } | null = null; private ray = new THREE.Raycaster(); private camGoal = { p: new THREE.Vector3(), t: new THREE.Vector3() }; private camInit = false;

  constructor(private el: HTMLElement) {
    const r = this.r = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    r.setPixelRatio(Math.min(devicePixelRatio, 2)); r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap; r.toneMapping = THREE.NeutralToneMapping; r.toneMappingExposure = 1.3; el.appendChild(r.domElement);
    this.room(); r.localClippingEnabled = true; this.spec = savedTurntable(); this.rig = buildTurntable(this.spec); this.scene.add(this.rig.root, this.brush); this.brush.visible = false; this.tune();
    this.ctl = new OrbitControls(this.cam, r.domElement); this.ctl.enableDamping = true; this.ctl.enablePan = false; this.ctl.minDistance = 1.4; this.ctl.maxDistance = 11; this.ctl.maxPolarAngle = 1.5; this.ctl.enabled = false;
    this.deck.onDrop = () => this.audio.needleDrop(); this.deck.onSkip = () => this.audio.skip(); this.audio.onError = () => this.say('有音频没能加载');
    const d = r.domElement; d.style.touchAction = 'none'; d.addEventListener('pointerdown', this.onDown, { capture: true }); d.addEventListener('pointermove', this.onMove); addEventListener('pointerup', this.onUp);
    this.ro = new ResizeObserver(() => this.resize()); this.ro.observe(el); this.resize(); this.raf = requestAnimationFrame(this.frame);
  }

  private spec: TurntableSpec; private brush = buildBrush(); private brushT = 0; private dust = 0; private wrap = 0; private wrapGoal = 0; private film?: ReturnType<typeof buildWrap>; private dark = 0; private darkGoal = 0; private lamps: [THREE.Light, number][] = []; 
  private tune() { const s = this.spec, d = this.deck; d.up = s.up; d.brake = s.down; d.autoReturn = s.autoReturn; if (!s.pitch) d.pitch = 0; if (!s.speeds.includes(d.speed)) d.speed = s.speeds[0]; this.audio.voice = { wow: s.wow, rumble: s.rumble, hi: s.hi, lo: s.lo }; }
  setTurntable(id: string) {
    const s = TURNTABLES.find(t => t.id === id); if (!s || s === this.spec) return; if (!this.needleClear) { this.deck.park(); this.say('先把唱臂归位再换唱机'); return; }
    disposeTree(this.rig.root); this.spec = s; saveTurntable(id); this.rig = buildTurntable(s); this.scene.add(this.rig.root); this.deck.motor = false; this.deck.armR = REST_R; this.deck.cueUp = true; this.tune(); this.emit();
  }
  setGrade(g: Grade) {
    this.audio.grade = g; const k = WORN[g], w = this.sleeve?.userData.wear as THREE.MeshBasicMaterial | undefined, s = this.record?.userData.scratch as THREE.MeshBasicMaterial | undefined; if (w) w.opacity = Math.max(0, k - 0.1) * 0.85; if (s) s.opacity = k * 0.9;
    const m = this.deck.groove, R = rng(`${this.pressing?.id}${this.side}`); this.deck.scratches = []; if (m) for (let i = 0; i < (g === 'G' ? 3 : g === 'VG' ? 1 : 0); i++) this.deck.scratches.push({ r: m.dims.outer - (0.12 + R() * 0.76) * (m.dims.outer - m.end), left: 2 + Math.floor(R() * 3) });
  }
  setCart(id: string) { const c = CARTRIDGES.find(x => x.id === id); if (c) { this.audio.cart = c; this.audio.force = c.force; this.emit(); } }
  setForce(g: number) { this.audio.force = g; this.emit(); }
  private slipT = 3;
  /** 针压太轻会滑槽 */
  private slip(dt: number) { const k = forceEffect(this.audio.cart, this.audio.force).loose; if (k < 0.3 || !this.deck.down || this.deck.rpm < 5) return; this.slipT -= dt * k * 2; if (this.slipT > 0) return; this.slipT = 2 + Math.random() * 5; this.deck.armR = Math.max(0.56, this.deck.armR - 0.0015 - Math.random() * 0.006); this.audio.skip(); }
  toggleDark() { this.darkGoal = this.darkGoal ? 0 : 1; }
  unwrap() { this.audio.unlock(); this.wrapGoal = 0; }
  /** 开转以后把碳刷搭在唱片上转几圈 */
  startBrush() { if (this.T < 3 || this.brushT > 0) return; if (!this.needleClear) { this.say('先把唱臂归位再刷'); return; } if (!this.deck.motor) this.toggleMotor(); this.brushT = 0.001; }

  // ---------- 房间 ----------
  private room() {
    const s = this.scene; s.background = new THREE.Color('#dddbd5');
    // 反射环境：几条柔光箱，黑胶的高光全靠它
    const env = new THREE.Scene(); env.background = new THREE.Color('#2a2a29'); const box = (x: number, y: number, z: number, w: number, h: number, v: number, c = '#ffffff') => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(v), side: THREE.DoubleSide })); m.position.set(x, y, z); m.lookAt(0, 0, 0); env.add(m); };
    box(-7, 6, 3, 4, 7, 9, '#fff3e0'); box(6, 7, -4, 6, 2, 5, '#dfeaff'); box(0, 9, 0, 5, 5, 1.6); box(3, 3, 9, 8, 3, 0.9, '#ffe9cf'); box(0, -6, 0, 16, 16, 0.25, '#8a5b34');
    const pm = new THREE.PMREMGenerator(this.r); s.environment = pm.fromScene(env, 0.02).texture; s.environmentIntensity = 0.62; pm.dispose();
    // 橡木桌面
    const [c, g] = canvas(2048, 1024), R = rng('oak'); g.fillStyle = '#bda78c'; g.fillRect(0, 0, 2048, 1024);
    for (let b = 0; b < 5; b++) { const y0 = b * 205; g.fillStyle = `rgba(${R() < 0.5 ? '120,84,52' : '214,198,176'},${0.05 + R() * 0.12})`; g.fillRect(0, y0, 2048, 205); for (let i = 0; i < 90; i++) { const y = y0 + R() * 205, amp = 2 + R() * 7, f = 0.002 + R() * 0.003, ph = R() * 9; g.strokeStyle = `rgba(104,82,60,${0.03 + R() * 0.12})`; g.lineWidth = 0.6 + R() * 2.2; g.beginPath(); for (let x = 0; x <= 2048; x += 32) g.lineTo(x, y + Math.sin(x * f + ph) * amp); g.stroke(); } g.fillStyle = 'rgba(80,52,30,.4)'; g.fillRect(0, y0, 2048, 2); }
    const wood = canvasTex(c); wood.wrapS = wood.wrapT = THREE.MirroredRepeatWrapping; wood.repeat.set(2.7, 2.4);
    const table = new THREE.Mesh(new THREE.PlaneGeometry(44, 26), new THREE.MeshPhysicalMaterial({ map: wood, roughness: 0.5, clearcoat: 0.12, clearcoatRoughness: 0.5 })); table.rotation.x = -Math.PI / 2; table.position.z = WALL_Z + 13; table.receiveShadow = true;
    const wall = new THREE.Mesh(new THREE.PlaneGeometry(40, 18), new THREE.MeshStandardMaterial({ color: '#cfd1d2', roughness: 0.95 })); wall.position.set(0, 9, WALL_Z); wall.receiveShadow = true; s.add(table, wall);
    const key = new THREE.DirectionalLight('#fff3e4', 2.3); key.position.set(-6, 8.5, 5); key.castShadow = true; key.shadow.mapSize.set(2048, 2048); Object.assign(key.shadow.camera, { left: -8, right: 8, top: 7, bottom: -5, near: 1, far: 24 }); key.shadow.radius = 5; key.shadow.bias = -0.0004; key.shadow.normalBias = 0.012; const hemi = new THREE.HemisphereLight('#dfe9e4', '#9a8f84', 0.6); s.add(key, hemi); this.lamps.push([key, 2.3], [hemi, 0.6]);
    const fill = new THREE.DirectionalLight('#eef3f0', 0.95); fill.position.set(1.5, 4, 10); s.add(fill); this.lamps.push([fill, 0.95]);
    const spot = new THREE.SpotLight('#ffeedb', 26, 16, 0.55, 0.9, 1.7); spot.position.set(3.5, 7, -1.5); spot.target.position.set(0.6, 1, 0); s.add(spot, spot.target); this.lamps.push([spot, 26]);
  }

  // ---------- 装载 ----------
  async load(a: Album, p: Pressing, sealed = false) {
    const id = ++this.loadId; this.stopAuto(); this.album = a; this.pressing = p; this.T = this.Tgoal = 0; this.flip = this.flipGoal = 0; this.gate = this.gateGoal = 0; this.yaw = this.yawGoal = 0; this.discIndex = this.side = 0; this.deck.groove = null; this.deck.motor = false; this.deck.armR = REST_R; this.deck.cueUp = true; this.deck.job = null; this.deck.pitch = 0; this.camInit = false;
    const [cover, back] = await Promise.all([loadImg(p.coverUrl ?? a.coverUrl), loadImg(p.backUrl)]); if (id !== this.loadId || this.dead) return; this.cover = cover;
    await loadArtFont([a.title, a.artist, p.label, p.catno, p.country, p.look.text, ...p.sides.flatMap(s => s.tracks.map(t => t.title))].join('')); if (id !== this.loadId || this.dead) return;
    for (const o of [this.sleeve, this.inner]) if (o) disposeTree(o);
    this.sleeve = buildSleeve(a, p, cover, back); this.inner = buildInner(p, a); this.tag(this.sleeve, 'sleeve'); this.tag(this.inner, 'inner'); this.scene.add(this.sleeve, this.inner); this.makeRecord(); this.dust = sealed ? 0.05 : 0.65; if (this.film) disposeTree(this.film.root); this.film = undefined; this.wrap = this.wrapGoal = 0;
    if (sealed && p.packaging !== 'paper') { this.film = buildWrap(this.sleeve.userData.w, this.sleeve.userData.depth + 0.03); this.film.root.traverse(n => { n.userData.hit = 'sleeve'; }); this.sleeve.add(this.film.root); this.wrap = this.wrapGoal = 1; }
    this.setGrade(this.audio.grade);
    // 看封套的时候就在后台把示例乐曲算好
    for (const sd of p.sides) for (const t of sd.tracks) if (t.synth && !t.audioUrl) void synthUrl(t.synth);
  }
  private cover?: HTMLImageElement;
  private tag(o: THREE.Object3D, id: string) { o.traverse(n => { n.userData.hit = id; }); }
  private makeRecord() {
    if (this.record) disposeTree(this.record); const p = this.pressing!, a = this.album!;
    this.grooves = p.sides.map(s => buildGroove(s, p.size)); const g = (i: number) => this.grooves[i] ?? buildGroove({ name: '', tracks: [] }, p.size);
    this.record = buildRecord(a, p, this.discIndex, [g(this.discIndex * 2), g(this.discIndex * 2 + 1)], this.cover); this.tag(this.record, 'disc'); this.scene.add(this.record); this.deck.discRpm = p.rpm; this.setGrade(this.audio.grade);
  }
  private seat() {
    const p = this.pressing!, s = p.sides[this.side]; this.deck.groove = this.grooves[this.side] ?? null; this.setGrade(this.audio.grade);
    void this.audio.loadSide(s ?? null, (i, d) => { s.tracks[i].audioDuration = d; const g = this.grooves[this.side] = buildGroove(s, p.size); if (this.T > 2.98 && p === this.pressing) this.deck.groove = g; });
  }
  setTrackAudio(side: number, track: number, url: string) { const t = this.pressing?.sides[side]?.tracks[track]; if (!t) return; t.audioUrl = url; if (this.T > 2.98 && side === this.side) this.seat(); }

  // ---------- 操作 ----------
  say(m: string) { this.message = m; this.msgT = 3.2; this.emit(); }
  unlock() { this.audio.unlock(); }
  private get needleClear() { return this.deck.atRest || !this.deck.overDisc; }
  goto(T: number) {
    if (this.wrap > 0 && T > 0) { this.unwrap(); return false; }
    if (this.brushT > 0) return false;
    if (this.T > 2.5 && T < 2.98 && !this.needleClear) { this.deck.park(); this.say('先把唱臂归位'); return false; }
    if (this.Tgoal === 3 && T < 3) { this.deck.motor = false; this.deck.groove = null; void this.audio.loadSide(null, () => {}); }
    if (T > 0) { this.gateGoal = 0; this.yawGoal = 0; this.pitchGoal = 0; }
    this.Tgoal = T; return true;
  }
  toggleGate() { if (this.wrap > 0) { this.unwrap(); return; } if (this.T < 0.05) { this.gateGoal = this.gateGoal ? 0 : 1; this.yawGoal = 0; this.pitchGoal = 0; } }
  turnSleeve() { this.gateGoal = 0; this.yawGoal = Math.round(this.yawGoal / Math.PI) % 2 ? 0 : Math.PI; this.pitchGoal = 0; }
  flipDisc() {
    if (this.T < 1.9 || this.brushT > 0 || this.flip !== this.flipGoal) return false;
    if (this.T > 2.5) { if (!this.needleClear) { this.deck.park(); this.say('先把唱臂归位再翻面'); return false; } if (this.deck.rpm > 0) this.deck.motor = false; this.deck.groove = null; }
    this.flipGoal += Math.PI; this.side = this.discIndex * 2 + (Math.round(this.flipGoal / Math.PI) % 2); return true;
  }
  pickDisc(i: number) { if (this.T > 0.02 || i === this.discIndex) return; this.discIndex = i; this.side = i * 2; this.flip = this.flipGoal = 0; this.makeRecord(); }
  toggleMotor() { if (this.brushT > 0) return; this.audio.unlock(); this.audio.click(); if (!this.power) this.power = true; this.deck.motor = !this.deck.motor; }
  setSpeed(s: Rpm) { if (!this.spec.speeds.includes(s)) { this.say(`这台唱机没有 ${s} 转`); return; } this.audio.unlock(); this.audio.click(); this.deck.speed = s; }
  setPitch(p: number) { this.deck.pitch = Math.abs(p) < 0.004 ? 0 : Math.min(0.08, Math.max(-0.08, p)); }
  toggleCue() { this.audio.unlock(); if (!this.deck.setCue(!this.deck.cueUp)) this.say('唱臂还没到唱片上方'); }
  park() { this.deck.park(); }
  /** 抬臂、移到某一曲前的空槽、落下 */
  cueTrack(i: number) { this.audio.unlock(); const g = this.deck.groove; if (!g) return; if (this.brushT > 0) return; if (this.pressing && this.deck.speed !== this.pressing.rpm) this.setSpeed(this.pressing.rpm); if (!this.deck.motor) this.toggleMotor(); this.deck.moveTo(i === 0 ? g.dims.outer + 0.012 : radiusFor(g, i, 0) + 0.005, true); }
  setView(v: View) { this.view = v; this.ctl.enabled = v === 'free'; if (v === 'free') this.ctl.target.copy(this.camGoal.t); }
  stopAuto() { this.auto = false; this.autoRun++; }
  /** 从当前状态一路自动做到落针 */
  async autoplay() {
    this.audio.unlock(); const run = ++this.autoRun; this.auto = true; const ok = () => run === this.autoRun && !this.dead, until = async (f: () => boolean) => { while (ok() && !f()) await wait(40); return ok(); };
    if (this.wrap > 0) { this.unwrap(); if (!await until(() => this.wrap === 0)) return; }
    for (const t of [1, 2, 3]) if (this.T < t - 0.001) { if (!this.goto(t) || !await until(() => this.T >= t)) return; await wait(t === 3 ? 350 : 500); }
    if (!await until(() => !!this.deck.groove)) return;
    if (this.pressing!.rpm !== this.deck.speed) { this.setSpeed(this.pressing!.rpm); await wait(400); } if (!this.deck.motor) this.toggleMotor(); await wait(900); if (!ok()) return;
    if (this.deck.atRest) this.cueTrack(0); await until(() => this.deck.down); if (run === this.autoRun) this.auto = false;
  }
  /** 倒放时间轴：唱臂归位、停转、回到封套 */
  async putAway() {
    const run = ++this.autoRun; this.auto = true; const ok = () => run === this.autoRun && !this.dead, until = async (f: () => boolean) => { while (ok() && !f()) await wait(40); return ok(); };
    this.deck.park(); this.deck.motor = false; if (!await until(() => this.deck.atRest && this.deck.rpm < 1)) return;
    for (const t of [2, 1, 0]) if (this.T > t) { this.goto(t); if (!await until(() => this.T <= t)) return; await wait(250); } this.auto = false;
  }

  // ---------- 指针 ----------
  private pick(e: PointerEvent) {
    const b = this.r.domElement.getBoundingClientRect(); this.ray.setFromCamera(new THREE.Vector2((e.clientX - b.left) / b.width * 2 - 1, 1 - (e.clientY - b.top) / b.height * 2), this.cam);
    const h = this.ray.intersectObjects([...this.rig.hits, this.sleeve, this.inner, this.record].filter((o): o is THREE.Group => !!o), true); const ids = h.map(x => x.object.userData.hit as string);
    // 唱臂的抓取区在唱片前面时优先
    return ids[0] === 'disc' && ids.includes('arm') && this.T > 2.9 ? 'arm' : ids[0] ?? '';
  }
  private onDown = (e: PointerEvent) => {
    this.audio.unlock(); const id = this.pick(e); this.ctl.enabled = this.view === 'free' && !['arm', 'pitch'].includes(id);
    if (!id && this.view !== 'free') return; this.drag = { id, x: e.clientX, y: e.clientY, T: this.T, yaw: this.yaw, pitch: this.pitchA, moved: false, dp: this.deck.pitch };
    if (id === 'arm' && this.T > 2.98) { this.stopAuto(); this.deck.grab(); }
  };
  private onMove = (e: PointerEvent) => {
    const d = this.drag; if (!d) { if (e.pointerType === 'mouse') this.r.domElement.style.cursor = this.hot(this.pick(e)) ? 'grab' : ''; return; }
    const dx = (e.clientX - d.x) / this.el.clientHeight, dy = (e.clientY - d.y) / this.el.clientHeight; if (Math.hypot(dx, dy) > 0.012) d.moved = true; if (!d.moved) return;
    if (d.id === 'arm' && this.deck.held) { this.pick(e); const q = new THREE.Vector3(); if (this.ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), -this.rig.armPlaneY), q)) this.deck.drag(this.rig.radiusFromPoint(q)); }
    else if (d.id === 'pitch') this.setPitch(d.dp + dy * 0.35);
    else if (d.id === 'sleeve' && d.T < 0.05) { this.yaw = this.yawGoal = d.yaw + dx * 5; this.pitchA = this.pitchGoal = Math.max(-0.7, Math.min(0.7, d.pitch + dy * 2)); }
    else if (d.id === 'inner' && d.T < 1.5 && !this.wrap) { this.stopAuto(); this.T = this.Tgoal = Math.min(1.999, Math.max(0.001, d.T + dx * 1.7)); }
    else if (d.id === 'disc' && d.T > 1.5 && !this.brushT) { if (d.T > 2.5 && !this.needleClear) { this.say('针还在唱片上，先抬起唱臂'); this.drag = null; return; } this.stopAuto(); const v = d.T + dy * 1.9; if (d.T > 2.5 && v < 2.97 && this.Tgoal === 3) this.goto(2); this.T = this.Tgoal = Math.min(3, Math.max(1.98, v)); }
  };
  private onUp = () => {
    const d = this.drag; this.drag = null; this.ctl.enabled = this.view === 'free'; if (!d) return; if (this.deck.held) { this.deck.release(); if (!d.moved) this.say('按住唱臂左右拖动，对准再放下'); return; }
    if (d.moved) { if (d.id === 'disc' || (d.id === 'inner' && !this.wrap)) { const v = this.T - d.T; this.goto(v > 0.22 ? Math.floor(d.T + 0.02) + 1 : v < -0.22 ? Math.ceil(d.T - 0.02) - 1 : Math.round(d.T)); } else if (d.id === 'sleeve' && d.T < 0.05) { this.yawGoal = Math.round(this.yaw / Math.PI) * Math.PI; this.pitchGoal = 0; } return; }
    this.stopAuto(); const T = this.T;
    if (d.id === 'sleeve') { if (T < 0.05) this.goto(1); } else if (d.id === 'inner') { if (T < 1.5) this.goto(T < 0.5 ? 1 : 2); } else if (d.id === 'disc') { if (T < 1.2) this.goto(2); else if (T < 2.5) this.goto(3); }
    else if (d.id === 'start') this.toggleMotor(); else if (d.id.startsWith('rpm')) this.setSpeed(Number(d.id.slice(3)) as Rpm); else if (d.id === 'cue') this.toggleCue(); else if (d.id === 'pitch') this.setPitch(0); else if (d.id === 'power') { this.power = !this.power; if (!this.power) this.deck.motor = false; this.audio.click(); }
  };
  private hot(id: string) { return !!id && id !== 'platter' && !(id === 'disc' && this.T > 2.9 && this.deck.down) && !(['sleeve', 'inner'].includes(id) && this.T >= 1.9); }

  // ---------- 帧循环 ----------
  private slow = 0; private quality = 1; private calm = matchMedia('(prefers-reduced-motion: reduce)').matches; private debug = location.search.includes('debug');
  /** 连续掉帧就降分辨率，再不够就停阴影 */
  private adapt(ms: number) { if (this.debug || document.hidden || ms > 400) return; this.slow = this.slow * 0.96 + (ms > 30 ? 1 : 0) * 0.04; if (this.slow > 0.75 && this.quality > 0.4) { this.quality *= 0.75; this.slow = 0; this.r.setPixelRatio(Math.min(devicePixelRatio, 2) * this.quality); this.resize(); if (this.quality < 0.5) { this.r.shadowMap.autoUpdate = false; } } }
  private frame = (now: number) => {
    if (this.dead) return; this.raf = requestAnimationFrame(this.frame); const dt = Math.min(0.5, (now - this.last) / 1000 || 0.016); this.last = now; this.adapt(dt * 1000); this.warp(dt); this.r.render(this.scene, this.cam);
  };
  /** 按小步推进，掉帧时动作仍走真实时间；测试也用它快进 */
  warp(sec: number) { for (let left = sec; left > 1e-6; left -= 1 / 30) this.step(Math.min(left, 1 / 30)); }
  private step(dt: number) {
    const was = this.T;
    if (!this.drag || !['inner', 'disc'].includes(this.drag.id) || !this.drag.moved) { const d = this.Tgoal - this.T, v = dt / (this.calm ? 0.15 : this.T > 2 ? 1.9 : this.T > 1 ? 1.8 : 1.25); this.T = Math.abs(d) <= v ? this.Tgoal : this.T + Math.sign(d) * v; }
    const fd = this.flipGoal - this.flip; this.flip = Math.abs(fd) < 0.004 ? this.flipGoal : this.flip + Math.sign(fd) * Math.min(Math.abs(fd), Math.max(0.12, Math.min(3.4, Math.abs(fd) * 3.4)) * dt);
    this.gate += (this.gateGoal - this.gate) * (1 - Math.exp(-dt * 5)); if (this.drag?.id !== 'sleeve') { this.yaw += (this.yawGoal - this.yaw) * (1 - Math.exp(-dt * 7)); this.pitchA += (this.pitchGoal - this.pitchA) * (1 - Math.exp(-dt * 7)); }
    for (let left = dt; left > 0; left -= 1 / 60) this.deck.step(Math.min(left, 1 / 60));
    const settled = this.T >= 3 && this.flip === this.flipGoal && !!this.record; if (settled && !this.deck.groove && this.pressing && this.Tgoal === 3) this.seat(); if (was < 3 && this.T >= 3) this.audio.click();
    this.wrap = this.wrapGoal < this.wrap ? Math.max(0, this.wrap - dt / 1.3) : this.wrap; if (this.wrap === 0 && this.film) { disposeTree(this.film.root); this.film = undefined; }
    this.dark += (this.darkGoal - this.dark) * (1 - Math.exp(-dt * 3.5)); this.stepBrush(dt); this.slip(dt); if (this.deck.down && this.deck.rpm > 1) this.dust = Math.min(1, this.dust + dt / 2400);
    this.audio.dust = this.dust; this.audio.tick(this.deck);
    const onP = this.T >= 3; this.rig.update(this.deck, this.power, !!this.pressing?.largeHole);
    if (this.sleeve && this.inner && this.record && this.pressing) {
      const q = ritualPose({ T: this.T, flip: this.flip, gate: this.gate, yaw: this.yaw, pitch: this.pitchA, platter: this.deck.angle, size: this.pressing.size, aspect: this.cam.aspect });
      for (const [o, k] of [[this.sleeve, q.sleeve], [this.inner, q.inner], [this.record, q.disc]] as const) { o.position.copy(k.p); o.quaternion.copy(k.q); }
      if (onP) this.record.position.y = Y0 + (this.record.userData.half as number) + Math.abs(Math.sin(this.flip)) * DIMS[this.pressing.size].radius * 1.05;
      if (onP && this.flip === this.flipGoal) this.record.rotateX(WORN[this.audio.grade] * 0.007 + 0.0006);
      this.sleeve.updateMatrixWorld(); this.film?.set(this.wrap); this.mood();
      const f = this.sleeve.userData.flap as THREE.Object3D | null; if (f) f.rotation.y = -this.gate * (Math.PI - 0.12);
    }
    this.camera(dt); this.msgT -= dt; if (this.msgT < 0) this.message = ''; this.emitT -= dt; if (this.emitT < 0) { this.emitT = 0.1; this.emit(); }
  }
  private stepBrush(dt: number) {
    if (this.brushT <= 0) return; this.brushT += dt / 5; const k = this.brushT, b = this.brush; if (k >= 1) { this.brushT = 0; b.visible = false; return; }
    const down = THREE.MathUtils.smoothstep(k, 0, 0.18), off = THREE.MathUtils.smoothstep(k, 0.78, 1), R = DIMS[this.pressing!.size].radius; b.visible = true; b.scale.x = Math.min(1, (R - 0.5) / 1.02);
    b.position.set(0, Y0 + (this.record!.userData.half as number) * 2 + (1 - down) * 1.1 + off * 0.75, 0.5 + (R - 0.5) / 2 + off * 1.5); b.rotation.set(off * 0.5, Math.PI / 2, 0, 'YXZ');
    if (k > 0.18 && k < 0.78 && this.deck.rpm > 5) this.dust = Math.max(0, this.dust - dt * 0.33);
  }
  private mood() {
    const d = this.dark; for (const [l, v] of this.lamps) l.intensity = v * (1 - d * 0.965); this.scene.environmentIntensity = 0.62 * (1 - d * 0.9); (this.scene.background as THREE.Color).set('#dddbd5').lerp(new THREE.Color('#0d0e10'), d);
    for (const m of this.record!.userData.glows as THREE.MeshPhysicalMaterial[]) m.emissiveIntensity = 0.12 + d * 1.5;
    for (const p of (this.record!.userData.dust as THREE.Group).children as THREE.Points[]) (p.material as THREE.PointsMaterial).opacity = this.dust * 0.55 * (1 - d), p.visible = d < 0.5 && this.dust > 0.02;
  }
  private camera(dt: number) {
    const asp = this.cam.aspect, g = this.camGoal, k = Math.min(1, Math.max(0, (this.T - 2.1) / 0.8)), wide = Math.max(1, 1.45 / asp), sm = THREE.MathUtils.smoothstep, pair = Math.max(this.gate, sm(this.T, 0, 0.6) * (1 - sm(this.T, 1.5, 2)));
    if (this.view === 'free') { this.ctl.update(); return; }
    if (this.view === 'top') { g.t.set(0.45, 1.2, 0.02); g.p.set(0.45, 1.2 + 7.6 * wide, 0.12); }
    else if (this.view === 'needle') { const p = this.rig.stylus.getWorldPosition(new THREE.Vector3()); g.t.copy(p).add(new THREE.Vector3(0, 0.03, 0)); g.p.copy(p).add(new THREE.Vector3(-0.9, 0.55, 1.75)); }
    else { const held = new THREE.Vector3(0, HELD.y + 0.05, HELD.z), hp = new THREE.Vector3(0, 3.7, HELD.z + 7.6 * Math.max(1, 1.55 / asp * (0.6 + 0.4 * pair))), dt0 = new THREE.Vector3(0.5, 0.95, 0.1), dp = new THREE.Vector3(0.1, 1 + 4.5 * wide, 0.1 + 6.1 * wide); g.t.lerpVectors(held, dt0, k); g.p.lerpVectors(hp, dp, k); }
    const e = this.camInit && !this.calm ? 1 - Math.exp(-dt * 3.2) : 1; this.camInit = true; this.cam.position.lerp(g.p, e); this.ctl.target.lerp(g.t, e); this.cam.lookAt(this.ctl.target);
  }
  private resize() { const w = this.el.clientWidth || 1, h = this.el.clientHeight || 1; this.r.setSize(w, h); this.cam.aspect = w / h; this.cam.updateProjectionMatrix(); }

  // ---------- 状态 ----------
  subscribe(f: (s: StageState) => void) { this.subs.add(f); f(this.state()); return () => { this.subs.delete(f); }; }
  private emit() { const s = this.state(); this.subs.forEach(f => f(s)); }
  state(): StageState {
    const d = this.deck; return { T: this.T, busy: (this.wrap > 0 && this.wrapGoal === 0) || this.brushT > 0 || this.T !== this.Tgoal || this.flip !== this.flipGoal, auto: this.auto, sideIndex: this.side, disc: this.discIndex, gate: this.gateGoal > 0, gatefold: this.pressing?.packaging === 'gatefold', power: this.power, motor: d.motor, speed: d.speed, rpm: d.rpm, pitch: d.pitch, cueUp: d.cueUp, down: d.down, atRest: d.atRest, moving: !!d.job || d.held, overDisc: d.overDisc, spot: d.spot, plays: (d.groove?.bands ?? []).map(b => b.play), view: this.view, message: this.message, wrapped: this.wrapGoal > 0, dust: this.dust, brushing: this.brushT > 0, dark: this.darkGoal > 0, table: this.spec, grade: this.audio.grade, cart: this.audio.cart.id, force: this.audio.force };
  }
  dispose() { this.dead = true; this.stopAuto(); cancelAnimationFrame(this.raf); this.ro.disconnect(); removeEventListener('pointerup', this.onUp); this.audio.dispose(); this.ctl.dispose(); disposeTree(this.scene); this.r.dispose(); this.r.domElement.remove(); }
}
