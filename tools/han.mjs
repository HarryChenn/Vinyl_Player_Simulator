// 生成 public/catalog/han.json：中文写的艺人名和专辑名，给用拼音打的搜索认字用（denglijun → 鄧麗君）。用法：node tools/han.mjs（先有 public/find）
// who：艺人，名气大的在前，繁简、日文字形只差写法的留一个；titles：[专辑名, 艺人]，只要轻目录里的。
import { readFileSync, writeFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { folder, tongues } from '../src/catalog/words.ts';
const json = f => JSON.parse(readFileSync(f, 'utf8')), fold = folder(json('src/catalog/t2s.json')), han = s => tongues(s).find(x => /^[\u3400-\u9fff](?:[ ·・]?[\u3400-\u9fff]){1,7}$/.test(x));
const m = json('public/find/meta.json'), who = new Map(), titles = new Map(), add = (a, n) => { const t = han(a); if (!t) return; const k = fold(t).replace(/ /g, ''), o = who.get(k); if (o) o.n += n; else who.set(k, { t, n }); return t; };
// 轻目录按收藏人数排，在里面的都比不在的靠前，越靠前分越高
for (const [i, [, title, a]] of ['top', 'rest', 'more'].flatMap(f => json(`public/catalog/${f}.json`)).entries()) { const w = add(a, 1e5 / (i + 1e4) * 1e3), t = han(title); if (w && t) { const k = fold(t + w).replace(/ /g, ''); if (!titles.has(k)) titles.set(k, [t, w]); } }
for (let n = 0; n * m.per < m.rows; n++) { let a = ''; for (const l of gunzipSync(readFileSync(`public/find/r/${n}.z`)).toString().split('\n')) { a = l.split('\t')[2] || a; add(a, 1); } }
const out = { who: [...who.values()].sort((x, y) => y.n - x.n).map(x => x.t), titles: [...titles.values()] }; writeFileSync('public/catalog/han.json', JSON.stringify(out)); console.log(`艺人 ${out.who.length} 位，专辑 ${out.titles.length} 张`);
