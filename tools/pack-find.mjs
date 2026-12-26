// 两步：node tools/pack-find.mjs 缓存目录 把 fetch-all.mjs / fetch-links.mjs 取来的名单收成 data/list.*（进仓库）；
// node tools/pack-find.mjs 把 data/list.* 切成网页能分片取的索引 public/find（不进仓库，构建时自动做，切过就跳过）。
// r/ 是名单本身，按艺人排，一片 512 张；w/ 是词 → 第几张；i/ 是编号 → 第几张。public/catalog 的 top、rest 首屏就取，不重复放；more 平时不取，所以也放进来。
import { existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { brotliCompressSync, brotliDecompressSync, constants as Z } from 'node:zlib';
import { binOf, folder, keyOf, put, wordsOf } from '../src/catalog/words.ts';
const PER = 512, BINS = 2048, IDS = 1024, CAP = 6000, GENRES = ['Rock', 'Pop', 'Electronic', 'Jazz', 'Funk / Soul', 'Hip Hop', 'Classical', 'Folk, World, & Country', 'Latin', 'Reggae', 'Blues', 'Stage & Screen', "Children's", 'Non-Music', 'Brass & Military'];
export const bare = s => s.replace(/\*(?=\s|,|$)/g, '').replace(/ \(\d+\)(?=\s|,|$)/g, '').trim();
/** list: [编号, 专辑名, 艺人, 年份, 流派位, MusicBrainz 编号, 类型, 收藏人数] */
export function pack(list, out, t2s, extra = 0) {
  const fold = folder(t2s); rmSync(out, { recursive: true, force: true }); for (const d of ['r', 'w', 'i']) mkdirSync(`${out}/${d}`, { recursive: true });
  const rows = list.map(r => ({ r, a: fold(r[2]) || r[2].toLowerCase(), t: fold(r[1]) })).sort((x, y) => (x.a < y.a ? -1 : x.a > y.a ? 1 : y.r[7] - x.r[7] || (x.r[0] < y.r[0] ? -1 : 1))), words = new Map(); let bytes = 0; const save = (f, d) => { bytes += d.length; writeFileSync(`${out}/${f}`, d); };
  for (let i = 0; i < rows.length; i += PER) { let last = ''; save(`r/${i / PER}.txt`, rows.slice(i, i + PER).map(({ r }) => { const a = r[2] === last ? '' : r[2]; last = r[2]; return [r[0], r[1].replace(/\s+/g, ' '), a.replace(/\s+/g, ' '), r[3] || '', r[4].toString(36), r[5], r[6]].join('\t'); }).join('\n')); }
  rows.forEach(({ r, a, t }, i) => { const pop = Math.max(0, Math.min(15, Math.floor(Math.log2(r[7] + 1) * 0.85)) - (r[6] === 's' ? 1 : 0)), who = new Set(wordsOf(a)); for (const w of new Set([...who, ...wordsOf(t)])) { let l = words.get(w); if (!l) words.set(w, l = []); l.push(i, pop * 2 + (who.has(w) ? 1 : 0)); } });
  const bins = Array.from({ length: BINS }, () => []); for (const w of words.keys()) bins[binOf(w, BINS)].push(w);
  // 一个文件：几个词；每个词的名字、共有几张、存了几张、占几字节；然后是各词的张号（差值 × 32 + 热门程度 × 2 + 是不是艺人名）
  bins.forEach((ws, b) => { if (!ws.length) return; const head = [], body = []; put(head, ws.length); for (const w of ws.sort()) { const l = words.get(w), n = l.length / 2; let e = Array.from({ length: n }, (_, k) => [l[k * 2], l[k * 2 + 1]]); if (n > CAP) e = e.sort((x, y) => y[1] - x[1]).slice(0, CAP).sort((x, y) => x[0] - y[0]); const o = []; let p = 0; for (const [i, g] of e) { put(o, (i - p) * 32 + g); p = i; } const u = Buffer.from(w); put(head, u.length); head.push(...u); put(head, n); put(head, e.length); put(head, o.length); for (const x of o) body.push(x); } save(`w/${b}.bin`, Buffer.concat([Buffer.from(head), Buffer.from(body)])); });
  const ids = Array.from({ length: IDS }, () => []); rows.forEach(({ r }, i) => { const k = keyOf(String(r[0])); ids[Math.floor(k / 2) % IDS].push([k, i]); });
  ids.forEach((l, b) => { if (!l.length) return; const o = []; let p = 0; for (const [k, i] of l.sort((x, y) => x[0] - y[0])) { put(o, k - p); put(o, i); p = k; } save(`i/${b}.bin`, Buffer.from(o)); });
  save('meta.json', JSON.stringify({ rows: rows.length, total: rows.length + extra, per: PER, bins: BINS, ids: IDS })); return { rows: rows.length, words: words.size, bytes };
}
/** 名单按列存：编号、名字、艺人（和上一行一样就空着）、年份、流派位、类型、热门程度；MusicBrainz 编号是 16 字节一个，另放一个文件，没有的在流派列后面标 - */
export function squeeze(list) {
  const l = [...list].sort((x, y) => (x[2] < y[2] ? -1 : x[2] > y[2] ? 1 : y[7] - x[7] || (String(x[0]) < String(y[0]) ? -1 : 1))), one = s => s.replace(/\s+/g, ' '); let last = '';
  const cols = [l.map(r => r[0]), l.map(r => one(r[1])), l.map(r => { const a = r[2] === last ? '' : one(r[2]); last = r[2]; return a; }), l.map(r => r[3] || ''), l.map(r => r[4].toString(36) + (r[5] ? '' : '-')), l.map(r => r[6]), l.map(r => Math.round(Math.log2(r[7] + 1) * 6).toString(36))];
  const text = Buffer.from(cols.map(c => c.join('\n')).join('\n\t\n')); return { text: brotliCompressSync(text, { params: { [Z.BROTLI_PARAM_QUALITY]: 10, [Z.BROTLI_PARAM_LGWIN]: 24, [Z.BROTLI_PARAM_SIZE_HINT]: text.length } }), ids: Buffer.concat(l.filter(r => r[5]).map(r => Buffer.from(r[5], 'base64url'))) };
}
export function unsqueeze(text, ids) {
  const [id, title, who, year, bits, kind, pop] = brotliDecompressSync(text).toString().split('\n\t\n').map(c => c.split('\n')); let a = '', at = 0;
  return id.map((x, i) => { a = who[i] || a; const none = bits[i].endsWith('-'); return [x[0] === 'r' ? x : +x, title[i], a, +year[i] || 0, parseInt(bits[i], 36), none ? '' : ids.subarray(at, at += 16).toString('base64url'), kind[i], 2 ** (parseInt(pop[i], 36) / 6) - 1]; });
}
/** 版本表按专辑分组，也按列存。rows: [专辑编号, 发行号, 年份, 国家, 厂牌, 编号, 格式, 收藏人数] */
export function squeezePress(rows) {
  const l = [...rows].sort((x, y) => keyOf(x[0]) - keyOf(y[0]) || y[7] - x[7] || x[1] - y[1]), one = s => String(s).replace(/\s+/g, ' ').trim(); let last = '';
  const cols = [l.map(r => { const a = r[0] === last ? '' : r[0]; last = r[0]; return a; }), ...[1, 2, 3, 4, 5, 6].map(i => l.map(r => one(r[i])))], text = Buffer.from(cols.map(c => c.join('\n')).join('\n\t\n'));
  return brotliCompressSync(text, { params: { [Z.BROTLI_PARAM_QUALITY]: 9, [Z.BROTLI_PARAM_LGWIN]: 24, [Z.BROTLI_PARAM_SIZE_HINT]: text.length } });
}
/** 切成 p/<n>.txt：一张专辑一段，“>编号”开头，一行一版 */
export function packPress(buf, out, bins = 4096) {
  const cols = brotliDecompressSync(buf).toString().split('\n\t\n').map(c => c.split('\n')), files = Array.from({ length: bins }, () => []); let f = files[0]; mkdirSync(`${out}/p`, { recursive: true });
  cols[0].forEach((id, i) => { if (id) { f = files[Math.floor(keyOf(id) / 2) % bins]; f.push('>' + id); } f.push(cols.slice(1).map(c => c[i]).join('\t')); });
  let bytes = 0; files.forEach((l, n) => { if (!l.length) return; const t = l.join('\n'); bytes += Buffer.byteLength(t); writeFileSync(`${out}/p/${n}.txt`, t); }); const meta = `${out}/meta.json`; writeFileSync(meta, JSON.stringify({ ...json(meta), press: bins })); return { rows: cols[0].length, albums: cols[0].filter(Boolean).length, bytes };
}
/** 格式写成一小段：每种介质“张数|说明|类型,类型”，只留黑胶和虫胶；读法在 catalog/discogs.ts 的 fromRow */
export const fmtText = fs => fs.filter(f => /vinyl|shellac/i.test(f[0])).map(([n, q, t, d]) => `${/shellac/i.test(n) ? '!' : ''}${q}|${t.replace(/[|;\s]+/g, ' ').trim()}|${d.map(x => x.replace(/[|;,]/g, ' ')).join(',')}`).join(';');
const json = f => JSON.parse(readFileSync(f, 'utf8')), LIST = 'data/list.tsv.br', IDS16 = 'data/list.mbid', PRESS = 'data/press.tsv.br';
if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const dir = process.argv[2], out = 'public/find', top = [...json('public/catalog/top.json'), ...json('public/catalog/rest.json')], have = new Set(top.map(r => r[0]));
  if (dir) {
    const few = Number(process.env.FEW ?? 3), all = new Map(), mb = new Map();
    if (existsSync(`${dir}/links.ndjson`)) for (const l of readFileSync(`${dir}/links.ndjson`, 'utf8').split('\n')) if (l) for (const [id, g] of JSON.parse(l)[1]) mb.set(id, Buffer.from(g.replace(/-/g, ''), 'hex').toString('base64url'));
    // 同一张专辑可能从几条路取到，以专辑自己的资料为准，人数取大的
    for (const l of readFileSync(`${dir}/rows.ndjson`, 'utf8').split('\n')) if (l) { const r = JSON.parse(l), o = all.get(r[0]); if (have.has(r[0])) continue; if (!o) all.set(r[0], r); else { const x = r[7] >= o[7] ? r : o; all.set(r[0], [...x.slice(0, 4), Math.max(r[4], o[4]), x[5], x[6], x[7]]); } }
    const list = [...all.values()].filter(r => r[4] >= few).map(([id, name, year, genre, n, kind]) => { const i = name.indexOf(' - '); return [id < 0 ? 'r' + -id : id, name.slice(i + 3).trim(), bare(name.slice(0, i)), year, (genre ?? []).reduce((b, g) => GENRES.includes(g) ? b | 1 << GENRES.indexOf(g) : b, 0) | (kind.includes('z') ? 1 << 15 : 0) | (kind.includes('j') ? 1 << 16 : 0), mb.get(id) ?? '', kind.replace(/[zj]/g, ''), n]; }).filter(r => r[1] && r[2]);
    // 名单里还没有的，用目录里的资料补上；目录配好的 MusicBrainz 编号也带过来
    const at = new Map(list.map(r => [r[0], r])); for (const [id, title, who, year, bits, g] of json('public/catalog/more.json')) { const r = at.get(id); if (!r) list.push([id, title, who, year, bits, g, '', 40]); else { r[4] |= bits; r[5] ||= g; } }
    const f = squeeze(list); mkdirSync('data', { recursive: true }); writeFileSync(LIST, f.text); writeFileSync(IDS16, f.ids); console.log(`名单 ${list.length} 张，有 MusicBrainz 编号的 ${f.ids.length / 16}，存成 ${((f.text.length + f.ids.length) / 1e6).toFixed(1)} MB`);
    if (existsSync(`${dir}/versions.ndjson`)) {
      const ids = new Set([...have, ...list.map(r => r[0])]), seen = new Map(); for (const l of readFileSync(`${dir}/versions.ndjson`, 'utf8').split('\n')) if (l) { const [id, m, year, land, label, no, n, fs] = JSON.parse(l), key = m || 'r' + id, t = fmtText(fs); if (t && ids.has(key)) seen.set(id, [String(key), id, year, land, label, no === 'none' ? '' : no, t, n]); }
      const b = squeezePress([...seen.values()]); writeFileSync(PRESS, b); console.log(`版本 ${seen.size} 个，存成 ${(b.length / 1e6).toFixed(1)} MB`);
    }
  }
  const time = f => existsSync(f) ? statSync(f).mtimeMs : 0;
  if (!existsSync(LIST)) console.log('没有名单，跳过切片');
  else if (time(`${out}/meta.json`) > Math.max(...[LIST, PRESS, 'tools/pack-find.mjs', 'src/catalog/words.ts', 'src/catalog/t2s.json', 'public/catalog/rest.json'].map(time))) console.log('名单已经切好');
  else { const s = pack(unsqueeze(readFileSync(LIST), readFileSync(IDS16)), out, json('src/catalog/t2s.json'), have.size); console.log(`切好 ${s.rows} 张，${s.words} 个词，${(s.bytes / 1e6).toFixed(1)} MB`); if (existsSync(PRESS)) { const v = packPress(readFileSync(PRESS), out); console.log(`版本 ${v.rows} 个，属于 ${v.albums} 张，${(v.bytes / 1e6).toFixed(1)} MB`); } }
}
