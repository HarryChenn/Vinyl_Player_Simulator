package main

import (
	"bufio"
	"bytes"
	"compress/gzip"
	"encoding/json"
	"fmt"
	"os"
	"sort"
	"strconv"
	"strings"
	"sync"
	"sync/atomic"
	"time"
	"unicode"
)

// 只差大小写、标点的算同一份曲目
func plain(s string) string {
	return strings.Map(func(r rune) rune {
		if unicode.IsLetter(r) || unicode.IsNumber(r) {
			return unicode.ToLower(r)
		}
		return -1
	}, s)
}

// 第二步：一堆一堆地按专辑归拢，写成切片。按列存（同一列挨着放压得小），列与列之间隔一个 \x02，列里一行一个：
//
//	专辑：编号、几版、几份曲目
//	版本：发行号、年份、国家、厂牌、编号、格式、用第几份曲目、备注      （原版在前，其余按年份）
//	曲目：每份几首；面号、曲名、时长、艺人                          （同一张专辑里重复的曲目表只存一份）
//	视频：每张专辑几个；YouTube 编号、几秒；每首用第几个（空着是没有）
func pack(dir string) {
	t0 := time.Now()
	check(os.RemoveAll(dir + "/a"))
	check(os.MkdirAll(dir+"/a", 0o755))
	out, err := os.Create(dir + "/list.tsv")
	check(err)
	lw := bufio.NewWriterSize(out, 1<<20)
	var mu sync.Mutex
	var wg sync.WaitGroup
	var albums, vers, lists, bytesOut, vids, sung, songs atomic.Int64
	parts := make(chan int, Parts)
	for i := 0; i < Parts; i++ {
		parts <- i
	}
	close(parts)
	for w := 0; w < 4; w++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			for part := range parts {
				f, err := os.Open(fmt.Sprintf("%s/part%d", dir, part))
				check(err)
				by, more := map[int][]*Rel{}, map[int][]Vid{}
				for d := json.NewDecoder(bufio.NewReaderSize(f, 1<<20)); d.More(); {
					r := &Rel{}
					check(d.Decode(r))
					k := r.Master * 2
					if k == 0 {
						k = r.ID*2 + 1
					}
					if r.Fmt == "" {
						more[k] = append(more[k], r.Vids...)
						continue
					}
					by[k] = append(by[k], r)
				}
				f.Close()
				bins := map[int][]int{}
				for k := range by {
					bins[k/2%Bins] = append(bins[k/2%Bins], k)
				}
				for bin, keys := range bins {
					sort.Ints(keys)
					cols := make([]bytes.Buffer, 20)
					put := func(i int, v string) { cols[i].WriteString(v); cols[i].WriteByte('\n') }
					var rows bytes.Buffer
					for _, k := range keys {
						l := by[k]
						sort.Slice(l, func(i, j int) bool {
							x, y := l[i], l[j]
							if x.Main != y.Main {
								return x.Main
							}
							if (x.Year == 0) != (y.Year == 0) {
								return y.Year == 0
							}
							if x.Year != y.Year {
								return x.Year < y.Year
							}
							return x.ID < y.ID
						})
						id := strconv.Itoa(k / 2)
						if k%2 == 1 {
							id = "r" + id
						}
						at, sets, year, bits := map[string]int{}, []*Rel{}, 0, 0
						for _, r := range l {
							var key strings.Builder
							for i, t := range r.Tracks {
								c := strings.SplitN(t, "\t", 3)
								key.WriteString(r.Pos[i] + ":")
								if len(c) > 1 {
									key.WriteString(plain(c[1]))
								}
								key.WriteByte('\n')
							}
							n, ok := at[key.String()]
							if !ok {
								n = len(sets)
								at[key.String()] = n
								sets = append(sets, r)
							} else if times(r) > times(sets[n]) {
								sets[n] = r
							}
							y := ""
							if r.Year > 0 {
								y = strconv.Itoa(r.Year)
								if year == 0 || r.Year < year {
									year = r.Year
								}
							}
							bits |= r.Bits
							for i, v := range []string{strconv.Itoa(r.ID), y, r.Land, r.Label, r.No, r.Fmt, strconv.Itoa(n), r.Notes} {
								put(3+i, v)
							}
						}
						used, song := match(l, sets, more[k], true)
						put(16, strconv.Itoa(len(used)))
						vids.Add(int64(len(used)))
						for _, v := range used {
							put(17, v.ID)
							put(18, strconv.Itoa(v.Len))
						}
						for _, r := range sets {
							put(11, strconv.Itoa(len(r.Tracks)))
							for _, t := range r.Tracks {
								c := append(strings.Split(t, "\t"), "", "", "")
								for i := range 4 {
									put(12+i, c[i])
								}
								v := ""
								if n, ok := song[plain(c[1])]; ok {
									v = strconv.Itoa(n)
									sung.Add(1)
								}
								put(19, v)
								songs.Add(1)
							}
						}
						put(0, id)
						put(1, strconv.Itoa(len(l)))
						put(2, strconv.Itoa(len(sets)))
						r := l[0]
						if r.Title != "" && r.Artist != "" {
							fmt.Fprintf(&rows, "%s\t%s\t%s\t%d\t%d\t%s\t%d\t%s\n", id, r.Title, r.Artist, year, bits, r.Kind, len(l), strings.Trim(strings.ReplaceAll(fmt.Sprint(r.Who), " ", ","), "[]"))
						}
						albums.Add(1)
						vers.Add(int64(len(l)))
						lists.Add(int64(len(sets)))
					}
					var z bytes.Buffer
					g, _ := gzip.NewWriterLevel(&z, 9)
					for i := range cols {
						if i > 0 {
							g.Write([]byte{2})
						}
						g.Write(bytes.TrimSuffix(cols[i].Bytes(), []byte("\n")))
					}
					check(g.Close())
					bytesOut.Add(int64(z.Len()))
					check(os.WriteFile(fmt.Sprintf("%s/a/%d.z", dir, bin), z.Bytes(), 0o644))
					mu.Lock()
					lw.Write(rows.Bytes())
					mu.Unlock()
				}
			}
		}()
	}
	wg.Wait()
	check(lw.Flush())
	check(out.Close())
	fmt.Printf("切片 %.0f 秒，%d 张专辑，%d 版，%d 份不同的曲目，%d 个视频配上 %d/%d 首，%.0f MB\n", time.Since(t0).Seconds(), albums.Load(), vers.Load(), lists.Load(), vids.Load(), sung.Load(), songs.Load(), float64(bytesOut.Load())/1e6)
}

// 几首写了时长
func times(r *Rel) (n int) {
	for _, t := range r.Tracks {
		if c := strings.Split(t, "\t"); len(c) > 2 && c[2] != "" {
			n++
		}
	}
	return
}
