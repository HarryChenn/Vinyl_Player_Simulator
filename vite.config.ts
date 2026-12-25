import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

// @ts-expect-error 纯 JS，和正式服务共用
import { discogsImage } from './server/discogs-img.mjs';
const image = (req: { url?: string }, res: unknown) => discogsImage(req.url ?? '', res);
type Srv = { middlewares: { use(p: string, f: typeof image): unknown } };
const hook = (s: Srv) => { s.middlewares.use('/discogs-img', image); };
// artifact 模式给 claude.ai 试玩页用：文件数有限，中文字体改从 Google Fonts 取
export default defineConfig(({ mode }) => ({ base: './', resolve: { alias: mode === 'artifact' ? { '@fontsource-variable/noto-sans-sc': '/src/ui/empty.css' } : {} }, plugins: [react(), { name: 'gf', transformIndexHtml: (h: string) => mode === 'artifact' ? h.replace(/<link rel="(manifest|apple-touch-icon)"[^>]*>/g, '').replace('</head>', '<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Noto+Sans+SC:wght@400..900&display=swap"></head>') : h }, { name: 'discogs-img', configureServer: hook as never, configurePreviewServer: hook as never }], build: { chunkSizeWarningLimit: 900 }, test: { include: ['tests/**/*.test.ts'] } }));
