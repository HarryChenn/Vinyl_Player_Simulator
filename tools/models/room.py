"""听音室。用法：python room.py 贴图目录 输出目录 [烘焙边长] [采样数]；PREVIEW=图片 只渲染几个角度看看"""
import sys, os, math, random
import numpy as np
from PIL import Image
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kit import *

TEX, OUT = sys.argv[1], sys.argv[2]; RES = int(sys.argv[3]) if len(sys.argv) > 3 else 1024; SPP = int(sys.argv[4]) if len(sys.argv) > 4 else 64
FLOOR, CEIL, WL, WR, WF, WB = -6.6, 19.4, -17, 19, -3.4, 31          # 地、顶、左右前后墙
reset(); R = random.Random(3)

# 材质只记平均色，用来算光的反弹；网页里再换成真贴图。-n 结尾的是主光照得到的近处
M = {n: mat(n, c) for n, c in {
    'wall-n': srgb('#e6e2d9'), 'wall': srgb('#e6e2d9'), 'trim': srgb('#f0eee8'), 'ceil': srgb('#f4f2ed'), 'floor': (.54, .38, .22), 'oak-n': (.57, .38, .20), 'oak': (.57, .38, .20), 'dark-n': (.02, .02, .02), 'dark': (.02, .02, .02), 'inside-n': (.42, .27, .14),
    'spine-n': (.22, .18, .15), 'spine': (.22, .18, .15), 'wool': (.60, .57, .50), 'cloth': (.42, .44, .38), 'linen': (.66, .60, .50), 'curtain': (.8, .78, .72), 'leaf': (.05, .11, .04), 'clay': srgb('#b9a48c'), 'soil': (.04, .03, .02), 'paper': (.8, .77, .7), 'shade': (.75, .68, .55), 'art': (.5, .45, .38), 'brass': (.5, .35, .14), 'glassy': (.7, .7, .7), 'outside': (.6, .65, .6), 'white': (.75, .73, .69), 'proxy': (.22, .18, .15) }.items()}
near = dict(group='near')

# ---------- 墙、顶、地 ----------
def quad(a, b, c, d, m, uv=None, **k):
    va = [Vector(q) for q in (a, b, c, d)]; f = lambda u, v: va[0].lerp(va[1], u).lerp(va[3].lerp(va[2], u), v); o = sheet(f, k.pop('nu', 1), k.pop('nv', 1), m, uv=uv, **k); return o
quad((WL, FLOOR, WF), (WR, FLOOR, WF), (WR, CEIL, WF), (WL, CEIL, WF), M['wall-n'], **near)
fl = quad((WL, FLOOR, WB), (WR, FLOOR, WB), (WR, FLOOR, WF), (WL, FLOOR, WF), M['floor']); world_uv(fl.data, 'floor', 'z', (0, 0))
quad((WL, CEIL, WF), (WR, CEIL, WF), (WR, CEIL, WB), (WL, CEIL, WB), M['ceil'])
quad((WR, FLOOR, WF), (WR, FLOOR, WB), (WR, CEIL, WB), (WR, CEIL, WF), M['wall'])
quad((WR, FLOOR, WB), (WL, FLOOR, WB), (WL, CEIL, WB), (WR, CEIL, WB), M['wall'])
Z0, Z1, Y0, Y1 = 2.2, 17.4, -1.4, 15.6                                # 窗洞
left = lambda y0, y1, z0, z1, m='wall': quad((WL, y0, z1), (WL, y0, z0), (WL, y1, z0), (WL, y1, z1), M[m])
left(FLOOR, Y0, WF, WB); left(Y1, CEIL, WF, WB); left(Y0, Y1, WF, Z0); left(Y0, Y1, Z1, WB)
D = 1.5                                                               # 墙厚：窗洞四边
quad((WL, Y0, Z0), (WL - D, Y0, Z0), (WL - D, Y1, Z0), (WL, Y1, Z0), M['wall']); quad((WL - D, Y0, Z1), (WL, Y0, Z1), (WL, Y1, Z1), (WL - D, Y1, Z1), M['wall']); quad((WL - D, Y1, Z0), (WL - D, Y1, Z1), (WL, Y1, Z1), (WL, Y1, Z0), M['wall'])
box(WL - D, WL + .36, Y0 - .22, Y0, Z0 - .3, Z1 + .3, M['trim'], .05)
quad((WL - D, Y0, Z1), (WL - D, Y0, Z0), (WL - D, Y1, Z0), (WL - D, Y1, Z1), M['outside'], uv=lambda u, v: (u, v))
fx = WL - D + .25
for z in (Z0 + .2, (Z0 + Z1) / 2, Z1 - .2): box(fx - .2, fx + .2, Y0, Y1, z - .2, z + .2, M['trim'], .04)
for y in (Y0 + .2, 4.2, 9.9, Y1 - .2): box(fx - .15, fx + .15, y - .13, y + .13, Z0, Z1, M['trim'], .03)
# 踢脚线
base = lambda x0, x1, z0, z1, **k: box(x0, x1, FLOOR, FLOOR + .95, z0, z1, M['trim'], .035, **k)
base(WL, WR, WF, WF + .13); base(WR - .13, WR, WF, WB); base(WL, WL + .13, WF, WB); base(WL, -12.4, WB - .13, WB); base(-3.6, WR, WB - .13, WB)
# 后墙的门
DX0, DX1, DT = -12, -4, 14.2
for x0, x1, y0, y1 in ((DX0 - .5, DX0, FLOOR, DT + .5), (DX1, DX1 + .5, FLOOR, DT + .5), (DX0 - .5, DX1 + .5, DT, DT + .5)): box(x0, x1, y0, y1, WB - .22, WB, M['trim'], .04)
box(DX0, DX1, FLOOR + .06, DT, WB - .1, WB, M['trim'], .02)
for y0, y1 in ((FLOOR + 1.3, 1.4), (2.3, DT - 1)): box(DX0 + 1, DX1 - 1, y0, y1, WB - .16, WB - .06, M['trim'], .05); box(DX0 + 1.18, DX1 - 1.18, y0 + .18, y1 - .18, WB - .2, WB - .1, M['trim'], .05)
lathe([(0, 0), (.3, 0), (.3, .05), (.09, .08), (.09, .5), (0, .5)], M['brass'], (DX1 - .55, 2, WB - .1), (0, 0, -1), 24); tube([(DX1 - .55, 2, WB - .55), (DX1 - 1, 2, WB - .57), (DX1 - 1.75, 2, WB - .55)], .085, M['brass'], 12)
box(-2.5, -1.7, 3.4, 4.2, WB - .09, WB, M['trim'], .03); box(-2.32, -1.88, 3.55, 4.05, WB - .13, WB, M['trim'], .03)

