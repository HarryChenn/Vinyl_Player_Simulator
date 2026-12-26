package main

import (
	"bytes"
	"html"
	"regexp"
	"strings"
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

func attrOf(b []byte, name string) string {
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

func list(b []byte, tag string) []string {
	o := []string{}
	for _, x := range bytes.Split(b, []byte("</"+tag+">")) {
		if j := bytes.Index(x, []byte("<"+tag+">")); j >= 0 {
			o = append(o, text(x[j+len(tag)+2:]))
		}
	}
	return o
}
