# 黑胶模拟器
挑一张唱片、挑一个版本，把它从封套里取出来，放上唱机，落针播放。

```bash
npm install && npm run dev
```

规划和进度见 [docs/ROADMAP.md](docs/ROADMAP.md)。示例唱片全部虚构，乐曲由程序生成。

## 正式运行

先 `npm run build`，再 `npm start`（端口用 `PORT` 指定，默认 8080）。需要能跑 Node 的主机，因为 Discogs 封面要经本站转发。