# ---------- 唱片柜（当桌子） ----------
CX0, CX1, CZ0, CZ1, CB = -6.9, 10.4, WF, 2.9, -4.35
box(CX0, CX1, -.3, 0, CZ0, CZ1, M['oak-n'], .05, 3, 'oak', 'x', off=None, **near) if False else None
def oak(x0, x1, y0, y1, z0, z1, g, r=.03, seg=2, m='oak-n', gr='near', **k): return box(x0, x1, y0, y1, z0, z1, M[m], r, seg, 'oak', g, gr, **k)
top = oak(CX0, CX1, -.3, 0, CZ0, CZ1, 'x', .055, 4); world_uv(top.data, 'oak', 'x', (.42, .40))
for x in (CX0 + .04, CX1 - .28): oak(x, x + .24, CB, -.3, CZ0, CZ1 - .06, 'y')
oak(CX0 + .04, CX1 - .04, CB - .02, CB + .24, CZ0, CZ1 - .06, 'x'); inner0, inner1 = CX0 + .28, CX1 - .28; bays = 5; bw = (inner1 - inner0) / bays
for i in range(1, bays): x = inner0 + bw * i; oak(x - .1, x + .1, CB + .24, -.3, CZ0 + .04, CZ1 - (.62 if i == 3 else .1), 'y')
box(inner0, inner1, CB + .2, -.3, CZ0 + .04, CZ0 + .12, M['inside-n'], 0, 1, 'oak', 'x', **near)
# 中间两格是竖条推拉门
for i in (2, 3):
    x0 = inner0 + bw * i + (.1 if i == 2 else -.02); x1 = inner0 + bw * (i + 1) - (.1 if i == 3 else -.02); n = int((x1 - x0) / .155); z = CZ1 - .42 + (.09 if i == 2 else 0); oak(x0, x1, CB + .25, -.31, z - .08, z - .02, 'y', 0)
    for k in range(n):
        x = x0 + (k + .5) * (x1 - x0) / n; w = (x1 - x0) / n * .43; oak(x - w, x + w, CB + .25, -.31, z - .03, z + .06, 'y', .03, 2, skip='bud')
    px = x1 - .55 if i == 2 else x0 + .55; lathe([(0, .0), (.17, 0), (.17, .03), (.13, .03), (.12, -.02), (0, -.02)], M['dark-n'], (px, -2.3, z + .055), (0, 0, 1), 32, **near)
# 四条腿和横撑
for x, sx in ((CX0 + 1.3, -1), (CX1 - 1.3, 1)):
    for z, sz in ((CZ0 + .75, -.4), (CZ1 - .75, .7)): rod((x, CB, z), (x + sx * .28, FLOOR, z + sz * .28), .2, .125, M['oak-n'], 24, tex='oak', grain='y', **near)
    oak(x - .13, x + .13, CB - .26, CB - .02, CZ0 + .5, CZ1 - .5, 'z')
