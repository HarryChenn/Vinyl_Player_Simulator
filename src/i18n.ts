import { useSyncExternalStore } from 'react';
export type Lang = 'zh' | 'en';
const KEY = 'vinyl-lang', subs = new Set<() => void>();
const first = (): Lang => { try { const s = localStorage.getItem(KEY); if (s === 'zh' || s === 'en') return s; } catch { /* 禁用存储 */ } return typeof navigator !== 'undefined' && !/^zh/i.test(navigator.language ?? 'zh') ? 'en' : 'zh'; };
let lang: Lang = first();
const mark = () => { if (typeof document === 'undefined') return; document.documentElement.lang = lang === 'zh' ? 'zh-CN' : 'en'; document.title = L('黑胶模拟器', 'Vinyl Simulator'); };
export const getLang = () => lang;
export function setLang(l: Lang) { lang = l; try { localStorage.setItem(KEY, l); } catch { /* 禁用存储 */ } mark(); subs.forEach(f => f()); }
export const useLang = () => useSyncExternalStore(f => { subs.add(f); return () => { subs.delete(f); }; }, getLang);
/** 界面文案：两种语言写在一起，漏不掉 */
export const L = (zh: string, en: string) => lang === 'zh' ? zh : en;
/** 数据里的中文（精选目录、机型、程序补上的说明）在英文界面下的写法；没有对应就原样返回 */
const EN: Record<string, string> = {
  爵士: 'Jazz', 摇滚: 'Rock', 华语流行: 'Mandopop & Cantopop', 电子: 'Electronic', 后朋克: 'Post-punk', 流行: 'Pop', 波萨诺瓦: 'Bossa nova', 城市流行: 'City pop', 嘻哈: 'Hip-hop', 放克与灵魂: 'Funk & soul', 古典: 'Classical', 民谣与世界音乐: 'Folk & world', 拉丁: 'Latin', 雷鬼: 'Reggae', 蓝调: 'Blues', 影视音乐: 'Stage & screen', 歌剧: 'Opera', 舞曲: 'Dance music', 夏威夷音乐: 'Hawaiian', 宗教音乐: 'Sacred', 喜剧: 'Comedy', 儿童: "Children's", 非音乐: 'Spoken & effects', 铜管与军乐: 'Brass & military', 日本流行: 'J-pop', 迷幻: 'Psychedelic', 灵魂乐: 'Soul',
  直驱: 'Direct drive', 胡桃木: 'Walnut', 玻璃盘: 'Glass', 手提箱: 'Suitcase', 全自动: 'Automatic', 留声机: 'Gramophone',
  胶色: 'color', 花纹: 'pattern', 分面: 'which side', 尺寸: 'size', 外形: 'shape', 克重: 'weight', 转速: 'speed', 没有这张专辑: 'Album not found', 没有这个版本: 'Pressing not found',
};
export const tr = (s: string) => lang === 'zh' ? s : EN[s] ?? s;
mark();
