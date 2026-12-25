import { getLang } from '../i18n';
const EXTRA: Record<string, [string, string]> = { XE: ['欧洲', 'Europe'], XW: ['全球', 'Worldwide'], XG: ['东德', 'East Germany'], SU: ['苏联', 'USSR'], YU: ['南斯拉夫', 'Yugoslavia'], XC: ['捷克斯洛伐克', 'Czechoslovakia'], UK: ['英国', 'UK'], USA: ['美国', 'US'], US: ['美国', 'US'], GB: ['英国', 'UK'], Worldwide: ['全球', 'Worldwide'], Europe: ['欧洲', 'Europe'], Unknown: ['未知', 'Unknown'], 'German Democratic Republic (GDR)': ['东德', 'East Germany'], Scandinavia: ['北欧', 'Scandinavia'], Benelux: ['荷比卢', 'Benelux'], Australasia: ['澳新', 'Australasia'], 'North America (inc Mexico)': ['北美', 'North America'], 'North America': ['北美', 'North America'], 'South America': ['南美', 'South America'], 'North & South America': ['美洲', 'Americas'], Czechoslovakia: ['捷克斯洛伐克', 'Czechoslovakia'], USSR: ['苏联', 'USSR'], Yugoslavia: ['南斯拉夫', 'Yugoslavia'], 'Czech Republic': ['捷克', 'Czech Republic'], Rhodesia: ['罗得西亚', 'Rhodesia'], Turkey: ['土耳其', 'Turkey'], 'Bahamas, The': ['巴哈马', 'Bahamas'], 'Trinidad & Tobago': ['特立尼达和多巴哥', 'Trinidad & Tobago'], 'Serbia and Montenegro': ['塞尔维亚和黑山', 'Serbia and Montenegro'], 'Hong Kong': ['香港', 'Hong Kong'], Asia: ['亚洲', 'Asia'], Africa: ['非洲', 'Africa'] };
let en: Map<string, string> | undefined;
/** 英文国名 → 代码。DD（东德）、VD 这类停用的代码也叫 Germany、Vietnam，要跳过 */
const names = () => { if (!en) { en = new Map(); const e = new Intl.DisplayNames('en', { type: 'region' }); for (let a = 65; a < 91; a++) for (let b = 65; b < 91; b++) { const c = String.fromCharCode(a, b), n = e.of(c); if (n && n !== c && new Intl.Locale('und-' + c).region === c) en.set(n, c); } } return en; };
/** 国家对应的两位代码，写着几个国家的取第一个；欧洲、全球这类不是国家的没有 */
export function codeOf(s: string): string | undefined { const x = s.split(/\s*(?:,|&)\s*/)[0]; return ({ UK: 'GB', USA: 'US', 'Hong Kong': 'HK', Turkey: 'TR', 'Czech Republic': 'CZ' } as Record<string, string>)[x] ?? (/^[A-WYZ][A-Z]$/.test(x) ? x : names().get(x)); }
/** ISO 代码（MusicBrainz）和英文国名（Discogs）都转成界面语言；认不出就原样返回 */
export function countryName(s: string): string {
  if (!s) return ''; const zh = getLang() === 'zh', x = EXTRA[s]; if (x) return x[zh ? 0 : 1];
  const N = new Intl.DisplayNames(zh ? 'zh-CN' : 'en', { type: 'region' });
  if (/^[A-Z]{2}$/.test(s)) return N.of(s) ?? s; if (!zh) return s;
  return s.split(/\s*(?:,|&)\s*/).filter(Boolean).map(x => EXTRA[x]?.[0] ?? (names().has(x) ? N.of(names().get(x)!)! : x)).join('、');
}
