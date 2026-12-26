package main

import (
	"bufio"
	"bytes"
	"encoding/binary"
	"hash/fnv"
	"io"
	"os"
	"regexp"
	"sort"
	"strconv"
	"strings"
	"sync"
	"unicode"
)

// Discogs 用户给唱片挂的 YouTube 视频，配到曲目上。只收标题里写着这首歌、长度也接近的；
// 现场、混音、翻唱这类，唱片上没这么写就不要。

// Vid 一个视频
type Vid struct {
	ID    string
	Len   int
	Title string
}

var watch = regexp.MustCompile(`^https?://(?:www\.)?youtu(?:\.be/|be\.com/watch\?v=)([\w-]{11})$`)

func videos(b []byte) (out []Vid) {
	for _, x := range bytes.Split(b, []byte("</video>")) {
		i := bytes.Index(x, []byte("<video "))
		if i < 0 {
			continue
		}
		h := x[i : i+bytes.IndexByte(x[i:], '>')+1]
		m := watch.FindStringSubmatch(attrOf(h, "src"))
		if m == nil || attrOf(h, "embed") != "true" {
			continue
		}
		n, _ := strconv.Atoi(attrOf(h, "duration"))
		if t := text(in(x[i:], "title")); t != "" && n > 20 && n < 3600 {
			out = append(out, Vid{m[1], n, t})
		}
	}
	return
}

// 拆成词；汉字、假名一个字算一个词
func words(s string) (out []string) {
	var w strings.Builder
	end := func() {
		if w.Len() > 0 {
			out = append(out, w.String())
			w.Reset()
		}
	}
	for _, c := range strings.ToLower(s) {
		switch {
		case unicode.In(c, unicode.Han, unicode.Hiragana, unicode.Katakana):
			end()
			out = append(out, string(c))
		case unicode.IsLetter(c) || unicode.IsNumber(c):
			if r, ok := flat[c]; ok {
				w.WriteString(r)
			} else {
				w.WriteRune(c)
			}
		case c == '\'' || c == '’' || c == '´' || c == '`' || unicode.IsMark(c):
		case c == '&':
			end()
			out = append(out, "and")
		default:
			end()
		}
	}
	end()
	return
}

var flat = func() map[rune]string {
	m := map[rune]string{'ß': "ss", 'æ': "ae", 'œ': "oe", 'ø': "o", 'ł': "l", 'đ': "d", 'ı': "i"}
	for k, v := range map[string]string{"a": "àáâãäåāăą", "c": "çćĉċč", "d": "ď", "e": "èéêëēĕėęě", "g": "ĝğġģ", "h": "ĥ", "i": "ìíîïĩīĭį", "j": "ĵ", "k": "ķ", "l": "ĺļľ", "n": "ñńņň", "o": "òóôõöōŏő", "r": "ŕŗř", "s": "śŝşšș", "t": "ţťț", "u": "ùúûüũūŭůűų", "w": "ŵ", "y": "ýÿŷ", "z": "źżž"} {
		for _, c := range v {
			m[c] = k
		}
	}
	return m
}()

// 说明是另一个录音的词
var strange = map[string]bool{"live": true, "remix": true, "mix": true, "rmx": true, "dub": true, "instrumental": true, "acoustic": true, "demo": true, "cover": true, "covers": true, "karaoke": true, "reaction": true, "lesson": true, "tutorial": true, "tribute": true, "rehearsal": true, "bootleg": true, "edit": true, "extended": true, "reprise": true, "unplugged": true, "outtake": true, "concert": true, "tour": true, "slowed": true, "nightcore": true, "8d": true, "teaser": true, "trailer": true, "snippet": true, "preview": true, "backing": true, "playthrough": true, "interview": true, "medley": true, "megamix": true, "mashup": true, "vs": true, "acapella": true, "dj": true, "hour": true, "hours": true, "loop": true, "making": true, "ライブ": true}

// 重制、单曲版、“2019 Mix” 这类还是同一个录音，不算另一个版本
var same = regexp.MustCompile(`(?i)\b(19|20)\d\d (stereo |mono )?(re-?)?mix\b|\b(original|album|single|lp|stereo|mono|radio|full|vinyl|7"|12") ?(mix|edit|version|remaster(ed)?)\b|\bre-?mastered( mix)?\b|\bofficial (live )?(music )?video\b`)

func find(l, x []string) int {
	for i := 0; i+len(x) <= len(l); i++ {
		ok := true
		for j := range x {
			if l[i+j] != x[j] {
				ok = false
				break
			}
		}
		if ok {
			return i
		}
	}
	return -1
}

