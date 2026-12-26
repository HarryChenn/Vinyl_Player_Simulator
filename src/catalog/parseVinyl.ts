import type { VinylLook, VinylStyle, DiscSize, Rpm, Packaging } from './types';

/** 越具体的排越前：“olive green” 是橄榄绿，不是绿。颜色是按叫法给的近似值 */
const COLORS: [RegExp, string][] = [
  [/\b(coke|cola|soda|pop)[ -]bottle( clear| green)?\b|\bclear coke\b/, '#a9cfc0'], [/\bblack ice\b/, '#2c2f34'], [/\bmilky[ -]clear\b|\bclear milky\b/, '#e4e8e3'],
  [/\b(oxblood|maroon|burgundy|wine|bordeaux|merlot|sangria|garnet)\b/, '#5b1420'], [/\b(blood ?red|red blood|blood|bloody|bloodshot)\b/, '#8e1017'],
  [/\b(neon|fluorescent|highlighter) pink\b/, '#ff4fa3'], [/\b(magenta|fuchsia|fuschia|hot pink)\b/, '#cf2a7c'], [/\b(baby|powder|light|pale|pastel) pink\b/, '#f2c0cf'], [/\b(raspberry|cranberry)\b/, '#b5264a'], [/\b(rose|blush|pink)\b/, '#e58aa6'],
  [/\b(coral|salmon)\b/, '#ee7a66'], [/\b(peach|apricot|flesh)\b/, '#f3b48c'], [/\b(burnt orange|rust)\b/, '#a9491c'], [/\b(neon|fluorescent|highlighter) orange\b/, '#ff6a1f'], [/\b(red|ruby|crimson|scarlet|cherry)\b/, '#b9151f'],
  [/\b(amber|honey|caramel|butterscotch|beer)\b/, '#c4781f'], [/\b(tangerine|orange|pumpkin)\b/, '#e2701b'], [/\bcopper\b/, '#b0683c'], [/\bbronze\b/, '#8c6a3a'], [/\bchampagne\b/, '#dcc79c'],
  [/\b(neon|fluorescent|highlighter) yellow\b/, '#e9f531'], [/\b(custard|lemonade|buttermilk|(light|pale|pastel) yellow)\b/, '#f3e28f'], [/\b(mustard|gold|golden|goldenrod|ochre)\b/, '#c39a35'], [/\b(yellow|lemon|canary|banana|sunflower)\b/, '#f0cf2d'],
  [/\b(olive|army green|moss|swamp)\b/, '#5d6a2d'], [/\b(evergreen|forest( green)?|bottle green|(dark|hunter|deep) green)\b/, '#1f5236'], [/\bkelly green\b/, '#1f9d4c'],
  [/\b(mint|doublemint|seafoam|sea foam|sea ?glass|aquamarine)\b/, '#9fd8bd'], [/\b(lime|slime|(neon|fluorescent|highlighter) green)\b/, '#8fd43a'], [/\b(green|emerald|jade)\b/, '#17764a'],
  [/\b(teal|turquoise|turqoise|aqua|cyan|cura[cç]ao)\b/, '#1c9aa0'], [/\b((baby|light|sky|powder|pale|pastel|ice)[ -]blue|blue (ice|sky)|sky)\b/, '#8fc1e3'], [/\b(navy|(midnight|dark|deep) blue)\b/, '#17254f'], [/\b((electric|neon|royal) blue|blue (electric|royal))\b/, '#2350d8'],
  [/\b(blue|cobalt|sapphire|azure|cerulean|lapis)\b/, '#1d57ab'], [/\bindigo\b/, '#33297a'], [/\b(neon|fluorescent) (violet|purple)\b/, '#8a3ff0'], [/\b(lavender|lilac|violet|orchid|mauve|hyacinth|light purple)\b/, '#a68fd0'], [/\b(purple|grape|plum|grimace|amethyst)\b/, '#5d2c88'],
  [/\b(brown|mahogany|chocolate|coffee|root ?beer|cola)\b/, '#54301b'], [/\b(tan|beige|sand|sandstone|cream|creamy|ivory|bone|eggshell|vanilla|natural|buttercream)\b/, '#e8dcc0'],
  [/\b(silver|platinum)\b/, '#a9adb0'], [/\b(charcoal|graphite|gunmetal)\b/, '#3a3d41'], [/\b(gr[ea]y|ash|smog)\b/, '#7d8182'], [/\b(white|milky|milk|pearl|snow|alabaster)\b/, '#f1efe9'], [/\bblack\b/, '#0c0c0d'], [/\b(clear|crystal|ultra clear|transparent|transparant|ultraclear|clarity vinyl)\b/, '#dfe6e4'],
];
const CLEAR = '#dfe6e4', COKE = '#a9cfc0', PALE = [CLEAR, COKE, '#e4e8e3'], BLACK = '#0c0c0d', BASIC = /^(red|orange|gold|yellow|green|blue|purple|pink|brown|silver|gr[ea]y|white|black)$/;
type Tone = { i: number; end: number; rank: number; hex: string; word: string };
/** 一小段文字里的颜色，按先后排 */
function tones(t: string): Tone[] {
  const hits: Tone[] = []; let rest = t;
  COLORS.forEach(([re, hex], rank) => { const m = re.exec(rest); if (!m) return; hits.push({ i: m.index, end: m.index + m[0].length, rank, hex, word: m[0] }); rest = rest.slice(0, m.index) + ' '.repeat(m[0].length) + rest.slice(m.index + m[0].length); }); // 用等长空格挖掉，避免 "light blue" 又被 "blue" 命中
  hits.sort((a, b) => a.i - b.i);
  // 挨在一起的两个词说的是一种颜色（olive green、green mint），取更具体的；两个都是基本色（red gold）才算两种
  return hits.reduce<Tone[]>((l, h) => { const p = l.at(-1); if (p && /^[ -]?$/.test(t.slice(p.end, h.i)) && p.hex !== CLEAR && h.hex !== CLEAR && (!(BASIC.test(p.word) && BASIC.test(h.word)) || kin(p.hex, h.hex))) l[l.length - 1] = h.rank < p.rank || BASIC.test(p.word) && BASIC.test(h.word) ? { ...h, i: p.i } : { ...p, end: h.end }; else l.push(h); return l; }, []);
}
/** 同一段里还有别的颜色时，“透明”只是形容它 */
const solid = (l: Tone[]) => l.length > 1 && l.some(x => x.hex !== CLEAR) ? l.filter(x => x.hex !== CLEAR) : l;
const rgb = (h: string) => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
/** 同一个色系：方括号里的商品名说得更细时才用它，“White [Bone]”用骨白，“Brown [White Russian]”还是棕 */
function kin(a: string, b: string): boolean {
  const f = (h: string) => { const [r, g, b] = rgb(h), hi = Math.max(r, g, b), lo = Math.min(r, g, b), c = hi - lo; return { c: c / 255, l: (hi + lo) / 510, h: !c ? 0 : (hi === r ? ((g - b) / c + 6) % 6 : hi === g ? (b - r) / c + 2 : (r - g) / c + 4) * 60 }; }, x = f(a), y = f(b);
  if (x.c < 0.2 || y.c < 0.2) return x.c < 0.2 && y.c < 0.2 && Math.abs(x.l - y.l) < 0.3; const d = Math.abs(x.h - y.h); return Math.min(d, 360 - d) < 50;
}
/** 按“和、加、/、带”拆开，一段一种料；括号里的话跟着它前面那段 */
function parts(t: string): { body: string; note: string }[] {
  const kept: string[] = [], flat = t.replace(/\[[^\]]*\]|\([^)]*\)/g, x => ` ~${kept.push(x.slice(1, -1)) - 1}~ `);
  return flat.split(/[,;/&+]|\s(?:and|with|on|in|inside|over|w)(?=\s)|\bw\//).map(x => ({ body: x.replace(/~\d+~/g, ' ').replace(/ +/g, ' ').trim(), note: [...x.matchAll(/~(\d+)~/g)].map(m => kept[+m[1]]).join(' ') })).filter(x => x.body || x.note);
}
function findColors(t: string): string[] {
  const on = /\bon\b/.exec(t)?.index ?? Infinity; let at = 0; const out: { hex: string; base: boolean }[] = [];
  for (const { body, note } of parts(t)) { const i = Math.max(at, t.indexOf(body.split(' ')[0], at)); at = i; const b = solid(tones(body)), n = solid(tones(note)), l = !b.length ? n : b.length === 1 && n.length === 1 && b[0].hex !== CLEAR && (n[0].hex === COKE || n[0].rank < b[0].rank && kin(b[0].hex, n[0].hex)) ? n : b; for (const x of l) if (!out.some(o => o.hex === x.hex)) out.push({ hex: x.hex, base: i > on }); }
  // “A and B splatter on C”：C 才是底色
  return [...out.filter(o => o.base), ...out.filter(o => !o.base)].map(o => o.hex);
}

