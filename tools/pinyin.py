"""汉字读音表 src/catalog/pinyin.json：有的唱片公司给 Apple 登记的专辑名是拼音（望夫崖 → Wang Fu Yai），要靠它对上。
用法：pip install pypinyin 后 python tools/pinyin.py。读音来自 pypinyin（MIT）；只收 GB2312 和 Big5 常用字两套里的字，一字多音都收。"""
import json, os, unicodedata
from pypinyin import pinyin_dict

def plain(s):
    """去声调，ü 写成 v"""
    s = unicodedata.normalize('NFD', s.replace('ü', 'v').replace('ǖ', 'v').replace('ǘ', 'v').replace('ǚ', 'v').replace('ǜ', 'v'))
    return ''.join(c for c in s if 'a' <= c <= 'z')

def chars(code, hi, lo):
    for a in hi:
        for b in lo:
            try: c = bytes([a, b]).decode(code)
            except UnicodeDecodeError: continue
            if '\u4e00' <= c <= '\u9fff': yield c

every = set(chars('gb2312', range(0xb0, 0xf8), range(0xa1, 0xff))) | set(chars('big5', range(0xa4, 0xc7), [*range(0x40, 0x7f), *range(0xa1, 0xff)]))
table = {}
for c in sorted(every):
    for s in pinyin_dict.pinyin_dict.get(ord(c), '').split(','):
        if (k := plain(s)) and c not in table.get(k, ''): table[k] = table.get(k, '') + c
out = os.path.join(os.path.dirname(__file__), '../src/catalog/pinyin.json')
json.dump(table, open(out, 'w'), ensure_ascii=False, separators=(',', ':'), sort_keys=True); print(len(every), '字', len(table), '个音', os.path.getsize(out) // 1024, 'KB')
