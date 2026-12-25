// 从 Discogs 每月公开的整份数据（CC0，https://data.discogs.com/）里挑出黑胶和虫胶的每个版本。
// 用法：go run tools/dump/main.go discogs_YYYYMMDD_releases.xml.gz 输出目录
// 输出 v0.ndjson …，一行一版：[发行号, 专辑号或 0, 是不是主版本, 艺人, 名字, 年份, 国家, 厂牌, 编号, 流派, 格式, 曲目, 视频]
// 格式 [[介质, 张数, 说明, [类型]]]；曲目 [[面号, 曲名, 时长, 艺人]]，小标题没有面号，组曲的分段面号前加 “>”；视频 [[YouTube 编号, 标题, 秒数]]，是 Discogs 用户挂上去的
package main

import (
	"bufio"
	"bytes"
	"compress/gzip"
	"encoding/json"
	"fmt"
	"html"
	"os"
	"regexp"
	"strconv"
	"strings"
	"sync"
	"sync/atomic"
	"time"
)

var spaces = regexp.MustCompile(`\s+`)

func text(b []byte) string {
	s := string(b)
	if strings.IndexByte(s, '&') >= 0 {
		s = html.UnescapeString(s)
	}
	return strings.TrimSpace(spaces.ReplaceAllString(s, " "))
}

// 取第一个 <tag>…</tag> 里面的内容；空标签 <tag/> 当没有
func in(b []byte, tag string) []byte {
	o := "<" + tag
	for at := 0; ; {
		i := bytes.Index(b[at:], []byte(o))
		if i < 0 {
			return nil
		}
		i += at + len(o)
		if i < len(b) && (b[i] == '>' || b[i] == ' ') {
			e := bytes.IndexByte(b[i:], '>')
			if e < 0 || b[i+e-1] == '/' {
				return nil
			}
			c := bytes.Index(b[i+e:], []byte("</"+tag+">"))
			if c < 0 {
				return nil
			}
			return b[i+e+1 : i+e+c]
		}
		at = i
	}
}

func attr(b []byte, name string) string {
	i := bytes.Index(b, []byte(" "+name+`="`))
	if i < 0 {
		return ""
	}
	i += len(name) + 3
	e := bytes.IndexByte(b[i:], '"')
	if e < 0 {
		return ""
	}
	return text(b[i : i+e])
}

// 一串艺人：有别名写法用别名，按 join 连起来
func who(b []byte) string {
	var o strings.Builder
	join := ""
	for _, p := range bytes.Split(b, []byte("</artist>")) {
		i := bytes.Index(p, []byte("<artist>"))
		if i < 0 {
			continue
		}
		p = p[i:]
		n := text(in(p, "anv"))
		if n == "" {
			n = text(in(p, "name"))
		}
		if n == "" {
			continue
		}
		if o.Len() > 0 {
			if join == "" || join == "," {
				o.WriteString(", ")
			} else {
				o.WriteString(" " + join + " ")
			}
		}
		o.WriteString(n)
		join = text(in(p, "join"))
	}
	return o.String()
}

// 曲目可以套着分段：<track>…<sub_tracks><track>…</track></sub_tracks></track>
func tracks(b []byte, sub string, out [][]string) [][]string {
	for {
		i := bytes.Index(b, []byte("<track>"))
		if i < 0 {
			return out
		}
		b = b[i+7:]
		end, s := bytes.Index(b, []byte("</track>")), bytes.Index(b, []byte("<sub_tracks>"))
		var subs []byte
		head := b
		if s >= 0 && s < end {
			e := bytes.Index(b, []byte("</sub_tracks>"))
			if e < 0 {
				return out
			}
			head, subs = b[:s], b[s+12:e]
			b = b[e+13:]
			end = bytes.Index(b, []byte("</track>"))
		} else if end >= 0 {
			head = b[:end]
		}
		if end < 0 {
			return out
		}
		rest := b[end+8:]
		a := ""
		if x := in(head, "artists"); x != nil {
			a = who(x)
			head = head[:bytes.Index(head, []byte("<artists>"))]
		} else if x := bytes.Index(head, []byte("<extraartists>")); x >= 0 {
			head = head[:x]
		}
		row := []string{sub + text(in(head, "position")), text(in(head, "title")), text(in(head, "duration"))}
		if a != "" {
			row = append(row, a)
		}
		out = append(out, row)
		if subs != nil {
			out = tracks(subs, ">", out)
		}
		b = rest
	}
}

func formats(b []byte) (o [][]any, ok bool) {
	for {
		i := bytes.Index(b, []byte("<format "))
		if i < 0 {
			return
		}
		b = b[i:]
		e := bytes.IndexByte(b, '>')
		if e < 0 {
			return
		}
		h, body := b[:e+1], []byte(nil)
		if b[e-1] != '/' {
			c := bytes.Index(b, []byte("</format>"))
			if c < 0 {
				return
			}
			body = b[e+1 : c]
			b = b[c:]
		} else {
			b = b[e:]
		}
		n := attr(h, "name")
		q, _ := strconv.Atoi(attr(h, "qty"))
		d := []string{}
		for _, x := range bytes.Split(body, []byte("</description>")) {
			if j := bytes.Index(x, []byte("<description>")); j >= 0 {
				d = append(d, text(x[j+13:]))
			}
		}
		if n == "Vinyl" || n == "Shellac" {
			ok = true
		}
		o = append(o, []any{n, q, attr(h, "text"), d})
	}
}

