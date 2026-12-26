import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import type { Album, Pressing, Rpm } from '../catalog/types';
import { buildGroove, dimsOf, radiusFor, type GrooveMap, type NeedleSpot } from '../audio/groove';
import { Deck, REST_R } from '../audio/deck';
import { DeckAudio } from '../audio/engine';
import { Tube } from '../audio/tube';
import { buildInner, buildSleeve } from './sleeve';
import { buildRecord, disposeTree, HALF } from './record';
import { buildTurntable, Y0, type TurntableRig } from './turntable';
import { L } from '../i18n';
import { beat } from './beat';
import { deckName, rpmText, savedTurntable, savedVolume, saveTurntable, saveVolume, TURNTABLES, type TurntableSpec } from './turntables';
import { contactShadow } from './extras';
import { Focus } from './focus';
import { buildHifi, type Hifi } from './hifi';
import { Stain } from './stain';
import { buildClock } from './clock';
import { INSIDE, loadRoom, roomSpots, type Room } from './room';
import { laid } from './models';
import { daylight, hourGap, hourNow, wrapHour, type Light } from './day';
import { bagsOf, HELD, matePeek, matePose, PULL, reach, ritualPose, slotZ, unease, WALL_Z } from './ritual';
import { canvas, loadArtFont, paletteFrom } from './art';
import { GRADE } from './grade';

export type View = 'auto' | 'top' | 'needle' | 'free';
export interface StageState {
  T: number; busy: boolean; auto: boolean; sideIndex: number; disc: number; gate: boolean; gatefold: boolean; power: boolean; motor: boolean; speed: Rpm; rpm: number;
  cueUp: boolean; down: boolean; atRest: boolean; moving: boolean; overDisc: boolean; spot: NeedleSpot; plays: number[]; view: View; message: string; held: boolean; dark: boolean; glow: boolean; table: TurntableSpec; volume: number; hour: number; tube: boolean; /** 小窗在放整首，或者选过整首 */ full: boolean; /** 唱针底下这首能接着放整首；over：试听放完了在等，none：根本没有试听 */ offer: { track: number; over: boolean; none: boolean } | null; /** 试听放到第几秒、一共几秒 */ clip: { at: number; len: number } | null; /** 唱针底下的，或者正要落到的是第几首 */ aim: number; /** 后面还有没有下一首 */ more: boolean; /** 房间和唱机都搬好了 */ staged: boolean; /** 声音没跟上，唱针在等它缓冲 */ buffering: boolean; /** 新唱机还在下载 */ fetching: boolean;
}
/** 下一步该碰哪里：给提示点用 */
export type Cue = 'pull' | 'take' | 'seat' | 'change' | 'start' | 'speed' | 'arm' | 'lever' | 'lift' | 'flip' | 'swap' | 'store';
const loadImg = (u?: string) => !u ? Promise.resolve(undefined) : new Promise<HTMLImageElement | undefined>(ok => { const i = new Image(); i.crossOrigin = 'anonymous'; i.onload = () => ok(i); i.onerror = () => ok(undefined); i.src = u.replace('https://i.discogs.com/', 'discogs-img/'); });
const wait = (ms: number) => new Promise(r => setTimeout(r, ms));

/** 反射环境从这一点拍：唱盘上方 */
const AT = new THREE.Vector3(0.4, 1.7, 0.4);
/** 内袋平时露出一点边 */
const PEEK = 0.077;
export class Stage {
  readonly deck = new Deck(); readonly audio = new DeckAudio();
  private r: THREE.WebGLRenderer; private scene = new THREE.Scene(); private cam = new THREE.PerspectiveCamera(34, 1, 0.05, 60); private ctl: OrbitControls; private rig: TurntableRig;
  private sleeve?: THREE.Group; private inner?: THREE.Group; /** 套装里每张碟的内袋，inner 是正在用的那张 */ private bags: THREE.Group[] = []; private peek: number[] = []; private record?: THREE.Group; private grooves: GrooveMap[] = [];
  private album?: Album; private pressing?: Pressing;
  private T = 0; private Tgoal = 0; private flip = 0; private flipGoal = 0; private gate = 0; private gateGoal = 0; private yaw = 0; private pitchA = 0; private yawGoal = 0; private pitchGoal = 0;
  private discIndex = 0; private side = 0; private power = true; auto = false; private autoRun = 0; private view: View = 'auto'; private message = ''; private msgT = 0;
  private raf = 0; private last = 0; private subs = new Set<(s: StageState) => void>(); private emitT = 0; private dead = false; private loadId = 0; private ro: ResizeObserver;
  private drag: { id: string; x: number; y: number; T: number; yaw: number; pitch: number; moved: boolean; dp: number; gate: number; off: number; /** 抽的时候：从哪一步开始、已经抽出几成、往哪边抽 */ base: number; a0: number; dir: number; /** 抓起唱片时它已经偏了多少 */ sx: number; sy: number } | null = null; private hitX = 0; private shift = new THREE.Vector2(); private tapDeck = false; private ray = new THREE.Raycaster(); private camGoal = { p: new THREE.Vector3(), t: new THREE.Vector3() }; private camInit = false;

  constructor(private el: HTMLElement) {
    const r = this.r = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    r.setPixelRatio(location.search.includes('debug=fast') ? 0.4 : Math.min(devicePixelRatio, 2)); r.shadowMap.enabled = true; r.shadowMap.autoUpdate = false; r.shadowMap.type = THREE.PCFShadowMap; r.toneMapping = GRADE; r.toneMappingExposure = 1.22; el.appendChild(r.domElement);
    this.room(); r.localClippingEnabled = true; this.spec = savedTurntable(); this.audio.volume = savedVolume(); this.rig = buildTurntable(this.spec); this.scene.add(this.rig.root); this.lay(this.clock); this.wire(); this.clock.place(this.spec); this.tune();
    this.staged = Promise.allSettled([this.ready, this.rig.ready, this.hifi?.ready, this.clock.ready]).then(() => Promise.race([laid(), wait(6000)])).then(() => new Promise<void>(ok => { requestAnimationFrame(() => requestAnimationFrame(() => ok())); setTimeout(ok, 1500); })).then(() => { this.shownUp = true; if (!this.dead) this.emit(); });
    this.ctl = new OrbitControls(this.cam, r.domElement); this.ctl.enableDamping = true; this.ctl.enablePan = false; this.ctl.minDistance = 1.4; this.ctl.maxDistance = 21; this.ctl.maxPolarAngle = 1.5; this.ctl.enabled = false;
    this.deck.onDrop = () => this.audio.needleDrop(); this.audio.onError = () => this.say(L('有音频没能加载', 'Some audio could not be loaded')); this.audio.onShut = () => this.say(L('浏览器要点一下才肯出声：点一下画面', 'Your browser needs a tap before it plays sound: tap anywhere'));
    const d = r.domElement; d.style.touchAction = 'none'; d.addEventListener('pointerdown', this.onDown, { capture: true }); d.addEventListener('pointermove', this.onMove); for (const n of ['pointerdown', 'pointermove'] as const) d.addEventListener(n, this.stir); addEventListener('keydown', this.stir); d.addEventListener('pointerleave', () => { if (!this.drag) this.setHover('', 0, 0); }); d.addEventListener('wheel', () => { if (this.view !== 'free') this.setView('free'); }, { capture: true, passive: true }); addEventListener('pointercancel', this.onUp); addEventListener('pointerup', this.onUp);
    this.ro = new ResizeObserver(() => this.resize()); this.ro.observe(el); this.resize(); this.raf = requestAnimationFrame(this.frame); document.addEventListener('visibilitychange', this.hide);
  }

