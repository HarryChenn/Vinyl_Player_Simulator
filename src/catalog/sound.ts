import { fold } from './all';

// 同一张唱片，资料上和店里的写法常常不一样，这里负责认出来。
// 有的唱片公司给 Apple 登记的名字是照读音拼出来的：望夫崖 → Wang Fu Yai，白い恋人達 → Shiroi Koibitotachi。
// 这里把资料上的写法变成一条“读出来该是什么样”的规则，拿去和店里的拉丁字母名字比。

const HAN = /[\u3400-\u9fff々]/, KANA = /[\u3040-\u30ff]/;
export const squash = (t: string) => fold(t).replace(/ /g, '');
const cut = (t: string) => t.replace(/\(.*?\)|\[.*?\]|（.*?）|【.*?】/g, '').replace(/ - (EP|Single)$/i, '');
/** 光剩这些字就认不出是哪张：精选、金曲、第三集……（已折成简体） */
const VAGUE = /^(精选|金曲|歌集|专辑|大碟|名曲|经典|新曲|国语|粤语|台语|日语|英文|歌曲|歌|第.{1,3}[集辑张]|演唱会|现场|录音|珍藏|纪念|版|集|原声|带|电影|电视|主题曲|插曲|全部|最新|好歌|流行|作品|民歌|民谣|连续剧|全曲|ベスト|コレクション|ライブ|\d)+$/;
/** 专辑名还能怎么写：去掉并排的英文名（半斤八兩 - The Private Eyes）、写在前面的歌手名（劉文正閃亮的日子）和系列名，几首歌并列的拆开。who 是歌手的各种写法；shop 是店里的名字，并列的只认第一首，后面几首别的唱片上也有 */
export function forms(t: string, who: string[], shop = false): string[] {
  const out = new Set<string>(), names = who.map(squash).filter(w => w.length > 1), flat = cut(t), songs = (p: string) => { const l = p.split(/\s*[•·‧/／]\s*/); return shop ? l.slice(0, 1) : l; };
  for (const p of [flat, ...flat.split(/\s+[-–]\s*|\s*[:：]\s*/).flatMap(songs)]) {
    // 英文里写着第几集的，去掉就分不清是哪一集；去掉后只剩两个字的也不算（歌姫 Double Decade 不是歌姫）
    const local = /\b(part|pt|vol|volume|no|disc|series|[ivx]+)\b/i.test(p) ? p : p.replace(/[A-Za-z][A-Za-z'’.,&!?-]*/g, ' ');
    for (const q of [p, local]) { let x = squash(q); for (const w of names) x = x.replace(w, ''); if ((x.match(/[\u3040-\u30ff\u3400-\u9fff]/g) ?? []).length > (q === p ? 1 : 2) && !VAGUE.test(x)) out.add(x); }
  }
  return [...out];
}

/** 只差一个字：异体字、错别字、汉字换成假名（最佳拍擋 / 最佳拍檔）。差的是数字、方位、季节这类字就是另一张 */
export const almost = (a: string, b: string) => { if (a.length < 6 || a.length !== b.length || !/[\u3040-\u30ff\u3400-\u9fff]{4}/.test(a)) return false; const d = [...a].flatMap((c, i) => c === b[i] ? [] : [c + b[i]]); return d.length === 1 && !/[\da-z一二三四五六七八九十上中下前后左右男女春夏秋冬东西南北新旧]/.test(d[0]); };

let table: Promise<Map<string, string[]>> | undefined;
/** 汉字的拼音，一字多音都有。27 KB，用到才取 */
const readings = () => table ??= import('./pinyin.json').then(({ default: d }) => { const m = new Map<string, string[]>(); for (const [k, cs] of Object.entries(d as Record<string, string>)) for (const c of cs) m.set(c, [...m.get(c) ?? [], ...(k.includes('v') ? [k, k.replace('v', 'u'), k.replace('v', 'yu')] : [k])]); return m; }).catch(() => { table = undefined; return new Map(); });

/** 中文名 → 拼音。有一个字不认得，或者名字里有假名，就不猜 */
export async function pinyin(): Promise<(t: string) => RegExp | undefined> {
  const m = await readings();
  return t => { const s = [...t].filter(c => /[\p{L}\p{N}]/u.test(c)); if (s.filter(c => HAN.test(c)).length < 2 || s.some(c => KANA.test(c) || HAN.test(c) && !m.has(c))) return; return new RegExp(`^${s.map(c => HAN.test(c) ? `(?:${m.get(c)!.join('|')})` : c.toLowerCase()).join('')}$`); };
}

const ROWS: [string, string][] = [['あいうえお', 'a i u e o'], ['かきくけこ', 'ka ki ku ke ko'], ['さしすせそ', 'sa shi|si su se so'], ['たちつてと', 'ta chi|ti tsu|tu te to'], ['なにぬねの', 'na ni nu ne no'], ['はひふへほ', 'ha|wa hi fu|hu he|e ho'], ['まみむめも', 'ma mi mu me mo'], ['やゆよ', 'ya yu yo'], ['らりるれろ', 'ra ri ru re ro'], ['わをん', 'wa o|wo n|m'],
  ['がぎぐげご', 'ga gi gu ge go'], ['ざじずぜぞ', 'za ji|zi zu ze zo'], ['だぢづでど', 'da ji|di zu|du|dzu de do'], ['ばびぶべぼ', 'ba bi bu be bo'], ['ぱぴぷぺぽ', 'pa pi pu pe po'], ['ゔ', 'vu|v|bu']];
const SAY = new Map(ROWS.flatMap(([k, r]) => { const l = r.split(' '); return [...k].map((c, i) => [c, l[i]] as [string, string]); }));
const SMALL: Record<string, string> = { ゃ: 'a', ゅ: 'u', ょ: 'o', ぁ: 'a', ぃ: 'i', ぅ: 'u', ぇ: 'e', ぉ: 'o' };
/** 一串平假名 → 正则；letters 是定下来的字母数。有不认得的字就返回空 */
function spell(s: string[]): { re: string; letters: number } | undefined {
  let re = '', letters = 0, last = '';
  for (let i = 0; i < s.length; i++) {
    const c = s[i], small = SMALL[s[i + 1]]; let x = '';
    if (c === 'ー') { re += '[aiueoh]?'; continue; } if (c === 'っ') { re += '[a-z]?'; last = ''; continue; }
    if (!SAY.has(c)) { if (!/[a-z0-9]/.test(c)) return; re += c; letters++; last = c; continue; }
    if (small) { i++; const bases = c === 'う' ? ['w'] : SAY.get(c)!.split('|').map(q => q.replace(/[aiueo]$/, '')); x = [...new Set(bases.map(b => b + (/^(sh|ch|j)$/.test(b) || s[i] < 'ゃ' ? '' : 'y') + small))].join('|'); }
    // 长音：こう、おお、せい 常只写一个元音
    else if (c === 'う' && /[ou]$/.test(last) || c === 'お' && /o$/.test(last)) { re += '[uoh]?'; continue; } else if (c === 'い' && /e$/.test(last)) { re += 'i?'; continue; } else x = SAY.get(c)!;
    last = x.split('|')[0]; re += `(?:${x})`; letters += last.length;
  }
  return { re, letters };
}
/** 罗马字的一拍：辅音加元音，或者拨音、促音。英文名大多拼不成这样 */
const MORA = '(?:(?:[kgnhbpmr]y|sh|ch|ts|[kgsztdnhbpmyrwjf])?[aiueo]|n|m(?=[bpm])|[kstpc](?=[kstpc]))';
const ROMAN = ['', 'i', 'ii', 'iii', 'iv', 'v', 'vi', 'vii', 'viii', 'ix', 'x', 'xi', 'xii', 'xiii', 'xiv', 'xv'];
/** 日文名 → 罗马字。汉字怎么读定不下来，只当它每个字是一到三拍；片假名多是外来语，夹在别的字中间时也只限长度。sure 是按读音定下来的字母数，越多越靠得住 */
export function romaji(t: string): { re: RegExp; sure: number } | undefined {
  const runs = [...t.normalize('NFC')].filter(c => /[\p{L}\p{N}ー]/u.test(c)).join('').match(/[\u3400-\u9fff々]+|[ァ-ヺー]+|[^\u3400-\u9fff々ァ-ヺー]+/g) ?? []; let re = '', sure = 0; if (!runs.some(r => HAN.test(r) || KANA.test(r))) return;
  for (const r of runs) {
    const no = ROMAN.indexOf(r.toLowerCase()); if (no > 0 && re) { re += `(?:${r.toLowerCase()}|${no})`; sure += 2; continue; }
    if (HAN.test(r)) { re += `(?:${MORA}){${r.length},${r.length * 3}}`; continue; }
    const kata = /[ァ-ヺ]/.test(r), x = spell([...r].map(c => c >= 'ァ' && c <= 'ヶ' ? String.fromCharCode(c.charCodeAt(0) - 0x60) : c.toLowerCase())); if (!x && !kata) return;
    if (kata && runs.length > 1) re += `(?:${x ? x.re + '|' : ''}[a-z]{${Math.ceil(r.length * .6)},${r.length * 3}})`; else if (x) { re += x.re; sure += x.letters; } else return;
  }
  return { re: new RegExp(`^${re}$`), sure };
}

/** 店里一条拉丁字母的名字。k 是去掉空格标点的全名；parts 是用斜线或横线隔开的各段：日本区常把译名和读音并排写（Hotel Without Time / Toki No Nai Hotel） */
export interface Heard<T> { row: T; k: string; parts: string[]; year: number }
export const heardAs = <T extends { collectionName: string; releaseDate?: string }>(l: T[]): Heard<T>[] => l.map(row => { const t = cut(row.collectionName), parts = t.split(/ ?\/ ?| [-–] /).map(squash).filter(Boolean); return { row, k: squash(t.split('/')[0]), parts, year: +(row.releaseDate?.slice(0, 4) ?? 0) }; });
/** 照读音找：中文按拼音，日文按罗马字（jp）。拿不准的不要，配错比没有更糟 */
export async function listen(jp: boolean): Promise<<T>(titles: string[], year: number, who: string[], l: Heard<T>[], /** l 就是这张唱片上的歌 */ inside?: boolean) => T | undefined> {
  const py = jp ? undefined : await pinyin(), off = (y: number, x: { year: number }) => y && x.year ? Math.abs(y - x.year) : 99;
  return (titles, year, who, l, inside) => {
    const names = who.map(squash), near = <X extends { year: number }>(a: X[]) => a.sort((x, y) => off(year, x) - off(year, y));
    for (const t of titles.flatMap(t => [cut(t), cut(t).split(/\s*[•·‧/／]\s*/)[0]])) {
      const s = squash(t); if (names.includes(s) || !inside && VAGUE.test(s)) continue;
      if (!jp) { const re = py!(t), hit = re && near(l.filter(x => re.test(x.k)))[0]; if (hit) return hit.row; continue; }
      const say = romaji(t); if (!say) continue; const hit = near(l.filter(x => say.re.test(x.k) || x.parts.some(p => say.re.test(p)))); if (!hit.length) continue;
      // 汉字的读音不定：假名够多、写着“歌手名加第几张”，或者年份也对得上并且没有第二张，才算
      const self = names.some(n => s.startsWith(n) && ROMAN.includes(s.slice(n.length))), same = inside ? hit : hit.filter(x => off(year, x) <= 1), one = (l: typeof hit) => new Set(l.map(x => x.k)).size === 1;
      if (say.sure >= 9 || self && new Set(hit.map(x => x.parts[0])).size === 1 || say.sure >= 6 && one(hit) || (say.sure >= 2 || inside) && one(same)) return hit[0].row;
    }
    return undefined;
  };
}
