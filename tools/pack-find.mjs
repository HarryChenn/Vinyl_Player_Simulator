// 搜索索引：把全部黑胶专辑的名单切成网页能分片取的小文件，放进 public/find（不进仓库，构建时由 tools/get-find.mjs 取来）。
// 用法：node --max-old-space-size=12000 tools/pack-find.mjs 工作目录 缓存目录 期号
// 工作目录是 tools/dump 产出的（list.tsv、names.tsv 和 a/）；缓存目录里有 fetch-all.mjs 取的收藏人数、fetch-links.mjs 对上的 MusicBrainz 编号。
// r/ 名单本身，按艺人排，一片 512 张；w/ 词 → 第几张；i/ 编号 → 第几张；a/ 每张专辑的版本和曲目。都是 gzip。
import { createReadStream, existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { pathToFileURL } from 'node:url';
import { gzipSync } from 'node:zlib';
import { binOf, folder, keyOf, put, wordsOf } from '../src/catalog/words.ts';
const PER = 512, BINS = 4096, IDS = 4096, CAP = 40000, one = s => s.replace(/\s+/g, ' ');
/** 艺人名后面区分重名的编号和“另一种写法”的星号去掉 */
export const bare = s => s.replace(/\*(?=\s|,|$)/g, '').replace(/ \(\d+\)(?=\s|,|$)/g, '').trim();
const grow = (a, n) => { if (n < a.length) return a; const b = new a.constructor(Math.ceil(a.length * 1.6)); b.set(a); return b; };
/** list: [编号, 专辑名, 艺人, 年份, 流派位, MusicBrainz 编号, 类型, 收藏人数, 艺人编号]；extra 是名单以外另有多少张；names 是艺人编号 → 本名和别的文字的写法，只用来搜，不显示 */
export function pack(list, out, t2s, extra = 0, more = {}, names_ = new Map()) {
  const fold = folder(t2s), n = list.length; for (const d of ['r', 'w', 'i']) { rmSync(`${out}/${d}`, { recursive: true, force: true }); mkdirSync(`${out}/${d}`, { recursive: true }); }
  let bytes = 0; const save = (f, d) => { const z = gzipSync(d, { level: 9 }); bytes += z.length; writeFileSync(`${out}/${f}.z`, z); };
  // 先排艺人，再排同一位艺人的专辑：热门的在前
  const at = new Map(), names = [], who = new Uint32Array(n); for (let i = 0; i < n; i++) { const a = list[i][2]; let k = at.get(a); if (k === undefined) { at.set(a, k = names.length); names.push(fold(a) || a.toLowerCase()); } who[i] = k; } at.clear();
  const rank = new Uint32Array(names.length); names.map((s, i) => [s, i]).sort((x, y) => x[0] < y[0] ? -1 : x[0] > y[0] ? 1 : x[1] - y[1]).forEach(([, i], k) => { rank[i] = k; });
  const order = Uint32Array.from({ length: n }, (_, i) => i).sort((x, y) => rank[who[x]] - rank[who[y]] || list[y][7] - list[x][7] || keyOf(String(list[x][0])) - keyOf(String(list[y][0])));
  for (let i = 0; i < n; i += PER) { let last = ''; save(`r/${i / PER}`, Array.from(order.subarray(i, i + PER), k => { const r = list[k], a = r[2] === last ? '' : r[2]; last = r[2]; return [r[0], one(r[1]), one(a), r[3] || '', r[4].toString(36), r[5], r[6]].join('\t'); }).join('\n')); }
  // 词 → 哪几张。先平铺成一长串，再按词归拢
  const words = new Map(), counts = []; let m = 0, W = new Uint32Array(1 << 20), R = new Uint32Array(1 << 20), G = new Uint8Array(1 << 20), last = '', mine = new Set();
  const also = new Map(), alsoOf = id => { let l = also.get(id); if (!l) also.set(id, l = [...new Set((names_.get(id) ?? []).flatMap(v => wordsOf(fold(v))))].slice(0, 80)); return l; };
  for (let i = 0; i < n; i++) { const k = order[i], r = list[k], pop = Math.max(0, Math.min(15, Math.floor(Math.log2(r[7] + 1) * 0.85)) - (r[6] === 's' ? 1 : 0)); const ids = r[8] ?? '', now = who[k] + '|' + ids; if (now !== last) { last = now; mine = new Set(wordsOf(names[who[k]])); if (ids) for (const id of ids.split(',').slice(0, 6)) for (const w of alsoOf(id)) mine.add(w); }
    const add = (w, g) => { let x = words.get(w); if (x === undefined) { words.set(w, x = counts.length); counts.push(0); } counts[x]++; if (m >= W.length) { W = grow(W, m); R = grow(R, m); G = grow(G, m); } W[m] = x; R[m] = i; G[m++] = g; }; for (const w of mine) add(w, pop * 2 + 1); for (const w of wordsOf(fold(r[1]))) if (!mine.has(w)) add(w, pop * 2); }
  const from = new Uint32Array(counts.length + 1); counts.forEach((c, i) => { from[i + 1] = from[i] + c; }); const fill = from.slice(), PR = new Uint32Array(m), PG = new Uint8Array(m); for (let k = 0; k < m; k++) { const p = fill[W[k]]++; PR[p] = R[k]; PG[p] = G[k]; } W = R = G = null;
  const bins = Array.from({ length: BINS }, () => []); for (const w of words.keys()) bins[binOf(w, BINS)].push(w);
  // 一个文件：几个词；每个词的名字、共有几张、存了几张、占几字节；然后是各词的张号（差值 × 32 + 热门程度 × 2 + 是不是艺人名）
  bins.forEach((ws, b) => { if (!ws.length) return; const head = [], body = []; put(head, ws.length); for (const w of ws.sort()) { const x = words.get(w), a = from[x], z = from[x + 1], all = z - a; let low = 0, room = Infinity; // 太常见的词只留最热门的
    if (all > CAP) { const h = new Uint32Array(32); for (let k = a; k < z; k++) h[PG[k]]++; let sum = 0; for (low = 31; low >= 0 && sum + h[low] <= CAP; low--) sum += h[low]; room = CAP - sum; }
    const start = body.length; let p = 0, kept = 0; for (let k = a; k < z; k++) { const g = PG[k]; if (g < low || g === low && all > CAP && room-- <= 0) continue; put(body, (PR[k] - p) * 32 + g); p = PR[k]; kept++; } const u = Buffer.from(w); put(head, u.length); head.push(...u); put(head, all); put(head, kept); put(head, body.length - start); } save(`w/${b}`, Buffer.concat([Buffer.from(head), Buffer.from(body)])); });
  const ids = Array.from({ length: IDS }, () => []); order.forEach((k, i) => { const x = keyOf(String(list[k][0])); ids[Math.floor(x / 2) % IDS].push([x, i]); });
  ids.forEach((l, b) => { if (!l.length) return; const o = []; let p = 0; for (const [k, i] of l.sort((x, y) => x[0] - y[0])) { put(o, k - p); put(o, i); p = k; } save(`i/${b}`, Buffer.from(o)); });
  writeFileSync(`${out}/meta.json`, JSON.stringify({ rows: n, total: n + extra, per: PER, bins: BINS, ids: IDS, ...more })); return { rows: n, words: words.size, hits: m, bytes };
}
const lines = f => createInterface({ input: createReadStream(f), crlfDelay: Infinity });
const json = f => JSON.parse(readFileSync(f, 'utf8'));
/** 读工作目录里的名单，配上收藏人数、MusicBrainz 编号和艺人的别的写法 */
export async function load(work, cache) {
  const have = new Map(), mb = new Map();
  for (const f of ['top', 'rest', 'more']) for (const r of json(`public/catalog/${f}.json`)) if (r[5]) mb.set(r[0], r[5]);
  if (cache && existsSync(`${cache}/rows.ndjson`)) for await (const l of lines(`${cache}/rows.ndjson`)) if (l) { const r = JSON.parse(l); if (r[4] > (have.get(r[0]) ?? 0)) have.set(r[0], r[4]); }
  if (cache && existsSync(`${cache}/links.ndjson`)) for await (const l of lines(`${cache}/links.ndjson`)) if (l) for (const [id, g] of JSON.parse(l)[1]) mb.set(id, Buffer.from(g.replace(/-/g, ''), 'hex').toString('base64url'));
  console.log(`收藏人数 ${have.size} 张，MusicBrainz 编号 ${mb.size} 张`);
  // 没有收藏人数的，按有几个版本排
  const list = []; for await (const l of lines(`${work}/list.tsv`)) { const [id, title, who, y, bits, kind, n, ids] = l.split('\t'), k = id[0] === 'r' ? -id.slice(1) : +id; list.push([k < 0 ? id : k, title, bare(who), +y, +bits, mb.get(k) ?? '', kind, have.get(k) ?? +n, ids]); }
  return list;
}
/** 艺人名册很大，只留名单里用得上的 */
export async function spell(work, list) { const need = new Set(list.flatMap(r => r[8] ? r[8].split(',') : [])), names = new Map(); if (existsSync(`${work}/names.tsv`)) for await (const l of lines(`${work}/names.tsv`)) { const v = l.split('\t'); if (need.has(v[0])) names.set(v[0], v.slice(1)); } console.log(`艺人 ${names.size} 位`); return names; }
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [, , work, cache, date = ''] = process.argv, out = 'public/find'; if (!work) throw new Error('要写工作目录'); const list = await load(work, cache), names = await spell(work, list);
  mkdirSync(out, { recursive: true }); const bins = 16384, s = pack(list, out, json('src/catalog/t2s.json'), 0, { albums: bins, date }, names); rmSync(`${out}/p`, { recursive: true, force: true }); if (existsSync(`${work}/a`)) { rmSync(`${out}/a`, { recursive: true, force: true }); renameSync(`${work}/a`, `${out}/a`); }
  console.log(`${s.rows} 张，${s.words} 个词，${s.hits} 处，索引 ${(s.bytes / 1e6).toFixed(0)} MB`);
}
