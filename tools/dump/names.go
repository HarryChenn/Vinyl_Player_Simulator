package main

import (
	"bufio"
	"bytes"
	"compress/gzip"
	"fmt"
	"io"
	"os"
	"sort"
	"strings"
	"time"
	"unicode"
	"unicode/utf8"
)

// 写的是哪种文字：0 拉丁字母，1 汉字，2 带假名，3 谚文，4 其他（西里尔、希腊……）
func script(s string) (k int) {
	for _, c := range s {
		switch {
		case !unicode.IsLetter(c) || unicode.In(c, unicode.Latin, unicode.Lm):
		case unicode.In(c, unicode.Hiragana, unicode.Katakana):
			return 2
		case unicode.Is(unicode.Hangul, c):
			return 3
		case unicode.Is(unicode.Han, c):
			k = 1
		case k == 0:
			k = 4
		}
	}
	return
}

// 艺人的本名，加上换了一种文字的写法（Naoko Gushima ↔ 具島直子）。同一种文字的花样写法太多，用处不大，不收；每种文字留最短的四个
func spellings(file, dir string) {
	f, err := os.Open(file)
	check(err)
	defer f.Close()
	z, err := gzip.NewReader(bufio.NewReaderSize(f, 1<<22))
	check(err)
	o, err := os.Create(dir + "/names.tsv")
	check(err)
	w, t0, seen, more := bufio.NewWriterSize(o, 1<<20), time.Now(), 0, 0
	r := bufio.NewReaderSize(z, 1<<22)
	end := []byte("</artist>")
	var buf []byte
	for {
		b, err := r.ReadSlice('>')
		buf = append(buf, b...)
		if err == io.EOF {
			break
		}
		if err != nil && err != bufio.ErrBufferFull {
			panic(err)
		}
		if !bytes.HasSuffix(buf, end) {
			continue
		}
		id, name := text(in(buf, "id")), text(in(buf, "name"))
		seen++
		// 合辑、佚名之类不是人名
		if name != "" && name != "Various" && name != "Unknown Artist" && name != "No Artist" && name != "Traditional" {
			name = number.ReplaceAllString(name, "")
			l, own, n := []string{id, name}, script(name), [5]int{}
			all := list(in(buf, "namevariations"), "name")
			sort.SliceStable(all, func(i, j int) bool { return len(all[i]) < len(all[j]) })
			for _, v := range all {
				if k := script(v); k != own && n[k] < 4 && utf8.RuneCountInString(v) > 1 {
					n[k]++
					l = append(l, tidy.Replace(v))
				}
			}
			if len(l) > 2 {
				more++
			}
			fmt.Fprintln(w, strings.Join(l, "\t"))
		}
		buf = buf[:0]
	}
	check(w.Flush())
	check(o.Close())
	fmt.Printf("艺人 %d 位，%d 位有另一种文字的写法，%.0f 秒\n", seen, more, time.Since(t0).Seconds())
}
