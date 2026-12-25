"""六台唱机，造型都是原创。用法：python turntables.py 字体.ttf 输出目录 [机型…]；环境变量 RES 遮蔽图边长、SPP 采样
每个能动的部件是一个节点（platter、arm、yoke、start、rpm33、cue、pitch、power、crank…），网页按名字接上动作。唱臂在自己的坐标里做：原点是支点，x 指向唱头。"""
import sys, os, math
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kit import *

FONT_FILE, OUT = sys.argv[1], sys.argv[2]; WHICH = sys.argv[3:] or ['direct', 'walnut', 'glass', 'case', 'auto', 'horn']; RES = int(os.environ.get('RES', 512)); SPP = int(os.environ.get('SPP', 32))
# 和网页里同一套尺寸
Y0, HALF, ARM_Y, PIVOT_DIST, ARM_LEN, BETA = 1.3, .011, .2, 2.15, 2.3, .37
PX, PZ, TOP = 1.75, -1.25, Y0 + HALF + ARM_Y; ang = lambda r: math.acos((PIVOT_DIST ** 2 + ARM_LEN ** 2 - r * r) / (2 * PIVOT_DIST * ARM_LEN)); BASE = math.atan2(-PZ, -PX); REST = BASE - ang(2.04)
CB, SB = math.cos(BETA), math.sin(BETA); NX, NZ = ARM_LEN - .52 * CB, -.52 * SB; DECK = 1.14
NAMES = 'body body2 alu steel satin black rubber dark wood felt glass brass leather cream grille gold white red ink inkl accent fader window lamp33 lamp45 lamp78 lampP lampZ w1 w2 w3 w4'.split()

# ---------- 唱臂 ----------
def cartridge(kind, M):
    """唱头：壳体、换针座、针杆、四根引线。原点在头壳根部，x 向前，针尖在 (.52, -.2, 0)"""
    if kind == 'coil':
        plate(.20, .50, -.085, .085, -.075, -.018, M['brass'], .02, .012, 3); plate(.23, .48, -.07, .07, -.135, -.07, M['black'], .03, .012, 3); lathe([(0, 0), (.03, 0), (.03, .01), (0, .01)], M['red'], (.355, -.105, .071), (0, 0, 1), 20, group=state['group'])
        rod((.44, -.128, 0), (.515, -.186, 0), .008, .006, M['steel'], 10, .002, **g())
    else:
        plate(.225, .495, -.085, .085, -.062, -.018, M['dark'], .012, .01, 3); plate(.24, .44, -.066, .066, -.12, -.055, M['dark'], .012, .01, 3)
        o = raw(prism([(0, 0), (.13, 0), (.158, .03), (.12, .082), (.02, .09), (0, .06)], -.052, .052, .008, 3), 'n'); me = bake_mods(o); bpy.data.objects.remove(o); me.transform(Matrix.Translation(P(.375, -.05, 0)) @ Matrix.Rotation(math.radians(90), 4, 'X') @ Matrix.Identity(4)); add(me, 'nose', M['accent'], None, state['group'], angle=40)
        for z in (-.0535, .0535): plate(.262, .35, z - .0006, z + .0006, -.1, -.072, M['inkl'], 0, 0, 1, fine=0)
        rod((.43, -.13, 0), (.518, -.188, 0), .0075, .005, M['steel'], 10, .002, **g())
    lathe([(0, 0), (.0022, .004), (.007, .02), (.007, .026), (0, .026)], M['steel'], (.52, -ARM_Y, 0), (0, 1, 0), 12, group=state['group'])
    for i, c in enumerate(('w1', 'w2', 'w3', 'w4')): z = (i - 1.5) * .036; tube([(.06, -.012, z * .6), (.12, -.05 - (i % 2) * .014, z), (.17, -.052, z * 1.1), (.235, -.045, z)], .0062, M[c], 7, 6, **g()); rod((.205, -.045, z), (.245, -.045, z), .0095, .0095, M['brass'], 8, .001, **g())

def shell(M, kind='slot', mat_='black'):
    """唱头壳：开槽减重，手指提片"""
    pts = [(-.05, -.05), (.10, -.098), (.485, -.098), (.505, -.08), (.505, .08), (.485, .098), (.10, .098), (-.05, .05)]
    cuts = [bcut(.17, .42, q - .012, q + .012, -.1, .1, .011) for q in (-.054, .054)] + ([ccut(.13, 0, .022, -.1, .1, 24)] if kind == 'slot' else [bcut(.12, .20, -.03, .03, -.1, .1, .028)])
    plate(0, 0, 0, 0, -.017, .012, M[mat_], 0, .006, 2, cuts, .004, pts=pts)
    for q in (-.054, .054): lathe([(0, 0), (.021, 0), (.021, .012), (.017, .016), (0, .016)], M['steel'], (.355, .012, q), (0, 1, 0), 20, group=state['group']); lathe([(0, 0), (.009, 0), (0, .001)], M['ink'], (.355, .0285, q), (0, 1, 0), 6, group=state['group'])
    tube([(.40, .006, -.09), (.43, .006, -.15), (.47, .012, -.215), (.485, .04, -.262)], lambda t: .014 - .004 * t, M['steel'], 12, 6, .55, **g())

