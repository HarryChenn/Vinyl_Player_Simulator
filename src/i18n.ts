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
/** 数据里的中文（示例目录、机型、程序补上的说明）在英文界面下的写法；没有对应就原样返回 */
const EN: Record<string, string> = {
  爵士: 'Jazz', 合成器流行: 'Synth-pop', 氛围: 'Ambient', 布鲁斯摇滚: 'Blues rock', 波萨诺瓦: 'Bossa nova', 节拍: 'Beats', 城市流行: 'City pop', 拉格泰姆: 'Ragtime',
  '首版，深槽标芯': 'First pressing, deep-groove label', '再版，带歌词内页': 'Reissue with lyric insert', 母带重制: 'Remastered', '限量 500 张': 'Limited to 500 copies', 唱片店日特别版: 'Record Store Day edition',
  首版: 'First pressing', 夜光胶: 'Glows in the dark', '画胶，底噪略高': 'Picture disc, slightly noisier', '2×LP，折门封套': '2×LP, gatefold', '2×LP，邮购限定': '2×LP, mail-order only', '2×LP，再版': '2×LP, reissue', '首版，折门封套': 'First pressing, gatefold',
  '50 周年版': '50th anniversary edition', '双色套胶，首批 300 张': 'Color-in-color, first 300 copies', '45 转加大音量版': 'Louder 45 rpm cut', '7 寸单曲，大孔': '7″ single, large hole', 电台宣传版: 'Radio promo', '虫胶，78 转，单声道': 'Shellac, 78 rpm, mono',
  直驱: 'Direct drive', 胡桃木: 'Walnut', 玻璃盘: 'Glass', 手提箱: 'Suitcase', 全自动: 'Automatic', 留声机: 'Gramophone',
  胶色: 'color', 克重: 'weight', 转速: 'speed', 没有这张专辑: 'Album not found', 没有这个版本: 'Pressing not found',
};
export const tr = (s: string) => lang === 'zh' ? s : EN[s] ?? s;
mark();
