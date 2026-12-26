// 按曲名搜的索引：最热门的那些专辑里每首歌一条，同一位艺人的同名歌只记最热门的那张唱片。写到 public/find/s，格式和专辑的索引一样。
// 用法（先跑 pack-find.mjs）：node --max-old-space-size=8000 tools/pack-songs.mjs 工作目录 缓存目录 期号 [取前几张，默认 120000]
// 名字里有汉字、假名、谚文的，和华语、日本流行的，在 Discogs 上收藏的人少，全部都收，各版本写的曲名（汉字、假名、罗马字）都记
import { readFileSync, rmSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { folder, tongues } from '../src/catalog/words.ts';
import { bare, load, pack, spell } from './pack-find.mjs';
const [, , work, cache, date = '', max = '120000'] = process.argv, t2s = JSON.parse(readFileSync('src/catalog/t2s.json', 'utf8')), fold = folder(t2s), A = 16384;
const all = (await load(work, cache)).sort((x, y) => y[7] - x[7]), CJK = /[\p{sc=Han}\p{sc=Hiragana}\p{sc=Katakana}\p{sc=Hangul}]/u, east = r => r[4] >> 15 & 3 || CJK.test(r[1] + r[2]), top = all.filter((r, i) => i < +max || east(r)), bin = new Map(); console.log(`最少有 ${all[+max - 1]?.[7]} 人收藏；另加中日韩 ${top.length - max} 张`);
top.forEach((r, i) => { const b = +String(r[0]).replace('r', '') % A; bin.get(b)?.push(i) ?? bin.set(b, [i]); });
// 切片里：0 编号，1 几版，2 几份曲目，9 这一版用第几份，11 每份几首，12 面号，13 曲名，15 艺人（和整张不同才写）
const songs = new Array(top.length); for (const [b, l] of bin) { const c = gunzipSync(readFileSync(`public/find/a/${b}.z`)).toString().split('\x02').map(x => x.split('\n')), at = new Map(c[0].map((x, i) => [x, i])), sum = (x, n) => { let s = 0; for (let i = 0; i < n; i++) s += +x[i]; return s; };
  for (const i of l) { const k = at.get(String(top[i][0])); if (k === undefined) continue; const l0 = sum(c[2], k), one = f => { const t = sum(c[11], f), n = +c[11][f]; return Array.from({ length: n }, (_, j) => [c[12][t + j], c[13][t + j], c[15][t + j]]).filter(x => x[1] && (x[0] || n < 3)).map(x => x.slice(1)); };
    songs[i] = east(top[i]) ? Array.from({ length: +c[2][k] }, (_, j) => one(l0 + j)).flat() : one(l0 + +c[9][sum(c[1], k)]); } }
// 从最热门的往下排，先到的留下
const seen = new Set(), rows = [], dull = /^(untitled|intro|outro|interlude|no title|side \w)$/; top.forEach((r, i) => { for (const [title, by] of (songs[i] ?? []).flatMap(([t, by]) => tongues(t).map(x => [x, by]))) { const who = by ? bare(by) : r[2], t = fold(title); if (!t || dull.test(t) || /^various$/i.test(who)) continue; const k = fold(who) + '|' + t; if (seen.has(k)) continue; seen.add(k); rows.push([r[0], title, who, 0, 0, '', '', r[7], by ? '' : r[8]]); } });
const names = await spell(work, rows), out = 'public/find/s', s = pack(rows, out, t2s, 0, { date }, names); rmSync(`${out}/i`, { recursive: true, force: true });
console.log(`${top.length} 张里 ${s.rows} 首，${s.words} 个词，${s.hits} 处，${(s.bytes / 1e6).toFixed(0)} MB`);
