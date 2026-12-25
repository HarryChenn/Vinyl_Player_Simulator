import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import type { Album, Grade, Pressing, Rpm } from '../catalog/types';
import { buildGroove, dimsOf, radiusFor, type GrooveMap, type NeedleSpot } from '../audio/groove';
import { Deck, REST_R } from '../audio/deck';
import { DeckAudio } from '../audio/engine';
import { rng } from '../rng';
import { buildInner, buildSleeve } from './sleeve';
import { buildRecord, canvasTex, disposeTree } from './record';
import { buildTurntable, Y0, type TurntableRig } from './turntable';
import { L } from '../i18n';
import { CARTRIDGES } from '../audio/cartridges';
import { savedTurntable, saveTurntable, TURNTABLES, type TurntableSpec } from './turntables';
import { contactShadow, WORN } from './extras';
import { Focus } from './focus';
import { buildHifi, type Hifi } from './hifi';
import { Stain } from './stain';
import { buildClock } from './clock';
import { daylight, hourGap, hourNow, wrapHour, type Light } from './day';
import { HELD, ritualPose, WALL_Z } from './ritual';
import { canvas, loadArtFont, paletteFrom } from './art';

export type View = 'auto' | 'top' | 'needle' | 'free';
export interface StageState {
  T: number; busy: boolean; auto: boolean; sideIndex: number; disc: number; gate: boolean; gatefold: boolean; power: boolean; motor: boolean; speed: Rpm; rpm: number; pitch: number;
  cueUp: boolean; down: boolean; atRest: boolean; moving: boolean; overDisc: boolean; spot: NeedleSpot; plays: number[]; view: View; message: string; held: boolean; dark: boolean; glow: boolean; table: TurntableSpec; grade: Grade; volume: number; hour: number;
}
/** 下一步该碰哪里：给提示点用 */
export type Cue = 'pull' | 'take' | 'seat' | 'start' | 'speed' | 'arm' | 'lever' | 'lift';
const loadImg = (u?: string) => !u ? Promise.resolve(undefined) : new Promise<HTMLImageElement | undefined>(ok => { const i = new Image(); i.crossOrigin = 'anonymous'; i.onload = () => ok(i); i.onerror = () => ok(undefined); i.src = u.replace('https://i.discogs.com/', 'discogs-img/'); });
const wait = (ms: number) => new Promise(r => setTimeout(r, ms));

/** 内袋平时露出一点边 */
const PEEK = 0.14;
/** 用户拖定的钟点；没拖过就跟着现在走。换唱片时保留，刷新后回到现在 */
let picked: number | null = null;
export class Stage {
  readonly deck = new Deck(); readonly audio = new DeckAudio();
  private r: THREE.WebGLRenderer; private scene = new THREE.Scene(); private cam = new THREE.PerspectiveCamera(34, 1, 0.05, 60); private ctl: OrbitControls; private rig: TurntableRig;
  private sleeve?: THREE.Group; private inner?: THREE.Group; private record?: THREE.Group; private grooves: GrooveMap[] = [];
  private album?: Album; private pressing?: Pressing;
  private T = 0; private Tgoal = 0; private flip = 0; private flipGoal = 0; private gate = 0; private gateGoal = 0; private yaw = 0; private pitchA = 0; private yawGoal = 0; private pitchGoal = 0;
  private discIndex = 0; private side = 0; private power = true; private auto = false; private autoRun = 0; private view: View = 'auto'; private message = ''; private msgT = 0;
  private raf = 0; private last = 0; private subs = new Set<(s: StageState) => void>(); private emitT = 0; private dead = false; private loadId = 0; private ro: ResizeObserver;
  private drag: { id: string; x: number; y: number; T: number; yaw: number; pitch: number; moved: boolean; dp: number; flip: number; gate: number; off: number } | null = null; private ray = new THREE.Raycaster(); private camGoal = { p: new THREE.Vector3(), t: new THREE.Vector3() }; private camInit = false;

  constructor(private el: HTMLElement) {
    const r = this.r = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    r.setPixelRatio(Math.min(devicePixelRatio, 2)); r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap; r.toneMapping = THREE.NeutralToneMapping; r.toneMappingExposure = 1.3; el.appendChild(r.domElement);
    this.room(); r.localClippingEnabled = true; this.spec = savedTurntable(); this.rig = buildTurntable(this.spec); this.scene.add(this.rig.root); this.stain.on(this.scene); this.wire(); this.tune();
    this.ctl = new OrbitControls(this.cam, r.domElement); this.ctl.enableDamping = true; this.ctl.enablePan = false; this.ctl.minDistance = 1.4; this.ctl.maxDistance = 11; this.ctl.maxPolarAngle = 1.5; this.ctl.enabled = false;
    this.deck.onDrop = () => this.audio.needleDrop(); this.deck.onSkip = () => this.audio.skip(); this.audio.onError = () => this.say(L('有音频没能加载', 'Some audio could not be loaded'));
    const d = r.domElement; d.style.touchAction = 'none'; d.addEventListener('pointerdown', this.onDown, { capture: true }); d.addEventListener('pointermove', this.onMove); d.addEventListener('pointerleave', () => { if (!this.drag) this.setHover('', 0, 0); }); d.addEventListener('wheel', () => { if (this.view !== 'free') this.setView('free'); }, { capture: true, passive: true }); addEventListener('pointercancel', this.onUp); addEventListener('pointerup', this.onUp);
    this.ro = new ResizeObserver(() => this.resize()); this.ro.observe(el); this.resize(); this.raf = requestAnimationFrame(this.frame);
  }