var equal = regexp.MustCompile(` = | / `)

// 时长写成秒，没写是 0
func seconds(s string) (n int) {
	for _, x := range strings.Split(s, ":") {
		v, err := strconv.Atoi(strings.TrimSpace(x))
		if err != nil {
			return 0
		}
		n = n*60 + v
	}
	return
}

// 同一位艺人的同一首歌，别的唱片（单曲、精选集、CD）上挂的视频：专辑上没有时从这里补
type cand struct {
	ID    [11]byte
	Len   uint16
	Votes uint16
}

const shards = 256

var pool [shards]struct {
	sync.Mutex
	m map[uint64][]cand
}

func hash(artist, title string) uint64 {
	h := fnv.New64a()
	h.Write([]byte(strings.TrimPrefix(plain(artist), "the")))
	h.Write([]byte{0})
	h.Write([]byte(title))
	return h.Sum64()
}

// 记下一张唱片上配好的视频。现场专辑的不记，那是另一个录音
var nobody = map[string]bool{"": true, "various": true, "unknownartist": true, "noartist": true, "traditional": true, "variousartists": true}

func share(r *Rel) {
	for _, w := range words(r.Title) {
		if strange[w] && w != "mix" {
			return
		}
	}
	l := []*Rel{r}
	used, by := match(l, l, nil, false)
	if len(used) == 0 {
		return
	}
	done := map[int]bool{}
	for _, t := range r.Tracks {
		c := append(strings.Split(t, "\t"), "", "", "")
		k := plain(c[1])
		n, ok := by[k]
		if !ok || done[n] || used[n].Len > 65000 {
			continue
		}
		done[n] = true
		who := c[3]
		if who == "" {
			who = r.Artist
		}
		if nobody[plain(who)] {
			continue
		}
		v := cand{Len: uint16(used[n].Len), Votes: 1}
		copy(v.ID[:], used[n].ID)
		v.keep(hash(who, k))
		if c[3] == "" && len(r.Who) == 1 {
			v.keep(hash(strconv.Itoa(r.Who[0]), k))
		}
	}
}

func (v cand) keep(h uint64) {
	p := &pool[h%shards]
	p.Lock()
	defer p.Unlock()
	if p.m == nil {
		p.m = map[uint64][]cand{}
	}
	x := p.m[h]
	for i := range x {
		if x[i].ID == v.ID {
			if x[i].Votes < 65000 {
				x[i].Votes++
			}
			return
		}
	}
	if len(x) < 12 {
		p.m[h] = append(x, v)
	}
}

// 从别的唱片上补：长度写了的要接近，没写的用挂得最多的那个
func borrow(h uint64, lens []int) (v Vid, ok bool) {
	top := 0
	for _, x := range pool[h%shards].m[h] {
		n, s := int(x.Len), int(x.Votes)*10
		if len(lens) > 0 {
			near := 1 << 30
			for _, l := range lens {
				near = min(near, max(l-n, n-l))
			}
			if near > 15 && near*12 > n {
				continue
			}
			s += 40 - min(near, 40)
		} else if n > 900 {
			continue
		}
		if s > top {
			top, v, ok = s, Vid{ID: string(x.ID[:]), Len: n}, true
		}
	}
	return
}

func savePool(file string) {
	f, err := os.Create(file)
	check(err)
	w, b := bufio.NewWriterSize(f, 1<<20), []byte(nil)
	for i := range pool {
		for k, l := range pool[i].m {
			for _, c := range l {
				b = binary.LittleEndian.AppendUint64(b[:0], k)
				b = append(b, c.ID[:]...)
				b = binary.LittleEndian.AppendUint16(b, c.Len)
				w.Write(binary.LittleEndian.AppendUint16(b, c.Votes))
			}
		}
	}
	check(w.Flush())
	check(f.Close())
}

func loadPool(file string) (n int) {
	f, err := os.Open(file)
	check(err)
	defer f.Close()
	r, b := bufio.NewReaderSize(f, 1<<20), make([]byte, 23)
	for {
		if _, err := io.ReadFull(r, b); err != nil {
			return
		}
		k, c := binary.LittleEndian.Uint64(b), cand{Len: binary.LittleEndian.Uint16(b[19:]), Votes: binary.LittleEndian.Uint16(b[21:])}
		copy(c.ID[:], b[8:])
		p := &pool[k%shards]
		if p.m == nil {
			p.m = map[uint64][]cand{}
		}
		p.m[k] = append(p.m[k], c)
		n++
	}
}

