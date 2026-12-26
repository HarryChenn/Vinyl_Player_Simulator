#!/bin/bash
# 下载 Discogs 每月公开的整份数据（CC0），可断点续传，最后校验。用法：tools/dump/get.sh 20261201 存放目录
set -u; D=$1; mkdir -p "$2"; cd "$2"; B="https://data.discogs.com/?download=data%2F${D:0:4}%2Fdiscogs_${D}_"
curl -sf "${B}CHECKSUM.txt" -o sum.txt || exit 1
for f in artists.xml.gz releases.xml.gz; do for i in $(seq 60); do curl -sfL -C - --speed-limit 10000 --speed-time 60 -A record-catalog/1.0 "$B$f" -o "discogs_${D}_$f" && break; sleep 15; done
grep "discogs_${D}_$f" sum.txt | sha256sum -c -; done
