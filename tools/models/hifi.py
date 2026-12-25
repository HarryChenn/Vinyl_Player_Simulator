"""书架音箱、功放、座钟，造型原创。用法：python hifi.py 字体.ttf 输出目录 [hifi] [clock]；环境变量 RES、SPP
音箱只做一只（网页摆两次），纸盆 cone 单独一个节点跟着低频动；功放的 knob 会转；钟的 hour / minute / second 是三根针。"""
import sys, os, math
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kit import *

FONT_FILE, OUT = sys.argv[1], sys.argv[2]; WHICH = sys.argv[3:] or ['hifi', 'clock']; RES = int(os.environ.get('RES', 1024)); SPP = int(os.environ.get('SPP', 32))
Z = (0, 0, 1)
# 正对人的面板：先平躺着做，再竖起来。平躺时 (x, 厚度, -高)
def upright(k): moved(k, rot('x', 90))
def front(x0, x1, h0, h1, z0, z1, m, rc=.05, rb=.02, cuts=(), fine=.008, **k): i = len(bag); o = plate(x0, x1, -h1, -h0, z0, z1, m, rc, rb, 4, cuts, fine, **k); upright(i); return o
hole = lambda x, h, r, a, b=9, n=96: ccut(x, -h, r, a, b, n)
slot = lambda x0, x1, h0, h1, a, b=9, rc=.02: bcut(x0, x1, -h1, -h0, a, b, rc)
hexes = lambda x, h, z, r, M: (lathe([(0, 0), (r, 0), (r, r * .35), (r * .8, r * .6), (0, r * .6)], M['steel'], (x, h, z), Z, 20, **g()), lathe([(0, 0), (r * .5, 0), (0, .001)], M['ink'], (x, h, z + r * .6 + .0006), Z, 6, **g()))

def post(x, h, z, c, M):
    """背面的接线柱：金属座，红黑色帽"""
    turned([(0, 0), (.07, 0), (.07, .02), (.03, .02), (.03, .05), (0, .05)], M['brass'], (x, h, z), (0, 0, -1), 28, .003); knurled([(0, .05), (.05, .05), (.055, .06), (.055, .12), (.045, .13), (0, .13)], M[c], (x, h, z), (0, 0, -1), 20, .005, (.055, .125))

def speaker(M):
    node('speaker'); W, H, D, y0 = .9, 2.96, 1.0, .06; wy, ty = 1.10, 2.32
    front(-W, W, y0, H, -D, .955, M['shell'], .05, .05, [hole(0, wy, .62, .60), hole(0, ty, .30, .70), hole(0, 2.32, .26, -2, -.86, 64), slot(-.36, .36, .34, 1.02, -2, -.955, .03)], .01, tex='walnut', grain='z')
    front(-W + .045, W - .045, y0 + .045, H - .045, .94, 1.0, M['baffle'], .03, .018, [hole(0, wy, .615, .5), hole(0, ty, .345, .5)], .008)
    # 低音：盆架、折环、八颗螺丝
    turned([(.60, .93), (.735, .93), (.735, 1.025), (.725, 1.04), (.655, 1.052), (.635, 1.045), (.60, 1.0)], M['rim'], (0, wy, 0), Z, 96, .006)
    for i in range(8): a = (i + .5) / 8 * math.tau; hexes(math.cos(a) * .69, wy + math.sin(a) * .69, 1.044, .021, M)
    lathe([(.632, 1.035), (.622, 1.045)] + [(.565 + math.cos(t) * .055, 1.035 + math.sin(t) * .052) for t in [i / 12 * math.pi for i in range(13)]] + [(.50, 1.03)], M['rubber'], (0, wy, 0), Z, 96, **g(), angle=60)
    lathe([(0, .62), (.62, .62), (.62, .66), (0, .66)], M['dark'], (0, wy, 0), Z, 48, **g())
    node('cone'); lathe([(.512, 1.036), (.49, 1.024), (.42, .985), (.32, .94), (.20, .90)], M['paper'], (0, wy, 0), Z, 96, **g(), angle=60)
    for r, z in ((.45, 1.0032), (.38, .9688), (.31, .9364)): lathe([(r + .008, z + .0035), (r + .003, z + .008), (r - .003, z + .006), (r - .008, z - .0035)], M['paper'], (0, wy, 0), Z, 96, **g(), angle=70)
    lathe([(.215, .905), (.205, .916), (.19, .925), (.15, .945), (.10, .96), (.05, .968), (0, .97)], M['cap'], (0, wy, 0), Z, 64, **g(), angle=60)
    # 高音：波导浅碟、丝膜球顶
    node('speaker'); turned([(.13, .90), (.345, .90), (.345, 1.004), (.335, 1.012), (.31, 1.008), (.255, .975), (.19, .945), (.145, .928)], M['guide'], (0, ty, 0), Z, 96, .003)
    lathe([(.148, .925), (.14, .938), (.128, .934)] + [(.126 * math.cos(t), .934 + .085 * math.sin(t)) for t in [i / 14 * math.pi / 2 for i in range(15)]], M['dome'], (0, ty, 0), Z, 64, **g(), angle=70)
    for i in range(4): a = (i + .5) / 4 * math.tau; hexes(math.cos(a) * .40, ty + math.sin(a) * .40, 1.0, .017, M)
    text('Bramble 5', 0, .25, 1.0012, .068, M['inkb'], 'front', space=1.05)
    # 背面：倒相孔、接线盒
    turned([(.18, 0), (.265, 0), (.25, .012), (.215, .0), (.195, -.03), (.185, -.10)][::-1], M['rubber'], (0, 2.32, -D), (0, 0, -1), 64, .003); lathe([(0, 0), (.26, 0), (.26, .01), (0, .01)], M['dark'], (0, 2.32, -.86), (0, 0, -1), 48, **g())
    front(-.36, .36, .34, 1.02, -.958, -.95, M['dark'], .03, 0, fine=0)
    for x, c in ((-.14, 'red'), (.14, 'dark')): post(x, .74, -.958, c, M)
    text('8 Ω   60 W', 0, .46, -.9595, .055, M['inkl'], 'back')
    for x in (-.68, .68):
        for z in (-.76, .76): turned([(0, 0), (.075, 0), (.09, .012), (.10, y0 + .005), (0, y0 + .005)], M['rubber'], (x, 0, z), n=32, b=.004)

