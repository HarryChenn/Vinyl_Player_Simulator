// 把 fetch-all.mjs / fetch-links.mjs 取来的名单打成网页能分片取的索引：node tools/pack-find.mjs 缓存目录 [输出目录]
// r/ 是名单本身，按艺人排，一片 512 张；w/ 是词 → 第几张；i/ 是编号 → 第几张。已经在 public/catalog 里的不重复放。
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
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
if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const dir = process.argv[2], out = process.argv[3] ?? 'public/find', few = Number(process.env.FEW ?? 3), have = new Set(), all = new Map(), mb = new Map();
  for (const f of ['top', 'rest', 'more']) for (const r of JSON.parse(readFileSync(`public/catalog/${f}.json`, 'utf8'))) have.add(r[0]);
  if (existsSync(`${dir}/links.ndjson`)) for (const l of readFileSync(`${dir}/links.ndjson`, 'utf8').split('\n')) if (l) for (const [id, g] of JSON.parse(l)[1]) mb.set(id, Buffer.from(g.replace(/-/g, ''), 'hex').toString('base64url'));
  // 同一张专辑可能从几条路取到，以专辑自己的资料为准，人数取大的
  for (const l of readFileSync(`${dir}/rows.ndjson`, 'utf8').split('\n')) if (l) { const r = JSON.parse(l), o = all.get(r[0]); if (have.has(r[0])) continue; if (!o) all.set(r[0], r); else { const x = r[7] >= o[7] ? r : o; all.set(r[0], [...x.slice(0, 4), Math.max(r[4], o[4]), x[5], x[6], x[7]]); } }
  const list = [...all.values()].filter(r => r[4] >= few).map(([id, name, year, genre, n, kind]) => { const i = name.indexOf(' - '); return [id < 0 ? 'r' + -id : id, name.slice(i + 3).trim(), bare(name.slice(0, i)), year, (genre ?? []).reduce((b, g) => GENRES.includes(g) ? b | 1 << GENRES.indexOf(g) : b, 0) | (kind.includes('z') ? 1 << 15 : 0) | (kind.includes('j') ? 1 << 16 : 0), mb.get(id) ?? '', kind.replace(/[zj]/g, ''), n]; }).filter(r => r[1] && r[2]);
  const s = pack(list, out, JSON.parse(readFileSync('src/catalog/t2s.json', 'utf8')), have.size); console.log(`${s.rows} 张，${s.words} 个词，${(s.bytes / 1e6).toFixed(1)} MB，有 MusicBrainz 编号的 ${list.filter(r => r[5]).length}`);
}