// 一张专辑：每份曲目表里的每一首配哪个视频。返回用上的视频和 曲名 → 第几个
func match(l []*Rel, sets []*Rel, more []Vid, fill bool) (used []Vid, by map[string]int) {
	var all []Vid
	have := map[string]bool{}
	add := func(v Vid) {
		if !have[v.ID] {
			have[v.ID] = true
			all = append(all, v)
		}
	}
	for _, r := range l {
		for _, v := range r.Vids {
			add(v)
		}
	}
	for _, v := range more {
		add(v)
	}
	by = map[string]int{}
	if len(all) == 0 && !fill {
		return
	}
	type song struct {
		key   string
		who   string
		names [][]string
		lens  []int
		own   map[string]bool
	}
	songs, at := []*song{}, map[string]*song{}
	for _, r := range sets {
		for _, t := range r.Tracks {
			c := append(strings.Split(t, "\t"), "", "", "")
			k := plain(c[1])
			if k == "" {
				continue
			}
			s := at[k]
			if s == nil {
				s = &song{key: k, who: c[3], own: map[string]bool{}}
				if s.who == "" {
					s.who = r.Artist
				}
				for _, x := range append([]string{c[1]}, equal.Split(c[1], -1)...) {
					if w := words(x); len(w) > 0 {
						s.names = append(s.names, w)
					}
				}
				for _, w := range words(c[1] + " " + l[0].Title) {
					s.own[w] = true
				}
				at[k] = s
				songs = append(songs, s)
			}
			if n := seconds(c[2]); n > 0 {
				s.lens = append(s.lens, n)
			}
		}
	}
	artist := words(l[0].Artist)
	type hit struct {
		v, score int
	}
	best := map[*song][]hit{}
	for i, v := range all {
		full := words(same.ReplaceAllString(v.Title, " "))
		var top *song
		long, gain := 0, 0
		for _, s := range songs {
			for _, n := range s.names {
				p := find(full, n)
				if p < 0 {
					continue
				}
				rest := append(append([]string{}, full[:p]...), full[p+len(n):]...)
				if q := find(rest, artist); q >= 0 {
					rest = append(append([]string{}, rest[:q]...), rest[q+len(artist):]...)
				}
				size := len([]rune(strings.Join(n, "")))
				// 太短的名字，只有除了艺人以外没别的话时才算
				if size < 4 && len(rest) > 1 || len(n) == 1 && size < 7 && len(rest) > 6 {
					continue
				}
				// “Untitled” 配上 “Untitled 4”、“第一部分” 配上 “第二部分” 都不对
				next := ""
				if p+len(n) < len(full) {
					next = full[p+len(n)]
				}
				bad := n[0] == "untitled" && len(n) == 1 || (len(next) < 3 && next != "" && next[0] >= '0' && next[0] <= '9' || next == "pt" || next == "part" || next == "ii" || next == "iii") && !s.own[next]
				for _, w := range rest {
					bad = bad || strange[w] && !s.own[w]
				}
				if bad {
					continue
				}
				g := 100 - min(len(rest), 12)*4
				if len(s.lens) > 0 {
					near := 1 << 30
					for _, x := range s.lens {
						near = min(near, max(x-v.Len, v.Len-x))
					}
					if near > 25 && near*5 > v.Len {
						continue
					}
					g += 30 - min(near, 30)
				} else if v.Len > 1500 {
					continue
				}
				if size > long || size == long && g > gain {
					top, long, gain = s, size, g
				}
			}
		}
		if top != nil {
			best[top] = append(best[top], hit{i, gain})
		}
	}
	for _, s := range songs {
		h := best[s]
		if len(h) == 0 {
			if fill {
				v, ok := Vid{}, false
				if !nobody[plain(s.who)] {
					v, ok = borrow(hash(s.who, s.key), s.lens)
				}
				if !ok && s.who == l[0].Artist && len(l[0].Who) == 1 && !nobody[plain(s.who)] {
					v, ok = borrow(hash(strconv.Itoa(l[0].Who[0]), s.key), s.lens)
				}
				if ok {
					by[s.key] = len(used)
					used = append(used, v)
				}
			}
			continue
		}
		sort.SliceStable(h, func(a, b int) bool { return h[a].score > h[b].score })
		by[s.key] = len(used)
		used = append(used, all[h[0].v])
	}
	return
}
