import { getLang, tr } from '../i18n';
import type { Pressing } from './types';
// Discogs 的格式说明都是英文。中文界面里把常见的词翻过来；有一个词不认识就整句留原文，不硬翻。
const COLOR: Record<string, string> = { black: '黑', white: '白', red: '红', blue: '蓝', yellow: '黄', green: '绿', pink: '粉', orange: '橙', purple: '紫', gold: '金', golden: '金', silver: '银', grey: '灰', gray: '灰', brown: '棕', violet: '紫罗兰', magenta: '品红', cyan: '青', turquoise: '松石绿', teal: '蓝绿', aqua: '水蓝', beige: '米色', cream: '奶油白', ivory: '象牙白', bone: '骨白', maroon: '栗红', burgundy: '酒红', lavender: '薰衣草紫', lilac: '丁香紫', mint: '薄荷绿', olive: '橄榄绿', amber: '琥珀', bronze: '古铜', copper: '铜色', rose: '玫瑰', peach: '蜜桃', coral: '珊瑚', navy: '藏青', tan: '棕褐', lime: '青柠绿', emerald: '祖母绿', ruby: '宝石红', crimson: '深红', scarlet: '猩红', indigo: '靛蓝', mustard: '芥末黄', charcoal: '炭黑', cobalt: '钴蓝', sapphire: '宝石蓝', oxblood: '牛血红', cherry: '樱桃红', grape: '葡萄紫', lemon: '柠檬黄', apple: '苹果绿' };
const BEFORE: Record<string, string> = { light: '浅', dark: '深', pale: '淡', bright: '亮', deep: '深', hot: '亮', neon: '荧光', fluorescent: '荧光', pastel: '粉彩', translucent: '半透明', transparent: '透明', opaque: '不透明', clear: '透明', crystal: '水晶', ultra: '极', solid: '', milky: '乳', pearlescent: '珠光', pearl: '珠光', metallic: '金属光', coloured: '', colored: '', vinyl: '', frosted: '磨砂' };
const AFTER: Record<string, string> = { marble: '大理石纹', marbled: '大理石纹', splatter: '泼溅', splattered: '泼溅', swirl: '漩涡', swirled: '漩涡', smoke: '烟雾', smokey: '烟雾', smoky: '烟雾', galaxy: '星云', glitter: '闪粉', split: '双拼', streaks: '条纹', streaked: '条纹', haze: '雾状', mix: '混色', mixed: '混色' };
const PHRASE: [RegExp, string][] = [[/glow[ -]in[ -]the[ -]dark/i, '夜光'], [/picture disc/i, '画胶'], [/coke[ -]bottle (clear|green)/i, '可乐瓶色'], [/sea ?blue/i, '海蓝'], [/sky blue/i, '天蓝'], [/baby blue/i, '浅蓝'], [/baby pink/i, '浅粉'], [/royal blue/i, '宝蓝'], [/ocean blue/i, '海洋蓝'], [/half[ -]and[ -]half|half\/half/i, '双拼'], [/tri-?colou?r/i, '三色'], [/multi-?colou?r(ed)?/i, '多色']];
const CJK = /[\u3040-\u9fff]/;
function part(s: string): string | undefined {
  let t = s.trim(); const fix: string[] = []; for (const [re, zh] of PHRASE) if (re.test(t)) { fix.push(zh); t = t.replace(re, ' '); }
  const a: string[] = [], c: string[] = [...fix], z: string[] = [];
  for (const w of t.toLowerCase().split(/[\s-]+/).filter(Boolean)) { if (w in COLOR) c.push(COLOR[w]); else if (w in BEFORE) a.push(BEFORE[w]); else if (w in AFTER) z.push(AFTER[w]); else return; }
  const clear = a.filter(x => /透明|珠光|金属光|荧光|夜光|磨砂/.test(x)), rest = a.filter(x => !clear.includes(x)); return [...clear, ...rest, ...c, ...z].join('') || undefined;
}
/** 胶色的说法。中文：“Blue Translucent” → “半透明蓝胶”；方括号里的商品名照抄 */
export function lookText(text: string, short = false): string {
  if (getLang() !== 'zh' || CJK.test(text)) return short ? tr(text).replace(/\s*\[.*?\]/g, '') : tr(text);
  const name = /\[(.+?)\]/.exec(text)?.[1], body = text.replace(/\s*\[.*?\]/g, '').trim(), ps = body.split(/\s*(?:,|\/|\+|&|\bwith\b|\band\b)\s*/i).filter(Boolean).map(part); if (!body || ps.some(x => !x)) return short ? body || text : text;
  const s = [...new Set(ps)].join(' + '), zh = /[黑白红蓝黄绿粉橙紫金银灰棕青]$/.test(s) && !s.includes('+') ? s + '胶' : s; return name && !short ? `${zh}（${name}）` : zh;
}
const TERM: Record<string, string> = { LP: 'LP', EP: 'EP', Album: '专辑', Stereo: '立体声', Mono: '单声道', Reissue: '再版', Repress: '加印', Remastered: '重新母带', 'Limited Edition': '限量版', Numbered: '带编号', Compilation: '合辑', Single: '单曲', 'Maxi-Single': '加长单曲', 'Mini-Album': '迷你专辑', 'Record Store Day': '唱片店日', 'Single Sided': '单面', 'Picture Disc': '画胶', 'Club Edition': '唱片俱乐部版', Etched: '蚀刻', Styrene: '聚苯乙烯', 'Deluxe Edition': '豪华版', 'Special Edition': '特别版', Misprint: '印错版', Mispress: '压错版', 'Unofficial Release': '非官方', 'Partially Unofficial': '部分非官方', 'Special Cut': '特别刻制', Promo: '宣传版', 'White Label': '白标', Sampler: '试听合辑', Mixed: '混音', Quadraphonic: '四声道', Bioplastic: '生物塑料', Jukebox: '点唱机版', 'Test Pressing': '测试盘', Advance: '提前寄送版', Gatefold: '折门', 'Gatefold Sleeve': '折门', 'Gatefold Cover': '折门', 'Picture Sleeve': '印刷封套', 'Textured Sleeve': '压纹封套', Embossed: '凹凸压印', 'Embossed Sleeve': '凹凸压印封套', 'Embossed Cover': '凹凸压印封套', 'Alternate Cover': '另一种封面', 'Alternative Cover': '另一种封面', 'Alternative Artwork': '另一种封面', 'Half Speed Mastered': '半速刻制', '½ Speed Mastered': '半速刻制', 'Solid Centre': '小孔', 'Push-out Centre': '可拆中心', 'Deep Groove': '深槽标芯', 'Signed Insert': '签名插页', Poster: '海报', DMM: 'DMM 金属母版', Export: '出口版', 'Second Issue': '第二版', 'First Issue': '首版', 'Tour Recording': '巡演版' };
const LOW = new Map(Object.entries(TERM).map(([k, v]) => [k.toLowerCase(), v]));
/** 一段格式说明的中文 */
export function term(t: string): string {
  if (getLang() !== 'zh' || CJK.test(t)) return tr(t); const known = LOW.get(t.toLowerCase()); if (known) return known;
  let m = /^(\d)(?:st|nd|rd|th)(?: (?:Pressing|Issue|Press|State|Edition))?$/i.exec(t); if (m) return `第 ${m[1]} 版`; m = /^(\d+)(?:st|nd|rd|th) Anniversary(?: Edition)?$/i.exec(t); if (m) return `${m[1]} 周年版`;
  m = /^(.+?) Press(?:ing)?$/i.exec(t); if (m) return `${m[1]} 压制`; m = /^(.+?) Labels?$/i.exec(t); const c = m && part(m[1]); return c ? `${c}标芯` : t;
}
/** 这一版和别的版本不同在哪：去掉尺寸、转速、克重、胶色这些别处已经写了的 */
export function detail(p: Pressing): string[] {
  const seen = p.look.text.split(',').map(x => x.trim()); return [...new Set((p.notes ?? '').replace(/^\d+ × ?/, '').split(',').map(x => x.trim()).filter(t => t && !seen.includes(t) && !/^(LP|Album|Stereo|Single|EP|Gatefold( (Sleeve|Cover))?|\d+(\.\d+)?["″]|\d+½"|\d+ (⅓ )?RPM|\d+ ?-?(g|gr|grams?))$/i.test(t)))].map(term);
}