def arm(kind, M, tube_='steel', shell_='black', weight='satin', cart='mm', r=.034):
    """yoke 只跟着转，arm 还会抬"""
    node('yoke'); ring = [(.150, -.028), (.186, -.028), (.186, .028), (.150, .028), (.150, -.028)]
    turned(ring, M['satin'], (0, 0, 0), (1, 0, 0), 72, .006)
    for s in (-1, 1): turned([(0, 0), (.03, 0), (.03, .035), (.022, .045), (0, .045)], M['steel'], (0, 0, s * .175), (0, 0, s), 24, .004); lathe([(0, 0), (.02, 0), (.02, .001), (0, .001)], M['dark'], (0, 0, s * .2205), (0, 0, s), 6, group='yoke')
    turned([(0, -.24), (.062, -.24), (.062, -.19), (.05, -.18), (.05, -.165), (.07, -.15), (0, -.14)], M['satin'], (0, 0, 0), n=40, b=.004)
    node('arm'); plate(-.075, .085, -.06, .06, -.062, .062, M['black'], .02, .014, 3)
    for s in (-1, 1): rod((0, 0, s * .055), (0, 0, s * .15), .012, .012, M['steel'], 12, .002, **g())
    if kind == 's': pts = [(.06, 0, 0), (.42, 0, .004), (.72, 0, .045), (1.02, 0, .035), (1.32, 0, -.10), (NX - .22 * CB, 0, NZ - .22 * SB), (NX, 0, NZ)]
    else: pts = [(.06, 0, 0), (NX * .5, 0, NZ * .5), (NX, 0, NZ)]
    tube(pts, r if kind == 's' else (lambda t: r * (1.12 - .2 * t)), M[tube_], 20, 12, **g()); turned([(0, 0), (r + .02, 0), (r + .02, .05), (r + .008, .07), (0, .07)], M['steel'], (.08, 0, 0), (1, 0, 0), 32, .004)
    # 平衡锤：后面滚花，前面是刻度环
    rod((-.62, 0, 0), (-.07, 0, 0), .03, .03, M['steel'], 20, .006, **g())
    if weight == 'satin':
        turned([(0, 0), (.13, 0), (.168, .012), (.168, .15), (.158, .16), (.158, .176), (.168, .186), (.168, .225), (0, .225)], M['satin'], (-.27, 0, 0), (-1, 0, 0), 72, .006); knurled([(.168, .02), (.1715, .022), (.1715, .14), (.168, .142)], M['satin'], (-.27, 0, 0), (-1, 0, 0), 110, .005, (.021, .141))
        turned([(.05, 0), (.155, 0), (.155, .034), (.05, .034)], M['black'], (-.232, 0, 0), (-1, 0, 0), 64, .004)
        for i in range(30):
            a = i / 30 * math.tau; L = .02 if i % 5 else .034; q = quad3((-.2495 + .0, math.cos(a) * .1556, math.sin(a) * .1556), (0, -math.sin(a) * .003, math.cos(a) * .003), (L * .45, 0, 0), M['inkl'])
    else: turned([(0, 0), (.12, 0), (.15, .02), (.15, .2), (.12, .22), (0, .22)], M[weight], (-.27, 0, 0), (-1, 0, 0), 64, .008); turned([(.149, .095), (.1535, .095), (.1535, .105), (.149, .105)], M['brass' if weight == 'black' else 'steel'], (-.27, 0, 0), (-1, 0, 0), 64, .002)
    k = len(bag); knurled([(0, -.05), (.046, -.05), (.056, -.04), (.056, .035), (.046, .045), (.04, .055), (0, .055)], M['steel' if kind == 's' else shell_], (0, 0, 0), (1, 0, 0), 36, .004, (-.04, .035)); shell(M, 'slot' if kind == 's' else 'pill', shell_); cartridge(cart, M)
    moved(k, Matrix.Translation(P(NX, 0, NZ)) @ rot('y', -math.degrees(BETA)))

def arm_base(M, y=DECK, disc='satin', ring='satin', r0=.45, ticks='ink'):
    node('static'); h = TOP - .24 - y
    turned([(0, 0), (r0, 0), (r0, h * .32), (r0 - .02, h * .36), (0, h * .36)], M[disc], (PX, y, PZ), n=96, b=.01)
    knurled([(.36, h * .36), (.36, h * .42), (.37, h * .44), (.37, h * .74), (.36, h * .76), (0, h * .76)], M[ring], (PX, y, PZ), teeth=140, depth=.005, band=(h * .435, h * .745)); turned([(0, h * .76), (.27, h * .76), (.27, h * .94), (.25, h * 1.0), (0, h)], M['satin'], (PX, y, PZ), n=72, b=.008)
    for i in range(24): a = i / 24 * math.tau; L = .03 if i % 4 else .05; strip_r(PX, PZ, r0 - .028 - L, r0 - .028, a, .004, y + h * .36 + .001, M[ticks])
    # 托住唱臂的升降片
    a0 = REST; q = [(PX + math.cos(a0 + d) * .47, TOP - .052, PZ + math.sin(a0 + d) * .47) for d in (-.34, -.1, .16, .42, .62)]; tube(q, .011, M['steel'], 10, 6, **g())
    for d in (-.1, .42): rod((PX + math.cos(a0 + d) * .47, y + .02, PZ + math.sin(a0 + d) * .47), (PX + math.cos(a0 + d) * .47, TOP - .05, PZ + math.sin(a0 + d) * .47), .015, .015, M['steel'], 14, .003, **g()); turned([(0, 0), (.035, 0), (.035, .03), (0, .03)], M['satin'], (PX + math.cos(a0 + d) * .47, y, PZ + math.sin(a0 + d) * .47), n=24, b=.004)

def arm_rest(M, y=DECK, post='black', clip='black'):
    node('static'); x, z = PX + math.cos(REST) * 1.02, PZ + math.sin(REST) * 1.02
    turned([(0, 0), (.055, 0), (.055, .03), (.03, .045), (.026, TOP - y - .1), (.034, TOP - y - .075), (0, TOP - y - .07)], M[post], (x, y, z), n=28, b=.004); k = len(bag)
    tube([(0, .062, -.056), (0, .02, -.056), (0, -.036, -.04), (0, -.052, 0), (0, -.036, .04), (0, .035, .056), (0, .075, .034)], .0125, M[clip], 10, 6, **g()); moved(k, Matrix.Translation(P(x, TOP - .008, z)) @ rot('y', -math.degrees(REST)))