/** 只写了一种颜色的花纹：用同色的深浅，不另编一种颜色 */
const shade = (hex: string) => '#' + rgb(hex).map(v => Math.round(v * 0.5).toString(16).padStart(2, '0')).join('');
/** 溅在上面的点子，和它底下那层分开写：“Red / Black Merge with White Splatter” */
const OVER = /^(.+?)(?:\s+with|,?\s*\bw\/|\s+w)\s*((?:(?!\bwith\b|\bw\/).)*\b(?:splatter|spatter|speckle|splash|splat)\w*.*)$/, WINGS = /^(.*\b(?:butterfly(?: wings?)?|pin ?wheels?|spinners?|merge|quad|cornetto|smash|smush|(?:sun|star)?burst|blob|color[- ]in[- ]color)\b(?:\s*(?:\[[^\]]*\]|\([^)]*\)))?)(.*(?:splatter|spatter|speckle|splash|splat).*)$/, SPOTS = /splatter|spatter|speckle|splash|\bsplat|inkspot|confetti|sprinkle/;

/** 把 "Red & Black Splatter, 180 Gram" 这类自由文字解析成外观 */
/** 深浅写在颜色后面的：Blue Light、Blue (Dark)。后面还跟着颜色的，深浅说的是那一个 */
const HUES = 'red|blue|green|yellow|pink|purple|orange|gr[ea]y|brown|teal|turquoise', BACKWARD = new RegExp(`\\b(${HUES}) ?[[(]? ?(light|dark|pale)\\b ?[\\])]?(?! ?-?(?:${HUES}|gold|silver|black|white)\\b)`, 'g');
export function parseVinylLook(raw: string | undefined): VinylLook {
  const text = (raw ?? '').trim(), t = text.toLowerCase().replace(/colour/g, 'color').replace(BACKWARD, '$2 $1'), body = t.replace(/\[[^\]]*\]|\([^)]*\)/g, ' ');
  const over = SPOTS.test(body) ? WINGS.exec(t) ?? OVER.exec(t) : null; if (over) { const under = parseVinylLook(over[1]), drops = findColors(over[2]).filter(c => !under.colors.includes(c) || under.colors.length > 1); if (drops.length && !['black', 'solid', 'clear', 'translucent', 'splatter'].includes(under.style)) return { ...under, drops, text }; }
  const colors = findColors(t), has = (re: RegExp) => re.test(t), said = (re: RegExp) => re.test(body), two = colors.length > 1;
  const seeThrough = has(/trans(lucent|parent|parant|lucid)|\bclear\b|crystal|black ice|ultraclear/);
  let style: VinylStyle, loose: VinylLook['loose'];
  if (has(/picture disc|\bpic(ture)? ?disc/)) style = 'picture';
  else if (has(/glow|luminous/)) style = 'glow';
  else if (has(SPOTS)) style = 'splatter';
  else if (has(/galaxy|nebula|cosmic/)) style = 'galaxy';
  else if (has(/marble|marbling|cloudy|mottled|camouflage|tortoise/)) style = 'marble';
  else if (has(/pin ?wheel|cornetto|spinner|\bspoke/)) style = 'pinwheel';
  else if (two && has(/sunburst|starburst|\bburst\b/)) style = 'burst';
  else if (two && said(/\bquads?\b|quarter|butterfly/)) style = 'quad';
  else if (two && has(/\ba[- ]?side.{0,4}\bb[- ]?side\b|\ba ?\/ ?b[ -]side/) && !has(/merge/)) style = 'sides';
  else if (two && has(/merge|smash|smush|\bblend|\bmelt|fusion/)) style = 'merge';
  // “Quad Mix”“New Mix” 说的是混音，不是胶色
  else if (has(/swirl|twister|\btwist\b|ripple|\beco[- ]?mix|mixed color|color mix|(random(?:ly)?|multi|mystery|recycled|various)[- ]?color|\brecycled\b/) || colors.length && has(/(?<!\b(?:quad|quadraphonic|new|stereo|mono|surround|original|dj|radio) )\bmix(ed)?\b(?! (on|by)\b)/)) style = 'swirl';
  else if (has(/smoke|smoky|ghostly/)) style = 'smoke';
  else if (colors.length && has(/\bhalf(?![- ]?speed)|split|side[- ]by[- ]side|bi-?color|two[- ]tone/)) style = 'half';
  else if (has(/tri[- ]?color|stripe/)) style = 'tri';
  else if (has(/color[- ]in[- ]color|\binside\b|blob|yolk/) || two && said(/\sin\s/)) style = 'colorInColor';
  else if (two && colors.some(c => c !== CLEAR) && colors.filter(c => c !== CLEAR).length > 1) { style = 'merge'; loose = '花纹'; }
  else if (has(/\bclear\b|crystal/) && !colors.length || colors.length === 1 && PALE.includes(colors[0])) style = 'clear';
  else if (seeThrough) style = 'translucent';
  else if (colors.length && colors[0] !== BLACK) style = 'solid';
  else style = 'black';

  const defaults: Partial<Record<VinylStyle, string[]>> = {
    black: [BLACK], clear: [CLEAR], glow: ['#cfe8b4'], galaxy: ['#1a1440', '#7a3fa8', '#d9d4f2'], smoke: [CLEAR, BLACK],
    picture: ['#e8dcc0'], tri: ['#b9151f', '#f0cf2d', '#17764a'], swirl: ['#5b6f78', '#a8674e'],
  };
  // "Clear with red splatter" 时 clear 作底色；单独描述透光时去掉它，只留真正的颜色
  let cs = (style === 'translucent' || loose === '花纹') && two ? colors.filter(c => c !== CLEAR) : colors;
  if (!cs.length) { if (style === 'swirl') loose = '胶色'; cs = defaults[style] ?? [BLACK]; }
  if (style === 'smoke' && cs.length === 1) cs = has(/ghostly/) ? [CLEAR, cs[0]] : cs[0] === BLACK || cs[0] === CLEAR ? [CLEAR, BLACK] : [cs[0], BLACK];
  if (style === 'tri' && cs.length === 2) cs = [cs[0], cs[1], cs[0]];
  if (cs.length === 1 && ['marble', 'splatter', 'swirl', 'half', 'colorInColor', 'galaxy', 'pinwheel'].includes(style)) {
    cs = style === 'splatter' ? [CLEAR, cs[0]] : ['marble', 'swirl', 'pinwheel'].includes(style) && cs[0] !== BLACK ? [cs[0], shade(cs[0])] : [cs[0], cs[0] === BLACK ? '#7d8182' : BLACK];
  }
  const opacity = style === 'clear' ? (cs[0] === CLEAR ? 0.18 : 0.36) : style === 'translucent' ? 0.74 : style === 'smoke' ? 0.72
    : seeThrough ? 0.7 : 1;
  return { style, colors: cs, opacity, text: text || 'Black', ...(loose ? { loose } : {}) };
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

/** 78 转一类的老唱片，资料写明不是 78 的转速 */
export const parseSpin = (s: string) => { const n = Number(/\b([6-9]\d)\s?RPM/i.exec(s)?.[1]); return n && n !== 78 ? n : undefined; };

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
