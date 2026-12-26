// 把 Discogs 每月公开的整份数据（CC0，https://data.discogs.com/）收成网站用的切片：出过黑胶、虫胶的每张专辑、每个版本、真实曲目。
// 用法：go run tools/dump/*.go discogs_YYYYMMDD_releases.xml.gz 工作目录（同一目录里要有 …_artists.xml.gz）；后面加 names 只重做艺人名册，加 slice 只重新切片
// 产出：工作目录/a/<n>.z（gzip，按专辑编号分的切片，读法在 src/catalog/deep.ts）；list.tsv（一行一张专辑）和 names.tsv（艺人的各种写法），给 tools/pack-find.mjs 做搜索索引
package main

import (
	"bufio"
	"bytes"
	"compress/gzip"
	"encoding/json"
	"fmt"
	"io"
	"os"
	"regexp"
	"strconv"
	"strings"
	"sync"
	"sync/atomic"
	"time"
)

// Bins 切成几个文件；Parts 中间分几堆，一堆一堆地归拢，不用全放进内存
const Bins, Parts = 16384, 64

// Rel 一个版本
type Rel struct {
	ID, Master  int
	Main        bool
	Artist      string
	Who         []int
	Title       string
	Year        int
	Land        string
	Label, No   string
	Bits        int
	Kind        string
	Fmt         string
	Notes       string
	Pos, Tracks []string
	Vids        []Vid `json:",omitempty"`
}

var genres = []string{"Rock", "Pop", "Electronic", "Jazz", "Funk / Soul", "Hip Hop", "Classical", "Folk, World, & Country", "Latin", "Reggae", "Blues", "Stage & Screen", "Children's", "Non-Music", "Brass & Military"}
var styles = map[string]int{"Cantopop": 15, "Mandopop": 15, "J-pop": 16, "City Pop": 16, "Kayōkyoku": 16, "J-Rock": 16}

// 备注里只留说透明胶、全息图的那几句，别的用不上
var telling = regexp.MustCompile(`(?i)hologra(m|ph)|\b(clear|transparent|translucent)[ -]\w+[ -](coloured |colored )?vinyl|\b\w+ (transparent|translucent|clear) vinyl`)
var sentence = regexp.MustCompile(`[.!?]\s|[\n·•]`)
var number = regexp.MustCompile(` \(\d+\)$`)
var numbers = regexp.MustCompile(` \(\d+\)(\s|,|$)`)
var tidy = strings.NewReplacer("|", " ", ";", " ", "\t", " ", "\n", " ")
var comma = strings.NewReplacer("|", " ", ";", " ", ",", " ")

// 格式写成一小段：每种介质“张数|说明|类型,类型”，只留黑胶和虫胶，虫胶前面加 !
func format(b []byte) (text, kind string) {
	var out []string
	all := map[string]bool{}
	for {
		i := bytes.Index(b, []byte("<format "))
		if i < 0 {
			break
		}
		b = b[i:]
		e := bytes.IndexByte(b, '>')
		if e < 0 {
			break
		}
		h, body := b[:e+1], []byte(nil)
		if b[e-1] != '/' {
			c := bytes.Index(b, []byte("</format>"))
			if c < 0 {
				break
			}
			body, b = b[e+1:c], b[c:]
		} else {
			b = b[e:]
		}
		n := attrOf(h, "name")
		if n != "Vinyl" && n != "Shellac" {
			continue
		}
		q, _ := strconv.Atoi(attrOf(h, "qty"))
		d := list(body, "description")
		for i := range d {
			all[d[i]] = true
			d[i] = strings.TrimSpace(comma.Replace(d[i]))
		}
		mark := ""
		if n == "Shellac" {
			mark = "!"
		}
		out = append(out, fmt.Sprintf("%s%d|%s|%s", mark, max(q, 1), text1(tidy.Replace(attrOf(h, "text"))), strings.Join(d, ",")))
	}
	switch {
	case all["Compilation"], all["LP"], all["Album"], all["Mini-Album"]:
	case all["EP"]:
		kind = "e"
	case all["Single"], all[`7"`], all[`12"`], all["Maxi-Single"], all["45 RPM"]:
		kind = "s"
	}
	return strings.Join(out, ";"), kind
}

func text1(s string) string { return strings.TrimSpace(spaces.ReplaceAllString(s, " ")) }