def cue_lever(M, y=DECK, knob='black', x=2.32, z=-.98):
    node('static'); turned([(0, 0), (.075, 0), (.075, .035), (.062, .045), (0, .045)], M['satin'], (x, y, z), n=36, b=.005)
    node('cue'); turned([(0, -.055), (.04, -.055), (.04, .015), (.03, .025), (0, .025)], M['steel'], (x, 1.24, z), n=28, b=.004); tube([(x, 1.24, z + .02), (x, 1.245, z + .2), (x, 1.262, z + .36)], .0165, M['steel'], 12, 6, **g()); turned([(0, 0), (.03, 0), (.044, .03), (.044, .11), (.036, .125), (0, .127)], M[knob], (x, 1.258, z + .325), (0, .1, 1), 32, .006)

def spindle(M): turned([(0, 0), (.036, 0), (.036, .135), (.026, .155), (0, .162)], M['steel'], (0, Y0 - .01, 0), n=32, b=.004)
def adaptor(M):
    node('adaptor'); turned([(.037, 0), (.186, 0), (.186, .03), (.16, .046), (.06, .05), (.037, .05)], M['satin'], (0, Y0, 0), n=72, b=.004)
def mat_rings(M, r1, r0=.52, m='rubber', top=Y0, dip=.012, step=.105):
    """橡胶垫：一圈圈凸棱，中间给标芯让出凹处"""
    p = [(.038, -.03), (.038, -dip), (r0 - .02, -dip), (r0, -.002)]; r = r0
    while r + step < r1 - .03: p += [(r + .012, 0), (r + .03, 0), (r + .042, -.007), (r + step - .008, -.007)]; r += step
    lathe((p + [(r1 - .03, -.004), (r1 - .012, -.004), (r1, -.014), (r1, -.03)])[::-1], M[m], (0, top, 0), n=128, group=state['group'], angle=28)
def rear(M, y0=.32, y1=.62, z=-1.8, x=1.55, w=.85):
    """背面接口：一对莲花座、接地柱、电源口、铭牌"""
    plate(x - w / 2, x + w / 2, z - .012, z + .03, y0, y1, M['black'], .0, .006, 2, **g()); yc = (y0 + y1) / 2
    for i, c in enumerate(('red', 'white')): cx = x + .12 + i * .17; turned([(0, 0), (.062, 0), (.062, .012), (.045, .014), (.045, .075), (.03, .075), (.03, .02), (0, .02)], M['brass'], (cx, yc, z - .012), (0, 0, -1), 28, .003); turned([(.046, .014), (.056, .014), (.056, .028), (.046, .028)], M[c], (cx, yc, z - .012), (0, 0, -1), 28, .002)
    knurled([(0, 0), (.03, 0), (.045, .01), (.045, .05), (.03, .06), (0, .06)], M['brass'], (x - .08, yc, z - .012), (0, 0, -1), 28, .004, (.01, .05)); plate(x - .36, x - .2, z - .02, z, yc - .07, yc + .07, M['dark'], 0, .008, 2, [prism([(x - .335, -1.9), (x - .225, -1.9), (x - .225, z - .004), (x - .335, z - .004)], yc - .045, yc + .045)], .004)
    text('PHONO  OUT', x + .2, y1 - .035, z - .0135, .035, M['inkl'], 'back'); text('GND', x - .08, y1 - .035, z - .0135, .03, M['inkl'], 'back'); text('AC IN', x - .28, y1 - .035, z - .0135, .03, M['inkl'], 'back')

def feet(M, h, kind='iso', xs=(-1.42, 2.42), zs=(-1.42, 1.42), y=None):
    for x in xs:
        for z in zs:
            if kind == 'iso': turned([(0, 0), (.2, 0), (.235, .02), (.235, h * .36), (.215, h * .42), (.215, h * .5), (.25, h * .56), (.25, h * .9), (.235, h), (0, h)], M['rubber'], (x, 0, z), n=56, b=.008); knurled([(.25, h * .58), (.2545, h * .6), (.2545, h * .86), (.25, h * .88)], M['satin'], (x, 0, z), teeth=90, depth=.005, band=(h * .59, h * .87))
            elif kind == 'spun': turned([(0, 0), (.13, 0), (.15, .012), (.15, .035), (0, .035)], M['rubber'], (x, 0, z), n=48, b=.006); turned([(0, .035), (.2, .035), (.225, .05), (.21, h - .03), (.19, h), (0, h)], M['satin'], (x, 0, z), n=64, b=.01)
            else: turned([(0, 0), (.13, 0), (.16, .02), (.17, h), (0, h)], M['rubber'], (x, 0, z), n=36, b=.008)

def button(n, x, z, M, w=0, d=0, r=0, h=.065, m='satin', label='', y=DECK, ink='ink', size=.075):
    node(n)
    if w: plate(x - w / 2, x + w / 2, z - d / 2, z + d / 2, y - .02, y + h, M[m], .03, .014, 3); 
    else: turned([(0, -.02), (r, -.02), (r, h - .02), (r - .015, h), (r - .03, h), (r - .045, h - .006), (0, h - .006)], M[m], (x, y, z), n=56, b=.004)
    if label: text(label, x, y + h + .0015 - (0 if w else .006), z, size, M[ink])

