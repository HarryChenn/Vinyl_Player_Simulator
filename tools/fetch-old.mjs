// 整首能听的老唱片：Internet Archive“Great 78 Project”里 1925 年 6 月以前出版的 78 转。
// 按美国法律，1925 年及以前出版的录音在 2026 年 1 月 1 日都已进入公有领域；这里再往前留半年余量。
// 只存名字、厂牌、编号和条目编号；录音和标芯照片在网页打开时向 archive.org 现取。
// 用法：NODE_USE_ENV_PROXY=1 node tools/fetch-old.mjs 缓存目录 [张数]
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
const [dir, most = 5000] = process.argv.slice(2), FL = ['identifier', 'title', 'creator', 'date', 'publisher', 'publisher-catalog-number', 'genre', 'subject', 'language', 'downloads', 'description', 'size']; mkdirSync(dir, { recursive: true });
// 搜索接口最多翻到第一万条，按出版日期切成几段
const CUTS = ['1890-01-01', '1912-01-01', '1916-01-01', '1919-01-01', '1921-01-01', '1922-07-01', '1924-01-01', '1925-07-01'], all = [];
for (let i = 0; i + 1 < CUTS.length; i++) for (let page = 1, total = 1; (page - 1) * 1000 < total; page++) {
  const f = `${dir}/${CUTS[i]}-${page}.json`, to = new Date(Date.parse(CUTS[i + 1]) - 864e5).toISOString().slice(0, 10); if (!existsSync(f)) { const u = new URL('https://archive.org/advancedsearch.php'); u.search = new URLSearchParams([['q', `collection:georgeblood AND mediatype:audio AND date:[${CUTS[i]} TO ${to}]`], ...FL.map(x => ['fl[]', x]), ['sort[]', 'identifier asc'], ['rows', 1000], ['page', page], ['output', 'json']]); const r = await fetch(u, { headers: { 'User-Agent': 'record-catalog/1.0' } }); if (!r.ok) throw new Error(`HTTP ${r.status}`); writeFileSync(f, JSON.stringify((await r.json()).response)); await new Promise(ok => setTimeout(ok, 1500)); }
  const r = JSON.parse(readFileSync(f, 'utf8')); total = r.numFound; all.push(...r.docs);
}
console.log('共', all.length, '条');
const one = v => String((Array.isArray(v) ? v[0] : v) ?? '').trim(), many = v => (Array.isArray(v) ? v : v ? [v] : []).map(x => String(x).trim()), discs = new Map();
for (const d of all) { const m = /^78_(.+)_gbia(\d+)([ab])$/.exec(d.identifier); if (m) discs.set(m[2], { ...discs.get(m[2]), [m[3]]: { ...d, slug: m[1] } }); }
// 当年的歌名里有不少种族歧视的字眼，这些不收
const BAD = /nigg|\bcoons?\b|dark(y|ies|ey|eys|town)|pick?an|\bmammy|sambo|minstrel|chin(k|ks|aman|ee)\b|\bjaps?\b|\bsquaw|hebrew comed|\bdago|\bwop\b|\bgypo|uncle tom|plantation|zulu|cannibal|hottentot|\bheathen|negro(?! spiritual)|ethiop|old black|\bching\b|jungle|reissue|\bcohen\b/i;
const SMALL = new Set('a an and at by de del della des di du en for from in la le les of on or the to und und von with y'.split(' '));
/** 整个词大写的改成首字母大写；本来就有大小写的不动 */
const nice = s => { s = s.replace(/\s+/g, ' ').replace(/^["“](.*)["”]$/, '$1').replace(/(\p{Ll}{3})\.$/u, '$1').trim(); if (!/\p{Lu}{4}/u.test(s)) return s; return s.replace(/[\p{L}'’]+/gu, (w, i) => { if (!/\p{Lu}['’]?\p{Lu}/u.test(w) && !/^[\p{Lu}]$/u.test(w) || /^(II|III|IV|VI|VII|VIII|USA)$/.test(w)) return w; w = w.toLowerCase(); return i && SMALL.has(w) ? w : /^mc\p{L}/u.test(w) ? 'Mc' + w[2].toUpperCase() + w.slice(3) : w[0].toUpperCase() + w.slice(1); }); };
const plain = s => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim(), BAND = /orchestra|band\b|quartet|quintet|sextet|trio\b|\bduo\b|\bfive\b|\bsix\b|\bseven\b|\beight\b|singers|chorus|choir|ensemble|melodists|syncopat|serenaders|players|boys\b|jazz|hounds|harmonists|symphony|\bco\b|company|minstr/i;
/** 登记的人名里混着词曲作者。说明里写了 Performer 的，取出现在那一段里的；没写的，作者在前、演奏者在后，只认得出乐队，认不出就不收 */
const performer = d => {
  const t = String(Array.isArray(d.description) ? d.description.join(' ') : d.description ?? '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' '), m = /Performers?: ?(.*?) ?(?:Writers?:|Digitized |$)/.exec(t)?.[1], who = many(d.creator).filter(x => x.length > 2), at = m && ` ${plain(m)} `, l = m ? who.filter(x => at.includes(` ${plain(x)} `)).sort((x, y) => at.indexOf(` ${plain(x)} `) - at.indexOf(` ${plain(y)} `)) : who.filter(x => BAND.test(x));
  return l.length ? (BAND.test(l[0]) ? [l[0]] : l.filter((x, i) => !l.some((y, j) => j !== i && (plain(y).includes(plain(x)) && (plain(y) !== plain(x) || j < i)))).slice(0, 2)).map(nice).join(' & ') : '';
};
// 流派：页面上只分几类
const KIND = [['Blues', /blues/i], ['Jazz', /jazz/i], ['Opera', /opera|aria/i], ['Classical', /classical|orchestral|symphon|violin|piano solo|chamber|sonata|concerto/i], ['Dance', /fox|trot|waltz|dance|tango|one-step|two-step|medley/i], ['Hawaiian', /hawaii/i], ['March', /march|band/i], ['Folk', /folk|country|hillbilly|old time|irish/i], ['Sacred', /sacred|religio|gospel|christmas|hymn/i], ['Comedy', /comed|comic|spoken|novelty|monolog/i]], kindOf = (...ds) => { const by = t => KIND.findIndex(k => k[1].test(t)), n = by(ds.map(d => [...many(d.genre), ...many(d.subject)].join(' ')).join(' ')); if (n >= 0) return n; const who = ds.map(d => many(d.creator).join(' ')).join(' '); return /caruso|mccormack|galli-curci|chaliapin|tetrazzini|alda\b|gluck|farrar|ruffo|de luca|martinelli|schumann-heink|melba|gigli|homer\b/i.test(who) ? 2 : /kreisler|rachmaninoff|cortot|heifetz|elman|zimbalist|paderewski|casals|kindler/i.test(who) ? 3 : by(ds.map(d => one(d.title)).join(' ') + ' ' + who); };
// 名气大的排在前面，免得一打开全是没听过的
const STAR = [[/king oliver|original dixieland|louis armstrong|jelly roll|new orleans rhythm|bessie smith|ma rainey|mamie smith|rachmaninoff/i, 9], [/caruso|heifetz|kreisler|paul whiteman|fletcher henderson|wolverine|casals|paderewski|melba|chaliapin|original memphis five|eubie blake|james p\. johnson|ethel waters|alberta hunter|clara smith|w\. ?c\. handy|cortot|gershwin/i, 5], [/mccormack|galli-curci|sousa|isham jones|marion harris|ben selvin|vernon dalhart|billy murray|al jolson|ted lewis|philadelphia orch|elman|gluck|tetrazzini|gigli|ruffo|farrar/i, 2.5]];
// 登记的年份有错的（有 1930 年代的录音写成 1920），年份错了就可能还没过版权期。只收两种：两面都写着准确到日的日期，
// 或者唱片编号落在那几年的号段里（各厂牌按发行先后编号；都取到 1925 年年中以前）
const RUN = { edison: [[50001, 51550], [80001, 80820], [82001, 82330], [83001, 83090]], victrola: [[501, 1100], [3000, 3040], [6000, 6510], [8000, 8040]], okeh: [[4001, 4999], [8001, 8210], [40000, 40400]], vocalion: [[14000, 14999], [24000, 24060], [30100, 30180]], gennett: [[4500, 5750]], paramount: [[12000, 12280], [20000, 20400]], 'black swan': [[2000, 2120], [7100, 7110], [14100, 14155], [18000, 18090]], cardinal: [[2000, 2090]], emerson: [[7100, 7600], [9100, 9300], [10100, 10900]] };
const exact = d => !/-01-01/.test(d.date), inRun = d => { const n = +(/\d{3,6}/.exec(one(d['publisher-catalog-number']).replace(/\s/g, ''))?.[0] ?? 0); return !!RUN[one(d.publisher).toLowerCase()]?.some(([x, y]) => n >= x && n <= y); }, sure = (a, b) => exact(a) && exact(b) && Math.abs(YEAR(a) - YEAR(b)) < 3 || inRun(a) && inRun(b);
const YEAR = d => +String(d.date).slice(0, 4), rows = [];
for (const [num, { a, b }] of discs) {
  if (!a || !b || !sure(a, b)) continue; const ta = nice(one(a.title)), tb = nice(one(b.title)), pa = performer(a), pb = performer(b), text = [ta, tb, pa, pb, a.slug, b.slug, a.description, b.description].join(' ').replace(/-/g, ' '); if (BAD.test(text) || !ta || !tb || !pa || !pb || /none legible|untitled|unknown|^\?/i.test(ta + tb + pa)) continue;
  const star = STAR.find(s => s[0].test(pa) || s[0].test(pb))?.[1] ?? 1, size = Math.round(+a.size) === 12 ? 12 : Math.round(+a.size) === 7 ? 7 : 10;
  rows.push({ hot: (50 + (a.downloads ?? 0) + (b.downloads ?? 0)) * star, row: [+num, a.slug, b.slug, ta, tb, pa, pb.toLowerCase() === pa.toLowerCase() ? '' : pb, one(a.publisher), one(a['publisher-catalog-number']), Math.max(YEAR(a), YEAR(b)), size, kindOf(a, b)] });
}
rows.sort((x, y) => y.hot - x.hot || x.row[0] - y.row[0]); const seen = new Map(), out = [];
// 同一位艺人、同两首歌只留一张；同一位连着出现太多就往后放
// 开头几张挑人人听过的
const PIN = [284165, 153353, 295930, 9181, 636, 305689, 275389, 101533, 19690, 170603, 58285, 20536], late = []; for (const x of rows) { const k = [x.row[3], x.row[4]].map(s => s.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '')).sort().join('|') + '|' + x.row[5].toLowerCase().slice(0, 12); if (seen.has(k)) continue; seen.set(k, 1); const w = 'who:' + x.row[5].toLowerCase().slice(0, 12), n = seen.get(w) ?? 0; seen.set(w, n + 1); (n < 4 ? out : late).push({ ...x, hot: PIN.includes(x.row[0]) ? 1e9 - PIN.indexOf(x.row[0]) : x.hot / (1 + n * n / 3) }); }
const list = [...out, ...late].sort((x, y) => y.hot - x.hot).slice(0, +most).map(x => x.row), json = '[\n' + list.map(r => JSON.stringify(r)).join(',\n') + '\n]\n'; writeFileSync(new URL('../public/catalog/old.json', import.meta.url), json);
console.log('年代可靠', rows.length, '两面都有', [...discs.values()].filter(d => d.a && d.b).length, '收', list.length, (json.length / 1e6).toFixed(2) + ' MB');