PROX = []
def shelf_of_lps(x0, x1, y, z, depth, m, group, axis='x', full=1.0):
    """一格唱片：每张只留书脊和上边，最后几张歪着靠过去。光照不逐张烘焙：整格共用一个方块（代理）的前、上、侧三面"""
    x, stop, xz, id_ = x0, x0 + (x1 - x0) * full, axis == 'x', len(PROX); H = 3.16; s = 1 if xz else -1; c = lambda a, b, q: (a, b, q) if xz else (q, b, a); PROX.append({})
    fr0, bk0 = z - .02 * s, z - depth * s; end = stop + (.35 if full < .99 else 0)
    corner = {0: ((x0, 0, fr0), (end, 0, fr0), (end, H, fr0), (x0, H, fr0)), 1: ((x0, H, fr0), (end, H, fr0), (end, H, bk0), (x0, H, bk0)), 2: ((end, 0, fr0), (end, 0, bk0), (end, H, bk0), (end, H, fr0))}
    for k, q in corner.items():
        pts = [c(a, y + b, d) for a, b, d in q]; o = quad(*pts, M['proxy'], group=group); PROX[id_][k] = [tuple(round(v, 3) for v in P(*c(a, y + b, d))) for a, b, d in q]; at_ = o.data.attributes.new('px', 'INT', 'FACE'); at_.data[0].value = id_ * 3 + k + 1
    while x < stop - .05:
        t = R.choice([.03, .034, .04, .055, .034]); h = 3.14 + R.uniform(-.02, .02); back = R.uniform(0, .09); k = R.randrange(64); tilt = 6 + (x - stop + .32) * 30 if full < .99 and x > stop - .32 else 0; ca, sa = math.cos(math.radians(tilt)), math.sin(math.radians(tilt)); f, bk = z - back * s, z - (back + depth) * s
        pt = lambda a, b, q: (x + (a - x) * ca + b * sa, b * ca - (a - x) * sa, q); u0, u1 = (k + .06) / 64, (k + .94) / 64; w = 1 / 64; e = t * .22; g = .012 * s; X = x + t
        bm = bmesh.new(); L = bm.loops.layers.uv.new('UVMap'); G = bm.loops.layers.uv.new('Light')
        def face(ps, uvs, side):
            fa = bm.faces.new([bm.verts.new(P(*c(p[0], y + p[1], p[2]))) for p in ps])
            for lo, uv, p in zip(fa.loops, uvs, ps):
                lo[L].uv = uv; q = (abs(p[2] - fr0) / depth) if side else 0; along = (p[0] - x0) / (end - x0); st = ((along, p[1] / H), (along, q), (q, p[1] / H))[side]; lo[G].uv = (id_ * 3 + side + min(.985, max(.015, st[0])), min(.985, max(.015, st[1])))
        face([pt(x, 0, f - g), pt(x + e, 0, f), pt(x + e, h, f), pt(x, h, f - g)], [(u0, 0), (u0 + .2 * w, 0), (u0 + .2 * w, 1), (u0, 1)], 0)
        face([pt(x + e, 0, f), pt(X - e, 0, f), pt(X - e, h, f), pt(x + e, h, f)], [(u0 + .2 * w, 0), (u1 - .2 * w, 0), (u1 - .2 * w, 1), (u0 + .2 * w, 1)], 0)
        face([pt(X - e, 0, f), pt(X, 0, f - g), pt(X, h, f - g), pt(X - e, h, f)], [(u1 - .2 * w, 0), (u1, 0), (u1, 1), (u1 - .2 * w, 1)], 0)
        face([pt(x, h, f - g), pt(X, h, f - g), pt(X, h, bk), pt(x, h, bk)], [(u0, .97), (u1, .97), (u1, .99), (u0, .99)], 1)
        if tilt or X >= stop - .05: face([pt(X, 0, f), pt(X, 0, bk), pt(X, h, bk), pt(X, h, f)], [(u0, .3)] * 4, 2)
        me = bpy.data.meshes.new('lp'); bm.to_mesh(me); bm.free(); v = R.uniform(.82, 1); add(me, 'lp', m, (v, v, v), 'lp', smooth=False); x += t + .004
for i, full in ((0, 1), (1, .8), (4, .93)): shelf_of_lps(inner0 + bw * i + (.12 if i else .02), inner0 + bw * (i + 1) - (.12 if i < 4 else .02), CB + .24, CZ1 - .32, 3.1, M['spine-n'], 'near', 'x', full)