  private spec: TurntableSpec; private dark = 0; private darkGoal = 0; 
  private tune() { const s = this.spec, d = this.deck; d.up = s.up; d.brake = s.down; d.autoReturn = s.autoReturn; d.autoStart = s.autoStart; if (!s.speeds.includes(d.speed)) d.speed = s.speeds[0]; }
  /** 换唱机时，新的那台没下载好之前，旧的先留在桌上 */
  private old?: { spec: TurntableSpec; rig: TurntableRig; hifi: Hifi | null };
  private scrap(o: { rig: TurntableRig; hifi: Hifi | null }) { disposeTree(o.rig.root); if (o.hifi) disposeTree(o.hifi.root); }
  /** 新唱机摆上桌了才算完 */
  async setTurntable(id: string, lent = false): Promise<void> {
    const s = TURNTABLES.find(t => t.id === id), turn = ++this.turn; if (s && !lent) { this.liked = s; saveTurntable(id); } if (!s || s === this.spec) return;
    // 正放着：唱臂先归位，换好以后针再落回刚才那里
    const d = this.deck, on = this.T >= 3 && !!d.groove && (this.auto || !d.atRest || !!d.job) && !d.ended; if (on) { const i = this.audio.ahead(d); this.spotBack = i < 0 ? undefined : { load: this.loadId, side: this.side, i, at: this.audio.mark(d) }; this.stopAuto(); }
    if (!this.needleClear || d.job) { d.park(); this.say(L('等唱臂归位，马上换', 'Switching once the arm is back')); while (!d.atRest || d.job) { await wait(40); if (this.dead || turn !== this.turn) return; if (d.held) { this.spotBack = undefined; return; } } }
    const old = this.old ??= { spec: this.spec, rig: this.rig, hifi: this.hifi }; if (this.rig !== old.rig) this.scrap({ rig: this.rig, hifi: this.hifi }); if (s === old.spec) return this.keep(old);
    this.spec = s; this.rig = buildTurntable(s); this.scene.add(this.rig.root); this.wire(); this.reset(); const { rig, hifi } = this, show = (v: boolean) => { rig.root.visible = v; if (hifi) hifi.root.visible = v; }; show(false); this.emit();
    try { await Promise.all([rig.ready, hifi?.ready]); } catch { if (this.rig === rig && !this.dead) { this.scrap({ rig, hifi }); this.keep(old); this.say(L('这台唱机没下载下来，先用原来那台', 'That turntable did not download. Keeping the current one.')); } return; }
    if (this.rig !== rig || this.dead) return; show(true); this.scrap(old); this.old = undefined; this.clock.place(s); this.cast = []; this.pickUp(); this.emit();
  }
  /** 用户自己挑的那台。它没有这张唱片的转速时，先摆一台放得了的，不改用户的选择 */
  private liked = savedTurntable();
  fitting(rpm: Rpm): TurntableSpec { return this.liked.speeds.includes(rpm) ? this.liked : TURNTABLES.find(t => t.id === (rpm === 78 ? 'horn' : 'direct'))!; }
  /** 换成放得了这张的唱机 */
  private async fit() { const s = this.fitting(this.pressing!.rpm); if (s === this.spec) return; const r = this.pressing!.rpm, done = this.setTurntable(s.id, true); if (this.spec === s) this.deck.speed = r; await done; }
  private get fits() { return this.spec.speeds.includes(this.pressing!.rpm); }
  private turn = 0; private spotBack?: { load: number; side: number; i: number; at: number };
  /** 换好唱机，针落回换之前放着的那一处；新唱机没有这个转速就算了 */
  private pickUp() {
    const b = this.spotBack, g = this.deck.groove; this.spotBack = undefined; if (!b || !g || b.load !== this.loadId || b.side !== this.side || this.T < 3 || !this.deck.atRest || this.deck.motor || !this.spec.speeds.includes(this.pressing!.rpm)) return;
    this.cueTrack(b.i); if (b.at > 1) this.deck.moveTo(radiusFor(g, b.i, b.at), true);
  }
  /** 不换了，接着用原来那台 */
  private keep(o: { spec: TurntableSpec; rig: TurntableRig; hifi: Hifi | null }) { this.old = undefined; this.spec = o.spec; if (o.spec.speeds.includes(this.pressing?.rpm ?? 33)) { this.liked = o.spec; saveTurntable(o.spec.id); } this.rig = o.rig; this.hifi = o.hifi; this.reset(); this.pickUp(); this.emit(); }
  private reset() { this.deck.motor = false; this.deck.armR = REST_R; this.deck.cueUp = true; this.tune(); }
  toggleDark() { this.darkGoal = this.darkGoal ? 0 : 1; }
  /** 点房间里的灯：关了灯就打开；夜里是关灯；白天是把灯点亮 */
  private bulb = 0; private bulbGoal = 0; private spots = roomSpots();
  toggleLamp() { this.audio.click(); if (this.darkGoal) this.darkGoal = 0; else if (this.light.lamp > 0.5) this.darkGoal = 1; else this.bulbGoal = this.bulbGoal ? 0 : 1; }
  /** 点了柜子里的唱片 */
  onShelf?: () => void;