# ---------- 六台 ----------
def direct(M):
    node('static'); cx = .5; well = 1.705
    plate(-1.71, 2.71, -1.755, 1.755, .2, .60, M['rubber'], .16, .05, 4, both=True); plate(-1.735, 2.735, -1.78, 1.78, .585, .70, M['dark'], .16, .02, 2)
    slot = bcut(2.30, 2.64, -.06, 1.50, DECK - .03, 2, .03); pocket = [bcut(-1.42 - .235, -1.42 + .235, 1.5 - .175, 1.5 + .175, DECK - .05, 2, .045)] + [bcut(1.12 + .27 * i - .115, 1.12 + .27 * i + .115, 1.575 - .09, 1.575 + .09, DECK - .04, 2, .03) for i in range(3)]
    plate(-1.76, 2.76, -1.805, 1.805, .685, DECK, M['body'], .13, .075, 6, [ccut(0, 0, well, DECK - .055, 2, 160), ccut(-1.40, -1.42, .205, DECK - .035, 2, 64), slot, *pocket], .012)
    # 台面分区：唱臂那一角压低一条线，四颗内六角螺丝
    for x, z in ((-1.62, -1.68), (2.62, -1.68), (2.62, 1.67), (-1.14, 1.70)): turned([(0, 0), (.032, 0), (.032, .006), (0, .006)], M['steel'], (x, DECK, z), n=24, b=.002); lathe([(0, 0), (.017, 0), (0, .0005)], M['ink'], (x, DECK + .0066, z), n=6, **g())
    for x in (-.95, 1.95): plate(x - .2, x + .2, -1.87, -1.79, .78, 1.06, M['black'], .0, .015, 3); plate(x - .14, x + .14, -1.885, -1.86, .84, 1.0, M['dark'], 0, .01, 2)
    feet(M, .22); rear(M, .3, .56, -1.755)
    turned([(0, 0), (.186, 0), (.186, .03), (.16, .046), (.055, .05), (.037, .046), (.037, .0)], M['satin'], (-1.40, DECK - .035, -1.42), n=72, b=.004)
    # 音高推杆：槽、刻度
    plate(2.315, 2.625, -.045, 1.485, DECK - .03, DECK - .012, M['black'], .02, .003, 1, [bcut(2.462, 2.478, .06, 1.38, DECK - .05, 2, .006)], 0)
    for i in range(-8, 9): z = .72 + i / 8 * .62; L = .075 if i % 4 == 0 else .05 if i % 2 == 0 else .03; strip(2.335, 2.335 + L, DECK - .0105, z - .0028, z + .0028, M['inkl']); strip(2.605 - L, 2.605, DECK - .0105, z - .0028, z + .0028, M['inkl'])
    for t, z in (('+8', 1.36), ('+4', 1.03), ('0', .72), ('−4', .41), ('−8', .08)): text(t, 2.225, DECK + .0015, z, .06, M['ink'])
    text('PITCH  ±8%', 2.47, DECK + .0015, 1.60, .052, M['ink'], space=1.1); text('START / STOP', -1.42, DECK + .0015, 1.268, .046, M['ink'], space=1.1); text('CUE', 2.32, DECK + .0015, -.42, .055, M['ink'], space=1.1); text('LIFT', 2.46, DECK + .0015, -.80, .038, M['ink']); text('STATIC LINE   D–33', 1.98, .92, 1.8065, .085, M['ink'], 'front', space=1.15); text('DIRECT DRIVE', -1.32, .92, 1.8065, .055, M['ink'], 'front', space=1.25)
    text('45', -1.40, DECK + .0015, -1.17, .05, M['ink'])
    for r, x in ((33, 1.12), (45, 1.39), (78, 1.66)): lathe([(0, 0), (.013, 0), (.012, .005), (0, .009)], M[f'lamp{r}'], (x, DECK, 1.435), n=16, **g())
    lathe([(0, 0), (.014, 0), (.013, .005), (0, .009)], M['lampZ'], (2.225, DECK, .80), n=16, **g())
    # 抗滑旋钮
    knurled([(0, 0), (.1, 0), (.105, .008), (.105, .062), (.095, .07), (0, .07)], M['satin'], (2.42, DECK, -1.46), teeth=60, depth=.005, band=(.007, .063)); strip(2.416, 2.424, DECK + .0715, -1.555, -1.49, M['ink'])
    for i in range(9): strip_r(2.42, -1.46, .125, .15 if i % 2 else .165, -math.pi * .95 + i / 8 * math.pi * .9, .003, DECK + .0015, M['ink'])
    arm_base(M); arm_rest(M); cue_lever(M)
    button('start', -1.42, 1.5, M, .43, .31, h=.03); 
    for i, r in enumerate((33, 45, 78)): button(f'rpm{r}', 1.12 + .27 * i, 1.575, M, .2, .15, h=.022, label=str(r))
    node('power'); turned([(0, 0), (.15, 0), (.15, .03), (0, .03)], M['satin'], (-1.55, DECK, 1.02), n=56, b=.006); knurled([(.112, .03), (.118, .036), (.118, .10), (.112, .106), (.104, .11), (.104, .19), (.09, .205), (0, .21)], M['satin'], (-1.55, DECK, 1.02), teeth=56, depth=.005, band=(.035, .101))
    k = len(bag); plate(.085, .125, -.045, .045, .115, .18, M['black'], .01, .008, 2); plate(.122, .1275, -.03, .03, .127, .168, M['lampP'], .004, 0, 1, fine=0); moved(k, Matrix.Translation(P(-1.55, DECK, 1.02)) @ rot('y', math.degrees(math.atan2(1.02, 1.55)))); text('ON  ·  OFF', -1.55, DECK + .0015, 1.215, .034, M['ink'])
    node('pitch'); plate(2.47 - .13, 2.47 + .13, .72 - .085, .72 + .085, DECK - .008, DECK + .07, M['fader'], .02, .02, 3, (), 0)
    for q in (-.06, -.045, -.03, .03, .045, .06): plate(2.355, 2.585, .72 + q - .004, .72 + q + .004, DECK + .066, DECK + .077, M['fader'], .002, .002, 1, (), 0)
    strip(2.36, 2.58, DECK + .0712, .715, .725, M['ink'])
    node('platter'); turned([(1.52, .0), (1.60, .0), (1.603, -.006), (1.597, -.012), (1.50, -.012)][::-1], M['alu'], (0, 1.283, 0), n=160, b=.003); turned([(1.45, 1.135), (1.672, 1.135), (1.676, 1.139), (1.668, 1.145)], M['alu'], (0, 0, 0), n=160, b=.002); turned([(0, 1.268), (1.53, 1.268), (1.53, 1.283)], M['alu'], n=128, b=.003); mat_rings(M, 1.51); spindle(M); adaptor(M)
    arm('s', M)