# ---------- 地毯 ----------
rx0, rx1, rz0, rz1 = -4.6, 9.4, 6.2, 19.4
def rugf(u, v):
    x, z = rx0 + (rx1 - rx0) * u, rz0 + (rz1 - rz0) * v; e = min(u, 1 - u) * (rx1 - rx0), min(v, 1 - v) * (rz1 - rz0); h = .15 * min(1, min(e) / .12) ** .5; return (x + .05 * math.sin(z * 1.3), FLOOR + .005 + h + .012 * math.sin(x * 1.7) * math.sin(z * 1.1), z + .05 * math.sin(x * 1.1))
rug = sheet(rugf, 70, 66, M['wool'], flip=True, uv=lambda u, v: (u * 14 / 2.2, v * 13.2 / 2.2))
for v0 in (0, 1):                                                       # 两头的流苏
    for k in range(150):
        x = rx0 + (k + .5) / 150 * (rx1 - rx0); z = rz0 if v0 == 0 else rz1; s = -1 if v0 == 0 else 1; j = R.uniform(-.05, .05); w = .03; sheet(lambda u, v: (x + (u - .5) * 2 * w + j * v, FLOOR + .02 + .07 * (1 - v), z + s * (.55 * v - .02) + .05 * math.sin(x * 1.1)), 1, 2, M['wool'], flip=s > 0)

# ---------- 单人椅 ----------
turn = rot('y', 200); at = Matrix.Translation(P(6.7, FLOOR, 21.4)) @ turn; mark = len(bag)
w = 3.0
for s in (-1, 1):
    rod((s * w, 0, 2.5), (s * w, 5.15, 2.15), .14, .19, M['oak'], 20, tex='oak', grain='y'); rod((s * w, 0, -2.9), (s * w, 5.0, -2.1), .14, .19, M['oak'], 20, tex='oak', grain='y')
    tube([(s * w, 5.22, 2.75), (s * (w + .05), 5.3, 1.2), (s * (w + .02), 5.16, -.8), (s * w, 5.02, -2.5)], lambda t: .30 - .10 * abs(t - .25), M['oak'], 16, 8, .42, tex='oak', grain='z')
    rod((s * w, 2.35, 2.35), (s * w, 1.95, -2.7), .13, .13, M['oak'], 16, tex='oak', grain='z')
for y, z in ((2.45, 2.3), (1.95, -2.55), (4.6, -2.3)): rod((-w, y, z), (w, y, z), .15, .15, M['oak'], 16, tex='oak', grain='x')
rod((-w, 8.6, -4.0), (w, 8.6, -4.0), .16, .16, M['oak'], 16, tex='oak', grain='x')
for s in (-1, 1): rod((s * (w - .28), 1.9, -2.2), (s * (w - .28), 8.9, -4.1), .15, .13, M['oak'], 16, tex='oak', grain='y')
for k in range(7): x = -2.2 + k * .733; rod((x, 2.2, -2.45), (x, 8.6, -4.0), .075, .075, M['oak'], 10, tex='oak', grain='y')
cushion(5.4, 1.2, 4.9, M['cloth'], Matrix.Translation(P(0, 3.5, .1)) @ rot('x', 5), seed=1, puff=.75); cushion(5.4, 1.25, 5.8, M['cloth'], Matrix.Translation(P(0, 6.35, -2.55)) @ rot('x', 106.5) , seed=2)
cushion(3.6, 1.15, 2.5, M['linen'], Matrix.Translation(P(.2, 4.75, -1.0)) @ rot('x', 104), seed=3, puff=1.6, res=22)
for o in bag[mark:]: o.data.transform(at)

# ---------- 边几、落地灯 ----------
sx, sz = 12.2, 19.2; lathe([(0, 4.66), (1.55, 4.66), (1.6, 4.7), (1.6, 4.82), (1.55, 4.86), (0, 4.86)], M['oak'], (sx, FLOOR, sz), (0, 1, 0), 64, 'oak', 'x')
for k in range(3): a = k * math.tau / 3 + .4; rod((sx + math.cos(a) * .9, FLOOR + 4.66, sz + math.sin(a) * .9), (sx + math.cos(a) * 1.45, FLOOR, sz + math.sin(a) * 1.45), .12, .09, M['oak'], 16, tex='oak', grain='y')
ty = FLOOR + 4.86; box(sx - .75, sx + .55, ty, ty + .22, sz - .2, sz + .8, M['white'], .02, turn=rot('y', 14), tint=(.55, .28, .2)); box(sx - .65, sx + .5, ty + .22, ty + .38, sz - .15, sz + .72, M['white'], .02, turn=rot('y', -6), tint=(.9, .88, .82))
lathe([(0, .02), (.3, .02), (.36, .1), (.38, .8), (.36, .82), (.34, .78), (.32, .14), (0, .1)], M['clay'], (sx + .45, ty, sz - .75), (0, 1, 0), 36)
LX, LZ = 14.6, 22.6; lathe([(0, 0), (1.35, 0), (1.4, .04), (1.4, .16), (1.3, .2), (.1, .24), (0, .24)], M['dark'], (LX, FLOOR, LZ), n=56); rod((LX, FLOOR + .2, LZ), (LX, 7.4, LZ), .07, .07, M['brass'], 14)
lathe([(1.72, 5.2), (1.25, 8.2)], M['shade'], (LX, 0, LZ), n=64, angle=80); lathe([(1.24, 8.2), (1.71, 5.2)], M['shade'], (LX, 0, LZ), n=64, angle=80)
for k in range(3): a = k * math.tau / 3; rod((LX, 7.35, LZ), (LX + math.cos(a) * 1.38, 7.35, LZ + math.sin(a) * 1.38), .025, .025, M['brass'], 6, .005)
LAMP2 = (LX, 6.7, LZ)

