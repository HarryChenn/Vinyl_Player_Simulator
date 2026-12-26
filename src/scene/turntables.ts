import type { Rpm } from '../catalog/types';
import { L, tr } from '../i18n';
/** 机型只是数据：外形、操作件和电机惯性。主轴、支点和盘面高度对所有机型一致，操作逻辑因此通用。造型均为原创。 */
export interface TurntableSpec {
  id: string; name: string;
  body: 'dj' | 'wood' | 'slab' | 'case' | 'auto' | 'horn';
  color: string; metal: number; rough: number; accent: string;
  platter: 'strobe' | 'steel' | 'glass'; arm: 's' | 'straight'; armColor: string;
  speeds: Rpm[]; autoReturn: boolean;
  /** 提起唱臂就开转，放回就停 */ autoStart: boolean;
  /** 加速、减速（转/分/秒） */ up: number; down: number;
}
export const rpmText = (r: number) => r === 33 ? '33⅓' : String(r);
/** 写在句子里的叫法 */
export const deckName = (t: TurntableSpec) => t.id === 'horn' ? L('留声机', 'gramophone') : L(`${t.name}唱机`, `${tr(t.name).toLowerCase()} turntable`);
export const TURNTABLES: TurntableSpec[] = [
  { id: 'direct', name: '直驱', body: 'dj', color: '#a9adad', metal: 0.85, rough: 0.38, accent: '#d6452b', platter: 'strobe', arm: 's', armColor: '#d5d8d8', speeds: [33, 45, 78], autoReturn: false, autoStart: false, up: 62, down: 40 },
  { id: 'walnut', name: '胡桃木', body: 'wood', color: '#5b3a25', metal: 0, rough: 0.5, accent: '#1b1b1b', platter: 'steel', arm: 'straight', armColor: '#1d1e1f', speeds: [33, 45], autoReturn: false, autoStart: false, up: 13, down: 5 },
  { id: 'glass', name: '玻璃盘', body: 'slab', color: '#f1f1ef', metal: 0, rough: 0.25, accent: '#2b2b2b', platter: 'glass', arm: 'straight', armColor: '#e8e8e6', speeds: [33, 45], autoReturn: false, autoStart: false, up: 11, down: 3.5 },
  { id: 'case', name: '手提箱', body: 'case', color: '#2f6f73', metal: 0, rough: 0.72, accent: '#e0b04a', platter: 'steel', arm: 'straight', armColor: '#ece5d2', speeds: [33, 45, 78], autoReturn: false, autoStart: true, up: 24, down: 22 },
  { id: 'auto', name: '全自动', body: 'auto', color: '#c5c6c4', metal: 0.7, rough: 0.42, accent: '#3c6ea8', platter: 'steel', arm: 's', armColor: '#cfd2d2', speeds: [33, 45], autoReturn: true, autoStart: true, up: 20, down: 12 },
  { id: 'horn', name: '留声机', body: 'horn', color: '#4a2a18', metal: 0, rough: 0.45, accent: '#b8893a', platter: 'steel', arm: 's', armColor: '#c9a04e', speeds: [78], autoReturn: false, autoStart: false, up: 45, down: 30 },
];
const KEY = 'vinyl-turntable';
export const savedTurntable = () => { let id: string | null = null; try { id = localStorage.getItem(KEY); } catch { /* 禁用存储 */ } return TURNTABLES.find(t => t.id === id) ?? TURNTABLES[0]; };
const LOUD = 'vinyl-volume';
/** 音量记在这台设备上。拧到几乎没声的不记，免得下次打开以为坏了 */
export const savedVolume = () => { let v = NaN; try { v = parseFloat(localStorage.getItem(LOUD) ?? ''); } catch { /* 禁用存储 */ } return v >= 0.05 && v <= 1 ? v : 0.8; };
export const saveVolume = (v: number) => { if (v >= 0.05) try { localStorage.setItem(LOUD, v.toFixed(2)); } catch { /* 禁用存储 */ } };
export const saveTurntable = (id: string) => { try { localStorage.setItem(KEY, id); } catch { /* 禁用存储 */ } };