def amp(M):
    node('amp'); hx, y0, y1, zf = 1.41, .12, .88, 1.06; my = .52
    vents = [bcut(-.78 + i * .11 - .024, -.78 + i * .11 + .024, z - .36, z + .36, y1 - .05, 2, .022) for i in range(15) for z in (-.56,)]
    plate(-hx, hx, -1.1, zf, y0, y1, M['shell'], .05, .035, 4, vents, .006, tex='walnut')
    plate(-.84, .84, -.95, -.17, y1 - .052, y1 - .048, M['dark'], 0, 0, 1, (), 0); plate(-hx + .03, hx - .03, -1.08, zf, .095, .125, M['dark'], .03, .005, 2, (), 0)
    win = slot(-1.40, .06, my - .235, my + .235, 1.09, 9, .03)
    front(-1.45, 1.45, .085, .925, 1.05, 1.14, M['face'], .03, .022, [win, hole(.92, my, .315, 1.125), hole(.36, .40, .06, 1.10, n=48)], .008)
    front(-1.40, .06, my - .235, my + .235, 1.0885, 1.0915, M['dark'], .03, 0, fine=0); front(-.685, -.655, my - .23, my + .23, 1.09, 1.128, M['dark'], 0, .004, fine=0)
    for x in (-1.36, 1.36):
        for h in (.165, .845): hexes(x, h, 1.14, .022, M)
    for i in range(11): a = 1.5 * math.pi * (.5 - i / 10); L = .04 if i % 5 else .065; k = len(bag); front(-.004, .004, .345, .345 + L, 1.1402, 1.1412, M['ink'], 0, 0, fine=0); moved(k, Matrix.Translation(P(.92, my, 0)) @ rot('z', math.degrees(a)))
    text('0', .64, .235, 1.1412, .05, M['ink'], 'front'); text('10', 1.21, .235, 1.1412, .05, M['ink'], 'front'); text('VOLUME', .92, .145, 1.1412, .042, M['ink'], 'front', space=1.15); text('POWER', .36, .235, 1.1412, .036, M['ink'], 'front', space=1.1); text('Bramble  A–20', -1.30, .185, 1.1412, .058, M['ink'], 'front', 'LEFT', space=1.05); text('STEREO AMPLIFIER', .055, .185, 1.1412, .036, M['ink'], 'front', 'RIGHT', space=1.15)
    # 电源拨杆、指示灯座、耳机孔
    turned([(0, 0), (.055, 0), (.055, .016), (.035, .024), (0, .024)], M['steel'], (.36, .40, 1.105), Z, 32, .003); rod((.36, .40, 1.12), (.36, .455, 1.235), .016, .021, M['steel'], 20, .008, **g()); turned([(.02, 0), (.034, 0), (.034, .008), (.024, .012), (.02, .006)], M['steel'], (.36, .66, 1.14), Z, 32, .002); lathe([(0, 0), (.021, 0), (.019, .008), (0, .012)], M['led'], (.36, .66, 1.139), Z, 24, **g())
    for x in (-1.15, 1.15):
        for z in (-.8, .78): turned([(0, 0), (.13, 0), (.15, .015), (.15, .035), (0, .035)], M['rubber'], (x, 0, z), n=40, b=.005); turned([(0, .035), (.165, .035), (.17, .045), (.16, .10), (0, .10)], M['rim'], (x, 0, z), n=56, b=.006)
    # 背面
    front(-1.30, 1.30, .17, .83, -1.115, -1.09, M['dark'], .02, .006)
    for i, x in enumerate((-.92, -.72, -.42, -.22)): post(x, .5, -1.115, 'red' if i % 2 else 'black', M)
    for j, x in enumerate((.12, .34, .56)):
        for h, c in ((.62, 'white'), (.40, 'red')): turned([(0, 0), (.055, 0), (.055, .012), (.042, .014), (.042, .07), (.028, .07), (.028, .02), (0, .02)], M['brass'], (x, h, -1.115), (0, 0, -1), 24, .002); turned([(.043, .014), (.052, .014), (.052, .026), (.043, .026)], M[c], (x, h, -1.115), (0, 0, -1), 24, .002)
        text(('PHONO', 'LINE', 'TAPE')[j], x, .74, -1.1165, .04, M['inkl'], 'back')
    front(.86, 1.12, .40, .62, -1.13, -1.11, M['black'], .0, .008); text('SPEAKERS', -.57, .70, -1.1165, .04, M['inkl'], 'back')
    node('knob'); k = len(bag); knurled([(0, 0), (.285, 0), (.285, .02), (.262, .026), (.262, .05), (.268, .056), (.268, .205), (.255, .225), (.235, .238), (.225, .234), (0, .234)], M['knob'], (.92, my, 1.115), Z, 110, .006, (.055, .206)); front(-.0085, .0085, .10, .225, .2342, .2352, M['ink'], 0, 0, fine=0); moved(len(bag) - 1 and k + 1, Matrix.Translation(P(.92, my, 1.115)))