# ---------- 右墙的唱片架 ----------
SX0, SX1, SZ0, SZ1, cell = WR - 3.75, WR - .16, 5.4, 19.8, 3.55
def so(x0, x1, y0, y1, z0, z1, g, **k): return oak(x0, x1, y0, y1, z0, z1, g, .025, 2, 'oak', 'far', **k)
for i in range(5): z = SZ0 + i * (cell + .05); so(SX0, SX1, FLOOR, FLOOR + 3 * (cell + .22) + .3, z - .11, z + .11, 'y')
for j in range(4): y = FLOOR + .25 + j * (cell + .22) - (.0 if j else .0); so(SX0 - .02, SX1, y - .22, y, SZ0 - .13, SZ0 + 4 * (cell + .05) + .13, 'z')
so(SX1 - .06, SX1, FLOOR, FLOOR + 3 * (cell + .22), SZ0, SZ0 + 4 * (cell + .05), 'z')
for j in range(3):
    for i in range(4):
        y = FLOOR + .25 + j * (cell + .22); z0 = SZ0 + i * (cell + .05) + .13; z1 = z0 + cell - .2; kind = {(2, 0): 'vase', (1, 3): 'box', (2, 2): 'half'}.get((j, i), 'lp')
        if kind in ('lp', 'half'): shelf_of_lps(z0, z1, y, SX0 + .28, 3.1, M['spine'], 'far', 'z', .55 if kind == 'half' else R.choice([1, 1, .94, .88]))
        if kind == 'vase': lathe([(0, 0), (.55, 0), (.95, .5), (1.05, 1.1), (.8, 1.75), (.34, 2.1), (.3, 2.45), (.4, 2.55), (.34, 2.55), (.26, 2.4), (0, 2.4)], M['clay'], (SX0 + 1.5, y, z0 + 1.2), n=48, angle=70); lathe([(0, 0), (.35, 0), (.55, .3), (.5, .7), (.3, .85), (.22, .84), (0, .8)], M['white'], (SX0 + 1.3, y, z0 + 2.7), n=40, angle=70)
        if kind == 'box':
            for k in range(3): box(SX0 + .4, SX1 - .3, y + k * 1.0, y + k * 1.0 + .94, z0 + .1, z1 - .15, M['linen'], .03, tex='cloth', tint=((.75, .72, .66), (.35, .4, .38), (.75, .72, .66))[k]); lathe([(0, 0), (.14, 0), (.14, .03), (.09, .03), (.09, .01), (0, .01)], M['brass'], (SX0 + .4, y + k + .47, (z0 + z1) / 2), (-1, 0, 0), 20)
        if kind == 'half':
            zz = z0 + 2.35
            for k, (t, c, h) in enumerate(((.26, (.72, .30, .2), 2.4), (.2, (.86, .82, .74), 2.2), (.3, (.23, .28, .32), 2.5), (.17, (.8, .62, .3), 2.05))): box(SX0 + .5, SX0 + 2.3, y, y + h, zz, zz + t, M['white'], .02, tint=c); zz += t + .01
ST = FLOOR + .25 + 3 * (cell + .22)
for k, (h, c, d) in enumerate(((.28, (.3, .34, .36), 2.4), (.22, (.86, .82, .74), 2.3), (.34, (.7, .42, .26), 2.1))): y = ST + sum((.28, .22, .34)[:k]); box(SX0 + .7, SX0 + .7 + d, y, y + h, SZ0 + 1, SZ0 + 1 + d * .78, M['white'], .02, tint=c, turn=rot('y', (4, -5, 9)[k]))
# 靠在架子上的一张小画
fr = rot('z', -9); box(SX1 - .75, SX1 - .55, ST, ST + 4.4, 13.2, 16.6, M['dark'], .02, turn=fr, about=(SX1 - .65, ST, 15)); a0 = quad((SX1 - .765, ST + .3, 16.3), (SX1 - .765, ST + .3, 13.5), (SX1 - .765, ST + 4.1, 13.5), (SX1 - .765, ST + 4.1, 16.3), M['art'], uv=lambda u, v: (.06 + u * .52, .1 + v * .85)); c = Matrix.Translation(P(SX1 - .65, ST, 15)); a0.data.transform(c @ fr @ c.inverted())

