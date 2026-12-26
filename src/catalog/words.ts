// 搜索怎么切词。网页和 tools/pack-find.mjs 用同一份，两边必须一致，改了要重新打包索引。
/** 日文新字体 → 简体，一字一对 */
const JA = '黒黑沢泽浜滨竜龙桜樱恵惠広广斎斋斉齐辺边渋涩伝传円圆駅驿楽乐気气実实戦战読读売卖対对図图鉄铁発发徳德蔵藏栄荣両两児儿亜亚悪恶圧压囲围隠隐塩盐縁缘応应仮假壊坏懐怀絵绘拡扩覚觉関关観观陥陷勧劝歓欢帰归犠牺拠据挙举郷乡暁晓駆驱勲勋渓溪経经継继鶏鸡芸艺撃击県县倹俭剣剑険险圏圈検检権权顕显験验厳严効效鉱矿済济砕碎雑杂桟栈賛赞糸丝歯齿釈释収收従从獣兽縦纵粛肃処处焼烧奨奖乗乘浄净剰剩畳叠縄绳壌壤嬢娘譲让醸酿粋粹酔醉穂穗髄髓瀬濑摂摄専专銭钱繊纤捜搜挿插巣巢総总聡聪荘庄騒骚増增臓脏続续帯带滝泷択择単单団团弾弹遅迟鋳铸庁厅聴听逓递転转稲稻闘斗悩恼脳脑拝拜廃废抜拔晩晚姫姬払拂仏佛弁辩変变豊丰毎每満满黙默訳译薬药揺摇様样頼赖覧览猟猎涙泪塁垒隷隶霊灵齢龄歴历錬炼労劳鴎鸥嶋岛髙高﨑崎巌岩';
/** 不分大小写、音调符号、繁简体、日文新字体和标点。t2s 一字一对 */
export const folder = (t2s: string) => { const m = new Map<string, string>(); for (const t of [t2s, JA]) for (let i = 0; i + 1 < t.length; i += 2) m.set(t[i], t[i + 1]); return (s: string) => s.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^\x00-\x7f]/gu, c => m.get(c) ?? c).replace(/['’]/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim(); };
const RUN = /[\p{sc=Han}\p{sc=Hiragana}\p{sc=Katakana}\p{sc=Hangul}ー々]+|[^\p{sc=Han}\p{sc=Hiragana}\p{sc=Katakana}\p{sc=Hangul}ー々 ]+/gu, CJK = /[\p{sc=Han}\p{sc=Hiragana}\p{sc=Katakana}\p{sc=Hangul}ー々]/u;
/** 切词：西文按空格，中日韩文每两个字一组（单独一个字就是它自己）。s 要先 fold */
export function wordsOf(s: string): string[] { const out = new Set<string>(); for (const r of s.match(RUN) ?? []) { const c = [...r]; if (!CJK.test(r) || c.length === 1) out.add(r); else for (let i = 0; i + 1 < c.length; i++) out.add(c[i] + c[i + 1]); } return [...out]; }
/** 一个词放在哪个文件里：同样开头的在一起，打到一半也能搜 */
export function binOf(w: string, bins: number) { const c = [...w], k = CJK.test(c[0]) ? c[0] : c.slice(0, 3).join(''); let h = 2166136261; for (let i = 0; i < k.length; i++) h = Math.imul(h ^ k.charCodeAt(i), 16777619); return (h ^ h >>> 15) >>> 0 & bins - 1; }
/** 西文三个字母起按开头搜，中日韩文一个字起 */
export const loose = (w: string) => CJK.test(w) ? [...w].length === 1 : w.length > 2;
/** 编号 → 一个整数：专辑是偶数，单独发行（编号前有 r）是奇数 */
export const keyOf = (id: string) => id[0] === 'r' ? +id.slice(1) * 2 + 1 : +id * 2;
export const idOf = (k: number) => k % 2 ? 'r' + (k - 1) / 2 : String(k / 2);
/** 变长整数，一个字节存 7 位 */
export class Bytes {
  at = 0; private b: Uint8Array;
  constructor(b: Uint8Array) { this.b = b; }
  int() { let v = 0, k = 1; for (;;) { const x = this.b[this.at++]; v += (x & 127) * k; if (x < 128) return v; k *= 128; } }
  text() { const n = this.int(), t = new TextDecoder().decode(this.b.subarray(this.at, this.at + n)); this.at += n; return t; }
  get end() { return this.at >= this.b.length; }
}
export const put = (o: number[], v: number) => { while (v > 127) { o.push(v % 128 + 128); v = Math.floor(v / 128); } o.push(v); };
export interface Span { word: string; from: number; to: number }
/** 把年份、年代从要找的名字里分出来：“beatles 1969”“jazz 80s”“80年代” */
export function split(q: string): { name: string; years: Span[] } {
  const years: Span[] = [], now = new Date().getFullYear();
  const name = q.replace(/(^|\s)((?:19|20)?\d0)\s*(?:'?s|年代)(?=\s|$)/gi, (m, _, d: string) => { const y = d.length === 4 ? +d : +d < 30 ? 2000 + +d : 1900 + +d; if (y < 1900 || y > now) return m; years.push({ word: m.trim().toLowerCase(), from: y, to: y + 9 }); return ' '; })
    .replace(/(^|\s)((?:19|20)\d\d)年?(?=\s|$)/g, (m, _, y: string) => { if (+y > now) return m; years.push({ word: y, from: +y, to: +y }); return ' '; }).replace(/\s+/g, ' ').trim();
  return { name, years };
}
/** 名字里写着这个数，或者就是那几年出的 */
export const inYears = (years: Span[], key: string, year: string) => years.every(y => key.includes(y.word) || +year >= y.from && +year <= y.to);

const JOINT = /(\s+(?:\/|featuring|feat\.?|ft\.?|with|vs\.?|presents|meets)\s+)/i, PAIR = /(\s*,\s+|\s+(?:&|\+|and)\s+(?!(?:the|his|her|their|friends|orchestra|band)\b))/i, full = (x: string) => /\S\s+\S|[^\x00-\u024f]/.test(x.trim().replace(/^the\s+/i, ''));
/** 署名里肯定分得开的几方。“&”和逗号可能就在乐队名里，不拆；等号两边是同一个人的两种写法，也不拆 */
export const parties = (s: string): string[] => s.split(JOINT).filter((_, i) => i % 2 === 0);
/** 合辑、佚名，不是一个人 */
export const nobody = (s: string) => !s.trim() || /^(various( artists)?|群星|unknown( artist)?|no artist|anonymous|佚名)$/i.test(s.trim());
/** 署名拆成一个个名字和中间的连接词（单数位），显示用。“&”和逗号两边都是完整姓名的才当成几个人：Earth, Wind & Fire 是一个乐队 */
export const credits = (s: string): string[] => s.split(JOINT).flatMap((x, i) => { const l = i % 2 ? [x] : x.split(PAIR); return l.every((y, k) => k % 2 || full(y)) ? l : [x]; });
/** “原名 = 译名”拆成两个写法。等号只要有一边空着就算，“4x4=12”“= (Equals)”不拆 */
export const tongues = (s: string): string[] => { const l = s.split(/[\s\u200b]+=[\s\u200b]*|=[\s\u200b]+/); return l.length > 1 && l.every(x => /[\p{L}\p{N}]/u.test(x)) ? l.map(x => x.trim()) : [s]; };
