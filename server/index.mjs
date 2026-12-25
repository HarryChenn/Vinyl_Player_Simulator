// 正式运行：npm run build && npm start。只有静态文件和图片转发，没有数据库。
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { discogsImage } from './discogs-img.mjs';
const root = resolve(fileURLToPath(new URL('../dist', import.meta.url))), TYPE = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
createServer(async (req, res) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') { res.statusCode = 405; return res.end(); }
  if (req.url.startsWith('/discogs-img/')) return discogsImage(req.url.slice('/discogs-img'.length), res);
  try {
    const p = decodeURIComponent(new URL(req.url, 'http://x').pathname), f = resolve(root, '.' + (p.endsWith('/') ? p + 'index.html' : p)); if (!f.startsWith(root + sep)) throw 0;
    const b = await readFile(f); res.setHeader('content-type', TYPE[extname(f)] ?? 'application/octet-stream'); res.setHeader('cache-control', p.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache'); res.end(b);
  } catch { res.statusCode = 404; res.end('404'); }
}).listen(Number(process.env.PORT ?? 8080), () => console.log(`http://localhost:${process.env.PORT ?? 8080}`));