# ---------- 墙上的画 ----------
ax, ay, aw, ah = 1.2, 9.4, 9.2, 6.6
for x0, x1, y0, y1 in ((ax - aw / 2 - .16, ax - aw / 2, ay - ah / 2 - .16, ay + ah / 2 + .16), (ax + aw / 2, ax + aw / 2 + .16, ay - ah / 2 - .16, ay + ah / 2 + .16), (ax - aw / 2, ax + aw / 2, ay - ah / 2 - .16, ay - ah / 2), (ax - aw / 2, ax + aw / 2, ay + ah / 2, ay + ah / 2 + .16)): oak(x0, x1, y0, y1, WF, WF + .26, 'x' if x1 - x0 > 1 else 'y', .015)
quad((ax - aw / 2, ay - ah / 2, WF + .1), (ax + aw / 2, ay - ah / 2, WF + .1), (ax + aw / 2, ay + ah / 2, WF + .1), (ax - aw / 2, ay + ah / 2, WF + .1), M['art'], uv=lambda u, v: (u, v), **near)

# ---------- 吊灯：纸灯笼 ----------
GX, GY, GZ, GR = 4.4, 14.4, 6.8, 2.1; pts = []
for i in range(73):
    a = -math.pi / 2 + .16 + (math.pi - .32) * i / 72; rib = .028 * abs(math.sin(i * math.pi / 3)) ; pts.append(((GR + rib) * math.cos(a), GR * .93 * math.sin(a)))
lathe(pts, M['paper'], (GX, GY, GZ), n=72, angle=80); tube([(GX, GY + GR * .9, GZ), (GX, 17, GZ), (GX, CEIL, GZ)], .025, M['dark'], 8); lathe([(0, 0), (.42, 0), (.42, -.12), (.36, -.2), (0, -.2)][::-1], M['white'], (GX, CEIL, GZ), n=32)

# ---------- 绿植：窗边一盆橡皮树 ----------
PX, PZ = -12.4, .9; lathe([(0, 0), (1.15, 0), (1.25, .08), (1.6, 2.6), (1.62, 2.75), (1.5, 2.75), (1.42, 2.4), (0, 2.4)], M['white'], (PX, FLOOR, PZ), n=64, tint=(.93, .91, .87)); lathe([(0, 2.42), (1.43, 2.42)][::-1], M['soil'], (PX, FLOOR, PZ), n=32)
def leaf(base, direction, L, W, droop, tint, up=Vector((0, 1, 0))):
    d = Vector(direction).normalized(); s = d.cross(up).normalized(); n = s.cross(d).normalized(); b = Vector(base)
    def f(u, v):
        t = u; wd = W * (math.sin(math.pi * min(1, t ** .82)) ** .75) * (1 - .15 * t); q = (v - .5) * 2; bend = -droop * t * t * L; return b + d * (t * L * (1 - .12 * droop * t)) + n * (bend + .16 * W * abs(q) ** 1.5 + .03 * W * math.sin(t * 22 + q)) + s * (q * wd)
    return sheet(f, 9, 6, M['leaf'], tint=tint, uv=lambda u, v: (u, v), angle=100)
for si, (ox, oz, h, bx, bz) in enumerate(((0, .1, 9.6, -.8, .5), (.35, -.2, 7.4, 1.3, .9), (-.4, -.1, 6.2, -.6, -1.0), (.1, .5, 5.2, 1.0, 1.9))):
    b = Vector((PX + ox, FLOOR + 2.4, PZ + oz)); top_ = b + Vector((bx, h, bz)); mid = b.lerp(top_, .5) + Vector((-bx * .2, .2, -bz * .2)); tube([b, mid, top_], lambda t: .11 - .07 * t, M['clay'], 8, 8, tint=(.55, .42, .32)); n = int(h * 1.55)
    for k in range(n):
        t = .22 + .78 * (k + 1) / n; q = b.lerp(mid, t * 2) if t < .5 else mid.lerp(top_, t * 2 - 1); a = k * 2.4 + si; el = .15 + .95 * t ** 2; d = Vector((math.cos(a) * math.cos(el), math.sin(el), math.sin(a) * math.cos(el))); L = R.uniform(1.7, 2.35) * (1.05 - .35 * t); g = R.uniform(.75, 1.15); e = q + d * .35; tube([q, q.lerp(e, .5), e], .028, M['leaf'], 5, 2); leaf(e, d, L, L * .30, R.uniform(.12, .5), (g * R.uniform(.85, 1.2), g, g * .8))

