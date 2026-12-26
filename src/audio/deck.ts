import type { Rpm } from '../catalog/types';
import { advance, spotAt, type GrooveMap, type NeedleSpot } from './groove';

/** 唱臂几何（dm）：主轴到支点、支点到针尖 */
export const PIVOT_DIST = 2.15, ARM_LEN = 2.3, REST_R = 2.04;
export const armAngle = (r: number) => Math.acos((PIVOT_DIST ** 2 + ARM_LEN ** 2 - r * r) / (2 * PIVOT_DIST * ARM_LEN));
export const armRadius = (a: number) => Math.sqrt(PIVOT_DIST ** 2 + ARM_LEN ** 2 - 2 * PIVOT_DIST * ARM_LEN * Math.cos(a));
export const RPM_VALUE: Record<Rpm, number> = { 33: 100 / 3, 45: 45, 78: 78 };

/** 频闪灯每闪一次照到的盘面角度：转速准时 180 点那一排看起来不动 */
export const STROBE_DOTS = 180;
export function strobeAngle(angle: number, rpm: number, time: number, speed: Rpm) { const hz = STROBE_DOTS * RPM_VALUE[speed] / 60; return angle - rpm / 60 * Math.PI * 2 * (time % (1 / hz)); }

type ArmJob = { r: number; lower: boolean };

/** 唱机状态与物理，不依赖 DOM 或 Three */
export class Deck {
  motor = false; speed: Rpm = 33;
  /** 盘上这张规定的转速，放在 78 那一档上时按它转 */
  spin?: number;
  private get full() { return this.speed === 78 && this.spin || RPM_VALUE[this.speed]; }
  rpm = 0; angle = 0; time = 0;
  /** 针尖到主轴的距离 */
  armR = REST_R;
  /** 0 = 针在槽里，1 = 完全抬起 */
  lift = 1;
  cueUp = true; held = false; hand = false; private stopWhenParked = false;
  groove: GrooveMap | null = null;
  /** 整首的视频还在缓冲或放广告：唱盘照转，唱针先不往里走 */
  hold = false;
  /** 唱针往里走的快慢，1 是照槽里写的时间走 */
  pace = 1;
  job: ArmJob | null = null;
  onDrop?: () => void;
  /** 这一面放到头了：针走到过尾槽，还没有重新放 */
  ended = false;
  /** 机型参数 */
  up = 62; brake = 40; autoReturn = false; autoStart = false;

  get overDisc() { return !!this.groove && this.armR < this.groove.dims.radius; }
  get down() { return this.lift < 0.02 && this.overDisc; }
  get atRest() { return this.armR > REST_R - 0.02; }
  /** 唱盘到速就按原速放，没到速、被手按着就停；声音不跟着转速变调 */
  get playing() { return !this.hand && this.rpm > this.full * 0.9; }
  get spot(): NeedleSpot { return this.groove ? spotAt(this.groove, this.armR) : { zone: 'off', track: -1, time: 0 }; }

  setCue(up: boolean) {
    this.job = null;
    if (!up && !this.overDisc && !this.atRest) return false;
    this.cueUp = up; return true;
  }
  /** 手按住唱片，唱盘停住；松开继续转。电机没开时松手，唱盘带着惯性自己慢慢停 */
  touch(on: boolean) { this.hand = on; this.shove = 0; }
  /** 手把唱盘拨过的角度，正数是顺着放 */
  push(a: number) { this.shove += a; }
  private shove = 0; private coast = false;
  grab() { this.job = null; this.held = true; }
  drag(r: number) { if (this.lift <= 0.3) return; this.armR = Math.min(REST_R, Math.max(0.52, r)); if (this.autoStart && this.armR < 1.85) this.motor = true; }
  release() {
    this.held = false;
    if (this.armR > 1.78) { this.armR = REST_R; if (this.autoStart) this.motor = false; }
    // 松手就落针；下面没有唱片时停在半空，不让针砸到垫子
    this.cueUp = !this.overDisc;
  }
  moveTo(r: number, lower: boolean) { this.stopWhenParked = false; this.cueUp = true; this.job = { r, lower }; }
  park() { this.moveTo(REST_R, false); }

  step(dt: number) {
    if (this.motor) this.coast = false; else if (this.hand) this.coast = true;
    const target = this.motor && !this.hand ? this.full : 0;
    // 直驱电机：约 0.7 秒到速，刹车略慢
    if (this.hand) { const v = this.shove / (Math.PI * 2) / dt * 60; this.rpm += (v - this.rpm) * (1 - Math.exp(-dt * 26)); if (!v && Math.abs(this.rpm) < 0.2) this.rpm = 0; }
    else { const acc = (this.motor ? this.up : this.coast ? 11 : this.brake) * dt, d = target - this.rpm; this.rpm = Math.abs(d) <= acc ? target : this.rpm + Math.sign(d) * acc; }
    this.time += dt; this.angle = (this.angle + (this.hand ? this.shove : (this.rpm / 60) * Math.PI * 2 * dt)) % (Math.PI * 2); this.shove = 0;

    const wasUp = this.lift >= 0.02;
    const up = this.cueUp || this.held || !this.overDisc;
    // 抬臂杆带阻尼：落下慢，手抬快
    this.lift = Math.min(1, Math.max(0, this.lift + (up ? dt / 0.35 : -dt / (this.lift > 0.25 ? 1.1 : 1.6))));
    if (wasUp && this.down) this.onDrop?.();

    if (this.job && this.lift > 0.95) {
      const a = armAngle(this.armR), b = armAngle(this.job.r), m = 0.42 * dt, e = b - a;
      if (Math.abs(e) <= m) { this.armR = this.job.r; const lower = this.job.lower; this.job = null; if (lower) this.cueUp = false; }
      else this.armR = armRadius(a + Math.sign(e) * Math.min(m, Math.max(Math.abs(e) * 2.5 * dt, m * 0.15)));
    }
    if (this.down && this.groove && this.playing && !this.hold) {
      const from = this.armR; this.armR = advance(this.groove, from, dt * this.pace);
      this.ended = this.spot.zone === 'locked';
      if (this.autoReturn && this.ended) { this.park(); this.stopWhenParked = true; }
    }
    if (this.stopWhenParked && this.atRest) { this.stopWhenParked = false; this.motor = false; }
  }
}
