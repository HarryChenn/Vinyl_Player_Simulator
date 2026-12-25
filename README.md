# 黑胶模拟器
挑一张唱片、挑一个版本，把它从封套里取出来，放上唱机，落针播放。

```bash
npm install && npm run dev
```

规划和进度见 [docs/ROADMAP.md](docs/ROADMAP.md)。首页精选是真实唱片：版本资料来自 Discogs 的公开目录，封面和 30 秒试听在打开时向 Apple 取，不放进仓库。

增减精选：改 `tools/picks-list.mjs`，再运行 `DISCOGS_TOKEN=… node tools/fetch-picks.mjs`。

## 正式运行

先 `npm run build`，再 `npm start`（端口用 `PORT` 指定，默认 8080）。需要能跑 Node 的主机，因为 Discogs 封面要经本站转发。只用首页精选和 MusicBrainz 的话，`dist/` 放到任何静态托管都行。