func list(b []byte, tag string) []string {
	o := []string{}
	for _, x := range bytes.Split(b, []byte("</"+tag+">")) {
		if j := bytes.Index(x, []byte("<"+tag+">")); j >= 0 {
			o = append(o, text(x[j+len(tag)+2:]))
		}
	}
	return o
}

var tube = regexp.MustCompile(`(?:v=|youtu\.be/)([\w-]{11})`)

func videos(b []byte) [][]any {
	o := [][]any{}
	for _, x := range bytes.Split(b, []byte("</video>")) {
		i := bytes.Index(x, []byte("<video "))
		if i < 0 {
			continue
		}
		x = x[i:]
		h := x[:bytes.IndexByte(x, '>')+1]
		if id := tube.FindStringSubmatch(attr(h, "src")); id != nil && attr(h, "embed") != "false" {
			sec, _ := strconv.Atoi(attr(h, "duration"))
			o = append(o, []any{id[1], text(in(x, "title")), sec})
		}
	}
	return o
}

func one(b []byte) []any {
	f, ok := formats(in(b, "formats"))
	if !ok {
		return nil
	}
	id, _ := strconv.Atoi(attr(b[:bytes.IndexByte(b, '>')+1], "id"))
	master, main := 0, 0
	if i := bytes.Index(b, []byte("<master_id")); i >= 0 {
		x := b[i:]
		master, _ = strconv.Atoi(string(in(x, "master_id")))
		if attr(x[:bytes.IndexByte(x, '>')+1], "is_main_release") == "true" {
			main = 1
		}
	}
	// 名字在艺人后面、厂牌前面，曲目里也有 <title>，所以先跳过艺人
	rest := b
	if i := bytes.Index(b, []byte("</artists>")); i >= 0 {
		rest = b[i:]
	}
	year, _ := strconv.Atoi(strings.SplitN(text(in(b, "released")), "-", 2)[0])
	label, no := "", ""
	if l := in(b, "labels"); l != nil {
		if i := bytes.Index(l, []byte("<label ")); i >= 0 {
			label, no = attr(l[i:], "name"), attr(l[i:], "catno")
		}
	}
	return []any{id, master, main, who(in(b, "artists")), text(in(rest, "title")), year, text(in(b, "country")), label, no, list(in(b, "genres"), "genre"), f, tracks(in(b, "tracklist"), "", [][]string{}), videos(in(b, "videos"))}
}

func main() {
	file, err := os.Open(os.Args[1])
	if err != nil {
		panic(err)
	}
	dir := os.Args[2]
	os.MkdirAll(dir, 0o755)
	z, err := gzip.NewReader(bufio.NewReaderSize(file, 1<<22))
	if err != nil {
		panic(err)
	}
	jobs := make(chan []byte, 32)
	var seen, kept atomic.Int64
	var wg sync.WaitGroup
	for w := 0; w < 4; w++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			o, _ := os.Create(fmt.Sprintf("%s/v%d.ndjson", dir, w))
			defer o.Close()
			buf := bufio.NewWriterSize(o, 1<<20)
			defer buf.Flush()
			enc := json.NewEncoder(buf)
			enc.SetEscapeHTML(false)
			for c := range jobs {
				for _, r := range bytes.Split(c, []byte("</release>")) {
					i := bytes.Index(r, []byte("<release "))
					if i < 0 {
						continue
					}
					seen.Add(1)
					if x := one(r[i:]); x != nil {
						kept.Add(1)
						enc.Encode(x)
					}
				}
			}
		}()
	}
	const size = 8 << 20
	var tail []byte
	t0, total, last := time.Now(), 0, time.Now()
	for {
		b := make([]byte, size+len(tail))
		copy(b, tail)
		n := len(tail)
		var err error
		for n < len(b) && err == nil {
			var k int
			k, err = z.Read(b[n:])
			n += k
		}
		total += n - len(tail)
		b = b[:n]
		if err != nil {
			jobs <- b
			if err.Error() != "EOF" {
				fmt.Println("没读完：", err)
			}
			break
		}
		cut := bytes.LastIndex(b, []byte("</release>"))
		if cut < 0 {
			tail = b
			continue
		}
		cut += 10
		tail = append([]byte(nil), b[cut:]...)
		jobs <- b[:cut]
		if time.Since(last) > 30*time.Second {
			last = time.Now()
			fmt.Printf("%.0f 秒，读了 %.1f GB，看过 %d 版，留下 %d 版\n", time.Since(t0).Seconds(), float64(total)/1e9, seen.Load(), kept.Load())
		}
	}
	close(jobs)
	wg.Wait()
	fmt.Printf("完：%.0f 秒，%.1f GB，看过 %d 版，黑胶和虫胶 %d 版\n", time.Since(t0).Seconds(), float64(total)/1e9, seen.Load(), kept.Load())
}
