import type { VinylLook, VinylStyle, DiscSize, Rpm, Packaging } from './types';

const COLORS: [RegExp, string][] = [
  [/\b(oxblood|maroon|burgundy|wine)\b/, '#5b1420'], [/\b(rose|blush|pink)\b/, '#e58aa6'], [/\b(magenta|fuchsia|hot pink)\b/, '#cf2a7c'],
  [/\b(coral|salmon)\b/, '#ee7a66'], [/\b(red|ruby|crimson|scarlet|cherry)\b/, '#b9151f'], [/\b(tangerine|orange|amber|apricot)\b/, '#e2701b'],
  [/\b(mustard|gold|golden|ochre)\b/, '#c39a35'], [/\b(yellow|lemon|canary)\b/, '#f0cf2d'], [/\b(olive|army green|moss)\b/, '#5d6a2d'],
  [/\b(mint|seafoam|sea foam|sea glass)\b/, '#9fd8bd'], [/\b(lime|neon green)\b/, '#8fd43a'], [/\b(green|emerald|forest|jade)\b/, '#17764a'],
  [/\b(teal|turquoise|aqua|cyan)\b/, '#1c9aa0'], [/\b(baby blue|light blue|sky blue|powder blue)\b/, '#8fc1e3'], [/\b(navy|midnight blue|dark blue)\b/, '#17254f'],
  [/\b(blue|cobalt|sapphire|azure)\b/, '#1d57ab'], [/\b(lavender|lilac|violet)\b/, '#a68fd0'], [/\b(purple|grape|plum)\b/, '#5d2c88'],
  [/\b(brown|mahogany|chocolate|coffee|root ?beer|cola)\b/, '#54301b'], [/\b(tan|beige|sand|cream|ivory|bone|eggshell|vanilla)\b/, '#e8dcc0'],
  [/\b(silver)\b/, '#a9adb0'], [/\b(gr[ea]y)\b/, '#7d8182'], [/\b(white|milky)\b/, '#f1efe9'], [/\b(black)\b/, '#0c0c0d'], [/\b(clear|crystal|ultra clear|transparent)\b/, '#dfe6e4'],
];

function findColors(t: string): string[] {
  const hits: { i: number; hex: string }[] = [];
  let rest = t;
  for (const [re, hex] of COLORS) {
    const m = re.exec(rest);
    if (!m) continue;
    hits.push({ i: m.index, hex });
    // 用等长空格挖掉，避免 "light blue" 又被 "blue" 命中
    rest = rest.slice(0, m.index) + ' '.repeat(m[0].length) + rest.slice(m.index + m[0].length);
  }
  // “A and B splatter on C”：C 才是底色
  const on = /\bon\b/.exec(t)?.index ?? Infinity; return hits.sort((a, b) => +(a.i < on) - +(b.i < on) || a.i - b.i).map(h => h.hex);
}

/** 只写了一种颜色的花纹：用同色的深浅，不另编一种颜色 */
const shade = (hex: string) => '#' + [1, 3, 5].map(i => Math.round(parseInt(hex.slice(i, i + 2), 16) * 0.5).toString(16).padStart(2, '0')).join('');

