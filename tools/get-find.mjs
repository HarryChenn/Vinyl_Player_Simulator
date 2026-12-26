// 构建前确认 public/find 在：整份名单、版本和曲目太大，不进仓库，打成一个包（可以切成几段，按顺序接起来）放在 tools/find.json 的 urls 写的地方，取来解开。
// 包由 tools/dump（提取）和 tools/pack-find.mjs（切片）做出来；换新的一期时改 find.json。
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync } from 'node:fs';
import { once } from 'node:events';
const { urls, sha256, date } = JSON.parse(readFileSync('tools/find.json', 'utf8')), out = 'public/find', tmp = 'public/.find';
const now = existsSync(`${out}/meta.json`) ? JSON.parse(readFileSync(`${out}/meta.json`, 'utf8')) : {};
if (now.date === date) console.log(`全部唱片：${now.rows} 张，${date} 这一期已经在了`);
else {
  const t = Date.now(); if (!urls.length) throw new Error('tools/find.json 还没写数据包放在哪里'); rmSync(tmp, { recursive: true, force: true }); mkdirSync(tmp, { recursive: true });
  const tar = spawn('tar', ['-x', '-C', tmp], { stdio: ['pipe', 'inherit', 'inherit'] }), end = once(tar, 'close'), h = createHash('sha256'); let n = 0;
  // 一段收全了才往下交，中途断了重取这一段
  const get = async (u, left = 3) => { try { const r = await fetch(u); if (!r.ok) throw new Error(`HTTP ${r.status}`); return Buffer.from(await r.arrayBuffer()); } catch (e) { if (!left) { tar.kill(); throw new Error(`名单取不到：${u} ${e.message}`); } await new Promise(f => setTimeout(f, (4 - left) * 5000)); return get(u, left - 1); } };
  for (const u of urls) { const b = await get(u); h.update(b); n += b.length; if (!tar.stdin.write(b)) await once(tar.stdin, 'drain'); } tar.stdin.end(); const [code] = await end;
  if (code || h.digest('hex') !== sha256) { rmSync(tmp, { recursive: true, force: true }); throw new Error('名单不完整，校验没通过'); }
  rmSync(out, { recursive: true, force: true }); renameSync(tmp, out); console.log(`全部唱片：取来 ${(n / 1e6).toFixed(0)} MB，${((Date.now() - t) / 1000).toFixed(0)} 秒`);
}