def walnut(M):
    node('static'); y0 = .26
    plate(-1.75, 2.75, -1.8, 1.8, y0, DECK, M['wood'], .32, .045, 5, [ccut(0, 0, 1.66, DECK - .06, 2, 160), ccut(PX, PZ, .5, DECK - .02, 2, 72)], .014, 'walnut', 'x', off=(.18, .43)); plate(-1.752, 2.752, -1.802, 1.802, .485, .505, M['brass'], .322, .002, 1, fine=0)
    turned([(0, 0), (1.655, 0), (1.655, .003), (0, .003)], M['dark'], (0, DECK - .06, 0), n=128, b=.001); feet(M, y0, 'spun'); rear(M, .55, .85, -1.8)
    text('ORCHARD  No. 2', 2.28, DECK + .0015, 1.62, .062, M['inkl'], space=1.15)
    for x, z, t in ((-1.42, 1.72, 'START'), (1.12, 1.72, '33'), (1.39, 1.72, '45')): text(t, x, DECK + .0015, z, .042, M['inkl'], space=1.1)
    for r, x in ((33, 1.12), (45, 1.39)): lathe([(0, 0), (.012, 0), (.011, .005), (0, .008)], M[f'lamp{r}'], (x, DECK, 1.43), n=16, **g())
    arm_base(M, DECK - .02, 'black', 'black', .47, 'inkl'); arm_rest(M); cue_lever(M, knob='wood')
    button('start', -1.42, 1.5, M, r=.16, h=.10); node('start'); knurled([(.16, .02), (.1635, .023), (.1635, .065), (.16, .068)], M['satin'], (-1.42, DECK, 1.5), teeth=80, depth=.004, band=(.022, .066)); lathe([(0, 0), (.012, 0), (0, .001)], M['ink'], (-1.42, DECK + .095, 1.40), n=16, **g())
    for r, x in ((33, 1.12), (45, 1.39)): button(f'rpm{r}', x, 1.575, M, r=.085, h=.045)
    node('platter'); turned([(0, -.13), (1.5, -.13), (1.54, -.12), (1.565, -.09), (1.565, -.02), (1.55, 0), (1.53, 0), (1.53, -.02), (0, -.02)], M['alu'], (0, 1.292, 0), n=160, b=.008); turned([(1.5655, -.078), (1.5685, -.074), (1.5685, -.066), (1.5655, -.062)], M['black'], (0, 1.292, 0), n=160, b=.001); turned([(.038, -.02), (.038, 0), (1.515, 0), (1.522, -.006), (1.522, -.02)][::-1], M['felt'], (0, Y0, 0), n=128, b=.004, tex='wool'); spindle(M); adaptor(M)
    arm('straight', M, 'black', 'black', 'black', r=.03)

def glass(M):
    node('static'); y0 = .86
    plate(-1.75, 2.75, -1.8, 1.8, y0, DECK, M['body'], .42, .05, 6, [ccut(0, 0, .72, DECK - .05, 2, 96)], .012)
    for x, z in ((-1.3, -1.38), (2.3, -1.38), (-1.3, 1.38), (2.3, 1.38)): turned([(0, 0), (.15, 0), (.17, .012), (.17, .05), (0, .05)], M['rubber'], (x, 0, z), n=48, b=.006); turned([(0, .05), (.235, .05), (.245, .07), (.13, .42), (.115, .55), (.15, y0 - .04), (.19, y0), (0, y0)], M['satin'], (x, 0, z), n=72, b=.012)
    k = len(bag); rear(M, .92, 1.09, -1.8, 1.55, .85)
    # 电机和皮带露在外面
    mx, mz = -1.52, -1.2; turned([(0, 0), (.24, 0), (.24, .03), (.22, .04), (0, .04)], M['satin'], (mx, DECK, mz), n=64, b=.006); turned([(0, .04), (.105, .04), (.12, .05), (.105, .068), (.105, .094), (.12, .112), (.105, .122), (0, .126)], M['steel'], (mx, DECK, mz), n=48, b=.004)
    R1, R2, D = 1.563, .107, math.hypot(mx, mz); b = math.asin((R1 - R2) / D); a = math.atan2(mz, mx); y = DECK + .081; path = []
    for i in range(97): t = a + math.pi / 2 - b + (math.pi + 2 * b) * i / 96; path.append((math.cos(t) * R1, y, math.sin(t) * R1))
    for i in range(17): t = a - math.pi / 2 + b + (math.pi - 2 * b) * i / 16; path.append((mx + math.cos(t) * R2, y, mz + math.sin(t) * R2))
    path.append(path[0]); bm = bmesh.new(); rg = [(bm.verts.new(P(x, y - .016, z)), bm.verts.new(P(x, y + .016, z))) for x, y, z in path]
    for A, B in zip(rg, rg[1:]): bm.faces.new([A[0], B[0], B[1], A[1]])
    me = bpy.data.meshes.new('belt'); bm.to_mesh(me); bm.free(); o = add(me, 'belt', M['rubber'], None, 'static', angle=60); s = o.modifiers.new('s', 'SOLIDIFY'); s.thickness = .008; s.offset = 0; bake_mods(o)
    turned([(0, 0), (.62, 0), (.62, .015), (.5, .03), (.2, .03), (.2, .06), (0, .06)], M['satin'], (0, DECK - .05, 0), n=96, b=.006)
    text('Halo', 2.28, DECK + .0015, 1.55, .13, M['ink'])
    for x, t in ((-1.42, 'START'), (1.12, '33'), (1.39, '45')): text(t, x, DECK + .0015, 1.72, .04, M['ink'], space=1.1)
    for r, x in ((33, 1.12), (45, 1.39)): lathe([(0, 0), (.012, 0), (.011, .005), (0, .008)], M[f'lamp{r}'], (x, DECK, 1.43), n=16, **g())
    arm_base(M, DECK, 'satin', 'satin', .42); arm_rest(M, post='satin', clip='dark'); cue_lever(M, knob='satin')
    button('start', -1.42, 1.5, M, r=.15, h=.06)
    for r, x in ((33, 1.12), (45, 1.39)): button(f'rpm{r}', x, 1.575, M, r=.085, h=.04)
    node('platter'); turned([(0, -.125), (1.55, -.125), (1.56, -.115), (1.56, -.012), (1.55, -.002), (0, -.002)], M['glass'], (0, 1.29, 0), n=160, b=.006); turned([(0, -.07), (.6, -.07), (.6, 0), (0, 0)], M['satin'], (0, 1.164, 0), n=96, b=.006); turned([(.038, -.012), (.038, 0), (1.5, 0), (1.505, -.004), (1.505, -.012)][::-1], M['felt'], (0, Y0, 0), n=128, b=.003, tex='wool'); spindle(M); adaptor(M)
    arm('straight', M, 'white', 'white', 'satin', 'coil', r=.029)

