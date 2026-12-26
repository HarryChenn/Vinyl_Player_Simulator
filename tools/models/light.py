"""房间光照图收尾：把 room.py 存下的原始光照（day / lamp / floor .npy）压成网页用的 webp。用法：python light.py 输出目录 [质量]
模型没用到的空白处先用邻近的颜色填满。留着黑底的话，压缩和缩小时黑色会渗进门线、踢脚线这种细窄的边。
门线、窗格这种细条在图上只有几个像素宽，埋在别的东西里的那一半是黑的，噪点也比别处明显：黑的不要，剩下的顺着长边抹匀。"""
import io, json, os, struct, sys
import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage as nd

def cover(glb, res):
    """光照图上哪些像素真的有面贴着"""
    b = open(glb, 'rb').read(); n = struct.unpack('<I', b[12:16])[0]; j = json.loads(b[20:20 + n]); data = b[28 + n:]
    def acc(i):
        a = j['accessors'][i]; v = j['bufferViews'][a['bufferView']]; c = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4}[a['type']]
        return np.frombuffer(data, {5126: np.float32, 5125: np.uint32, 5123: np.uint16, 5121: np.uint8}[a['componentType']], a['count'] * c, v.get('byteOffset', 0) + a.get('byteOffset', 0)).reshape(-1, c)
    m = Image.new('L', (res * 2, res * 2)); d = ImageDraw.Draw(m)
    for x in j['meshes']:
        for p in x['primitives']:
            if 'TEXCOORD_1' not in p['attributes']: continue
            uv = acc(p['attributes']['TEXCOORD_1']) * res * 2
            for t in acc(p['indices']).reshape(-1, 3): d.polygon([tuple(uv[k]) for k in t], fill=255, outline=255)
    return np.asarray(m.resize((res, res), Image.BOX)) >= 60

def fill(a, w):
    """一级级缩小、再一级级补回来：空白处取最近那一级的平均色"""
    if a.shape[0] <= 1: return a
    s = a.shape[0] // 2; W = w.reshape(s, 2, s, 2).sum((1, 3)); A = (a * w[..., None]).reshape(s, 2, s, 2, 3).sum((1, 3)) / np.maximum(W, 1e-9)[..., None]
    return np.where(w[..., None] > 0, a, fill(A, (W > 0).astype(np.float32)).repeat(2, 0).repeat(2, 1))

def strips(w, thin=5, long=4):
    """细长条在哪：最宽处不过 thin × 2 个像素，长是宽的 long 倍以上"""
    lab, _ = nd.label(w); deep = nd.distance_transform_cdt(w, 'chessboard')
    for i, s in enumerate(nd.find_objects(lab), 1):
        h, l = (e.stop - e.start for e in s)
        if max(h, l) >= 12 and max(h, l) >= long * min(h, l) and deep[s][lab[s] == i].max() <= thin: yield s, lab[s] == i, int(l > h)

def tidy(v, rows):
    """细条：暗得不像话的像素（埋在里面的）不要，其余顺着长边抹匀，空出来的也用这一条自己的颜色补"""
    v = v.copy()
    for s, m, axis in rows:
        a, lum = v[s], v[s].mean(2) * m; far = max(7, lum.shape[axis] / 12); top = nd.maximum_filter1d(lum.max(1 - axis), int(far * 3)); top = np.maximum(top, np.percentile(lum[m], 85) * .8); top = top[None] if axis else top[:, None]
        ok = (m & (lum > top * .8)).astype(np.float32); blur = lambda x, d: (nd.gaussian_filter1d(x, d, axis, mode='constant') if d else np.broadcast_to(x.mean(axis, keepdims=True), x.shape)).sum(1 - axis, keepdims=True)
        # 近处没有就往远处找
        b = 0; left = 1.
        for d in (far, 0):
            k = blur(ok, d)[..., None]; t = np.clip(k * 8, 0, 1); b = b + left * t * blur(ok[..., None] * a, d) / np.maximum(k, 1e-9); left = left * (1 - t)
        v[s] = np.where(m[..., None], b / np.maximum(1 - left, 1e-6), a)
    return v

def pack(out, quality=96):
    """按各自的满刻度开平方存成 8 位，刻度写进 room.json"""
    tops, w = {}, None
    for k in ('day', 'lamp', 'floor'):
        a = np.load(f'{out}/{k}.npy').astype(np.float32)
        if w is None: on = cover(f'{out}/room.glb', a.shape[0]); w = on.astype(np.float32); rows = list(strips(on)); print('细条', len(rows))
        top = tops[k] = round(float(np.percentile(a, 99.7)), 4); v = np.sqrt(np.clip(a / top, 0, 1)); v = tidy(v, rows); f = np.clip(fill(v, w), 0, 1); b = io.BytesIO()
        Image.fromarray((f * 255 + .5).astype(np.uint8)).save(b, 'WEBP', quality=quality, method=6, use_sharp_yuv=True); open(f'{out}/room-{k}.webp', 'wb').write(b.getvalue())
        e = np.abs(np.asarray(Image.open(b).convert('RGB')) / 255. - v)[w > 0] * 255; print(k, '满刻度', top, len(b.getvalue()) // 1024, 'KB，平均差', round(float(e.mean()), 2), '级，最差百分之一', round(float(np.percentile(e, 99)), 1))
    json.dump(tops, open(f'{out}/room.json', 'w'))

if __name__ == '__main__': pack(sys.argv[1], int(sys.argv[2]) if len(sys.argv) > 2 else 96)