func one(b []byte) *Rel {
	f, kind := format(in(b, "formats"))
	if f == "" {
		return nil
	}
	r := &Rel{Fmt: f, Kind: kind}
	r.ID, _ = strconv.Atoi(attrOf(b[:bytes.IndexByte(b, '>')+1], "id"))
	if i := bytes.Index(b, []byte("<master_id")); i >= 0 {
		x := b[i:]
		r.Master, _ = strconv.Atoi(string(in(x, "master_id")))
		r.Main = attrOf(x[:bytes.IndexByte(x, '>')+1], "is_main_release") == "true"
	}
	names(b, r)
	if y, _ := strconv.Atoi(strings.SplitN(text(in(b, "released")), "-", 2)[0]); y > 1800 && y <= time.Now().Year() {
		r.Year = y
	}
	r.Land = text(in(b, "country"))
	if l := in(b, "labels"); l != nil {
		if i := bytes.Index(l, []byte("<label ")); i >= 0 {
			r.Label, r.No = number.ReplaceAllString(attrOf(l[i:], "name"), ""), attrOf(l[i:], "catno")
			if r.No == "none" {
				r.No = ""
			}
		}
	}
	for _, g := range list(in(b, "genres"), "genre") {
		for i, x := range genres {
			if x == g {
				r.Bits |= 1 << i
			}
		}
	}
	for _, g := range list(in(b, "styles"), "style") {
		if i, ok := styles[g]; ok {
			r.Bits |= 1 << i
		}
	}
	if n := in(b, "notes"); telling.Match(n) {
		var l []string
		for _, x := range sentence.Split(string(n), -1) {
			if telling.MatchString(x) && len(l) < 3 && len(x) < 300 {
				l = append(l, tidy.Replace(text([]byte(x))))
			}
		}
		r.Notes = strings.Join(l, ". ")
	}
	return r
}

// 同一张专辑的 CD、网络版上也挂着视频，留给黑胶版用
func onlyVids(b []byte, v []Vid) *Rel {
	if len(v) == 0 {
		return nil
	}
	r := &Rel{Vids: v}
	names(b, r)
	share(r)
	n, _ := strconv.Atoi(string(in(b, "master_id")))
	if n == 0 {
		return nil
	}
	return &Rel{Master: n, Vids: v}
}

// 艺人、专辑名和曲目
func names(b []byte, r *Rel) {
	// 名字在艺人后面，曲目里也有 <title>，所以先跳过艺人
	rest := b
	if i := bytes.Index(b, []byte("</artists>")); i >= 0 {
		rest = b[i:]
	}
	r.Artist, r.Title = strings.TrimSpace(numbers.ReplaceAllString(who(in(b, "artists")), "$1")), text(in(rest, "title"))
	for _, p := range list(in(b, "artists"), "id") {
		if n, _ := strconv.Atoi(p); n > 0 {
			r.Who = append(r.Who, n)
		}
	}
	for _, t := range tracks(in(b, "tracklist"), "", nil) {
		r.Pos = append(r.Pos, strings.ToUpper(strings.TrimPrefix(t[0], ">")))
		r.Tracks = append(r.Tracks, strings.TrimRight(strings.Join(t, "\t"), "\t"))
	}
}

func check(err error) {
	if err != nil {
		panic(err)
	}
}

// 第一步：边解压边挑，按编号分成 Parts 堆
func sift(file, dir string) {
	f, err := os.Open(file)
	check(err)
	z, err := gzip.NewReader(bufio.NewReaderSize(f, 1<<22))
	check(err)
	jobs := make(chan []byte, 16)
	var seen, kept atomic.Int64
	var wg sync.WaitGroup
	outs, locks := make([]*bufio.Writer, Parts), make([]sync.Mutex, Parts)
	var files []*os.File
	for i := range outs {
		o, err := os.Create(fmt.Sprintf("%s/part%d", dir, i))
		check(err)
		files, outs[i] = append(files, o), bufio.NewWriterSize(o, 1<<18)
	}
	for w := 0; w < 4; w++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			for c := range jobs {
				for _, r := range bytes.Split(c, []byte("</release>")) {
					i := bytes.Index(r, []byte("<release "))
					if i < 0 {
						continue
					}
					seen.Add(1)
					x, vids := one(r[i:]), videos(in(r[i:], "videos"))
					if x != nil {
						kept.Add(1)
						if x.Vids = vids; len(vids) > 0 {
							share(x)
						}
					} else if x = onlyVids(r[i:], vids); x == nil {
						continue
					}
					b, err := json.Marshal(x)
					check(err)
					n := x.Master
					if n == 0 {
						n = x.ID
					}
					k := n % Bins * Parts / Bins
					locks[k].Lock()
					outs[k].Write(append(b, '\n'))
					locks[k].Unlock()
				}
			}
		}()
	}
	var tail []byte
	t0 := time.Now()
	for {
		b := make([]byte, 8<<20+len(tail))
		copy(b, tail)
		n, err := io.ReadFull(z, b[len(tail):])
		b = b[:len(tail)+n]
		if err != nil {
			jobs <- b
			if !bytes.Contains(b, []byte("</releases>")) {
				panic("没看到结尾，文件不全")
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
	}
	close(jobs)
	wg.Wait()
	for i := range outs {
		check(outs[i].Flush())
		check(files[i].Close())
	}
	fmt.Printf("提取 %.0f 秒，看过 %d 版，黑胶和虫胶 %d 版\n", time.Since(t0).Seconds(), seen.Load(), kept.Load())
}

func main() {
	dir := os.Args[2]
	check(os.MkdirAll(dir, 0o755))
	if len(os.Args) < 4 {
		sift(os.Args[1], dir)
		savePool(dir + "/songs.bin")
	}
	spellings(strings.Replace(os.Args[1], "_releases", "_artists", 1), dir)
	if len(os.Args) < 4 || os.Args[3] != "names" {
		if len(os.Args) > 3 {
			loadPool(dir + "/songs.bin")
		}
		pack(dir)
	}
}