def case(M):
    node('static'); y0, yt = .13, 1.07; x0, x1, z0, z1 = -1.8, 2.8, -1.85, 1.85
    plate(x0, x1, z0, z1, y0, yt, M['leather'], .16, .06, 5, [bcut(x0 + .1, x1 - .1, z0 + .1, z1 - .1, yt - .04, 3, .08)], .01); plate(x0 + .105, x1 - .105, z0 + .105, z1 - .105, yt - .045, DECK, M['cream'], .08, .02, 3, [ccut(0, 0, 1.42, DECK - .04, 2, 128), ccut(PX, PZ, .42, DECK - .02, 2, 64)], .008)
    feet(M, y0 + .02, 'plain', (-1.45, 2.45), (-1.5, 1.5))
    # 前面：网布喇叭、提手、搭扣、包角、走线
    for x in (-.75, 1.75):
        plate(x - .74, x + .74, z1 - .012, z1 + .022, .28, .9, M['cream'], 0, .012, 3, fine=.004)
        for i in range(29):
            for j in range(11): lathe([(0, 0), (.0155, 0), (0, .0008)], M['ink'], (x - .644 + i * .046, .36 + j * .046, z1 + .0225), (0, 0, 1), 10, group='static')
    for s in (-1, 1): turned([(0, 0), (.075, 0), (.075, .02), (.045, .035), (.045, .06), (0, .06)], M['gold'], (.5 + s * .3, .66, z1), (0, 0, 1), 28, .004)
    tube([(.2, .64, z1 + .05), (.2, .5, z1 + .10), (.27, .4, z1 + .13), (.5, .37, z1 + .14), (.73, .4, z1 + .13), (.8, .5, z1 + .10), (.8, .64, z1 + .05)], lambda t: .034 + .022 * math.sin(t * math.pi), M['leather'], 16, 10, .72, **g())
    for x in (-1.66, 2.66): plate(x - .07, x + .07, z1 - .005, z1 + .035, .78, 1.02, M['gold'], 0, .012, 2); plate(x - .045, x + .045, z1 + .02, z1 + .055, .83, .93, M['gold'], 0, .012, 2)
    for x, sx in ((x0, 1), (x1, -1)):
        for z, sz in ((z0, 1), (z1, -1)):
            for y, sy in ((y0, 1),): lathe([(.0, 0), (.13, .0), (.15, .02), (.145, .09), (.13, .11)], M['gold'], (x + sx * .115, y - .012, z + sz * .115), n=40, group='static', angle=60)
    # 走线
    for i in range(92): x = x0 + .2 + i * (x1 - x0 - .4) / 91; plate(x - .014, x + .014, z1 + .0005, z1 + .006, .985, .995, M['inkl'], 0, 0, 1, fine=0)
    # 箱盖：翻开靠后，里面是绒布和松紧袋
    k = len(bag); plate(x0, x1, -.5, 0, 0, 3.42, M['leather'], .06, .05, 4, [prism(outline(x0 + .1, x1 - .1, -.42, .5, .02, 2), .1, 3.32)], .012)
    plate(x0 + .1, x1 - .1, -.44, -.40, .1, 3.32, M['cream'], 0, .004, 1, fine=0); plate(x0 + .5, x1 - .5, -.40, -.375, .35, 2.6, M['felt'], 0, .01, 2, fine=0); tube([(x0 + .5, 2.6, -.36), (.5, 2.55, -.32), (x1 - .5, 2.6, -.36)], .035, M['cream'], 12, 10, .5, **g())
    moved(k, Matrix.Translation(P(0, yt + .02, z0 + .02)) @ rot('x', -12)); 
    for x in (-.9, 1.9): rod((x - .22, yt + .015, z0 - .01), (x + .22, yt + .015, z0 - .01), .035, .035, M['gold'], 16, .004, **g())
    for x, t in ((-1.42, 'ON'), (1.12, '33'), (1.39, '45'), (1.66, '78')): text(t, x, DECK + .0015, 1.70 if t == 'ON' else 1.695, .045, M['ink'])
    text('Picnic', 2.36, DECK + .0015, .9, .15, M['ink'], turn=90)
    for r, x in ((33, 1.12), (45, 1.39), (78, 1.66)): lathe([(0, 0), (.012, 0), (.011, .005), (0, .008)], M[f'lamp{r}'], (x, DECK, 1.435), n=16, **g())
    arm_base(M, DECK - .02, 'cream', 'gold', .36); arm_rest(M, post='cream', clip='cream'); cue_lever(M, knob='cream')
    button('start', -1.42, 1.5, M, r=.15, h=.09, m='gold'); node('start'); turned([(0, 0), (.105, 0), (.105, .008), (0, .012)], M['cream'], (-1.42, DECK + .084, 1.5), n=40, b=.003)
    for r, x in ((33, 1.12), (45, 1.39), (78, 1.66)): button(f'rpm{r}', x, 1.575, M, r=.08, h=.045, m='gold')
    node('platter'); turned([(0, -.13), (1.29, -.13), (1.325, -.11), (1.325, -.02), (1.31, 0), (1.285, 0), (1.285, -.02), (0, -.02)], M['alu'], (0, 1.295, 0), n=128, b=.008); mat_rings(M, 1.275, .52, 'rubber'); spindle(M); adaptor(M)
    arm('straight', M, 'cream', 'cream', 'cream', r=.036)