  // ---------- 房间 ----------
  private stain = new Stain(); private space?: Room;
  /** 房间没下载完之前不开场；下载不了就只剩一块素桌面 */
  private ready = loadRoom(this.stain).then(m => { if (this.dead) return; this.space = m; this.cast = []; this.scene.add(m.root); this.mood(); this.reflect(true); }, e => { console.warn('房间没能加载', e); const t = new THREE.Mesh(new THREE.PlaneGeometry(44, 26), new THREE.MeshStandardMaterial({ color: '#cdb491', roughness: 0.6 })); t.rotation.x = -Math.PI / 2; t.position.z = WALL_Z + 13; t.receiveShadow = true; this.scene.add(t); });
  /** 房间、唱机、音箱、钟连同贴图都摆好，先画过一帧，才拉开幕布；贴图迟迟不来就不等了 */
  private staged = Promise.resolve(); private shownUp = false;
  private room() {
    const s = this.scene; s.background = new THREE.Color('#dddbd5');
    const k = this.key; k.castShadow = true; k.shadow.mapSize.set(2048, 2048); Object.assign(k.shadow.camera, { left: -8, right: 8, top: 7, bottom: -5, near: 1, far: 24 }); k.shadow.radius = 5; k.shadow.bias = -0.0009; k.shadow.normalBias = 0.016;
    this.spot.position.set(3.5, 7, -1.5); this.spot.target.position.set(0.6, 1, 0); s.add(k, this.hemi, this.fill, this.spot, this.spot.target, this.clock.root); this.mood(); this.reflect(true);
  }
  private key = new THREE.DirectionalLight(); private hemi = new THREE.HemisphereLight('#dfe9e4', '#9a8f84'); private fill = new THREE.DirectionalLight(); private spot = new THREE.SpotLight('#ffeedb', 0, 16, 0.55, 0.9, 1.7);
  private clock = buildClock(); private hour = hourNow(); private hourGoal = this.hour; private light: Light = daylight(this.hour); private lit = this.hour;
  private env = new THREE.Scene(); private pm?: THREE.PMREMGenerator; private envRT?: THREE.WebGLRenderTarget; private envHour = 0; private envAge = 0; private envBulb = 0;
  /** 反射环境：窗、天花板、灯，黑胶的高光全靠它。重画一次约等于画两帧，所以时间走出一小段、又隔了 10 帧以上才换；慢机器上自然换得更稀 */
  private reflect(now = false) {
    const gap = Math.abs(hourGap(this.envHour, this.hour)); this.envAge++; if (!now && (this.envAge < 10 || Math.abs(this.bulb + this.dark - this.envBulb) < 0.25) && (gap < 0.08 || this.envAge < 10 || (this.hour !== this.hourGoal && gap < 0.4))) return; this.envBulb = this.bulb + this.dark; this.envHour = this.hour; this.envAge = 0;
    const l = this.light, e = this.env, v = l.level, box = (x: number, y: number, z: number, w: number, h: number, k: number, c: THREE.ColorRepresentation) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(k), side: THREE.DoubleSide })); m.position.set(x, y, z); m.lookAt(AT); e.add(m); };
    this.space?.mirror.removeFromParent(); disposeTree(e); e.clear(); e.background = new THREE.Color('#2a2a29').multiplyScalar(v); if (this.space) { e.add(this.space.mirror); this.space.expose(3.2); } else box(-7, 6, 3, 4, 7, l.winI, l.win);
    // 两块补光板，像拍产品照那样把金属边缘勾出来；平时看不见
    box(7, 8, -2.6, 5, 1.2, 4 * (1 - l.lamp) * v, '#e6eeff'); box(3, 8.5, 9, 7, 1.6, 1.6 * v, '#ffe9cf');
    this.pm ??= new THREE.PMREMGenerator(this.r); const old = this.envRT; this.envRT = this.pm.fromScene(e, 0.01, 0.1, 60, { position: AT }); this.scene.environment = this.envRT.texture; old?.dispose(); this.space?.expose(1);
  }

  // ---------- 装载 ----------
  /** spare：版本自己的封面贴不上时改用的图，比如没有图片转发的静态托管 */
  async load(a: Album, p: Pressing, spare?: Promise<string | undefined>) {
    if (a.source === 'picks' && p.packaging === 'paper') a = { ...a, plain: true }; const id = ++this.loadId, swap = !!this.record; this.stopAuto(); if (swap) this.held = this.heldGoal = 0; this.album = a; this.pressing = p; this.T = this.Tgoal = 0; this.flip = this.flipGoal = 0; this.shift.set(0, 0); this.gate = this.gateGoal = 0; this.yaw = this.yawGoal = 0; this.discIndex = this.side = 0; this.cont = this.audio.full = this.wish = false; this.deck.ended = false; this.deck.groove = null; this.deck.motor = false; this.deck.armR = REST_R; this.deck.cueUp = true; this.deck.job = null; this.camInit = false; const fit = this.fit();
    const [cover, back] = await Promise.all([loadImg(p.coverUrl ?? (a.plain ? undefined : a.coverUrl?.replace('600x600bb', '1200x1200bb'))).then(async i => i ?? loadImg(await spare)), loadImg(p.backUrl), this.staged, fit.then(() => Promise.all([this.rig.ready, this.hifi?.ready]))]); if (id !== this.loadId || this.dead) return; this.cover = cover; this.photos = []; const shots = Promise.all(p.sides.map(s => loadImg(s.label))), put = (l: (HTMLImageElement | undefined)[]) => { this.photos = l; }, soon = await Promise.race([shots, wait(2500)]); if (id !== this.loadId || this.dead) return; if (Array.isArray(soon)) put(soon); else void shots.then(l => { if (id === this.loadId && !this.dead && l.some(Boolean)) { put(l); this.makeRecord(); } });
    if (cover && !a.palette) { const [, g] = canvas(48); g.drawImage(cover, 0, 0, 48, 48); try { a.palette = paletteFrom(g.getImageData(0, 0, 48, 48).data); } catch { /* 跨域图片读不了像素 */ } }
    await loadArtFont([a.title, a.artist, p.label, p.catno, p.country, p.look.text, ...p.sides.flatMap(s => s.tracks.map(t => t.title))].join('')); if (id !== this.loadId || this.dead) return;
    for (const o of [this.sleeve, ...this.bags]) if (o) disposeTree(o);
    this.sleeve = buildSleeve(a, p, cover, back); this.tag(this.sleeve, 'sleeve'); this.scene.add(this.sleeve); this.stain.on(this.sleeve);
    const bag = buildInner(p, a); this.bags = Array.from({ length: bagsOf(p.sides.length) }, (_, i) => i ? bag.clone() : bag); this.peek = this.bags.map(() => 0); this.scene.add(...this.bags); for (const b of this.bags) this.stain.on(b); this.useBag(); this.makeRecord(); this.heldGoal = 1; if (swap) this.audio.take(); if (this.spec !== this.liked) this.sayFit();
  }
  private sayFit() { const r = rpmText(this.pressing!.rpm); const n = deckName(this.fitting(this.pressing!.rpm)); this.say(L(`唱片是 ${r} 转，先换上${n}`, `${r} rpm record: using the ${n}`)); }
  private cover?: HTMLImageElement; private photos: (HTMLImageElement | undefined)[] = [];
  private get slot() { return Math.min(this.discIndex, this.bags.length - 1); }
  private useBag() { this.inner = this.bags[this.slot]; this.bags.forEach((b, i) => this.tag(b, b === this.inner ? 'inner' : 'mate' + i)); }
  private tag(o: THREE.Object3D, id: string) { o.traverse(n => { n.userData.hit = id; }); }
  private makeRecord() {
    if (this.record) disposeTree(this.record); const p = this.pressing!, a = this.album!;
    this.grooves = p.sides.map(s => buildGroove(s, p.size, p.shape)); const g = (i: number) => this.grooves[i] ?? buildGroove({ name: '', tracks: [] }, p.size, p.shape);
    this.record = buildRecord(a, p, this.discIndex, [g(this.discIndex * 2), g(this.discIndex * 2 + 1)], this.cover, this.photos); this.tag(this.record, 'disc'); this.stain.on(this.record, true); this.scene.add(this.record);
  }
  private seat() {
    const p = this.pressing!, s = p.sides[this.side]; this.deck.ended = false; this.deck.groove = this.grooves[this.side] ?? null; this.deck.spin = p.spin;
    this.audio.loadSide(s ?? null, (i, d) => { s.tracks[i].audioDuration = d; const g = this.grooves[this.side] = buildGroove(s, p.size, p.shape); if (this.T > 2.98 && p === this.pressing) this.deck.groove = g; });
  }
  setTrackAudio(side: number, track: number, url: string, clip = false) { const t = this.pressing?.sides[side]?.tracks[track]; if (!t) return; t.audioUrl = url; t.clip = clip; t.other = false; t.audioFrom = t.audioDuration = undefined; if (this.T > 2.98 && side === this.side) this.seat(); }
  private get songs() { return this.pressing?.sides[this.side]?.tracks ?? []; }
  /** 要不要在试听之后留一步给 YouTube 整首；不要就一首首试听接着放 */
  setOffer(v: boolean) {
    const a = this.audio, d = this.deck; if (a.offer === v) return; const i = a.ahead(d), u = a.heard(d), was = a.over, song = a.takes(this.songs[i]), t0 = d.spot.time; a.offer = v; if (!v) a.full = a.lead = false;
    for (const t of this.pressing?.sides.flatMap(s => s.tracks) ?? []) if (t.video) t.audioDuration = undefined; a.relay();
    if (d.groove && !v && was >= 0) this.nextTrack(); else if (d.groove && !d.job && u && !v) { d.armR = radiusFor(d.groove, i, u.at); a.anchor(i, 0); } else if (d.groove && v && !song && d.spot.track === i && a.takes(this.songs[i])) { d.armR = radiusFor(d.groove, i, u?.at ?? t0); a.anchor(i, 0); } this.emit();
  }
  /** 接着放整首：小窗从试听结束的地方放起来，唱臂随后落到那里。小窗还没开的话，开好了再接 */
  goOn() {
    const a = this.audio, i = this.offered; if (!a.tube) { this.wish = i >= 0; return; } this.wish = false; if (i >= 0) this.takeOver(i, a.resume(i), false);
  }
  private wish = false;
  private takeOver(i: number, at: number, going: boolean) {
    const a = this.audio, d = this.deck; this.stopAuto(); this.unlock(); a.full = a.lead = true; a.over = -1; a.tube!.begin(this.songs[i].video!.id, at, going);
    if (this.pressing && d.speed !== this.pressing.rpm) this.setSpeed(this.pressing.rpm); if (!d.motor) this.toggleMotor(); d.moveTo(radiusFor(d.groove!, i, at), true); this.emit();
  }
  /** 能接着放整首的是第几首：唱针底下的，或者正要落到的；没有是 -1 */
  private get offered() { const a = this.audio, d = this.deck, i = this.T < 2.98 || d.held || d.atRest && !d.job ? -1 : a.ahead(d), t = this.songs[i]; return a.takes(t) && !a.viaTube(t) ? i : -1; }
  private choice() { const i = this.offered; return i < 0 ? null : { track: i, over: this.audio.over === i, none: !this.songs[i].audioUrl }; }
  /** 下一首；这一面没有了就接下一面 */
  nextTrack() { const i = this.audio.ahead(this.deck); if (i < 0 || i + 1 >= this.songs.length) { if (this.onward >= 0) void this.playAt(this.onward); } else { this.stopAuto(); this.cueTrack(i + 1); } }
  /** 上一首；放了几秒以后按，是这首从头来 */
  prevTrack() { const a = this.audio, d = this.deck, n = this.songs.length; if (!d.groove || !n) return; const i = a.ahead(d), k = i < 0 ? n : i, t = a.heard(d)?.at ?? d.spot.time; this.stopAuto(); this.cueTrack(d.down && i >= 0 && t > 3 ? i : Math.max(0, k - 1)); }
  /** 接着放：抬着就落下，唱片还没上就一路放好 */
  resume() { this.stir(); const d = this.deck; if (!this.record) return; if (this.T < 3 || d.atRest || !d.overDisc) { if (!this.auto) void this.autoplay(); return; } this.unlock(); if (!d.motor) this.toggleMotor(); if (d.cueUp && !d.job) this.toggleCue(); }
  /** 停在原处：抬起唱针，唱盘照转 */
  pause() { const d = this.deck; if (this.T < 3 || d.atRest) this.stopAuto(); else if (!d.cueUp || d.job) { this.stopAuto(); d.setCue(true); } }
  /** 在 box 里开放整首的小窗；给空的就关掉 */
  setTube(box: HTMLElement | null) {
    this.audio.tube?.dispose(); this.audio.full = this.audio.lead = false;
    this.audio.tube = box ? new Tube(box, {
      fail: (id, wanted) => {
        const a = this.audio, d = this.deck, i = a.ahead(d), mine = this.songs[i]?.video?.id === id, u = a.heard(d), wait = a.over === i; for (const t of this.pressing?.sides.flatMap(s => s.tracks) ?? []) if (t.video?.id === id) t.video = t.audioDuration = undefined; a.relay(); if (!mine || !d.groove) return this.emit();
        // 正要放它：回头放试听；试听正放着：接着放，不断；试听放完了在等：去下一首
        const r = radiusFor(d.groove, i, wanted ? 0 : u?.at ?? 0); if (wanted) this.say(this.songs[i].audioUrl ? L('这首的视频放不了，换成试听', 'That video is not available, playing the preview') : L('这首的视频放不了', 'That video is not available')); if (wait) this.nextTrack(); else if (wanted && d.job) d.job.r = r; else if (wanted || u) { d.armR = r; a.anchor(i, 0); } this.emit();
      },
      dead: () => { this.setTube(null); this.setOffer(false); this.say(L('连不上 YouTube，先放 30 秒试听', 'Could not reach YouTube, using 30-second previews')); },
      blocked: () => this.say(L('视频还没开始，点一下视频窗试试', 'The video has not started yet. Try tapping it')),
      paused: () => this.deck.setCue(true),
      // 在小窗里按了播放：视频不停，唱臂自己赶过去
      pressed: (id, at) => { const i = this.songs.findIndex(t => t.video?.id === id); if (this.T < 2.98 || !this.deck.groove || i < 0) return false; this.takeOver(i, at, true); return true; },
    }) : undefined; if (box && this.wish) this.goOn(); this.emit();
  }
  /** 整面换成一个文件：每首从哪一秒开始已经写在曲目上了，这里重排沟槽、换上声音 */
  relay(side: number) { const p = this.pressing!; this.grooves[side] = buildGroove(p.sides[side], p.size, p.shape); if (this.T > 2.98 && side === this.side) this.seat(); }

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
  /** 点唱片：在手里直接翻；在盘上等停稳了再翻 */
  async turnOver() {
    if (this.T < 2.5) { this.flipDisc(); return; } if (!this.needleClear) { this.flipDisc(); return; }
    this.cont = false; const { until } = this.script(); if (!await this.still(until)) return; this.flipDisc(); if (await until(() => this.flip === this.flipGoal)) this.auto = false;
  }
  private faceUp() { this.side = this.discIndex * 2 + Math.abs(Math.round(this.flipGoal / Math.PI) % 2); }
  pickDisc(i: number) { if (this.T > 0.02 || i === this.discIndex) return; this.discIndex = i; this.side = i * 2; this.flip = this.flipGoal = 0; this.useBag(); this.makeRecord(); }
  toggleMotor() { this.unlock(); this.audio.click(); this.rig.press('start'); if (!this.power) this.power = true; this.deck.motor = !this.deck.motor; }
  setSpeed(s: Rpm) { if (!this.spec.speeds.includes(s)) { this.say(L(`这台唱机没有 ${rpmText(s)} 转`, `This turntable has no ${rpmText(s)} rpm`)); return; } this.unlock(); this.audio.click(); this.rig.press(`rpm${s}`); this.deck.speed = s; }
  toggleCue() { this.unlock(); if (!this.deck.setCue(!this.deck.cueUp)) this.say(L('唱臂还没到唱片上方', 'The arm is not over the record yet')); }
  park() { this.deck.park(); }
  /** 停止：唱臂归位，唱盘停转 */
  stop() { this.stopAuto(); this.spotBack = undefined; this.cont = false; this.deck.park(); this.deck.motor = false; }
  /** 抬臂、移到某一曲前的空槽、落下 */
  cueTrack(i: number) { this.unlock(); const g = this.deck.groove; if (!g) return; /* 这一面没有第 i 首就从头放 */ if (!g.bands[i]) i = 0; if (this.pressing && this.deck.speed !== this.pressing.rpm) this.setSpeed(this.pressing.rpm); if (!this.deck.motor) this.toggleMotor(); this.deck.moveTo(i === 0 ? g.dims.outer + 0.012 : radiusFor(g, i, 0) + 0.005, true); }
  setView(v: View) { this.view = v; this.ctl.enabled = v === 'free'; this.emit(); }
  stopAuto() { this.auto = false; this.brisk = false; this.autoRun++; }
  /** 从当前状态一路自动做到落针，放完一面接着放下一面 */
  autoplay() { return this.playAt(this.side); }
  /** 自动播放时，一面放完自己接下一面；brisk：换碟时手脚快一点 */
  private cont = false; private contT = 0; private brisk = false; /** 整套动作已经从头演示过一遍，往后手脚快一点 */ private shown = false;
  private script() { const run = ++this.autoRun, ok = () => run === this.autoRun && !this.dead; this.auto = true; this.brisk = false; return { ok, until: async (f: () => boolean) => { while (ok() && !f()) await wait(40); return ok(); } }; }
  /** 唱臂归位、唱盘停稳，才好拿唱片 */
  private still(until: (f: () => boolean) => Promise<boolean>) { if (this.T > 2.5) { this.deck.park(); this.deck.motor = false; } return until(() => this.flip === this.flipGoal && (this.T <= 2.5 || (this.deck.atRest && this.deck.rpm < 3))); }
  /** 手里或盘上这张装回去，换套装里的另一张拿在手里 */
  private async exchange(disc: number, until: (f: () => boolean) => Promise<boolean>) {
    if (!await this.still(until)) return false; this.brisk = true;
    for (const t of [2, 1, 0]) if (this.T > t) { this.goto(t); if (!await until(() => this.T <= t)) return false; await wait(100); if (!await until(() => true)) return false; }
    this.pickDisc(disc); await wait(300); return until(() => true);
  }
  /** 放第几面的第几首：该翻面就翻，该换碟就换，最后落针 */
  async playAt(side: number, track = 0, quick = false) {
    if (!this.record || !this.pressing) return; this.unlock(); this.cont = true; const here = side === this.side;
    if (here && this.T >= 3 && this.Tgoal === 3 && this.deck.groove && !this.deck.atRest) { this.stopAuto(); this.cueTrack(track); return; }
    if (!this.fits) { const load = this.loadId; this.sayFit(); await this.fit(); if (this.dead || load !== this.loadId || !this.fits) return; }
    const { ok, until } = this.script(), disc = side >> 1, was = this.view; this.brisk = this.shown || quick; const name = this.pressing!.sides[side]?.name ?? '';
    if (this.T > 2.5 && !here) { this.setView('auto'); this.say(disc === this.discIndex ? L(`翻到 ${name} 面`, `Flipping to side ${name}`) : L(`换到 ${name} 面那张`, `Changing to the disc with side ${name}`)); }
    if (disc !== this.discIndex && !await this.exchange(disc, until)) return;
    for (const t of [1, 2, 3]) {
      if (t === 3 && this.side !== side) { if (!await this.still(until)) return; this.flipDisc(); if (!await until(() => this.flip === this.flipGoal)) return; await wait(150); if (!ok()) return; }
      if (this.T < t - 0.001) { if (!this.goto(t) || !await until(() => this.T >= t)) return; await wait(this.brisk ? 120 : t === 3 ? 350 : 500); /* 停顿的时候被手打断了，就别再往下演 */ if (!ok()) return; }
    }
    const lag = this.brisk ? 250 : 900; this.brisk = false; if (!await until(() => !!this.deck.groove)) return;
    if (this.pressing!.rpm !== this.deck.speed) { this.setSpeed(this.pressing!.rpm); await wait(400); } if (!ok()) return; if (!this.deck.motor) { this.toggleMotor(); await wait(lag); } if (!ok()) return;
    // 声音还在路上：唱盘先转着，取到了再落针；等太久就不等了
    const t = this.pressing!.sides[side]?.tracks[track], late = performance.now() + (t?.full ? 60000 : 12000); if (!await until(() => !this.coming || !t || !!t.audioUrl || this.audio.viaTube(t) || performance.now() > late)) return;
    this.cueTrack(track); if (!await until(() => this.deck.down)) return; this.auto = false; this.shown = true; if (this.view === 'auto' && (was === 'top' || was === 'needle')) this.setView(was);
  }
  /** 试听或整首录音正在取 */
  get coming() { return this.audio.coming; }
  set coming(v: boolean) { this.audio.coming = v; }
  /** 套装里换一张，拿到手里为止 */
  async swap(disc: number) { this.cont = false; const { until } = this.script(); if (this.view !== 'auto') this.setView('auto'); if (!await this.exchange(disc, until)) return; for (const t of [1, 2]) { this.goto(t); if (!await until(() => this.T >= t)) return; await wait(150); if (!await until(() => true)) return; } this.auto = this.brisk = false; }
  /** 这一面后面还有哪一面能放；没有了是 -1 */
  private get onward() { const l = this.pressing?.sides ?? []; for (let i = this.side + 1; i < l.length; i++) if (l[i].tracks.length) return i; return -1; }
  /** 自动播放：尾槽里转几圈，再接下一面；整套放完就停下 */
  private carryOn(dt: number) { this.contT = this.cont && this.deck.ended && !this.auto && !this.deck.held ? this.contT + dt : 0; if (this.contT < 3.5) return; this.contT = 0; const n = this.onward; if (n < 0) this.stop(); else void this.playAt(n); }
  /** 倒放时间轴：唱臂归位、停转、回到封套 */
  async putAway() {
    // 整张都放完了才收的：放回去以后打开柜子，挑下一张
    const done = this.deck.ended && this.onward < 0; this.cont = false; const { until } = this.script(); if (!await this.still(until)) return;
    for (const t of [2, 1, 0]) if (this.T > t) { this.goto(t); if (!await until(() => this.T <= t)) return; await wait(250); if (!await until(() => true)) return; } this.auto = false; if (done) this.onShelf?.();
  }

  /** 换唱片：1 是拿在手里，0 是已经放回柜子里（画面下方）。换的时候旧的先收好，往身前让过桌沿再放下去，新的再拿上来 */
  private held = 1; private heldGoal = 1;
  async away() {
    if (!this.record) return; if (this.view !== 'auto') this.setView('auto'); const id = this.loadId, run = ++this.autoRun, ok = () => !this.dead && id === this.loadId && run === this.autoRun, until = async (f: () => boolean) => { while (ok() && !f()) await wait(30); return ok(); };
    this.auto = true; this.deck.motor = false; if (this.T > 2.5) { this.deck.park(); if (!await until(() => this.deck.atRest && this.deck.rpm < 3)) return; } if (this.T > 0) this.goto(0); this.gateGoal = this.yawGoal = this.pitchGoal = 0;
    if (!await until(() => this.T <= 0 && this.gate < 0.05)) return; this.heldGoal = 0; await until(() => this.held <= 0);
  }

  // ---------- 指针 ----------
  /** 悬停的部件和屏幕坐标，给鼠标提示用 */
  onHover?: (id: string, x: number, y: number) => void; private hover = '';
  private setHover(id: string, x: number, y: number) { if (id !== this.hover) { this.rig.light(this.hover, 0); this.rig.light(id, 0.16); this.hifi?.light(id === 'vol' ? 0.16 : 0); this.hover = id; } this.onHover?.(id, x, y); }
  private aim(e: PointerEvent) { const b = this.r.domElement.getBoundingClientRect(); this.ray.setFromCamera(new THREE.Vector2((e.clientX - b.left) / b.width * 2 - 1, 1 - (e.clientY - b.top) / b.height * 2), this.cam); }
  private pick(e: PointerEvent): string {
    if (this.held < 1) return '';
    this.aim(e); const h = this.ray.intersectObjects([...this.rig.hits, this.hifi?.knob, this.sleeve, ...this.bags, this.record].filter((o): o is THREE.Group => !!o), true), ids = h.map(x => x.object.userData.hit as string), T = this.T;
    // 唱臂的抓取区在唱片前面时优先
    const id = ids[0] === 'disc' && ids.includes('arm') && T > 2.9 ? 'arm' : ids[0] ?? '';
    if (T < 0.05 && this.gate > 0.5 && (id === 'sleeve' || id === 'inner')) return 'gate';
    // 套装里另一张露出来的边：还没拿出来时，抓哪张就抽哪张；封套靠墙以后点一下就换
    if (id.startsWith('mate')) return T < 0.05 ? this.gate > 0.5 ? 'gate' : id : T > 0.9 ? id : '';
    // 封套开口一侧：往右是抽内袋，往左是翻开折门
    if (T < 0.05 && id === 'sleeve') return Math.abs(this.yaw) < 0.35 && this.sleeve!.worldToLocal(h[0].point.clone()).x > (this.sleeve!.userData.w as number) * 0.2 ? 'edge' : 'sleeve';
    if (T < 0.05 && id === 'inner') return 'edge';
    if (T < 1.9 && (id === 'disc' || id === 'inner')) { this.hitX = this.inner!.worldToLocal(h[0].point.clone()).x / (this.inner!.userData.w as number); return 'inner'; }
    if (id === 'sleeve' ? T > 0.9 : id === 'inner') return 'store';
    // 唱片拿在手里时，点一下唱机就放上去
    if (T < 2.9 && this.rig.hits.some(o => o.userData.hit === id)) return T >= 1.9 ? 'deck' : '';
    // 房间里的灯和柜子里的唱片：转着看的时候才能点，免得误触
    if (!id && this.view === 'free') return this.ray.intersectObjects(this.spots, false)[0]?.object.userData.hit ?? '';
    return id;
  }
  /** 手指落在唱盘平面上的方向 */
  private platterAngle(e: PointerEvent) { this.aim(e); const q = new THREE.Vector3(); return this.ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), -Y0), q) ? Math.atan2(q.z, q.x) : null; }
  private armPoint(e: PointerEvent) { this.aim(e); const q = new THREE.Vector3(); return this.ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), -this.rig.armPlaneY), q) ? this.rig.radiusFromPoint(q) : null; }
  private onDown = (e: PointerEvent) => {
    if (this.drag) return; this.unlock(); let id = this.pick(e); this.setHover('', 0, 0); this.tapDeck = id === 'deck'; this.tapRoom = id === 'lamp' || id === 'shelf' ? id : ''; if (this.tapDeck || this.tapRoom) id = '';
    if (id.startsWith('mate') && this.T < 0.05) { this.pickDisc(+id.slice(4)); id = 'edge'; }
    // 针在唱片上时按住盘面、或者拨唱盘边：手带着唱盘转
    if (id === 'platter' || (id === 'disc' && this.T > 2.98 && this.deck.down)) { id = 'spin'; this.stopAuto(); this.deck.touch(true); }
    // 空白处拖动就是转视角
    this.ctl.enabled = !id; if (!id) { this.empty = [e.clientX, e.clientY]; return; }
    this.r.domElement.setPointerCapture(e.pointerId); this.r.domElement.style.cursor = 'grabbing'; this.drag = { id, x: e.clientX, y: e.clientY, T: this.T, yaw: this.yaw, pitch: this.pitchA, moved: false, dp: this.audio.volume, gate: this.gate, off: 0, base: 0, a0: 0, dir: 1, sx: this.shift.x, sy: this.shift.y };
    if (id === 'arm') { this.stopAuto(); this.drag.off = this.deck.armR - (this.armPoint(e) ?? this.deck.armR); this.deck.grab(); }
    if (id === 'spin') this.drag.a0 = this.platterAngle(e) ?? 0; this.rig.hold(/^(start|rpm|cue|power)/.test(id) ? id : '');
  };
  private empty: [number, number] | null = null; private tapRoom = '';
  /** 手里东西那个深度上，一个像素是多少世界单位 */
  private wpp() { const c = this.cam, R = dimsOf(this.pressing!).far, v = new THREE.Vector3(0, HELD.y, HELD.z + (1.508 - R) * 2.6).sub(c.position); return 2 * v.dot(c.getWorldDirection(new THREE.Vector3())) * Math.tan(c.fov * Math.PI / 360) / this.el.clientHeight; }
  private onMove = (e: PointerEvent) => {
    if (this.empty && Math.hypot(e.clientX - this.empty[0], e.clientY - this.empty[1]) > 5) { this.tapDeck = false; this.tapRoom = ''; if (this.view !== 'free') this.setView('free'); }
    const d = this.drag; if (!d) { if (e.pointerType === 'mouse' && !this.empty) { const id = this.pick(e), h = this.hot(id) ? id : ''; this.r.domElement.style.cursor = !h ? '' : /^(start|rpm|cue|power|store|mate|deck|lamp|shelf)/.test(h) ? 'pointer' : 'grab'; this.setHover(h, e.clientX, e.clientY); } return; }
    const H = Math.min(this.el.clientHeight, this.el.clientWidth), dx = (e.clientX - d.x) / H, dy = (e.clientY - d.y) / H;
    if (d.id === 'spin') { const a = this.platterAngle(e); if (a !== null) { const k = a - d.a0; this.deck.push(Math.atan2(Math.sin(k), Math.cos(k))); d.a0 = a; } d.moved = true; return; }
    if (!d.moved && Math.hypot(dx, dy) * H > 6) {
      d.moved = true;
      // 第一下的方向决定动作
      if (d.id === 'edge') { d.id = dx < 0 && Math.abs(dx) > Math.abs(dy) ? this.pressing?.packaging === 'gatefold' ? 'gate' : 'sleeve' : 'inner'; d.T = PEEK; }
      if (d.id === 'inner') { d.base = d.T < 0.5 ? 0 : 1; const t = Math.min(1, Math.max(0, (d.T - d.base) / PULL)); d.a0 = t * t * (3 - 2 * t); d.dir = d.base && dx < 0 && this.hitX < 0 ? -1 : 1; }
      if (d.id === 'inner' || d.id === 'disc') { this.stopAuto(); this.cont = false; if (this.view === 'free') this.setView('auto'); }
    }
    if (!d.moved) return;
    if (d.id === 'arm') { const r = this.armPoint(e); if (r !== null) this.deck.drag(r + d.off); }
    else if (d.id === 'vol') this.setVolume(d.dp + (dx - dy) * 1.4);
    else if (d.id === 'gate') this.gate = this.gateGoal = Math.min(1, Math.max(0, d.gate - dx * 1.5));
    else if (d.id === 'sleeve') { this.yaw = this.yawGoal = d.yaw + dx * 5; this.pitchA = this.pitchGoal = Math.max(-0.7, Math.min(0.7, d.pitch + dy * 2)); }
    // 往右抽，抽出来的那个跟着手走；第二步抓着内袋左半边往左拉也行
    else if (d.id === 'inner') {
      // 封套还在往墙边放：等它放好，再从手此刻的位置算起
      if (this.T < d.base) { this.Tgoal = d.base; d.x = e.clientX; return; }
      const off = reach(dimsOf(this.pressing!).far), a = Math.min(1, Math.max(0, d.a0 + d.dir * (e.clientX - d.x) * this.wpp() / off)); this.T = this.Tgoal = d.base + Math.max(0.001, PULL * unease(a));
      // 唱片整个出来了还没松手：接着就是拿着它走
      if (a === 1 && d.base && d.dir > 0) { const sx = d.a0 < 1 ? off : 0; Object.assign(d, { id: 'disc', x: e.clientX, y: e.clientY, T: 2, sx, sy: 0 }); this.shift.set(sx, 0); this.Tgoal = 2; }
    }
    else if (d.id === 'disc' && !this.deck.hand) { if (d.T > 2.5 && !this.needleClear) { this.say(L('针还在唱片上，先把唱臂移开', 'Move the arm off the record first')); this.drag = null; return; } // 手到哪唱片到哪；往下就是往唱盘上放
      const v = d.T + dy * 1.9, k = this.wpp(); if (d.T > 2.5 && v < 2.97 && this.Tgoal === 3) this.goto(2); this.shift.set(d.sx + (e.clientX - d.x) * k, d.T > 2.5 ? Math.max(0, 2 - v) / 1.9 * H * k : d.sy - (e.clientY - d.y) * k); if (this.T >= 2 || d.T > 2.5) this.T = this.Tgoal = Math.min(3, Math.max(2, v)); }
  };
  private onUp = () => {
    // 触屏上手指离开才算点击，浏览器这时才放行声音
    this.unlock(); const d = this.drag; this.drag = null; this.empty = null; this.rig.hold(''); if (this.tapRoom === 'lamp') this.toggleLamp(); else if (this.tapRoom) this.onShelf?.(); this.tapRoom = ''; if (this.tapDeck) { this.tapDeck = false; this.stopAuto(); if (this.T < 2.5) this.goto(3); } this.ctl.enabled = this.view === 'free'; this.r.domElement.style.cursor = ''; if (!d) return; this.deck.touch(false);
    if (this.deck.held) { if (d.moved) this.deck.release(); else { this.deck.held = false; this.say(L('按住唱臂拖到唱片上，松手落针', 'Drag the arm over the record and let go')); } return; }
    if (d.id === 'spin') return;
    if (d.moved) {
      if (d.id === 'inner') { const t = (this.T - d.base) / PULL; this.goto(d.base + (t * t * (3 - 2 * t) - d.a0 > 0.2 ? 1 : 0)); }
      else if (d.id === 'disc') this.goto(this.T > (d.T > 2.5 ? 2.8 : 2.2) ? 3 : 2);
      else if (d.id === 'gate') this.gateGoal = Math.abs(this.gate - d.gate) > 0.18 ? (this.gate > d.gate ? 1 : 0) : Math.round(d.gate);
      else if (d.id === 'sleeve') { this.yawGoal = Math.round(this.yaw / Math.PI) * Math.PI; this.pitchGoal = 0; }
      return;
    }
    if (d.id === 'vol' || (this.deck.down && d.id === 'disc')) return; this.stopAuto(); const T = this.T;
    if (d.id === 'sleeve' || d.id === 'edge') this.goto(1); else if (d.id === 'gate') this.toggleGate(); else if (d.id === 'inner') this.goto(T < 0.5 ? 1 : 2); else if (d.id === 'disc') this.turnOver(); else if (d.id === 'store') void this.putAway(); else if (d.id.startsWith('mate')) void this.swap(+d.id.slice(4));
    else if (d.id === 'start') this.toggleMotor(); else if (d.id.startsWith('rpm')) this.setSpeed(Number(d.id.slice(3)) as Rpm); else if (d.id === 'cue') this.toggleCue(); else if (d.id === 'power') { this.power = !this.power; if (!this.power) this.deck.motor = false; this.audio.click(); }
  };
  private hot(id: string) { return !!id && !(id === 'disc' && this.T > 2.9 && !this.needleClear && !this.deck.down); }

  // ---------- 引导 ----------
  /** 下一步，以及它在 3D 里的位置 */
  next(): Cue | null {
    const d = this.deck, p = this.pressing; if (!this.record || !p || this.auto || this.drag || this.T !== this.Tgoal || d.job || this.flip !== this.flipGoal || this.gate > 0.1 || this.view === 'needle' || this.held < 1) return null;
    if (this.T < 0.5) return Math.abs(this.yaw) < 0.3 ? 'pull' : null; if (this.T < 1.5) return 'take'; if (this.T < 2.5) return 'seat';
    if (d.ended && this.cont) return null; if (d.down && d.ended) return 'lift'; if (d.ended && d.atRest) { const n = this.onward; return n < 0 ? 'store' : n >> 1 === this.discIndex ? 'flip' : 'swap'; } if (!this.fits) return this.old ? null : 'change'; if (d.speed !== p.rpm) return 'speed'; if (!d.motor && !(this.spec.autoStart && d.atRest)) return 'start'; if (d.atRest) return 'arm'; return d.overDisc && d.cueUp && this.audio.over < 0 ? 'lever' : null;
  }
  doNext() { this.unlock(); const n = this.next(); if (n === 'pull') this.goto(1); else if (n === 'take') this.goto(2); else if (n === 'seat') this.goto(3); else if (n === 'change') { this.sayFit(); void this.fit(); } else if (n === 'start') this.toggleMotor(); else if (n === 'speed') this.setSpeed(this.pressing!.rpm); else if (n === 'arm') this.cueTrack(0); else if (n === 'lever') this.toggleCue(); else if (n === 'lift') this.park(); else if (n === 'flip') void this.turnOver(); else if (n === 'swap') void this.swap(this.onward >> 1); else if (n === 'store') void this.putAway(); }
  /** 部件在画布上的像素位置 */
  spotOf(n: Cue | 'stylus' | 'vol'): [number, number] {
    const v = new THREE.Vector3(), R = this.pressing ? dimsOf(this.pressing).far : 1.5, o = this.rig.controls;
    if (n === 'pull') this.sleeve!.localToWorld(v.set(R * 0.84, 0, 0.05)); else if (n === 'take') this.inner!.localToWorld(v.set(R * 0.5, 0, 0.05)); else if (n === 'seat') v.copy(this.record!.position).add(new THREE.Vector3(0, -R * 0.68, 0.1));
    else if (n === 'change' || n === 'flip' || n === 'swap' || n === 'store') v.copy(this.record!.position).add(new THREE.Vector3(0, 0.03, R * 0.68));
    else if (n === 'stylus') this.rig.stylus.getWorldPosition(v); else if (n === 'vol') (this.hifi?.knob ?? o.vol)?.getWorldPosition(v); else (n === 'speed' ? o[`rpm${this.pressing!.rpm}`] : n === 'lever' ? o.cue : n === 'lift' ? o.arm : o[n]).getWorldPosition(v);
    if (n === 'arm' || n === 'lift') this.rig.controls.arm.localToWorld(v.set(0.33, 0.03, 0)); v.project(this.cam); return [(v.x + 1) / 2 * this.el.clientWidth, (1 - v.y) / 2 * this.el.clientHeight];
  }
  get dragging() { return this.drag?.moved ? this.drag.id : ''; }
  /** 每帧画完后调用，界面用它让提示跟着 3D 走 */
  onFrame?: () => void;

  // ---------- 帧循环 ----------
  private hifi: Hifi | null = null;
  /** 按机型配音箱和功放 */
  private wire() { this.hifi = buildHifi(this.spec); if (this.hifi) { this.scene.add(this.hifi.root); this.lay(this.hifi); } this.lay(this.rig); }
  /** 模型是后到的：到了才有网格可以接窗影和彩色影子 */
  private lay(o: { root: THREE.Group; ready: Promise<void> }) { this.stain.on(o.root); void o.ready.then(() => { this.stain.on(o.root); this.cast = []; }, () => {}); }
  setVolume(v: number) { saveVolume(this.audio.volume = Math.min(1, Math.max(0, v))); this.stir(); this.emit(); }
  /** 键盘上下键：旋钮跟着转，旁边写着数；这台没有旋钮或者镜头没对着，就写在提示里 */
  nudge(d: number) { this.setVolume(Math.round((this.audio.volume + d) * 20) / 20); const [x, y] = this.spotOf('vol'), seen = (this.hifi || this.spec.body === 'case') && x > 40 && y > 90 && x < this.el.clientWidth - 40 && y < this.el.clientHeight - 10; if (seen) this.turned = performance.now(); else this.say(L(`音量 ${Math.round(this.audio.volume * 100)}`, `Volume ${Math.round(this.audio.volume * 100)}`)); }
  turned = -1e4;
  private focus = new Focus(); private lens = true; private tip = new THREE.Vector3();
  private slow = 0; private quality = 1; private calm = matchMedia('(prefers-reduced-motion: reduce)').matches; private debug = location.search.includes('debug');
  /** 连续掉帧就先关景深，再降分辨率，还不够就停阴影 */
  private adapt(ms: number) { if (this.debug || document.hidden || ms > 400) return; this.slow = this.slow * 0.96 + (ms > 30 ? 1 : 0) * 0.04; if (this.slow > 0.75 && this.lens && this.view === 'needle') { this.lens = false; this.slow = 0; } else if (this.slow > 0.75 && this.quality > 0.4) { this.quality *= 0.75; this.slow = 0; this.r.setPixelRatio(Math.min(devicePixelRatio, 2) * this.quality); this.resize(); this.frugal = this.quality < 0.5; } }
  /** 影子只在有东西动过时重画。唱盘在转不算：圆的影子不变 */
  private cast: number[] = []; private frugal = false;
  private shade() {
    const v = [this.light.dir.x, this.light.dir.z, this.rig.parts, this.deck.armR * 4, this.deck.lift, this.deck.cueUp ? 1 : 0, this.flip, this.pressing?.shape && this.T >= 3 ? this.deck.angle : 0]; for (const o of [this.record, this.sleeve, this.inner]) if (o) v.push(o.position.x, o.position.y, o.position.z, o === this.record ? 0 : o.quaternion.y, this.gate); for (const x of this.peek) v.push(x);
    if (v.length === this.cast.length && v.every((x, i) => Math.abs(x - this.cast[i]) < (this.frugal ? 0.4 : 0.003))) return; this.cast = v; this.r.shadowMap.needsUpdate = true;
  }
  private stir = () => { this.calmFor = 0; };
  /** 没有东西在动时每秒只画十来帧，省电、不发烫；一碰就回到满帧 */
  private calmFor = 0; private pose: number[] = [];
  private idle(dt: number) {
    const { deck: d, cam: c } = this, v = [this.T, this.held, this.flip, this.gate, this.yaw, this.pitchA, this.shift.x, this.shift.y, d.rpm, d.armR, d.lift, this.audio.volume, ...c.position.toArray(), ...c.quaternion.toArray(), this.rig.parts];
    const same = !this.drag && !d.motor && d.rpm < 0.01 && v.length === this.pose.length && v.every((x, i) => Math.abs(x - this.pose[i]) < 1e-4); this.pose = v; this.calmFor = same ? this.calmFor + dt : 0;
  }
  private frame = (now: number) => {
    if (this.dead) return; this.raf = requestAnimationFrame(this.frame); const calm = this.calmFor > 1.5 && !this.debug; if (calm && now - this.last < 80) return; const dt = Math.min(0.5, (now - this.last) / 1000 || 0.016); this.last = now; if (!calm) this.adapt(dt * 1000); this.run(dt); this.idle(dt); this.hifi?.update(this.audio.meter(), this.audio.volume, dt); this.reflect(); this.stain.follow(this.record, this.light); this.shade(); this.r.render(this.scene, this.cam); if (this.lens) this.focus.apply(this.r, this.scene, this.cam, this.view === 'free' ? this.ctl.target : this.rig.stylus.getWorldPosition(this.tip)); this.onFrame?.();
  };
  /** 走过真实的一小段时间：以正在放的声音为准，唱针跟着它 */
  private run(dt: number) { this.audio.live = true; this.warp(dt); this.audio.live = false; this.audio.align(this.deck); }
  /** 切到别的标签页，浏览器就不再叫人画了：不画，唱机照走，一首首接着放。没东西在动就歇着 */
  private back?: () => void;
  private hide = () => {
    this.back?.(); this.back = undefined; if (!document.hidden || this.dead) return; this.stir();
    this.back = beat(250, () => { const now = performance.now(), dt = Math.min(5, (now - this.last) / 1000); if (dt < 0.05 || this.calmFor > 3 && !this.auto) return; this.last = now; this.run(dt); this.idle(dt); });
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
    if (!this.drag || !['inner', 'disc'].includes(this.drag.id) || !this.drag.moved || this.deck.hand || this.T < this.drag.base || (this.drag.id === 'disc' && this.T < 2)) { const d = this.Tgoal - this.T, v = dt * (this.brisk ? 1.8 : 1) / (this.calm ? 0.15 : this.T > 2 ? 1.9 : this.T % 1 > PULL ? 2.4 : 1.5); this.T = Math.abs(d) <= v ? this.Tgoal : this.T + Math.sign(d) * v; }
    if (this.drag?.id !== 'disc' || !this.drag.moved) this.shift.multiplyScalar(Math.exp(-dt * 6));
    const fd = this.flipGoal - this.flip; this.flip = Math.abs(fd) < 0.004 ? this.flipGoal : this.flip + Math.sign(fd) * Math.min(Math.abs(fd), Math.max(0.12, Math.min(3.4, Math.abs(fd) * 3.4)) * dt);
    this.gate += (this.gateGoal - this.gate) * (1 - Math.exp(-dt * 5)); if (this.drag?.id !== 'sleeve' || !this.drag.moved) { this.yaw += (this.yawGoal - this.yaw) * (1 - Math.exp(-dt * 7)); this.pitchA += (this.pitchGoal - this.pitchA) * (1 - Math.exp(-dt * 7)); }
    for (let left = dt; left > 0; left -= 1 / 60) this.deck.step(Math.min(left, 1 / 60));
    this.held = this.calm ? this.heldGoal : Math.min(1, Math.max(0, this.held + (this.heldGoal ? dt / 0.75 : -dt / 0.5)));
    const settled = this.T >= 3 && this.flip === this.flipGoal && !!this.record; if (settled && !this.deck.groove && this.pressing && this.Tgoal === 3) this.seat(); if (was < 3 && this.T >= 3) this.audio.seat();
    if (!wasRest && this.deck.atRest) this.audio.rest(); if (wasCue !== this.deck.cueUp && !this.deck.held && this.T >= 3) this.audio.lever();
    // 内袋蹭着硬封套，唱片蹭着薄纸；抽出来以后就没声了
    const v = Math.abs(this.T - was) / dt, t = this.T; this.audio.slide((t > 0.02 && t < PULL ? v : t > 1 && t < 1 + PULL ? v * 0.8 : 0) / PULL, t < 1 ? 0.25 : 0.8);
    this.dark += (this.darkGoal - this.dark) * (1 - Math.exp(-dt * 3.5)); this.bulb += (this.bulbGoal * (1 - this.light.lamp) - this.bulb) * (1 - Math.exp(-dt * 6));
    this.hourGoal = hourNow(); const gap = hourGap(this.hour, this.hourGoal); this.hour = Math.abs(gap) < 0.01 || this.calm ? this.hourGoal : wrapHour(this.hour + gap * (1 - Math.exp(-dt * 3))); this.mood();
    this.audio.tick(this.deck); this.carryOn(dt);
    const onP = this.T >= 3;
    if (this.sleeve && this.inner && this.record && this.pressing) {
      const q = ritualPose({ T: Math.max(this.T, PEEK * (1 - this.gate) * Math.max(0, Math.cos(this.yaw))), flip: this.flip, gate: this.gate, yaw: this.yaw, pitch: this.pitchA, platter: this.deck.angle, R: dimsOf(this.pressing).far, aspect: this.cam.aspect, shift: [this.shift.x, this.shift.y], slot: slotZ(this.slot, this.bags.length) }), tuck = (1 - this.gate) * Math.max(0, Math.cos(this.yaw));
      for (const [o, k] of [[this.sleeve, q.sleeve], [this.inner, q.inner], [this.record, q.disc]] as const) { o.position.copy(k.p); o.quaternion.copy(k.q); }
      this.bags.forEach((b, i) => { if (b === this.inner) { this.peek[i] = 0.18; return; } this.peek[i] += (matePeek(i, this.slot, this.T, tuck) - this.peek[i]) * (this.calm ? 1 : 1 - Math.exp(-dt * 12)); const m = matePose(q.sleeve, this.peek[i], slotZ(i, this.bags.length)); b.position.copy(m.p); b.quaternion.copy(m.q); });
      if (onP) this.record.position.y = Y0 + (this.record.userData.half as number) + Math.abs(Math.sin(this.flip)) * dimsOf(this.pressing).far * 1.05;
      if (onP && this.flip === this.flipGoal) this.record.rotateX(0.0014);
      if (this.held < 1) { const k = this.heldGoal ? (1 - this.held) ** 3 : (1 - this.held) ** 2; for (const o of [this.sleeve, ...this.bags, this.record]) { o.position.y -= k * 7; o.position.z += 1.15 * THREE.MathUtils.smoothstep(k, 0, 0.12); o.rotateX(-k * 0.15); } }
      const T = this.T; this.carry(this.record, dt, T >= 1.9 && T < 2.7); this.ground();
      this.sleeve.updateMatrixWorld();
      const f = this.sleeve.userData.flap as THREE.Object3D | null; if (f) f.rotation.y = -this.gate * (Math.PI - 0.12);
    }
    this.rig.update(this.deck, this.power, !!this.pressing?.largeHole, this.ride(), dt, this.audio.volume); this.camera(dt); this.msgT -= dt; if (this.msgT < 0) this.message = ''; this.emitT -= dt; if (this.emitT < 0) { this.emitT = 0.1; this.emit(); }
  }
  /** 盘面不会绝对平：算出针尖处的高低，唱臂随它起伏 */
  private ride() {
    if (this.T < 3 || !this.record || this.flip !== this.flipGoal || this.deck.lift > 0.6) return 0; const n = new THREE.Vector3(0, 1, 0).applyQuaternion(this.record.quaternion), p = this.rig.stylus.getWorldPosition(new THREE.Vector3()), k = Math.sign(n.y) || 1; if (Math.abs(n.y) < 0.9) return 0;
    // 厚的盘面高，唱臂也跟着抬高
    return (2 * ((this.record.userData.half as number) - HALF) - (n.x * p.x + n.z * p.z) / n.y) * (1 - this.deck.lift) * Math.abs(k);
  }
  private mood() {
    if (this.hour !== this.lit) { this.light = daylight(this.hour); this.lit = this.hour; }
    const d = this.dark, l = this.light, on = 1 - d * 0.965; this.key.color.copy(l.key); this.key.intensity = l.keyI * on; this.key.position.copy(l.dir).multiplyScalar(11.6); this.hemi.color.copy(l.sky); this.hemi.intensity = l.skyI * on + d * l.lamp * 0.07; this.fill.color.copy(l.fill); this.fill.intensity = l.fillI * on; this.fill.position.copy(l.fillAt); this.space?.light(l, on, this.bulb); this.spot.color.copy(l.spot); this.spot.intensity = l.spotI * on;
    this.scene.environmentIntensity = 0.62 * (1 - d * 0.9); (this.scene.background as THREE.Color).copy(l.back).lerp(new THREE.Color('#0d0e10'), d); this.clock.show(this.hour); if (!this.record) return;
    for (const m of this.record.userData.glows as THREE.MeshPhysicalMaterial[]) m.emissiveIntensity = 0.12 + d * 1.5;
    for (const m of this.record.userData.rims as THREE.MeshPhysicalMaterial[]) m.emissiveIntensity = 0.55 * l.level * (1 - d * 0.95);
  }
  /** 自由视角：想去的位置记在 roam 里，真去到的位置沿视线往回收，不穿墙也不进桌子 */
  private roam: THREE.Vector3 | null = null;
  private indoors() { const t = this.ctl.target, p = this.cam.position, d = p.clone().sub(t); let k = 1; for (const a of ['x', 'y', 'z'] as const) { if (d[a] > 0) k = Math.min(k, (INSIDE.max[a] - t[a]) / d[a]); else if (d[a] < 0) k = Math.min(k, (INSIDE.min[a] - t[a]) / d[a]); } if (k < 1) p.copy(t).addScaledVector(d, Math.max(0.05, k)); }
  /** 面板占掉右边或下边多少像素。画面挪到剩下的地方中间，剩下的太窄就再往后退一点，唱机整台露着 */
  private pad = new THREE.Vector2(); private padGoal = new THREE.Vector2();
  inset(right: number, bottom: number) { this.padGoal.set(right / 2, bottom / 2); }
  private yieldTo(dt: number) {
    const p = this.pad, g = this.padGoal; if (p.equals(g)) return; p.lerp(g, this.calm ? 1 : 1 - Math.exp(-dt * 9)); if (p.distanceTo(g) < 0.5) p.copy(g);
    const w = this.el.clientWidth || 1, h = this.el.clientHeight || 1; if (p.x || p.y) this.cam.setViewOffset(w, h, p.x, p.y, w, h); else this.cam.clearViewOffset();
  }
  /** 屏幕够宽时让一点位置给功放和左边的音箱 */
  private camera(dt: number) {
    this.yieldTo(dt);
    const asp = this.cam.aspect, room = asp * Math.max(0.3, 1 - 2 * this.pad.x / this.span.x), tall = 0.7 / Math.max(0.25, 1 - 2 * Math.abs(this.pad.y) / this.span.y), g = this.camGoal, k = Math.min(1, Math.max(0, (this.T - 2.1) / 0.8)), wide = Math.min(3.7, Math.max(1, (asp < 1 ? 1.2 : 1.45) / asp, 1.2 / room, tall)), sm = THREE.MathUtils.smoothstep, 
      // 窄屏上往外抽时让出右边一点地方，抽好了再靠近，不然手里的东西太小
      pair = Math.max(this.gate, sm(this.T, 0, 0.5) * (1 - sm(this.T, 1.5, 2)) * (0.3 + 0.45 * sm(Math.abs(this.T - 1), 0, 0.35)));
    if (this.view === 'free') { if (this.roam) this.cam.position.copy(this.roam); this.ctl.update(); this.roam = this.cam.position.clone(); this.indoors(); return; } this.roam = null;
    if (this.view === 'top') {
      // 上边让出按钮、下边让出曲名（开着面板时曲名在面板底下，不用让），唱机上的键不被压住。留声机的喇叭挡在正上方，改从喇叭底下斜着看
      const h = this.span.y, low = this.pad.y > 8 ? 10 : 96, high = 60, far = Math.min(3.9, Math.max(wide, 0.76 * h / Math.max(100, h - 2 * this.pad.y - low - high))), up = (low - high) * 2.9 * far / h;
      if (this.spec.id === 'horn') { g.t.set(0.3, 0.95, 0.2 + up); g.p.set(-1.7, 3.5, 4.5).multiplyScalar(far).add(g.t); } else { g.t.set(0.45, 1.2, 0.02 + up); g.p.set(0.45, 1.2 + 7.6 * far, 0.12 + up); }
    }
    else if (this.view === 'needle') { const p = this.rig.stylus.getWorldPosition(new THREE.Vector3()); g.t.copy(p).add(new THREE.Vector3(0, 0.03, 0)); g.p.copy(p).add(new THREE.Vector3(-0.9, 0.55, 1.75)); }
    else { const held = new THREE.Vector3(0, HELD.y + 0.05, HELD.z), hp = new THREE.Vector3(0, 3.7, HELD.z + 7.6 * Math.max(1, 1.55 / room * (0.6 + 0.4 * pair), tall)), hi = this.hifi ? sm(room, 1.35, 2) : 0, dt0 = new THREE.Vector3(0.5 - 1.15 * hi, 0.95 - 0.05 * hi, 0.1), far = wide * (1 + 0.16 * hi), dp = new THREE.Vector3(0.1 - 0.75 * hi, 1 + 4.5 * far, 0.1 + 6.1 * far); g.t.lerpVectors(held, dt0, k); g.p.lerpVectors(hp, dp, k); }
    const e = this.camInit && !this.calm ? 1 - Math.exp(-dt * 3.2) : 1; this.camInit = true; this.cam.position.lerp(g.p, e); this.ctl.target.lerp(g.t, e); this.cam.lookAt(this.ctl.target);
  }
  private span = new THREE.Vector2(1, 1);
  private resize() { const w = this.el.clientWidth || 1, h = this.el.clientHeight || 1; this.span.set(w, h); this.r.setSize(w, h); this.cam.aspect = w / h; if (this.cam.view?.enabled) this.cam.setViewOffset(w, h, this.pad.x, this.pad.y, w, h); this.cam.updateProjectionMatrix(); }

  // ---------- 状态 ----------
  subscribe(f: (s: StageState) => void) { this.subs.add(f); f(this.state()); return () => { this.subs.delete(f); }; }
  private emit() { const s = this.state(); this.subs.forEach(f => f(s)); }
  state(): StageState {
    const d = this.deck; return { T: this.T, busy: this.T !== this.Tgoal || this.flip !== this.flipGoal, auto: this.auto, sideIndex: this.side, disc: this.discIndex, gate: this.gateGoal > 0.5, gatefold: this.pressing?.packaging === 'gatefold', power: this.power, motor: d.motor, speed: d.speed, rpm: d.rpm, cueUp: d.cueUp, down: d.down, atRest: d.atRest, moving: !!d.job || d.held, overDisc: d.overDisc, spot: d.spot, plays: (d.groove?.bands ?? []).map(b => b.play), view: this.view, message: this.message, held: d.held, dark: this.darkGoal > 0, glow: this.pressing?.look.style === 'glow', table: this.spec, volume: this.audio.volume, hour: this.hourGoal, tube: !!this.audio.tube, full: this.audio.full, offer: this.choice(), clip: this.audio.heard(d), aim: this.audio.ahead(d), more: !d.atRest && (this.audio.ahead(d) + 1 < this.songs.length || this.onward >= 0), staged: this.shownUp, buffering: this.audio.buffering, fetching: !!this.old };
  }
  dispose() { this.dead = true; this.stopAuto(); cancelAnimationFrame(this.raf); this.back?.(); document.removeEventListener('visibilitychange', this.hide); this.ro.disconnect(); removeEventListener('keydown', this.stir); removeEventListener('pointerup', this.onUp); removeEventListener('pointercancel', this.onUp); this.audio.dispose(); this.ctl.dispose(); this.focus.dispose(); this.envRT?.dispose(); this.pm?.dispose(); disposeTree(this.env); disposeTree(this.scene); this.r.dispose(); this.r.domElement.remove(); }
}
