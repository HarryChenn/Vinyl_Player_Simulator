# 黑胶模拟器
挑一张唱片、挑一个版本，把它从封套里取出来，放上唱机，落针播放。

```bash
npm install && npm run dev
```

规划和进度见 [docs/ROADMAP.md](docs/ROADMAP.md)。首页精选是真实唱片：版本资料来自 Discogs 的公开目录，封面和 30 秒试听在打开时向 Apple 取，不放进仓库。

增减精选：改 `tools/picks-list.mjs`，再运行 `DISCOGS_TOKEN=… node tools/fetch-picks.mjs`。

## 网站

推送到默认分支后，`.github/workflows/pages.yml` 会测试、构建并更新 GitHub Pages：
https://harrychenn.github.io/Vinyl_Player_Simulator/

首次使用要在仓库 Settings → Pages → Source 选 “GitHub Actions”。

自己托管：`npm run build` 后把 `dist/` 放到任何静态托管，或用 `npm start`（端口用 `PORT` 指定，默认 8080）。后者会转发 Discogs 的图片，搜索到的唱片能在 3D 里用该版本自己的封面；静态托管上改用 Apple 的同名专辑封面。

字体、程序库和拼音数据的许可见网站上的 `licenses.txt`（构建时由各自的许可文件合成）。
