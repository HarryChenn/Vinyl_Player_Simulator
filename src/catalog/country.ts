import { getLang } from '../i18n';
const EXTRA: Record<string, [string, string]> = { XE: ['欧洲', 'Europe'], XW: ['全球', 'Worldwide'], XG: ['东德', 'East Germany'], SU: ['苏联', 'USSR'], YU: ['南斯拉夫', 'Yugoslavia'], XC: ['捷克斯洛伐克', 'Czechoslovakia'], UK: ['英国', 'UK'], USA: ['美国', 'US'], US: ['美国', 'US'], GB: ['英国', 'UK'], Worldwide: ['全球', 'Worldwide'], Europe: ['欧洲', 'Europe'] };
let en: Map<string, string> | undefined;
/** ISO 代码（MusicBrainz）和英文国名（Discogs）都转成界面语言；认不出就原样返回 */
export function countryName(s: string): string {
  if (!s) return ''; const zh = getLang() === 'zh', x = EXTRA[s]; if (x) return x[zh ? 0 : 1];
  const N = new Intl.DisplayNames(zh ? 'zh-CN' : 'en', { type: 'region' });
  if (/^[A-Z]{2}$/.test(s)) return N.of(s) ?? s; if (!zh) return s;
  if (!en) { en = new Map(); const e = new Intl.DisplayNames('en', { type: 'region' }); for (let a = 65; a < 91; a++) for (let b = 65; b < 91; b++) { const c = String.fromCharCode(a, b), n = e.of(c); if (n && n !== c && !en.has(n)) en.set(n, c); } }
  return s.split(/\s*(?:,|&)\s*/).map(x => EXTRA[x]?.[0] ?? (en!.has(x) ? N.of(en!.get(x)!)! : x)).join('、');
}
