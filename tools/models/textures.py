"""房间和唱机用的贴图，全部用噪声算出来，不用现成图片。用法：python textures.py 输出目录"""
import sys, os
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
from scipy.ndimage import gaussian_filter, map_coordinates

out = sys.argv[1]; os.makedirs(out, exist_ok=True)
rs = lambda s: np.random.default_rng(s)

def noise(h, w, sy, sx, seed):
    """四边能接上的平滑噪声，均值 0、标准差 1；sy、sx 是起伏的大小（像素）"""
    n = gaussian_filter(rs(seed).standard_normal((h, w)), (sy, sx), mode='wrap'); return (n - n.mean()) / n.std()

def mix(a, b, k): return a + (b - a) * k[..., None]
hexc = lambda s: np.array([int(s[i:i + 2], 16) for i in (1, 3, 5)], float) / 255
smooth = lambda x, a, b: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))

def save(name, a, q=86):
    a = np.clip(a, 0, 1); im = Image.fromarray((a * 255 + 0.5).astype(np.uint8)); im.save(f'{out}/{name}.webp', quality=q, method=6); print(name, im.size, os.path.getsize(f'{out}/{name}.webp') // 1024, 'KB', '均色', [round(float(x), 3) for x in np.atleast_1d(a.reshape(-1, a.shape[-1] if a.ndim == 3 else 1).mean(0))])

def wood(h, w, seed, light, mid, dark, rings=26, cath=0.5, pores=1.0):
    """弦切木纹：年轮是一圈圈的，锯开就成了山形纹；早材那一圈有导管，看着是一道道短黑线"""
    y, x = np.mgrid[0:h, 0:w]; v = y / h; R = rs(seed)
    warp = noise(h, w, h * .16, w * .10, seed + 1) * .035 + noise(h, w, h * .035, w * .05, seed + 2) * .006
    c = 0.5 + 0.22 * (R.random() - .5) + noise(1, w, 0.01, w * .16, seed + 3)[0][None] * .05
    depth = .10 + cath * (.5 + .5 * np.cos(2 * np.pi * (x / w + R.random()))) * .32 + noise(1, w, .01, w * .07, seed + 4)[0][None] * .03
    r = np.sqrt(((v - c + warp) * 1.0) ** 2 + depth ** 2) * rings + noise(h, w, 1.2, w * .06, seed + 5) * .05
    f = r % 1.0; early = np.exp(-((f - .12) / .10) ** 2) + .55 * np.exp(-((f - .32) / .16) ** 2); late = smooth(f, .55, .98)
    ringv = R.random(400)[np.floor(r).astype(int) % 400]
    fib = noise(h, w, .55, 34, seed + 6) * .5 + noise(h, w, 1.1, 90, seed + 7) * .5
    p = noise(h, w, .5, 9, seed + 8); pore = smooth(p, 1.15, 2.1) * np.clip(early, 0, 1) * pores
    fleck = smooth(noise(h, w, .9, 5, seed + 9), 2.0, 3.0) * .35
    tone = noise(h, w, h * .22, w * .2, seed + 10)
    a = mix(np.broadcast_to(hexc(light), (h, w, 3)), hexc(mid), np.clip(.34 + .25 * early + .22 * late + .25 * (ringv - .5) + .13 * fib + .10 * tone, 0, 1))
    a = mix(a, hexc(dark), np.clip(.10 * early + .06 * late + .62 * pore + .03 * fib, 0, 1)); return a * (1 + .10 * fleck[..., None])

which = sys.argv[2:] or ['spines', 'outside', 'oak', 'floor', 'walnut', 'cloth', 'wool', 'art', 'brush']
if 'oak' in which: save('oak', wood(1024, 2048, 11, '#d9bd94', '#bd966a', '#7d5938', rings=30))
if 'walnut' in which: save('walnut', wood(1024, 2048, 41, '#8a5d3f', '#5d3a25', '#2c1a11', rings=24, cath=.7, pores=.8))
if 'floor' in which:
    N, K = 2048, 8; a = np.zeros((N, N, 3)); ph = N // K; g = np.ones((N, N)); R = rs(5)
    for i in range(K):
        b = wood(ph, N, 200 + i * 20, '#d6bd99', '#bb9a72', '#80603f', rings=9 + R.random() * 6, cath=R.random() * .9, pores=.8); cut = int(R.random() * N)
        b2 = wood(ph, N, 210 + i * 20, '#d6bd99', '#bb9a72', '#80603f', rings=9 + R.random() * 6, cath=R.random() * .9, pores=.8); cut2 = (cut + N // 2 + int((R.random() - .5) * N * .3)) % N; lo, hi = sorted((cut, cut2)); xs = np.arange(N); m = (xs >= lo) & (xs < hi)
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
    # 窗外：天、远处的楼和树，全是虚的
    H, W = 256, 256; y = np.linspace(0, 1, H)[:, None]; a = mix(np.broadcast_to(hexc('#dfeaf5'), (H, W, 3)), hexc('#f7f3ea'), np.broadcast_to(smooth(y, 0, .6), (H, W))); t = noise(H, W, 9, 9, 51); m = smooth(noise(1, W, .1, 22, 52)[0][None] * .10 + y, .52, .66); a = mix(a, hexc('#7f9a72'), m * .7); a = mix(a, hexc('#6d8a63'), m * smooth(t, .1, 1.2) * .8); a = mix(a, hexc('#d6e0b8'), m * smooth(-t, .7, 1.6) * .8)
    save('outside', np.asarray(Image.fromarray((np.clip(a, 0, 1) * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(11)), float) / 255, 80)