def auto(M):
    node('static'); y0 = .2
    for s, a, b in ((0, -1.76, -1.62), (1, 2.62, 2.76)): plate(a, b, -1.78, 1.78, y0, 1.12, M['wood'], .012, .02, 3, (), .006, 'walnut', 'z', off=(.3 * s, .2))
    plate(-1.62, 2.62, -1.76, 1.60, y0, .86, M['dark'], .01, .01, 2); plate(-1.62, 2.62, -1.76, 1.76, .84, DECK, M['body2'], .015, .02, 3, [ccut(0, 0, 1.655, DECK - .05, 2, 160)], .008)
    # 前面板：一条斜切的银色面板，拨杆在上面
    plate(-1.62, 2.62, 1.60, 1.785, y0 + .04, DECK - .002, M['alu'], .0, .025, 4, (), .004); feet(M, y0, 'plain'); rear(M, .32, .6, -1.76)
    for x in (-.95, 1.95): plate(x - .16, x + .16, -1.83, -1.75, .9, 1.1, M['black'], 0, .012, 2)
    text('AUTOMATIC  TURNTABLE', 1.96, .66, 1.7865, .06, M['ink'], 'front', space=1.2); text('Meridian', -1.18, .66, 1.7865, .13, M['ink'], 'front'); strip_f(-1.5, 2.5, .53, .536, 1.7865, M['ink'])
    for x, t in ((-1.42, 'PLAY / CUT'), (1.12, '33'), (1.39, '45'), (2.32, 'CUE')): text(t, x, DECK + .0015, {'CUE': -.42}.get(t, 1.33 if x < 0 else 1.40), .042, M['ink'], space=1.1)
    for r, x in ((33, 1.12), (45, 1.39)): lathe([(0, 0), (.012, 0), (.011, .005), (0, .008)], M[f'lamp{r}'], (x, DECK, 1.455), n=16, **g())
    for i in range(3): knurled([(0, 0), (.055, 0), (.06, .006), (.06, .04), (.052, .046), (0, .046)], M['satin'], (2.42, DECK, -.1 + i * .3), teeth=36, depth=.004, band=(.005, .041)); text(('SIZE', 'REPEAT', 'SPEED')[i], 2.42, DECK + .0015, .01 + i * .3, .032, M['ink'])
    arm_base(M, DECK, 'satin', 'satin', .43); arm_rest(M); cue_lever(M)
    button('start', -1.42, 1.5, M, .34, .13, h=.075); 
    for r, x in ((33, 1.12), (45, 1.39)): button(f'rpm{r}', x, 1.575, M, .16, .10, h=.05)
    node('platter'); turned([(0, -.13), (1.54, -.13), (1.565, -.11), (1.565, -.02), (1.55, 0), (1.53, 0), (1.53, -.02), (0, -.02)], M['alu'], (0, 1.292, 0), n=160, b=.008)
    for j in range(3): turned([(1.565, -.1 + j * .026), (1.569, -.097 + j * .026), (1.569, -.085 + j * .026), (1.565, -.082 + j * .026)], M['black'], (0, 1.292, 0), n=160, b=.001)
    mat_rings(M, 1.51); spindle(M); adaptor(M); arm('s', M, r=.031)

