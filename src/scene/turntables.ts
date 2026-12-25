import { CARTRIDGES } from '../audio/cartridges';
import type { Rpm } from '../catalog/types';
/** 机型只是数据：外形、操作件、电机惯性和声音特征。主轴、支点和盘面高度对所有机型一致，操作逻辑因此通用。造型均为原创。 */
export interface TurntableSpec {
  id: string; name: string;
  body: 'dj' | 'wood' | 'slab' | 'case' | 'auto' | 'horn';
  color: string; metal: number; rough: number; accent: string;
  platter: 'strobe' | 'steel' | 'glass'; arm: 's' | 'straight'; armColor: string;
  speeds: Rpm[]; pitch: boolean; autoReturn: boolean;
  /** 提起唱臂就开转，放回就停 */ autoStart: boolean; cart: keyof typeof CARTRIDGES;
  /** 加速、减速（转/分/秒） */ up: number; down: number;
  /** 抖晃倍数、低频隆隆声、高频上限 Hz、低频下限 Hz */ wow: number; rumble: number; hi: number; lo: number;
}
export const TURNTABLES: TurntableSpec[] = [
  { id: 'direct', name: '直驱', body: 'dj', color: '#a9adad', metal: 0.85, rough: 0.38, accent: '#d6452b', platter: 'strobe', arm: 's', armColor: '#d5d8d8', speeds: [33, 45, 78], pitch: true, autoReturn: false, autoStart: false, cart: 'elliptical', up: 62, down: 40, wow: 1, rumble: 0.25, hi: 16000, lo: 20 },
  { id: 'walnut', name: '胡桃木', body: 'wood', color: '#5b3a25', metal: 0, rough: 0.5, accent: '#1b1b1b', platter: 'steel', arm: 'straight', armColor: '#1d1e1f', speeds: [33, 45], pitch: false, autoReturn: false, autoStart: false, cart: 'elliptical', up: 13, down: 5, wow: 1.3, rumble: 0.1, hi: 14500, lo: 20 },
  { id: 'glass', name: '玻璃盘', body: 'slab', color: '#f1f1ef', metal: 0, rough: 0.25, accent: '#2b2b2b', platter: 'glass', arm: 'straight', armColor: '#e8e8e6', speeds: [33, 45], pitch: false, autoReturn: false, autoStart: false, cart: 'coil', up: 11, down: 3.5, wow: 0.7, rumble: 0.05, hi: 18000, lo: 20 },
  { id: 'case', name: '手提箱', body: 'case', color: '#2f6f73', metal: 0, rough: 0.72, accent: '#e0b04a', platter: 'steel', arm: 'straight', armColor: '#ece5d2', speeds: [33, 45, 78], pitch: false, autoReturn: false, autoStart: true, cart: 'conical', up: 24, down: 22, wow: 4, rumble: 0.9, hi: 7000, lo: 190 },
  { id: 'auto', name: '全自动', body: 'auto', color: '#c5c6c4', metal: 0.7, rough: 0.42, accent: '#3c6ea8', platter: 'steel', arm: 's', armColor: '#cfd2d2', speeds: [33, 45], pitch: false, autoReturn: true, autoStart: true, cart: 'elliptical', up: 20, down: 12, wow: 1.6, rumble: 0.35, hi: 13500, lo: 25 },
  { id: 'horn', name: '留声机', body: 'horn', color: '#4a2a18', metal: 0, rough: 0.45, accent: '#b8893a', platter: 'steel', arm: 's', armColor: '#c9a04e', speeds: [78], pitch: false, autoReturn: false, autoStart: false, cart: 'conical', up: 45, down: 30, wow: 5, rumble: 1.2, hi: 4200, lo: 280 },
];
const KEY = 'vinyl-turntable';
export const savedTurntable = () => { let id: string | null = null; try { id = localStorage.getItem(KEY); } catch { /* 禁用存储 */ } return TURNTABLES.find(t => t.id === id) ?? TURNTABLES[0]; };
export const saveTurntable = (id: string) => { try { localStorage.setItem(KEY, id); } catch { /* 禁用存储 */ } };