def clock(M):
    """小座钟：头在 (0,1.4,0)，网页里再整体往后仰一点"""
    R, cy = .58, 1.4; node('stand'); turned([(0, 0), (.35, 0), (.36, .012), (.355, .045), (.33, .058), (.09, .066), (.055, .085), (0, .085)], M['rim'], (0, 0, 0), n=96, b=.006); turned([(0, .08), (.034, .08), (.034, .88), (0, .88)], M['rim'], (0, 0, -.03), n=32, b=.003); lathe([(0, 0), (.33, 0), (.33, .004), (0, .004)], M['rubber'], n=64, **g())
    node('head'); turned([(0, -.115), (.40, -.115), (.53, -.10), (.575, -.06), (R, 0), (R, .095), (.572, .118), (.555, .126), (.548, .12), (.54, .085), (.0, .085)], M['rim'], (0, cy, 0), Z, 128, .006); lathe([(.545, .0865), (0, .0865)], M['dial'], (0, cy, 0), Z, 96, **g())
    turned([(0, 0), (.06, 0), (.06, .05), (.045, .08), (0, .08)], M['rim'], (0, cy - R - .02, 0), n=32, b=.004)
    for x, h, r in ((-.18, 1.42, .05), (.18, 1.42, .05), (0, 1.15, .035)): knurled([(0, 0), (r, 0), (r, .04), (0, .045)], M['steel'], (x, h, -.112), (0, 0, -1), 30, .003, (.005, .036))
    for i in range(60):
        five = i % 5 == 0; k = len(bag); w, a, b = (.0085, .425, .505) if five else (.0028, .482, .505); front(-w, w, a, b, .0868, .0872, M['ink'], 0, 0, fine=0); moved(k, Matrix.Translation(P(0, cy, 0)) @ rot('z', -i * 6))
    for i in range(1, 13): a = i / 12 * math.tau; text(str(i), math.sin(a) * .365, cy + math.cos(a) * .365, .0872, .088, M['ink'], 'front')
    text('LOCAL TIME', 0, cy - .20, .0872, .026, M['ink'], 'front', space=1.2)
    lathe([(.546, .105), (.45, .125), (.32, .142), (.16, .152), (0, .155)], M['clear'], (0, cy, 0), Z, 96, **g(), angle=80)
    for n, z, L, t, w0, w1 in (('hour', .098, .27, .06, .021, .015), ('minute', .106, .43, .07, .015, .0095)): node(n); i = len(bag); plate(0, 0, 0, 0, 0, .006, M['hand'], 0, .0015, 1, (), 0, pts=[(-w0, t), (w0, t), (w1, -L), (-w1, -L)]); upright(i); moved(i, Matrix.Translation(P(0, cy, z))); lathe([(0, 0), (.03, 0), (.03, .006), (0, .006)], M['hand'], (0, cy, z), Z, 32, **g())
    node('second'); front(-.0032, .0032, cy - .12, cy + .455, .1145, .1165, M['sweep'], 0, 0, fine=0); front(-.009, .009, cy - .13, cy - .06, .1142, .1168, M['sweep'], .006, 0, fine=0); turned([(0, 0), (.021, 0), (.021, .008), (0, .010)], M['sweep'], (0, cy, .112), Z, 28, .002)

NAMES = 'shell baffle rim rubber dark black paper cap guide dome steel ink inkb inkl brass red white face knob led dial clear hand sweep'.split()
for w in WHICH:
    reset(); FONT.clear(); FONT['f'] = bpy.data.fonts.load(FONT_FILE); M = {n: mat(n) for n in NAMES}
    if w == 'hifi': speaker(M); amp(M); finish(OUT, w, RES, SPP, lambda n: 'amp' if n in ('amp', 'knob') else 'speaker')
    else: clock(M); finish(OUT, w, RES // 2, SPP, lambda n: 'clock' if n in ('head', 'stand') else '~hands')