  private spec: TurntableSpec; private dark = 0; private darkGoal = 0; 
  private tune() { const s = this.spec, d = this.deck; d.up = s.up; d.brake = s.down; d.autoReturn = s.autoReturn; d.autoStart = s.autoStart; this.audio.cart = CARTRIDGES[s.cart]; this.audio.mains = s.body !== 'horn'; if (!s.pitch) d.pitch = 0; if (!s.speeds.includes(d.speed)) d.speed = s.speeds[0]; this.audio.voice = { wow: s.wow, rumble: s.rumble, hi: s.hi, lo: s.lo }; }
  setTurntable(id: string) {
    const s = TURNTABLES.find(t => t.id === id); if (!s || s === this.spec) return; if (!this.needleClear) { this.deck.park(); this.say(L('唱臂正在归位，再点一次换唱机', 'Returning the arm. Tap again to switch.')); return; }
    disposeTree(this.rig.root); this.spec = s; saveTurntable(id); this.rig = buildTurntable(s); this.scene.add(this.rig.root); this.wire(); this.deck.motor = false; this.deck.armR = REST_R; this.deck.cueUp = true; this.tune(); this.emit();
  }
  setGrade(g: Grade) {
    this.audio.grade = g; const k = WORN[g], w = this.sleeve?.userData.wear as THREE.MeshBasicMaterial | undefined, s = this.record?.userData.scratch as THREE.MeshBasicMaterial | undefined; if (w) w.opacity = Math.max(0, k - 0.1) * 0.85; if (s) s.opacity = k * 0.9;
    const m = this.deck.groove, R = rng(`${this.pressing?.id}${this.side}`); this.deck.scratches = []; if (m) for (let i = 0; i < (g === 'G' ? 3 : g === 'VG' ? 1 : 0); i++) this.deck.scratches.push({ r: m.dims.outer - (0.12 + R() * 0.76) * (m.dims.outer - m.end), left: 2 + Math.floor(R() * 3) });
  }
  toggleDark() { this.darkGoal = this.darkGoal ? 0 : 1; }

