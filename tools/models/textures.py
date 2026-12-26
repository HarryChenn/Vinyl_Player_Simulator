"""房间和唱机用的贴图，全部用噪声算出来，不用现成图片。用法：python textures.py 输出目录"""
import sys, os
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
from scipy.ndimage import gaussian_filter, map_coordinates

out = sys.argv[1]; os.makedirs(out, exist_ok=True)
rs = lambda s: np.random.default_rng(s)

def noise(h, w, sy, sx, seed):
    """四边能接上的平滑噪声，均值 0、标准差 1；sy、sx 是起伏的大小（像素）"""
    n = rs(seed).standard_normal((h, w))
    # 起伏大的在频域里算，直接卷积太慢
    if max(sy, sx) > 40: f = np.fft.rfft2(n); n = np.fft.irfft2(f * np.exp(-2 * (np.pi * sy * np.fft.fftfreq(h))[:, None] ** 2) * np.exp(-2 * (np.pi * sx * np.fft.rfftfreq(w)) ** 2), (h, w))
    else: n = gaussian_filter(n, (sy, sx), mode='wrap')
    return (n - n.mean()) / n.std()

def mix(a, b, k): return a + (b - a) * k[..., None]
hexc = lambda s: np.array([int(s[i:i + 2], 16) for i in (1, 3, 5)], float) / 255
smooth = lambda x, a, b: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))

