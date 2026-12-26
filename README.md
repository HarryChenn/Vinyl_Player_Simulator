# 唱片资料包

网站构建时取用的数据，只放在这个分支，和代码分开。不想要了可以整个删掉（删之前先改 `tools/find.json`，不然网站构建不出来）。

- `find-20261201.tar.00` 到 `.09`：一个 tar 切成的 10 段，按顺序接起来用，整包的 sha256 在代码分支的 `tools/find.json` 里。
- 内容：Discogs 每月公开的整份数据（CC0，https://data.discogs.com/ ，2026-12-01 那期）里出过黑胶或虫胶的 4,385,244 张专辑、8,604,472 个版本和曲目，曲目对应的 YouTube 视频编号，搜索索引，对应的 MusicBrainz 编号。没有录音和封面图片。
- 做法：代码分支的 `tools/dump/` 和 `tools/pack-find.mjs`。