# ---------- 窗帘 ----------
def drape(z0, z1, seed, m, x=WL + .95, amp=.26, full=8.0):
    r = random.Random(seed); ph = [r.uniform(0, 6.28) for _ in range(4)]; n = int((z1 - z0) * full)
    def f(u, v):
        z = z0 + (z1 - z0) * u; a = (z1 - z0) * u * 5.4; g = .55 + .45 * v; w = math.sin(a + ph[0] + .7 * math.sin(a * .31 + ph[1])) * amp * (1.15 - .35 * v) + .07 * math.sin(a * 2.1 + ph[2]) * (1 - v); return (x + w + .10 * math.sin(z * .5 + ph[3]) * (1 - v), FLOOR + .06 + (16.9 - FLOOR) * v, z + .10 * math.sin(a * .5 + ph[2]) * (1 - v))
    return sheet(f, n, 16, m, uv=lambda u, v: (u * (z1 - z0), v * 23.4), angle=100)
drape(.4, 8.2, 1, M['curtain']); drape(12.2, 19.6, 2, M['curtain'])
rod((WL + .95, 16.98, -.3), (WL + .95, 16.98, 20.3), .1, .1, M['brass'], 14)
for z in (-.35, 20.35): lathe([(0, -.18), (.12, -.14), (.17, 0), (.12, .14), (0, .18)], M['brass'], (WL + .95, 16.98, z), n=20)

print('物体', len(bag), '面', sum(len(o.data.polygons) for o in bag))
# ---------- 灯：分三次烘焙 ----------
def light(kind, loc, power, size=1, size_y=None, aim=None, col=(1, 1, 1)):
    l = bpy.data.lights.new('l', kind); l.energy = power; l.color = col
    if kind == 'AREA': l.shape = 'RECTANGLE'; l.size = size; l.size_y = size_y
    else: l.shadow_soft_size = size
    o = bpy.data.objects.new('l', l); bpy.context.collection.objects.link(o); o.location = P(*loc)
    if aim: o.rotation_euler = P(*aim).to_track_quat('-Z', 'Z').to_euler()
    return o
