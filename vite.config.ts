import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

/** Discogs 图床不带跨域头，不能当 3D 贴图；由本站转发。只认 i.discogs.com 的图片。部署时要有同样的转发。 */
type Req = { url?: string }; type Res = { statusCode: number; setHeader(k: string, v: string): void; end(b?: Uint8Array): void };
const image = async (req: Req, res: Res) => {
  try {
    const u = new URL('https://i.discogs.com' + (req.url ?? '')); if (u.host !== 'i.discogs.com') throw 0;
    const r = await fetch(u, { redirect: 'error', headers: { 'User-Agent': 'VinylPlayerSimulator/0.1' } }), type = r.headers.get('content-type') ?? '';
    if (!r.ok || !type.startsWith('image/')) throw 0;
    res.setHeader('content-type', type); res.setHeader('cache-control', 'private, max-age=3600'); res.end(new Uint8Array(await r.arrayBuffer()));
  } catch { res.statusCode = 502; res.end(); }
};
type Srv = { middlewares: { use(p: string, f: typeof image): unknown } };
const hook = (s: Srv) => { s.middlewares.use('/discogs-img', image); };
// artifact 模式给 claude.ai 试玩页用：文件数有限，中文字体改从 Google Fonts 取
export default defineConfig(({ mode }) => ({ base: './', resolve: { alias: mode === 'artifact' ? { '@fontsource-variable/noto-sans-sc': '/src/ui/empty.css' } : {} }, plugins: [react(), { name: 'gf', transformIndexHtml: (h: string) => mode === 'artifact' ? h.replace(/<link rel="(manifest|apple-touch-icon)"[^>]*>/g, '').replace('</head>', '<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Noto+Sans+SC:wght@400..900&display=swap"></head>') : h }, { name: 'discogs-img', configureServer: hook as never, configurePreviewServer: hook as never }], build: { chunkSizeWarningLimit: 900 }, test: { include: ['tests/**/*.test.ts'] } }));