def horn(M):
    node('static')
    W = lambda x0, x1, z0, z1, a, b, rc=.05, rb=.03, cuts=(), gr='x', o=None: plate(x0, x1, z0, z1, a, b, M['wood'], rc, rb, 4, cuts, .01, 'walnut', gr, off=o)
    W(-1.95, 2.95, -2.0, 2.0, .08, .24, .06, .05); W(-1.86, 2.86, -1.91, 1.91, .22, .33, .05, .05); W(-1.75, 2.75, -1.8, 1.8, .3, .98, .04, .02, o=(.1, .3)); W(-1.86, 2.86, -1.91, 1.91, .96, 1.05, .05, .04); W(-1.80, 2.80, -1.85, 1.85, 1.03, DECK, .05, .035, [ccut(0, 0, 1.63, DECK - .04, 2, 128)], o=(.5, .15))
    feet(M, .1, 'plain', (-1.6, 2.6), (-1.6, 1.6))
    # 四角圆柱、四面嵌线
    for x in (-1.70, 2.70):
        for z in (-1.75, 1.75): lathe([(.0, .33), (.10, .33), (.11, .35), (.11, .38), (.075, .41), (.085, .5), (.095, .65), (.085, .8), (.075, .88), (.11, .91), (.11, .94), (.10, .96), (0, .96)], M['wood'], (x, 0, z), n=36, tex='walnut', group='static', angle=60)
    for a, b in ((-1.45, .4), (.6, 2.45)): plate(a, b, 1.795, 1.83, .42, .86, M['wood'], .0, .02, 3, [prism([(a + .09, 1.81), (b - .09, 1.81), (b - .09, 2), (a + .09, 2)], .51, .77)], .008, 'walnut', 'x')
    plate(.32, .68, 1.80, 1.822, .56, .72, M['brass'], 0, .01, 2); text('SERENADE', .5, .64, 1.8235, .055, M['ink'], 'front', space=1.1)
    for x, t in ((-1.42, 'START'), (1.12, '78')): text(t, x, DECK + .0015, 1.70, .042, M['inkl'], space=1.1)
    lathe([(0, 0), (.012, 0), (.011, .005), (0, .008)], M['lamp78'], (1.12, DECK, 1.43), n=16, **g())
    # 喇叭：十瓣，口沿起伏，瓣间有棱
    k = len(bag); N = 10; prof = [(.095, 0), (.105, .3), (.13, .6), (.19, .9), (.30, 1.2), (.47, 1.5), (.74, 1.82), (1.12, 2.1), (1.50, 2.28), (1.72, 2.34)]
    def hf(u, v):
        t = v * (len(prof) - 1); i = min(int(t), len(prof) - 2); q = spl(prof, i, t - i); a = u * math.tau; s = smoothstep(q[1], .9, 2.3); seam = abs(math.cos(a * N / 2)); r = q[0] * (1 + s * (.055 * (1 - (1 - seam) ** 2) ) - s * .05 * (seam < .05)); lip = s * .10 * (seam ** .8 - .5); return (math.cos(a) * r, q[1] + lip, math.sin(a) * r)
    for d, fl in ((0, False), (.012, True)): sheet(lambda u, v: (lambda p: (p[0] * (1 + d * .3), p[1] - d, p[2] * (1 + d * .3)))(hf(u, v)), N * 16, 44, M['brass'], flip=not fl, group='static', angle=50)
    tube([hf(i / 160, 1) for i in range(161)], .016, M['brass'], 8, 1, **g())
    for y, r in ((.02, .115), (.42, .125)): turned([(r - .02, 0), (r + .012, 0), (r + .012, .05), (r - .02, .05)], M['steel'], (0, y, 0), n=40, b=.008)
    E = Matrix.Translation(P(1.72, 2.0, -1.55)) @ (rot('x', math.degrees(.62)) @ rot('z', math.degrees(.42))); moved(k, E)
    tube([(1.75, DECK - .02, -1.66), (1.78, 1.45, -1.80), (1.76, 1.75, -1.72), (1.72, 2.02, -1.54)], lambda t: .125 - .025 * t, M['brass'], 24, 12, **g()); turned([(0, 0), (.3, 0), (.3, .03), (.2, .06), (.16, .10), (0, .1)], M['brass'], (1.75, DECK, -1.62), n=64, b=.01); arm_base(M, DECK, 'brass', 'brass', .33); arm_rest(M, post='brass', clip='brass'); cue_lever(M, knob='wood')
    button('start', -1.42, 1.5, M, r=.13, h=.07, m='brass'); button('rpm78', 1.12, 1.575, M, r=.085, h=.045, m='brass')
    node('crank'); turned([(0, 0), (.1, 0), (.1, .03), (.05, .05), (.038, .06), (.038, .3), (0, .3)], M['brass'], (2.76, .66, .5), (1, 0, 0), 32, .006); tube([(3.03, .66, .5), (3.10, .62, .5), (3.12, .5, .5), (3.12, .15, .5), (3.14, .05, .5), (3.22, .02, .5)], .034, M['steel'], 14, 8, **g()); turned([(0, 0), (.05, 0), (.075, .05), (.08, .15), (.07, .26), (.05, .30), (0, .31)], M['wood'], (3.2, .02, .5), (1, 0, 0), 36, .01, tex='walnut')
    node('platter'); turned([(0, -.12), (1.5, -.12), (1.55, -.10), (1.55, -.03), (1.535, -.008), (0, -.008)], M['steel'], (0, 1.29, 0), n=160, b=.008); turned([(.038, -.015), (.038, 0), (1.52, 0), (1.53, -.006), (1.53, -.015)][::-1], M['felt'], (0, Y0, 0), n=128, b=.004, tex='wool'); spindle(M); adaptor(M)
    # 音臂是一根往前渐细的铜管，头上是带振膜的音头
    node('yoke'); turned([(0, -.24), (.13, -.24), (.13, -.10), (.11, -.07), (0, -.07)], M['brass'], n=48, b=.008)
    node('arm'); lathe([(0, -.13), (.09, -.10), (.125, 0), (.09, .10), (0, .13)], M['brass'], n=40, group='arm', angle=80); tube([(0, .0, 0), (.35, .05, .0), (.9, .055, .02), (1.4, .03, -.03), (NX - .12, 0, NZ - .07), (NX + .05, -.0, NZ + .02)], lambda t: .10 - .045 * t, M['brass'], 24, 10, **g()); rod((-.34, 0, 0), (-.06, 0, 0), .05, .05, M['steel'], 20, .01, **g()); turned([(0, 0), (.12, 0), (.14, .02), (.14, .15), (.1, .18), (0, .18)], M['brass'], (-.22, 0, 0), (-1, 0, 0), 56, .01)
    k = len(bag); turned([(0, -.06), (.17, -.06), (.205, -.045), (.205, .03), (.18, .045), (.165, .02), (.10, .014), (.03, .03), (0, .034)], M['steel'], (.33, .03, 0), (0, 0, 1), 72, .006); turned([(0, 0), (.02, 0), (.02, .02), (0, .024)], M['brass'], (.33, .03, .032), (0, 0, 1), 20, .003)
    tube([(.33, .03, .07), (.38, -.02, .075), (.46, -.115, .04), (.485, -.145, 0)], .011, M['steel'], 10, 6, **g()); turned([(0, 0), (.026, 0), (.026, .06), (0, .06)], M['steel'], (.475, -.12, 0), (.6, -.8, 0), 20, .004); rod((.49, -.14, 0), (.52, -ARM_Y, 0), .009, .002, M['steel'], 10, .001, **g()); moved(k, Matrix.Translation(P(NX, 0, NZ)) @ rot('y', -math.degrees(BETA)))

def smoothstep(x, a, b): t = min(1, max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t)
def spl(p, i, t):
    a, b, c, d = p[max(i - 1, 0)], p[i], p[i + 1], p[min(i + 2, len(p) - 1)]; return [.5 * (2 * b[k] + (c[k] - a[k]) * t + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * t * t + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * t ** 3) for k in (0, 1)]

for w in WHICH:
    reset(); FONT.clear(); FONT['f'] = bpy.data.fonts.load(FONT_FILE); M = {n: mat(n) for n in NAMES}; node('static'); globals()[w](M); finish(OUT, w, RES, SPP, lambda n: '~arm' if n in ('arm', 'yoke') else '~' + n if n == 'adaptor' else 'body')