def save(name, a, q=86):
    a = np.clip(a, 0, 1); im = Image.fromarray((a * 255 + 0.5).astype(np.uint8)); im.save(f'{out}/{name}.webp', quality=q, method=6); print(name, im.size, os.path.getsize(f'{out}/{name}.webp') // 1024, 'KB', '均色', [round(float(x), 3) for x in np.atleast_1d(a.reshape(-1, a.shape[-1] if a.ndim == 3 else 1).mean(0))])

def board(h, w, seed, light, mid, dark, rings=16, arch=0.0, pores=1.0, bend=1.0, core=.16):
    """一条直纹木板。arch 大于 0 时中间有细长的山形纹，core 越小拉得越长、越不会成圈。左右能接上，上下是板边"""
    y, x = np.mgrid[0:h, 0:w]; v = y / h; R = rs(seed); N = lambda sy, sx, k: noise(h * 3, w, sy, sx, seed + k)[h:h * 2]
    sway = noise(1, w, .01, w * .2, seed + 1)[0][None] * .05 + N(h * .7, w * .13, 2) * .035 + N(h * .22, w * .045, 3) * .008
    q = v + sway * bend
    if arch: c = .5 + .25 * (R.random() - .5); d = core + arch * (.5 + .5 * np.cos(2 * np.pi * (x / w + R.random()))) + noise(1, w, .01, w * .05, seed + 4)[0][None] * .075 * core; q = np.sqrt((q - c) ** 2 + d ** 2)
    r = q * rings; r = r + .35 * np.sin(r * .9 + R.random() * 6) + N(.8, w * .05, 5) * .06; f = r % 1.0; k = np.floor(r).astype(int) % 500; vary = R.random(500)[k]
    early = np.exp(-((f - .10) / .09) ** 2) * (.45 + .75 * vary); late = smooth(f, .45, .97) * (.4 + .6 * vary)
    fine = N(.5, 60, 6) * .55 + N(.9, 170, 7) * .55; p = N(.42, 4.2, 8); lines = smooth(N(.45, 20, 9), 1.4, 2.5)
    pore = np.maximum(smooth(p, .95, 1.9) * np.clip(early * 1.4 + .16, 0, 1) * .85, lines * .5 * np.clip(early + .25, 0, 1)) * pores
    tone = N(h * .5, w * .22, 10)
    a = mix(np.broadcast_to(hexc(light), (h, w, 3)), hexc(mid), np.clip(.36 + .20 * early + .26 * late + .22 * (vary - .5) + .16 * fine + .10 * tone, 0, 1))
    a = mix(a, hexc(dark), np.clip(.07 * early + .05 * late + .58 * pore + .035 * fine, 0, 1))
    # 髓线：直纹板上横着的浅色小斑，侧着光才明显
    ray = smooth(N(.9, 9, 11), 1.6, 2.8) * (.02 if arch else .045); return a * (1 + ray[..., None])

def staves(h, w, seed, cols, widths, archs, rings, pores=1.0, gap=.72, bend=1.0, core=.16):
    """几条板拼成一张，板与板之间一条细缝，每条深浅略有不同"""
    R = rs(seed); e = np.round(np.cumsum([0] + widths) / sum(widths) * h).astype(int); a = np.zeros((h, w, 3))
    for i, (y0, y1) in enumerate(zip(e, e[1:])):
        b = board(y1 - y0, w, seed + 40 * (i + 1), *cols, rings=rings * widths[i], arch=archs[i], pores=pores, bend=bend, core=core); b = np.roll(b, int(R.random() * w), 1); b = b * (.95 + .10 * R.random()) * (1 + (R.random() - .5) * np.array([.02, 0, -.05])); b[0] *= gap; b[-1] *= (1 + gap) / 2; a[y0:y1] = b
    return a

which = sys.argv[2:] or ['spines', 'outside', 'oak', 'floor', 'walnut', 'cloth', 'wool', 'art', 'brush']
if 'oak' in which: save('oak', staves(1024, 2048, 11, ('#dcc4a0', '#c0a078', '#7a583a'), [10, 12, 8, 11, 9], [0, .30, 0, .22, 0], 1.7), 88)
if 'walnut' in which: save('walnut', staves(1024, 2048, 47, ('#8d6246', '#5f3d29', '#2a1912'), [1], [.085], 50, pores=.8, gap=1, bend=.3, core=.03), 88)
if 'floor' in which:
    N, K = 2048, 8; a = np.zeros((N, N, 3)); ph = N // K; g = np.ones((N, N)); R = rs(5)
    for i in range(K):
        plank = lambda k: board(ph, N, 200 + i * 20 + k, '#d8c2a0', '#bb9d78', '#7a5b3e', rings=11 + R.random() * 6, arch=R.choice([0, 0, .16, .3]), pores=.9, bend=.7)
        b = plank(0); cut = int(R.random() * N)
        b2 = plank(10); cut2 = (cut + N // 2 + int((R.random() - .5) * N * .3)) % N; lo, hi = sorted((cut, cut2)); xs = np.arange(N); m = (xs >= lo) & (xs < hi)
        b = b * (.93 + R.random() * .12); b2 = b2 * (.93 + R.random() * .12); b[:, m] = b2[:, m]; a[i * ph:(i + 1) * ph] = b
        for c in (lo, hi): g[i * ph:(i + 1) * ph, [(c + k) % N for k in (-1, 0, 1)]] *= np.array([.75, .35, .8])
        for k, q in ((-1, .82), (0, .38), (1, .85)): g[(i * ph + k) % N] *= q
    save('floor', a * g[..., None], 84)
if 'cloth' in which:
    # 平纹亚麻：经纬交错，粗细不匀
    N = 512; y, x = np.mgrid[0:N, 0:N]; n = 64; tx = x / N * n + noise(N, N, 60, 3, 3) * .10; ty = y / N * n + noise(N, N, 3, 60, 4) * .10
    ov = ((np.floor(tx) + np.floor(ty)) % 2) == 0; fx, fy = tx % 1 - .5, ty % 1 - .5
    warp = np.sqrt(np.clip(1 - (fx * 1.9) ** 2, 0, 1)) * (.72 + .28 * np.cos(fy * np.pi)); weft = np.sqrt(np.clip(1 - (fy * 1.9) ** 2, 0, 1)) * (.72 + .28 * np.cos(fx * np.pi))
    t = np.where(ov, warp, weft); slub = noise(N, N, 1.2, 30, 5) * ~ov + noise(N, N, 30, 1.2, 6) * ov; v = .60 + .36 * t + .045 * slub + .03 * noise(N, N, .7, .7, 7); save('cloth', np.repeat(v[..., None], 3, 2), 82)
if 'wool' in which:
    # 圈绒：一粒粒毛圈，成排
    N = 512; R = rs(9); im = np.zeros((N, N)); y, x = np.mgrid[-9:10, -9:10]
    for j in range(43):
        for i in range(36):
            cx = (i + .5 * (j % 2)) * N / 36 + R.normal(0, 1.5); cy = j * N / 43 + R.normal(0, 1.1); s = 6.2 + R.normal(0, .5); h = R.uniform(.72, 1); d = (x / s / 1.15) ** 2 + (y / s) ** 2; b = h * np.sqrt(np.clip(1 - d, 0, 1)); yy = (np.arange(-9, 10) + int(cy)) % N; xx = (np.arange(-9, 10) + int(cx)) % N; im[np.ix_(yy, xx)] = np.maximum(im[np.ix_(yy, xx)], b)
    v = .62 + .32 * im + .05 * noise(N, N, .6, 2.2, 10) * im + .02 * noise(N, N, 40, 40, 12); save('wool', np.repeat(v[..., None], 3, 2) * np.array([1, .985, .955]), 80)
if 'brush' in which:
    # 拉丝：一条条细线，给金属的粗糙度用
    v = .5 + .045 * noise(512, 512, .5, 200, 21) + .02 * noise(512, 512, .5, 40, 22) + .03 * noise(512, 512, 2.5, 300, 23); save('brush', np.repeat(v[..., None], 3, 2), 78)
if 'art' in which:
    # 墙上的画，原创：几块圆和半圆，像唱片压在一起
    S = 4; W, H = 1024 * S, 720 * S; im = Image.new('RGB', (W, H), '#efe8da'); d = ImageDraw.Draw(im); s = lambda *a: [v * S for v in a]
    d.ellipse(s(110, 130, 570, 590), fill='#1f2426'); d.pieslice(s(396, 130, 856, 590), -90, 90, fill='#c8823c'); d.pieslice(s(396, 130, 856, 590), 90, 270, fill='#8f9a86'); d.ellipse(s(300, 320, 380, 400), fill='#efe8da')
    for r in range(70, 226, 12): d.ellipse(s(340 - r, 360 - r, 340 + r, 360 + r), outline='#34393b', width=S)
    d.rectangle(s(110, 618, 856, 624), fill='#1f2426'); d.ellipse(s(812, 84, 924, 196), fill='#b9502f')
    im = im.resize((1024, 720), Image.LANCZOS); a = np.asarray(im, float) / 255; a = a * (1 + .018 * noise(720, 1024, .8, .8, 31) + .015 * noise(720, 1024, 5, 5, 32))[..., None]; save('art', a, 84)

if 'spines' in which:
    # 唱片柜里的书脊：64 条，名字都是编的
    from PIL import ImageFont
    R = rs(77); W, H, K = 1024, 512, 64; im = Image.new('RGB', (H * 2, W * 2)); d = ImageDraw.Draw(im); w = W * 2 // K
    pal = ['#e9e4d8', '#f3efe6', '#ddd3c0', '#1d2022', '#26292b', '#15181c', '#2f3b46', '#6d2f25', '#9b3a2a', '#c58a3f', '#5b6b52', '#8b9a86', '#3d5566', '#7c8fa0', '#b7a78e', '#4a3a30', '#d8c6a0', '#ece9e2', '#343434', '#a35d3a']
    A = 'LATE NORTH BLUE QUIET PAPER GLASS SUNDAY HARBOUR ELECTRIC SLOW MORNING HIDDEN SILVER DISTANT GOLDEN MIDNIGHT OPEN SECOND'.split(); B = 'ROOMS TIDE GARDEN SIGNALS LETTERS STATION WEATHER COLOURS STAIRS AVENUE THEORY WINDOWS MOTION DREAMS STREETS ORCHARD'.split(); C = 'THE ARCADES;MARLOW & SONS;IDA FENN;OSLO TRIO;PALE HORIZON;J. WINTER;THE LOW SUNS;VERA LANE;KITE CLUB;NILS ARNO;TWO RIVERS;ANNA MOORE QUARTET'.split(';')
    for i in range(K):
        bg = pal[R.integers(len(pal))]; dark = hexc(bg).mean() < .5; y = i * w; d.rectangle([0, y, H * 2, y + w], fill=bg); ink = ['#efe9dc', '#e0b563', '#d9d9d6'][R.integers(3)] if dark else ['#1b1c1d', '#8a2f22', '#27425a'][R.integers(3)]
        f = ImageFont.load_default(int(R.integers(17, 23))); x = 40 + int(R.integers(0, 60)); t = f'{A[R.integers(len(A))]} {B[R.integers(len(B))]}'; c = C[R.integers(len(C))]
        if R.random() < .3: d.rectangle([H * 2 - 90, y, H * 2, y + w], fill=pal[R.integers(len(pal))])
        d.text((x, y + w / 2), c if R.random() < .5 else t, fill=ink, font=f, anchor='lm'); d.text((x + 420, y + w / 2), t, fill=ink, font=ImageFont.load_default(16), anchor='lm'); d.text((H * 2 - 30, y + w / 2), f'{A[R.integers(18)][:2]} {R.integers(100, 9999)}', fill=ink, font=ImageFont.load_default(14), anchor='rm')
    a = np.asarray(im.rotate(90, expand=True).resize((W, H), Image.LANCZOS), float) / 255; e = np.abs((np.arange(W) % (W // K) + .5) / (W // K) - .5) * 2; save('spines', a * (1 - .45 * smooth(e, .6, 1))[None, :, None], 84)
if 'outside' in which:
    # 窗外：站在三楼往街对面看，20 米外的楼和行道树，20 像素一米，左右能接上。上面三分之二是白天，下面三分之一是夜里哪些窗亮着
    K, W, H = 2, 1024, 512; R = rs(77); hor = 330; Y, X = np.mgrid[0:H * K, 0:W * K] / K
    a = mix(np.broadcast_to(hexc('#c9d8e6'), (H * K, W * K, 3)), hexc('#f3efe6'), smooth(Y, 0, hor)); cl = noise(H * K, W * K, 26, 120, 5) * .7 + noise(H * K, W * K, 9, 34, 6) * .4; a = mix(a, hexc('#ffffff'), smooth(cl, .2, 1.7) * .55 * smooth(Y, 330, 120))
    im = Image.fromarray((np.clip(a, 0, 1) * 255).astype(np.uint8)); d = ImageDraw.Draw(im); lit = Image.new('L', im.size); dl = ImageDraw.Draw(lit)
    def rect(x0, y0, x1, y1, c, dr=d):
        for o in (-W, 0, W): dr.rectangle([(x0 + o) * K, y0 * K, (x1 + o) * K, y1 * K], fill=c)
    tone = lambda c, k: tuple(int(max(0, min(255, v * 255 * k))) for v in hexc(c))
    # 远处的屋顶，雾蒙蒙的
    x = 0
    while x < W: w = R.integers(26, 90); h = R.integers(20, 74); rect(x, hor - h, x + w, H, tone('#cfd0cc', .96 + .06 * R.random())); x += w
    # 街对面三栋楼：墙、檐口、一层层的窗
    for x0, w, fl, wall, ww, gap in ((40, 268, 6, '#d8c8b0', 23, 21), (330, 206, 5, '#b98d74', 22, 19), (560, 300, 6, '#d5d3cb', 27, 22), (884, 150, 4, '#c7ad8c', 22, 20)):
        top = hor + 178 - fl * 58; rect(x0, top, x0 + w, H, tone(wall, 1)); rect(x0 - 5, top - 7, x0 + w + 5, top, tone(wall, .9)); rect(x0 - 3, top, x0 + w + 3, top + 3, tone(wall, .72)); n = int((w - gap) // (ww + gap)); m = (w - n * ww - (n - 1) * gap) / 2
        rect(x0 + w - 5, top, x0 + w, H, tone(wall, .86))
        for f in range(fl + 1):
            y = top + 17 + f * 58; rect(x0, y + 46, x0 + w, y + 48, tone(wall, .92))
            for i in range(n):
                xx = x0 + m + i * (ww + gap); rect(xx - 2, y - 2, xx + ww + 2, y + 37, tone(wall, 1.12)); rect(xx, y, xx + ww, y + 34, tone('#6f7d86', .8 + .5 * R.random())); rect(xx - 3, y + 36, xx + ww + 3, y + 39, tone(wall, .8))
                if R.random() < .6: rect(xx, y, xx + ww * (.2 + .25 * R.random()), y + 34, tone('#e9e4d8', .85))
                rect(xx + ww / 2 - .8, y, xx + ww / 2 + .8, y + 34, tone('#efebe2', 1)); rect(xx, y + 11, xx + ww, y + 12.4, tone('#efebe2', 1))
                if R.random() < .3: rect(xx, y, xx + ww, y + 34, int(110 + 145 * R.random()), dl); rect(xx + ww / 2 - .8, y, xx + ww / 2 + .8, y + 34, 0, dl)
    a = np.asarray(im, float) / 255; L = np.asarray(lit, float) / 255
    # 行道树：一团团叶子叠出来的树冠，左上受光
    puff = noise(H * K, W * K, 5 * K, 6 * K, 61) * .6 + noise(H * K, W * K, 2 * K, 2.4 * K, 62) * .45; big = noise(H * K, W * K, 13 * K, 15 * K, 63)
    for cx, cy, r, g in ((20, 372, 74, .92), (182, 398, 82, 1.06), (330, 352, 88, .96), (500, 404, 78, 1.1), (640, 380, 86, .9), (800, 410, 80, 1.04), (930, 358, 80, 1)):
        dx = (X - cx + W / 2) % W - W / 2; dy = Y - cy; q = np.hypot(dx, dy * np.where(dy < 0, .92, .7)) / r + big * .075 + puff * .05; m = smooth(-q, -1.03, -.95); m *= 1 - smooth(puff, 1.0, 1.7) * smooth(q, .6, .95) * .85
        lum = np.clip(.52 - dx / r * .16 - dy / r * .30 + puff * .17 + big * .10, 0, 1); c = mix(np.broadcast_to(hexc('#3f5136'), a.shape), hexc('#7d8f58'), smooth(lum, .12, .62)); c = mix(c, hexc('#c3c98c'), smooth(lum, .6, 1.0) * .8); a = mix(a, c * g, m); L = L * (1 - m)
    small = lambda z, h: np.asarray(Image.fromarray((np.clip(z, 0, 1) * 255).astype(np.uint8)).resize((W, h), Image.LANCZOS), float) / 255
    # 眼睛对着唱机，窗外略虚
    soft = lambda z, s: gaussian_filter(z, (s, s, 0)[:z.ndim], mode=('nearest', 'wrap', 'nearest')[:z.ndim]); day = small(soft(a, 2.6 * K), H); on = small(soft(L, 2.2 * K), H // 2)
    save('outside', np.vstack([day, np.repeat(on[..., None], 3, 2)]), 84)