/** 把 "Red & Black Splatter, 180 Gram" 这类自由文字解析成外观 */
export function parseVinylLook(raw: string | undefined): VinylLook {
  const text = (raw ?? '').trim();
  const t = text.toLowerCase();
  const colors = findColors(t);
  const has = (re: RegExp) => re.test(t);
  const seeThrough = has(/trans(lucent|parent)|\bclear\b|crystal/);
  let style: VinylStyle;
  if (has(/picture disc|\bpic(ture)? ?disc/)) style = 'picture';
  else if (has(/glow/)) style = 'glow';
  else if (has(/splatter|speckle|splash/)) style = 'splatter';
  else if (has(/galaxy|nebula|cosmic/)) style = 'galaxy';
  else if (has(/marble|cloudy|mottled/)) style = 'marble';
  // “Quad Mix”“New Mix” 说的是混音，不是胶色
  else if (has(/swirl|twister|pinwheel|\beco[- ]?mix|mixed colou?r|colou?r mix/) || colors.length && has(/(?<!\b(?:quad|quadraphonic|new|stereo|mono|surround|original|dj|radio) )\bmix(ed)?\b(?! (on|by)\b)/)) style = 'swirl';
  else if (has(/smoke|smoky/)) style = 'smoke';
  else if (colors.length && has(/\bhalf(?![- ]?speed)|split|side[- ]by[- ]side/)) style = 'half';
  else if (has(/tri[- ]?colou?r|stripe/)) style = 'tri';
  else if (has(/colou?r[- ]in[- ]colou?r|\binside\b|blob|a side.?b side/)) style = 'colorInColor';
  else if (has(/\bclear\b|crystal/) && colors.length <= 1 || colors.length === 1 && colors[0] === '#dfe6e4') style = 'clear';
  else if (seeThrough) style = 'translucent';
  else if (colors.length && colors[0] !== '#0c0c0d') style = 'solid';
  else style = 'black';

  const defaults: Partial<Record<VinylStyle, string[]>> = {
    black: ['#0c0c0d'], clear: ['#dfe6e4'], glow: ['#cfe8b4'], galaxy: ['#1a1440', '#7a3fa8', '#d9d4f2'], smoke: ['#dfe6e4', '#0c0c0d'],
    picture: ['#e8dcc0'], tri: ['#b9151f', '#f0cf2d', '#17764a'],
  };
  // "Clear with red splatter" 时 clear 作底色；单独描述透光时去掉它，只留真正的颜色
  let cs = style === 'translucent' && colors.length > 1 ? colors.filter(c => c !== '#dfe6e4') : colors;
  if (!cs.length) cs = defaults[style] ?? ['#0c0c0d'];
  if (cs.length === 1 && ['marble', 'splatter', 'swirl', 'half', 'colorInColor', 'smoke', 'galaxy'].includes(style)) {
    cs = style === 'splatter' ? ['#dfe6e4', cs[0]] : ['marble', 'swirl'].includes(style) && cs[0] !== '#0c0c0d' ? [cs[0], shade(cs[0])] : [cs[0], cs[0] === '#0c0c0d' ? '#7d8182' : '#0c0c0d'];
  }
  const opacity = style === 'clear' ? 0.18 : style === 'translucent' ? 0.74 : style === 'smoke' ? 0.72
    : seeThrough ? 0.7 : 1;
  return { style, colors: cs, opacity, text: text || 'Black' };
}

export function parseSize(s: string): DiscSize {
  if (/\b7\s*(?:"|''|″|inch)/i.test(s)) return 7;
  if (/\b10\s*(?:"|''|″|inch)/i.test(s)) return 10;
  const n = Number(parseInch(s)?.replace('½', '.5')); return n ? n < 8 ? 7 : n < 11 ? 10 : 12 : 12;
}
/** 7、10、12 寸以外的尺寸，如 8″、6½″ */
export function parseInch(s: string): string | undefined {
  const m = /(?<![\d.])(\d{1,2} ?½?)\s*(?:"|″)/.exec(s.replace(/\d+\s*[x×]\s*(?=\d)/g, '')), v = m?.[1].replace(' ', ''); return v && !['7', '10', '12'].includes(v) && parseFloat(v) >= 5 && parseFloat(v) <= 12 ? v : undefined;
}

export function parseRpm(s: string, size: DiscSize): Rpm {
  if (/\b78\b/.test(s)) return 78;
  if (/\b45\b/.test(s)) return 45;
  if (/\b33\b/.test(s)) return 33;
  return size === 7 ? 45 : 33;
}

export function parseWeight(s: string): number | undefined {
  const m = /\b(1[0-9]0|200)\s*-?\s*(g|gr|gram|grams)\b/i.exec(s);
  return m ? Number(m[1]) : undefined;
}

export function parsePackaging(s: string): Packaging {
  return /gatefold/i.test(s) ? 'gatefold' : 'single';
}