day = [light('AREA', (WL - .25, (Y0 + Y1) / 2, (Z0 + Z1) / 2), 6000, Z1 - Z0, Y1 - Y0, (1, -.18, 0))]
lamp = [light('POINT', (GX, GY, GZ), 3000, GR * .95)]
lamp2 = [light('POINT', LAMP2, 1000, .5), light('POINT', (LX, 7.0, LZ), 260, 1.7)]
def save_light(k, a):
    """按各自的满刻度开平方存成 8 位，刻度写进 room.json"""
    import json; np.save(f'{OUT}/{k}.npy', a.astype(np.float16)); top = float(np.percentile(a, 99.7)); v = np.sqrt(np.clip(a / top, 0, 1)); v += np.random.default_rng(1).uniform(-.5, .5, v.shape) / 255; Image.fromarray((np.clip(v, 0, 1) * 255 + .5).astype(np.uint8)).save(f'{OUT}/room-{k}.webp', quality=88, method=6); f = f'{OUT}/room.json'; j = json.load(open(f)) if os.path.exists(f) else {}; j[k] = round(top, 4); json.dump(j, open(f, 'w')); print(k, '满刻度', top, os.path.getsize(f'{OUT}/room-{k}.webp') // 1024, 'KB')
SETS = {'day': day, 'lamp': lamp, 'floor': lamp2}
sc = bpy.context.scene; sc.render.engine = 'CYCLES'; sc.cycles.device = 'CPU'; sc.cycles.samples = SPP; sc.cycles.max_bounces = 6; sc.cycles.diffuse_bounces = 6; sc.cycles.use_adaptive_sampling = False; sc.cycles.caustics_reflective = sc.cycles.caustics_refractive = False; sc.view_settings.view_transform = 'Standard'
w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True; w.node_tree.nodes['Background'].inputs[0].default_value = (0, 0, 0, 1)
def only(k):
    for n, ls in SETS.items():
        for l in ls: l.hide_render = n != k
def hide(names, on=True):
    for o in bag:
        if o.data.materials[0].name in names: o.hide_render = on

if os.environ.get('PREVIEW'):
    sc.render.resolution_x, sc.render.resolution_y = 960, 600; sc.cycles.samples = SPP; hide(['proxy', 'curtain', 'paper', 'outside', 'shade'])
    for l in day + lamp + lamp2: l.hide_render = False
    lamp[0].data.energy *= .3
    cam = bpy.data.objects.new('c', bpy.data.cameras.new('c')); cam.data.angle = math.radians(62); sc.collection.objects.link(cam); sc.camera = cam
    for i, (p, t) in enumerate((((1.5, 5.5, 14), (1.5, 0, 0)), ((-6, 7, 2), (10, 0, 22)), ((16, 9, 28), (-12, 0, 2)), ((1.8, -1, 13), (2, -2.5, 0)))):
        cam.location = P(*p); cam.rotation_euler = (P(*t) - P(*p)).to_track_quat('-Z', 'Y').to_euler(); sc.render.filepath = f"{os.environ['PREVIEW']}-{i}.png"; bpy.ops.render.render(write_still=True)
    sys.exit()

# 灯笼、灯罩、窗帘自己会发亮，不参加烘焙，单独留一组
glow = [o for o in bag if o.data.materials[0].name in ('curtain', 'paper', 'outside', 'shade')]
lps, near_, far_ = [o for o in bag if o['group'] == 'lp'], [o for o in bag if o['group'] == 'near'], [o for o in bag if o['group'] == 'far' and o not in glow]; lps = join(lps, 'lps'); groups = {'near': join(near_, 'near'), 'far': join(far_, 'far')}; glow = join(glow, 'glow')
bpy.ops.object.select_all(action='DESELECT')
for g in groups.values(): light_uv(g)
# 两组排进同一张图：左右各占一块，按表面积分
area = {k: sum(p.area for p in g.data.polygons) for k, g in groups.items()}; print('面积', area)
bpy.ops.object.select_all(action='DESELECT')
for g in groups.values(): g.select_set(True)
bpy.context.view_layer.objects.active = groups['far']; bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.uv.select_all(action='SELECT'); bpy.ops.uv.average_islands_scale(); bpy.ops.uv.pack_islands(margin=.0012, margin_method='FRACTION', rotate=True); bpy.ops.object.mode_set(mode='OBJECT')
os.makedirs(OUT, exist_ok=True)
glow.hide_render = lps.hide_render = True
if os.environ.get('DBG'):
    for n, g in groups.items(): a_ = g.data.attributes['px']; print(n, 'px', [(f.index, a_.data[f.index].value, tuple(round(x, 1) for x in f.normal), tuple(round(x, 1) for x in f.center)) for f in g.data.polygons if a_.data[f.index].value][:9])
    sys.exit()
# 唱片的光照坐标：按代理面排好的位置换算过去，再把代理面删掉
spot = {}
for g in groups.values():
    me = g.data; at_, uv = me.attributes['px'], me.uv_layers['Light']
    for f in me.polygons:
        if at_.data[f.index].value: spot[at_.data[f.index].value - 1] = {tuple(round(v, 3) for v in me.vertices[me.loops[i].vertex_index].co): uv.data[i].uv.copy() for i in f.loop_indices}
for d in lps.data.uv_layers['Light'].data:
    k = int(d.uv.x); s_, t_ = d.uv.x - k, d.uv.y; a, b, c, e = [min(spot[k].items(), key=lambda i: sum((m - n) ** 2 for m, n in zip(i[0], q)))[1] for q in PROX[k // 3][k % 3]]; d.uv = a.lerp(b, s_).lerp(e.lerp(c, s_), t_)
os.makedirs(OUT, exist_ok=True)
for k in SETS:
    only(k); img = bpy.data.images.new(k, RES, RES, float_buffer=True, alpha=True); img.generated_color = (0, 0, 0, 0)
    for m in bpy.data.materials:
        if not m.use_nodes: continue
        nt = m.node_tree; n = nt.nodes.get('bake') or nt.nodes.new('ShaderNodeTexImage'); n.name = 'bake'; n.image = img; nt.nodes.active = n
    sc.render.bake.use_clear = False; sc.render.bake.margin = 6
    for g, ob in groups.items():
        bpy.ops.object.select_all(action='DESELECT'); ob.select_set(True); bpy.context.view_layer.objects.active = ob
        bpy.ops.object.bake(type='DIFFUSE', pass_filter={'INDIRECT'} if g == 'near' and k == 'lamp' else {'DIRECT', 'INDIRECT'}, use_clear=False, margin=6)
    a = np.empty(RES * RES * 4, np.float32); img.pixels.foreach_get(a); a = a.reshape(RES, RES, 4)[::-1, :, :3].copy(); save_light(k, denoise(a))
for g in groups.values():
    bm = bmesh.new(); bm.from_mesh(g.data); i = [m.name for m in g.data.materials].index('proxy'); bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.material_index == i], context='FACES'); bm.to_mesh(g.data); bm.free(); g.data.attributes.remove(g.data.attributes['px'])
for o in (*groups.values(), glow, lps): o.select_set(True)
for g in (*groups.values(), lps): g.data.uv_layers.active = g.data.uv_layers['UVMap']; g.data.uv_layers['UVMap'].active_render = True
bpy.ops.export_scene.gltf(filepath=f'{OUT}/room.glb', export_format='GLB', use_selection=True, export_materials='EXPORT', export_image_format='NONE', export_vertex_color='ACTIVE', export_all_vertex_colors=False, export_normals=True, export_yup=True, export_apply=False)
print('完成', os.path.getsize(f'{OUT}/room.glb') // 1024, 'KB')