  // ---------- 房间 ----------
  private room() {
    const s = this.scene; s.background = new THREE.Color('#dddbd5');
    // 橡木桌面
    const [c, g] = canvas(2048, 1024), R = rng('oak'); g.fillStyle = '#bda78c'; g.fillRect(0, 0, 2048, 1024);
    for (let b = 0; b < 5; b++) { const y0 = b * 205; g.fillStyle = `rgba(${R() < 0.5 ? '120,84,52' : '214,198,176'},${0.05 + R() * 0.12})`; g.fillRect(0, y0, 2048, 205); for (let i = 0; i < 90; i++) { const y = y0 + R() * 205, amp = 2 + R() * 7, f = 0.002 + R() * 0.003, ph = R() * 9; g.strokeStyle = `rgba(104,82,60,${0.03 + R() * 0.12})`; g.lineWidth = 0.6 + R() * 2.2; g.beginPath(); for (let x = 0; x <= 2048; x += 32) g.lineTo(x, y + Math.sin(x * f + ph) * amp); g.stroke(); } g.fillStyle = 'rgba(80,52,30,.4)'; g.fillRect(0, y0, 2048, 2); }
    const wood = canvasTex(c); wood.wrapS = wood.wrapT = THREE.MirroredRepeatWrapping; wood.repeat.set(2.7, 2.4);
    const table = new THREE.Mesh(new THREE.PlaneGeometry(44, 26), new THREE.MeshPhysicalMaterial({ map: wood, roughness: 0.5, clearcoat: 0.12, clearcoatRoughness: 0.5 })); table.rotation.x = -Math.PI / 2; table.position.z = WALL_Z + 13; table.receiveShadow = true;
    const wall = new THREE.Mesh(new THREE.PlaneGeometry(40, 18), new THREE.MeshStandardMaterial({ map: this.plaster(), roughness: 0.95 })); wall.position.set(0, 9, WALL_Z); wall.receiveShadow = true; s.add(table, wall);
    const k = this.key; k.castShadow = true; k.shadow.mapSize.set(2048, 2048); Object.assign(k.shadow.camera, { left: -8, right: 8, top: 7, bottom: -5, near: 1, far: 24 }); k.shadow.radius = 5; k.shadow.bias = -0.0009; k.shadow.normalBias = 0.016;
    this.spot.position.set(3.5, 7, -1.5); this.spot.target.position.set(0.6, 1, 0); s.add(k, this.hemi, this.fill, this.spot, this.spot.target, this.clock.root); this.mood(); this.reflect(true);
  }
  private key = new THREE.DirectionalLight(); private hemi = new THREE.HemisphereLight('#dfe9e4', '#9a8f84'); private fill = new THREE.DirectionalLight(); private spot = new THREE.SpotLight('#ffeedb', 0, 16, 0.55, 0.9, 1.7);
  private clock = buildClock(); private hour = picked ?? hourNow(); private hourGoal = this.hour; private light: Light = daylight(this.hour); private lit = this.hour;
  /** 换时间；null 是回到现在 */
  setHour(h: number | null) { picked = h === null ? null : wrapHour(h); this.hourGoal = picked ?? hourNow(); if (h !== null) this.hour = this.hourGoal; this.emit(); }
  private env = new THREE.Scene(); private pm?: THREE.PMREMGenerator; private envRT?: THREE.WebGLRenderTarget; private envHour = 0; private envAge = 0;
  /** 反射环境：窗、天花板、灯，黑胶的高光全靠它。重画一次约等于画两帧，所以时间走出一小段、又隔了 10 帧以上才换；慢机器上自然换得更稀 */
  private reflect(now = false) {
    const gap = Math.abs(hourGap(this.envHour, this.hour)); this.envAge++; if (!now && (gap < 0.08 || this.envAge < 10 || ((this.hour !== this.hourGoal || this.dragging === 'clock') && gap < 0.4))) return; this.envHour = this.hour; this.envAge = 0;
    const l = this.light, e = this.env, v = l.level, box = (x: number, y: number, z: number, w: number, h: number, k: number, c: THREE.ColorRepresentation) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(k), side: THREE.DoubleSide })); m.position.set(x, y, z); m.lookAt(0, 0, 0); e.add(m); };
    disposeTree(e); e.clear(); e.background = new THREE.Color('#2a2a29').multiplyScalar(v); box(-7, 6, 3, 4, 7, l.winI, l.win); box(6, 7, -4, 6, 2, 5 * (1 - l.lamp) * v, '#dfeaff'); box(0, 9, 0, 5, 5, 0.75 * v, '#ffffff'); box(3, 3, 9, 8, 3, 0.9 * v, '#ffe9cf'); box(0, -6, 0, 16, 16, 0.25 * v, '#8a5b34');
    if (l.lamp > 0) box(2.8, 9.4, 4.4, 2.6, 2.6, 15 * l.lamp, '#ffd6a6');
    this.pm ??= new THREE.PMREMGenerator(this.r); const old = this.envRT; this.envRT = this.pm.fromScene(e, 0.02); this.scene.environment = this.envRT.texture; old?.dispose();
  }

  /** 墙：靠桌面处稍暗 */
  private plaster() {
    const [c, g] = canvas(16, 1024), q = g.createLinearGradient(0, 0, 0, 1024); q.addColorStop(0, '#c4c6c7'); q.addColorStop(0.7, '#d2d4d4'); q.addColorStop(0.93, '#cccdcc'); q.addColorStop(1, '#a9a7a2'); g.fillStyle = q; g.fillRect(0, 0, 1024, 1024);
    return canvasTex(c);
  }

  // ---------- 装载 ----------
  /** spare：版本自己的封面贴不上时改用的图，比如没有图片转发的静态托管 */
  async load(a: Album, p: Pressing, spare?: Promise<string | undefined>) {
    const id = ++this.loadId; this.stopAuto(); this.album = a; this.pressing = p; this.T = this.Tgoal = 0; this.flip = this.flipGoal = 0; this.gate = this.gateGoal = 0; this.yaw = this.yawGoal = 0; this.discIndex = this.side = 0; this.deck.groove = null; this.deck.motor = false; this.deck.armR = REST_R; this.deck.cueUp = true; this.deck.job = null; this.deck.pitch = 0; this.camInit = false;
    const [cover, back] = await Promise.all([loadImg(p.coverUrl ?? (a.plain ? undefined : a.coverUrl?.replace('600x600bb', '1200x1200bb'))).then(async i => i ?? loadImg(await spare)), loadImg(p.backUrl)]); if (id !== this.loadId || this.dead) return; this.cover = cover;
    if (cover && !a.palette) { const [, g] = canvas(48); g.drawImage(cover, 0, 0, 48, 48); try { a.palette = paletteFrom(g.getImageData(0, 0, 48, 48).data); } catch { /* 跨域图片读不了像素 */ } }
    await loadArtFont([a.title, a.artist, p.label, p.catno, p.country, p.look.text, ...p.sides.flatMap(s => s.tracks.map(t => t.title))].join('')); if (id !== this.loadId || this.dead) return;
    for (const o of [this.sleeve, this.inner]) if (o) disposeTree(o);
    this.sleeve = buildSleeve(a, p, cover, back); this.inner = buildInner(p, a); this.tag(this.sleeve, 'sleeve'); this.tag(this.inner, 'inner'); this.scene.add(this.sleeve, this.inner); this.stain.on(this.sleeve); this.stain.on(this.inner); this.makeRecord();
    this.setGrade(this.audio.grade);
  }
  private cover?: HTMLImageElement;
  private tag(o: THREE.Object3D, id: string) { o.traverse(n => { n.userData.hit = id; }); }
  private makeRecord() {
    if (this.record) disposeTree(this.record); const p = this.pressing!, a = this.album!;
    this.grooves = p.sides.map(s => buildGroove(s, p.size, p.shape)); const g = (i: number) => this.grooves[i] ?? buildGroove({ name: '', tracks: [] }, p.size, p.shape);
    this.record = buildRecord(a, p, this.discIndex, [g(this.discIndex * 2), g(this.discIndex * 2 + 1)], this.cover); this.tag(this.record, 'disc'); this.stain.on(this.record, true); this.scene.add(this.record); this.deck.discRpm = p.rpm; this.setGrade(this.audio.grade);
  }
  private seat() {
    const p = this.pressing!, s = p.sides[this.side]; this.deck.groove = this.grooves[this.side] ?? null; this.setGrade(this.audio.grade);
    this.audio.loadSide(s ?? null, (i, d) => { s.tracks[i].audioDuration = d; const g = this.grooves[this.side] = buildGroove(s, p.size, p.shape); if (this.T > 2.98 && p === this.pressing) this.deck.groove = g; });
  }
  setTrackAudio(side: number, track: number, url: string) { const t = this.pressing?.sides[side]?.tracks[track]; if (!t) return; t.audioUrl = url; if (this.T > 2.98 && side === this.side) this.seat(); }

  // ---------- 操作 ----------
  say(m: string) { this.message = m; this.msgT = 3.2; this.emit(); }
  /** 声音要等第一次点击才能启动；那时唱片已经在盘上的话，补装这一面的音频 */
  unlock() { if (this.audio.unlock() && this.T > 2.98) this.seat(); }
  private get needleClear() { return this.deck.atRest || !this.deck.overDisc; }
  goto(T: number) {
    if (this.T > 2.5 && T < 2.98 && !this.needleClear) { this.deck.park(); this.say(L('先等唱臂归位', 'Wait for the arm to return')); return false; }
    if (this.view === 'free') this.setView('auto');
    if (this.Tgoal === 3 && T < 3) { this.deck.motor = false; this.deck.groove = null; this.audio.loadSide(null, () => {}); }
    if (T > 0) { this.gateGoal = 0; this.yawGoal = 0; this.pitchGoal = 0; }
    this.Tgoal = T; return true;
  }
  toggleGate() { if (this.T < 0.05) { this.gateGoal = this.gateGoal ? 0 : 1; this.yawGoal = 0; this.pitchGoal = 0; } }
  turnSleeve() { this.gateGoal = 0; this.yawGoal = Math.round(this.yawGoal / Math.PI) % 2 ? 0 : Math.PI; this.pitchGoal = 0; }
  flipDisc() {
    if (this.T < 1.9 || this.flip !== this.flipGoal) return false;
    if (this.T > 2.5) { if (!this.needleClear) { this.deck.park(); this.say(L('先等唱臂归位再翻面', 'Wait for the arm to return before flipping')); return false; } if (this.deck.rpm > 0) this.deck.motor = false; this.deck.groove = null; }
    this.flipGoal += Math.PI; this.faceUp(); return true;
  }
  private faceUp() { this.side = this.discIndex * 2 + Math.abs(Math.round(this.flipGoal / Math.PI) % 2); }
  pickDisc(i: number) { if (this.T > 0.02 || i === this.discIndex) return; this.discIndex = i; this.side = i * 2; this.flip = this.flipGoal = 0; this.makeRecord(); }
  toggleMotor() { this.unlock(); this.audio.click(); if (!this.power) this.power = true; this.deck.motor = !this.deck.motor; }
  setSpeed(s: Rpm) { if (!this.spec.speeds.includes(s)) { this.say(L(`这台唱机没有 ${s} 转`, `This turntable has no ${s} rpm`)); return; } this.unlock(); this.audio.click(); this.deck.speed = s; }
  setPitch(p: number) { this.deck.pitch = Math.abs(p) < 0.004 ? 0 : Math.min(0.08, Math.max(-0.08, p)); }
  toggleCue() { this.unlock(); if (!this.deck.setCue(!this.deck.cueUp)) this.say(L('唱臂还没到唱片上方', 'The arm is not over the record yet')); }
  park() { this.deck.park(); }
  /** 停止：唱臂归位，唱盘停转 */
  stop() { this.stopAuto(); this.deck.park(); this.deck.motor = false; }
  /** 抬臂、移到某一曲前的空槽、落下 */
  cueTrack(i: number) { this.unlock(); const g = this.deck.groove; if (!g) return; if (this.pressing && this.deck.speed !== this.pressing.rpm) this.setSpeed(this.pressing.rpm); if (!this.deck.motor) this.toggleMotor(); this.deck.moveTo(i === 0 ? g.dims.outer + 0.012 : radiusFor(g, i, 0) + 0.005, true); }
  setView(v: View) { this.view = v; this.ctl.enabled = v === 'free'; this.emit(); }
  stopAuto() { this.auto = false; this.autoRun++; }
  /** 从当前状态一路自动做到落针 */
  async autoplay() {
    this.unlock(); const run = ++this.autoRun; this.auto = true; const ok = () => run === this.autoRun && !this.dead, until = async (f: () => boolean) => { while (ok() && !f()) await wait(40); return ok(); };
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
  /** 悬停的部件和屏幕坐标，给鼠标提示用 */
  onHover?: (id: string, x: number, y: number) => void; private hover = '';
  private setHover(id: string, x: number, y: number) { if (id !== this.hover) { this.rig.light(this.hover, 0); this.rig.light(id, 0.16); this.hifi?.light(id === 'vol' ? 0.16 : 0); this.clock.light(id === 'clock' ? 0.12 : 0); this.hover = id; } this.onHover?.(id, x, y); }
  private aim(e: PointerEvent) { const b = this.r.domElement.getBoundingClientRect(); this.ray.setFromCamera(new THREE.Vector2((e.clientX - b.left) / b.width * 2 - 1, 1 - (e.clientY - b.top) / b.height * 2), this.cam); }
  private pick(e: PointerEvent): string {
    this.aim(e); const h = this.ray.intersectObjects([...this.rig.hits, this.hifi?.knob, this.clock.root, this.sleeve, this.inner, this.record].filter((o): o is THREE.Group => !!o), true), ids = h.map(x => x.object.userData.hit as string), T = this.T;
    // 唱臂的抓取区在唱片前面时优先
    const id = ids[0] === 'disc' && ids.includes('arm') && T > 2.9 ? 'arm' : ids[0] ?? '';
    if (T < 0.05 && this.gate > 0.5 && (id === 'sleeve' || id === 'inner')) return 'gate';
    // 封套开口一侧：往右是抽内袋，往左是翻开折门
    if (T < 0.05 && id === 'sleeve') return Math.abs(this.yaw) < 0.35 && this.sleeve!.worldToLocal(h[0].point.clone()).x > (this.sleeve!.userData.w as number) * 0.2 ? 'edge' : 'sleeve';
    if (T < 0.05 && id === 'inner') return 'edge';
    if (T < 1.9 && id === 'disc') return 'inner';
    if (T >= 1.9 && (id === 'sleeve' || id === 'inner')) return 'store';
    if (T < 2.9 && this.rig.hits.some(o => o.userData.hit === id)) return '';
    return id === 'platter' ? '' : id;
  }
  private armPoint(e: PointerEvent) { this.aim(e); const q = new THREE.Vector3(); return this.ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), -this.rig.armPlaneY), q) ? this.rig.radiusFromPoint(q) : null; }
  /** 指针绕座钟中心的角度，从 12 点起顺时针 */
  private clockAngle(e: PointerEvent) { const b = this.r.domElement.getBoundingClientRect(), [x, y] = this.spotOf('clock'); return Math.atan2(e.clientX - b.left - x, y - e.clientY + b.top); }
  private onDown = (e: PointerEvent) => {
    if (this.drag) return; this.unlock(); const id = this.pick(e); this.setHover('', 0, 0);
    // 空白处拖动就是转视角
    this.ctl.enabled = !id; if (!id) { this.empty = [e.clientX, e.clientY]; return; }
    this.r.domElement.setPointerCapture(e.pointerId); this.r.domElement.style.cursor = 'grabbing'; this.drag = { id, x: e.clientX, y: e.clientY, T: this.T, yaw: this.yaw, pitch: this.pitchA, moved: false, dp: id === 'vol' ? this.audio.volume : this.deck.pitch, flip: this.flip, gate: this.gate, off: 0 };
    if (id === 'arm') { this.stopAuto(); this.drag.off = this.deck.armR - (this.armPoint(e) ?? this.deck.armR); this.deck.grab(); }
    if (id === 'clock') this.drag.off = this.clockAngle(e);
    if (id === 'disc' && this.T > 2.98 && this.deck.down) this.deck.touch(true);
  };
  private empty: [number, number] | null = null;
  private onMove = (e: PointerEvent) => {
    if (this.empty && this.view !== 'free' && Math.hypot(e.clientX - this.empty[0], e.clientY - this.empty[1]) > 5) this.setView('free');
    const d = this.drag; if (!d) { if (e.pointerType === 'mouse' && !this.empty) { const id = this.pick(e), h = this.hot(id) ? id : ''; this.r.domElement.style.cursor = !h ? '' : /^(start|rpm|cue|power|store)/.test(h) ? 'pointer' : 'grab'; this.setHover(h, e.clientX, e.clientY); } return; }
    const H = Math.min(this.el.clientHeight, this.el.clientWidth), dx = (e.clientX - d.x) / H, dy = (e.clientY - d.y) / H;
    if (!d.moved && Math.hypot(dx, dy) * H > 6) {
      d.moved = true;
      // 第一下的方向决定动作
      if (d.id === 'edge') { d.id = dx < 0 && Math.abs(dx) > Math.abs(dy) ? this.pressing?.packaging === 'gatefold' ? 'gate' : 'sleeve' : 'inner'; d.T = PEEK; }
      else if (d.id === 'disc' && d.T < 2.5 && Math.abs(dx) > Math.abs(dy)) d.id = 'flip';
      if (d.id === 'inner' || d.id === 'disc') { this.stopAuto(); if (this.view === 'free') this.setView('auto'); }
    }
    if (!d.moved) return;
    if (d.id === 'arm') { const r = this.armPoint(e); if (r !== null) this.deck.drag(r + d.off); }
    else if (d.id === 'pitch') this.setPitch(d.dp + dy * 0.35);
    else if (d.id === 'vol') this.setVolume(d.dp + (dx - dy) * 1.4);
    // 拖一圈是 12 小时，和时针一样
    else if (d.id === 'clock') { const a = this.clockAngle(e), t = a - d.off; d.off = a; this.setHour(this.hourGoal + Math.atan2(Math.sin(t), Math.cos(t)) / Math.PI * 6); }
    else if (d.id === 'gate') this.gate = this.gateGoal = Math.min(1, Math.max(0, d.gate - dx * 1.5));
    else if (d.id === 'sleeve') { this.yaw = this.yawGoal = d.yaw + dx * 5; this.pitchA = this.pitchGoal = Math.max(-0.7, Math.min(0.7, d.pitch + dy * 2)); }
    else if (d.id === 'inner') this.T = this.Tgoal = Math.min(1.999, Math.max(0.001, d.T + dx * 1.9));
    else if (d.id === 'flip') this.flip = this.flipGoal = d.flip - dx * 6;
    else if (d.id === 'disc' && !this.deck.hand) { if (d.T > 2.5 && !this.needleClear) { this.say(L('针还在唱片上，先把唱臂移开', 'Move the arm off the record first')); this.drag = null; return; } const v = d.T + dy * 1.9; if (d.T > 2.5 && v < 2.97 && this.Tgoal === 3) this.goto(2); this.T = this.Tgoal = Math.min(3, Math.max(1, v)); }
  };
  private onUp = () => {
    const d = this.drag; this.drag = null; this.empty = null; this.ctl.enabled = this.view === 'free'; this.r.domElement.style.cursor = ''; if (!d) return; this.deck.touch(false);
    if (this.deck.held) { if (d.moved) this.deck.release(); else { this.deck.held = false; this.say(L('按住唱臂拖到唱片上，松手落针', 'Drag the arm over the record and let go')); } return; }
    if (d.moved) {
      if (d.id === 'disc' || d.id === 'inner') { const v = this.T - d.T; this.goto(Math.min(3, Math.max(0, v > 0.2 ? Math.max(Math.round(this.T), Math.floor(d.T + 0.02) + 1) : v < -0.2 ? Math.min(Math.round(this.T), Math.ceil(d.T - 0.02) - 1) : Math.round(d.T)))); }
      else if (d.id === 'flip') { const v = d.flip - this.flip, n = Math.abs(v) > 0.7 ? Math.max(1, Math.round(Math.abs(v) / Math.PI)) : 0; this.flipGoal = Math.round(d.flip / Math.PI) * Math.PI - Math.sign(v) * n * Math.PI; this.faceUp(); }
      else if (d.id === 'gate') this.gateGoal = Math.abs(this.gate - d.gate) > 0.18 ? (this.gate > d.gate ? 1 : 0) : Math.round(d.gate);
      else if (d.id === 'sleeve') { this.yawGoal = Math.round(this.yaw / Math.PI) * Math.PI; this.pitchGoal = 0; }
      return;
    }
    if (d.id === 'clock') this.setHour(null); if (d.id === 'clock' || d.id === 'vol' || (this.deck.down && d.id === 'disc')) return; this.stopAuto(); const T = this.T;
    if (d.id === 'sleeve' || d.id === 'edge') this.goto(1); else if (d.id === 'gate') this.toggleGate(); else if (d.id === 'inner') this.goto(T < 0.5 ? 1 : 2); else if (d.id === 'disc') { if (T < 2.5) this.goto(3); } else if (d.id === 'store') void this.putAway();
    else if (d.id === 'start') this.toggleMotor(); else if (d.id.startsWith('rpm')) this.setSpeed(Number(d.id.slice(3)) as Rpm); else if (d.id === 'cue') this.toggleCue(); else if (d.id === 'pitch') this.setPitch(0); else if (d.id === 'power') { this.power = !this.power; if (!this.power) this.deck.motor = false; this.audio.click(); }
  };
  private hot(id: string) { return !!id && !(id === 'disc' && this.T > 2.9 && !this.needleClear && !this.deck.down); }

  // ---------- 引导 ----------
  /** 下一步，以及它在 3D 里的位置 */
  next(): Cue | null {
    const d = this.deck, p = this.pressing; if (!this.record || !p || this.auto || this.drag || this.T !== this.Tgoal || d.job || this.flip !== this.flipGoal || this.gate > 0.1 || this.view === 'needle') return null;
    if (this.T < 0.5) return Math.abs(this.yaw) < 0.3 ? 'pull' : null; if (this.T < 1.5) return 'take'; if (this.T < 2.5) return 'seat';
    if (d.down && d.spot.zone === 'locked') return 'lift'; if (d.speed !== p.rpm) return this.spec.speeds.includes(p.rpm) ? 'speed' : null; if (!d.motor && !(this.spec.autoStart && d.atRest)) return 'start'; if (d.atRest) return 'arm'; return d.overDisc && d.cueUp ? 'lever' : null;
  }
  doNext() { this.unlock(); const n = this.next(); if (n === 'pull') this.goto(1); else if (n === 'take') this.goto(2); else if (n === 'seat') this.goto(3); else if (n === 'start') this.toggleMotor(); else if (n === 'speed') this.setSpeed(this.pressing!.rpm); else if (n === 'arm') this.cueTrack(0); else if (n === 'lever') this.toggleCue(); else if (n === 'lift') this.park(); }
  /** 部件在画布上的像素位置 */
  spotOf(n: Cue | 'stylus' | 'pitch' | 'vol' | 'clock'): [number, number] {
    const v = new THREE.Vector3(), R = this.pressing ? dimsOf(this.pressing).far : 1.5, o = this.rig.controls;
    if (n === 'pull') this.sleeve!.localToWorld(v.set(R * 0.84, 0, 0.05)); else if (n === 'take') this.inner!.localToWorld(v.set(R * 0.5, 0, 0.05)); else if (n === 'seat') v.copy(this.record!.position).add(new THREE.Vector3(0, -R * 0.68, 0.1));
    else if (n === 'stylus') this.rig.stylus.getWorldPosition(v); else if (n === 'vol') this.hifi?.knob.getWorldPosition(v); else if (n === 'clock') this.clock.face.getWorldPosition(v); else (n === 'speed' ? o[`rpm${this.pressing!.rpm}`] : n === 'lever' ? o.cue : n === 'lift' ? o.arm : o[n]).getWorldPosition(v);
    if (n === 'arm' || n === 'lift') this.rig.controls.arm.localToWorld(v.set(0.33, 0.03, 0)); v.project(this.cam); return [(v.x + 1) / 2 * this.el.clientWidth, (1 - v.y) / 2 * this.el.clientHeight];
  }
  get dragging() { return this.drag?.moved ? this.drag.id : ''; }
  /** 每帧画完后调用，界面用它让提示跟着 3D 走 */
  onFrame?: () => void;

  // ---------- 帧循环 ----------
  private stain = new Stain(); private hifi: Hifi | null = null;
  /** 按机型配音箱和功放 */
  private wire() { if (this.hifi) disposeTree(this.hifi.root); this.hifi = buildHifi(this.spec); if (this.hifi) { this.scene.add(this.hifi.root); this.stain.on(this.hifi.root); } this.stain.on(this.rig.root); this.clock.place(this.spec); }
  setVolume(v: number) { this.audio.volume = Math.min(1, Math.max(0, v)); this.emit(); }
  private focus = new Focus(); private lens = true; private tip = new THREE.Vector3();
  private slow = 0; private quality = 1; private calm = matchMedia('(prefers-reduced-motion: reduce)').matches; private debug = location.search.includes('debug');
  /** 连续掉帧就先关景深，再降分辨率，还不够就停阴影 */
  private adapt(ms: number) { if (this.debug || document.hidden || ms > 400) return; this.slow = this.slow * 0.96 + (ms > 30 ? 1 : 0) * 0.04; if (this.slow > 0.75 && this.lens && this.view === 'needle') { this.lens = false; this.slow = 0; } else if (this.slow > 0.75 && this.quality > 0.4) { this.quality *= 0.75; this.slow = 0; this.r.setPixelRatio(Math.min(devicePixelRatio, 2) * this.quality); this.resize(); if (this.quality < 0.5) { this.r.shadowMap.autoUpdate = false; } } }
  private frame = (now: number) => {
    if (this.dead) return; this.raf = requestAnimationFrame(this.frame); const dt = Math.min(0.5, (now - this.last) / 1000 || 0.016); this.last = now; this.adapt(dt * 1000); this.warp(dt); this.hifi?.update(this.audio.meter(), this.audio.volume, dt); this.reflect(); this.stain.follow(this.record, this.cam, this.light); this.r.render(this.scene, this.cam); if (this.lens) this.focus.apply(this.r, this.scene, this.cam, this.view === 'free' ? this.ctl.target : this.rig.stylus.getWorldPosition(this.tip)); this.onFrame?.();
  };
  /** 按小步推进，掉帧时动作仍走真实时间；测试也用它快进 */
  warp(sec: number) { for (let left = sec; left > 1e-6; left -= 1 / 30) this.step(Math.min(left, 1 / 30)); }
  /** 手里东西的惯性：只影响画面，停手就回正，不参与位姿计算 */
  private lean = new THREE.Vector2(); private lastP = new THREE.Vector3(); private blobs: THREE.Mesh[] = [];
  private carry(o: THREE.Object3D, dt: number, on: boolean) {
    const vx = on && dt > 0 ? (o.position.x - this.lastP.x) / dt : 0, vy = on && dt > 0 ? (o.position.y - this.lastP.y) / dt : 0; this.lastP.copy(o.position); if (this.calm) return;
    const cl = (v: number) => Math.min(0.16, Math.max(-0.16, v)), e = 1 - Math.exp(-dt * 9); this.lean.x += (cl(-vy * 0.035) - this.lean.x) * e; this.lean.y += (cl(vx * 0.03) - this.lean.y) * e;
    o.quaternion.premultiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(this.lean.x, this.lean.y, -this.lean.y * 0.35)));
  }
  /** 靠墙的封套和内袋脚下的暗影 */
  private ground() { if (!this.blobs.length) { this.blobs = [contactShadow(3.5, 0.9, 0.5), contactShadow(3.5, 0.9, 0.4)]; this.scene.add(...this.blobs); } [this.sleeve!, this.inner!].forEach((o, i) => { const b = this.blobs[i], h = o.position.y - dimsOf(this.pressing!).far, k = Math.max(0, 1 - Math.abs(h) * 2.5); b.visible = k > 0.01 && o.position.z < 0; b.scale.x = (o.userData.w as number) / 3.05; b.position.set(o.position.x, 0.005, o.position.z + 0.12); (b.material as THREE.MeshBasicMaterial).opacity = k; }); }
  private step(dt: number) {
    const was = this.T, wasRest = this.deck.atRest, wasCue = this.deck.cueUp;
    if (!this.drag || !['inner', 'disc'].includes(this.drag.id) || !this.drag.moved || this.deck.hand) { const d = this.Tgoal - this.T, v = dt / (this.calm ? 0.15 : this.T > 2 ? 1.9 : this.T > 1 ? 1.8 : 1.25); this.T = Math.abs(d) <= v ? this.Tgoal : this.T + Math.sign(d) * v; }
    const fd = this.flipGoal - this.flip; this.flip = Math.abs(fd) < 0.004 ? this.flipGoal : this.flip + Math.sign(fd) * Math.min(Math.abs(fd), Math.max(0.12, Math.min(3.4, Math.abs(fd) * 3.4)) * dt);
    this.gate += (this.gateGoal - this.gate) * (1 - Math.exp(-dt * 5)); if (this.drag?.id !== 'sleeve' || !this.drag.moved) { this.yaw += (this.yawGoal - this.yaw) * (1 - Math.exp(-dt * 7)); this.pitchA += (this.pitchGoal - this.pitchA) * (1 - Math.exp(-dt * 7)); }
    for (let left = dt; left > 0; left -= 1 / 60) this.deck.step(Math.min(left, 1 / 60));
    const settled = this.T >= 3 && this.flip === this.flipGoal && !!this.record; if (settled && !this.deck.groove && this.pressing && this.Tgoal === 3) this.seat(); if (was < 3 && this.T >= 3) this.audio.seat();
    if (!wasRest && this.deck.atRest) this.audio.rest(); if (wasCue !== this.deck.cueUp && !this.deck.held && this.T >= 3) this.audio.lever();
    // 内袋蹭着硬封套，唱片蹭着薄纸；抽出来以后就没声了
    const v = Math.abs(this.T - was) / dt, t = this.T; this.audio.slide(t > 0.02 && t < 0.98 ? v : t > 1 && t < 1.62 ? v * 0.8 : 0, t < 1 ? 0.25 : 0.8);
    this.dark += (this.darkGoal - this.dark) * (1 - Math.exp(-dt * 3.5));
    if (picked === null) this.hourGoal = hourNow(); const gap = hourGap(this.hour, this.hourGoal); this.hour = Math.abs(gap) < 0.01 || this.calm ? this.hourGoal : wrapHour(this.hour + gap * (1 - Math.exp(-dt * 3))); this.mood();
    this.audio.tick(this.deck);
    const onP = this.T >= 3;
    if (this.sleeve && this.inner && this.record && this.pressing) {
      const q = ritualPose({ T: Math.max(this.T, PEEK * (1 - this.gate) * Math.max(0, Math.cos(this.yaw))), flip: this.flip, gate: this.gate, yaw: this.yaw, pitch: this.pitchA, platter: this.deck.angle, R: dimsOf(this.pressing).far, aspect: this.cam.aspect });
      for (const [o, k] of [[this.sleeve, q.sleeve], [this.inner, q.inner], [this.record, q.disc]] as const) { o.position.copy(k.p); o.quaternion.copy(k.q); }
      if (onP) this.record.position.y = Y0 + (this.record.userData.half as number) + Math.abs(Math.sin(this.flip)) * dimsOf(this.pressing).far * 1.05;
      if (onP && this.flip === this.flipGoal) this.record.rotateX(WORN[this.audio.grade] * 0.007 + 0.0006);
      const T = this.T; this.carry(this.record, dt, T >= 1.9 && T < 2.7); this.ground();
      this.sleeve.updateMatrixWorld();
      const f = this.sleeve.userData.flap as THREE.Object3D | null; if (f) f.rotation.y = -this.gate * (Math.PI - 0.12);
    }
    this.rig.update(this.deck, this.power, !!this.pressing?.largeHole, this.ride()); this.camera(dt); this.msgT -= dt; if (this.msgT < 0) this.message = ''; this.emitT -= dt; if (this.emitT < 0) { this.emitT = 0.1; this.emit(); }
  }
  /** 盘面不会绝对平：算出针尖处的高低，唱臂随它起伏 */
  private ride() {
    if (this.T < 3 || !this.record || this.flip !== this.flipGoal || this.deck.lift > 0.6) return 0; const n = new THREE.Vector3(0, 1, 0).applyQuaternion(this.record.quaternion), p = this.rig.stylus.getWorldPosition(new THREE.Vector3()), k = Math.sign(n.y) || 1; if (Math.abs(n.y) < 0.9) return 0;
    return -(n.x * p.x + n.z * p.z) / n.y * (1 - this.deck.lift) * Math.abs(k);
  }
  private mood() {
    if (this.hour !== this.lit) { this.light = daylight(this.hour); this.lit = this.hour; }
    const d = this.dark, l = this.light, on = 1 - d * 0.965; this.key.color.copy(l.key); this.key.intensity = l.keyI * on; this.key.position.copy(l.dir).multiplyScalar(11.6); this.hemi.color.copy(l.sky); this.hemi.intensity = l.skyI * on; this.fill.color.copy(l.fill); this.fill.intensity = l.fillI * on; this.fill.position.copy(l.fillAt); this.spot.color.copy(l.spot); this.spot.intensity = l.spotI * on;
    this.scene.environmentIntensity = 0.62 * (1 - d * 0.9); (this.scene.background as THREE.Color).copy(l.back).lerp(new THREE.Color('#0d0e10'), d); this.clock.show(this.hour); if (!this.record) return;
    for (const m of this.record.userData.glows as THREE.MeshPhysicalMaterial[]) m.emissiveIntensity = 0.12 + d * 1.5;
    for (const m of this.record.userData.rims as THREE.MeshPhysicalMaterial[]) m.emissiveIntensity = 0.55 * l.level * (1 - d * 0.95);
  }
  /** 屏幕够宽时让一点位置给功放和左边的音箱 */
  private camera(dt: number) {
    const asp = this.cam.aspect, g = this.camGoal, k = Math.min(1, Math.max(0, (this.T - 2.1) / 0.8)), wide = Math.max(1, (asp < 1 ? 1.2 : 1.45) / asp), sm = THREE.MathUtils.smoothstep, pair = Math.max(this.gate, sm(this.T, 0, 0.6) * (1 - sm(this.T, 1.5, 2)));
    if (this.view === 'free') { this.ctl.update(); return; }
    if (this.view === 'top') { g.t.set(0.45, 1.2, 0.02); g.p.set(0.45, 1.2 + 7.6 * wide, 0.12); }
    else if (this.view === 'needle') { const p = this.rig.stylus.getWorldPosition(new THREE.Vector3()); g.t.copy(p).add(new THREE.Vector3(0, 0.03, 0)); g.p.copy(p).add(new THREE.Vector3(-0.9, 0.55, 1.75)); }
    else { const held = new THREE.Vector3(0, HELD.y + 0.05, HELD.z), hp = new THREE.Vector3(0, 3.7, HELD.z + 7.6 * Math.max(1, 1.55 / asp * (0.6 + 0.4 * pair))), hi = this.hifi ? sm(asp, 1.35, 2) : 0, dt0 = new THREE.Vector3(0.5 - 1.15 * hi, 0.95 - 0.05 * hi, 0.1), far = wide * (1 + 0.16 * hi), dp = new THREE.Vector3(0.1 - 0.75 * hi, 1 + 4.5 * far, 0.1 + 6.1 * far); g.t.lerpVectors(held, dt0, k); g.p.lerpVectors(hp, dp, k); }
    const e = this.camInit && !this.calm ? 1 - Math.exp(-dt * 3.2) : 1; this.camInit = true; this.cam.position.lerp(g.p, e); this.ctl.target.lerp(g.t, e); this.cam.lookAt(this.ctl.target);
  }
  private resize() { const w = this.el.clientWidth || 1, h = this.el.clientHeight || 1; this.r.setSize(w, h); this.cam.aspect = w / h; this.cam.updateProjectionMatrix(); }

  // ---------- 状态 ----------
  subscribe(f: (s: StageState) => void) { this.subs.add(f); f(this.state()); return () => { this.subs.delete(f); }; }
  private emit() { const s = this.state(); this.subs.forEach(f => f(s)); }
  state(): StageState {
    const d = this.deck; return { T: this.T, busy: this.T !== this.Tgoal || this.flip !== this.flipGoal, auto: this.auto, sideIndex: this.side, disc: this.discIndex, gate: this.gateGoal > 0.5, gatefold: this.pressing?.packaging === 'gatefold', power: this.power, motor: d.motor, speed: d.speed, rpm: d.rpm, pitch: d.pitch, cueUp: d.cueUp, down: d.down, atRest: d.atRest, moving: !!d.job || d.held, overDisc: d.overDisc, spot: d.spot, plays: (d.groove?.bands ?? []).map(b => b.play), view: this.view, message: this.message, held: d.held, dark: this.darkGoal > 0, glow: this.pressing?.look.style === 'glow', table: this.spec, grade: this.audio.grade, volume: this.audio.volume, hour: this.hourGoal };
  }
  dispose() { this.dead = true; this.stopAuto(); cancelAnimationFrame(this.raf); this.ro.disconnect(); removeEventListener('pointerup', this.onUp); removeEventListener('pointercancel', this.onUp); this.audio.dispose(); this.ctl.dispose(); this.focus.dispose(); this.envRT?.dispose(); this.pm?.dispose(); disposeTree(this.env); disposeTree(this.scene); this.r.dispose(); this.r.domElement.remove(); }
}
