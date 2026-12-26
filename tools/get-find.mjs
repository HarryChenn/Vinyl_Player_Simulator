// 构建前确认 public/find 在：整份名单、版本、曲目和曲名索引太大，不进代码分支，打成包（切成几段，按顺序接起来）放在 tools/find.json 的 urls 写的地方，取来解开。
// 包由 tools/dump（提取）、tools/pack-find.mjs（切片）和 tools/pack-songs.mjs（曲名）做出来；换新的时候改 find.json。解开哪一包，就在那个文件夹里留下它的校验码，一样就不用再取。
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { once } from 'node:events';
const { packs } = JSON.parse(readFileSync('tools/find.json', 'utf8'));
for (const [i, { into, urls, sha256 }] of packs.entries()) {
  const mark = `${into}/pack.txt`, tmp = `public/.find${i}`, t = Date.now(); if (existsSync(mark) && readFileSync(mark, 'utf8') === sha256) { console.log(`${into}：已经在了`); continue; }
  if (!urls.length) throw new Error('tools/find.json 还没写数据包放在哪里'); rmSync(tmp, { recursive: true, force: true }); mkdirSync(tmp, { recursive: true });
  const tar = spawn('tar', ['-x', '-C', tmp], { stdio: ['pipe', 'inherit', 'inherit'] }), end = once(tar, 'close'), h = createHash('sha256'); let n = 0;
  // 一段收全了才往下交，中途断了重取这一段
  const get = async (u, left = 3) => { try { const r = await fetch(u); if (!r.ok) throw new Error(`HTTP ${r.status}`); return Buffer.from(await r.arrayBuffer()); } catch (e) { if (!left) { tar.kill(); throw new Error(`取不到：${u} ${e.message}`); } await new Promise(f => setTimeout(f, (4 - left) * 5000)); return get(u, left - 1); } };
  for (const u of urls) { const b = await get(u); h.update(b); n += b.length; if (!tar.stdin.write(b)) await once(tar.stdin, 'drain'); } tar.stdin.end(); const [code] = await end;
  if (code || h.digest('hex') !== sha256) { rmSync(tmp, { recursive: true, force: true }); throw new Error(`${into} 不完整，校验没通过`); }
  rmSync(into, { recursive: true, force: true }); renameSync(tmp, into); writeFileSync(mark, sha256); console.log(`${into}：取来 ${(n / 1e6).toFixed(0)} MB，${((Date.now() - t) / 1000).toFixed(0)} 秒`);
}
