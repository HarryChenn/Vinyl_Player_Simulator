const EXTRA: Record<string, string> = { XE: '欧洲', XW: '全球', XG: '东德', SU: '苏联', YU: '南斯拉夫', XC: '捷克斯洛伐克', UK: '英国', USA: '美国', Worldwide: '全球', Europe: '欧洲' };
let en: Map<string, string> | undefined;
/** ISO 代码（MusicBrainz）和英文国名（Discogs）都转成中文；认不出就原样返回 */
export function countryName(s: string): string {
  if (!s) return ''; if (EXTRA[s]) return EXTRA[s];
  const zh = new Intl.DisplayNames('zh-CN', { type: 'region' });
  if (/^[A-Z]{2}$/.test(s)) return zh.of(s) ?? s;
  if (!en) { en = new Map(); const e = new Intl.DisplayNames('en', { type: 'region' }); for (let a = 65; a < 91; a++) for (let b = 65; b < 91; b++) { const c = String.fromCharCode(a, b), n = e.of(c); if (n && n !== c && !en.has(n)) en.set(n, c); } }
  return s.split(/\s*(?:,|&)\s*/).map(x => EXTRA[x] ?? (en!.has(x) ? zh.of(en!.get(x)!)! : x === 'US' ? '美国' : x)).join('、');
}
