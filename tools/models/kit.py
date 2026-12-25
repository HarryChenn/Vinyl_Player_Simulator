"""建模小工具。坐标一律用网页里的：x 向右、y 向上、z 朝着人，单位 1 = 10 厘米；进 Blender 时才换轴。"""
import bpy, bmesh, math, os, random
import numpy as np
from PIL import Image
from mathutils import Vector, Matrix, Quaternion

P = lambda x, y, z: Vector((x, -z, y))
"""每张贴图铺多大（世界单位）：u 顺着木纹、v 横着"""
SIZE = {'oak': (10, 5), 'floor': (15.2, 15.2), 'walnut': (9, 4.5), 'cloth': (2.6, 2.6), 'wool': (2.2, 2.2), 'brush': (3, 3)}
AXES = {'x': 0, 'y': 1, 'z': 2}
bag = []          # 做好的物体

def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True); bag.clear(); random.seed(7)

def mat(name, color=(.8, .8, .8)):
    m = bpy.data.materials.get(name)
    if not m:
        m = bpy.data.materials.new(name); m.use_nodes = True; b = m.node_tree.nodes['Principled BSDF']; b.inputs['Base Color'].default_value = (*color, 1); b.inputs['Roughness'].default_value = .8; b.inputs['Specular IOR Level'].default_value = 0
    return m

def srgb(h):
    c = [int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)]; return tuple(v / 12.92 if v <= .04045 else ((v + .055) / 1.055) ** 2.4 for v in c)

def add(me, name, material, tint=None, group='far', smooth=True, angle=40, weighted=False):
    ob = bpy.data.objects.new(name, me); bpy.context.collection.objects.link(ob); me.materials.clear(); me.materials.append(material); ob['group'] = group
    if not me.uv_layers and len(me.polygons): world_uv(me, 'brush', 'x', (0, 0))
    if smooth:
        me.shade_smooth(); bpy.context.view_layer.objects.active = ob; me.set_sharp_from_angle(angle=math.radians(angle))
    paint(me, tint or (1, 1, 1)); bag.append(ob); return ob

def paint(me, c):
    a = me.color_attributes.get('Col') or me.color_attributes.new('Col', 'BYTE_COLOR', 'CORNER'); a.data.foreach_set('color', np.tile((*c, 1.0), len(a.data)).astype(np.float32)); me.color_attributes.active_color = a

def world_uv(me, tex, grain='x', off=None, m=None):
    """按世界坐标贴图：每个面挑最正对的方向投影，木纹沿 grain 走"""
    uv = me.uv_layers.get('UVMap') or me.uv_layers.new(name='UVMap'); su, sv = SIZE.get(tex, (1, 1)); ou, ov = off if off else (random.random(), random.random()); g = AXES[grain]
    co = np.empty(len(me.vertices) * 3); me.vertices.foreach_get('co', co); co = co.reshape(-1, 3)
    if m is not None: co = (np.array(m)[:3, :3] @ co.T).T
    w = np.stack([co[:, 0], co[:, 2], -co[:, 1]], 1)
    for p in me.polygons:
        n = p.normal if m is None else m.to_3x3() @ p.normal; n = (abs(n.x), abs(n.z), abs(n.y)); k = max(range(3), key=lambda i: n[i]); a = g if g != k else [i for i in range(3) if i != k][0]; b = 3 - k - a
        for li in p.loop_indices: q = w[me.loops[li].vertex_index]; uv.data[li].uv = (q[a] / su + ou, q[b] / sv + ov)

def bake_mods(ob):
    dg = bpy.context.evaluated_depsgraph_get(); me = bpy.data.meshes.new_from_object(ob.evaluated_get(dg), preserve_all_data_layers=True, depsgraph=dg); ob.modifiers.clear(); ob.data = me; return me

def box(x0, x1, y0, y1, z0, z1, m, r=.03, seg=2, tex=None, grain='x', group='far', tint=None, turn=None, about=None, skip=''):
    """圆角方块。skip 去掉看不见的面：u 上 d 下 f 前 b 后 l 左 r 右"""
    bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1); bmesh.ops.scale(bm, vec=(x1 - x0, z1 - z0, y1 - y0), verts=bm.verts)
    dirs = {'u': (0, 0, 1), 'd': (0, 0, -1), 'f': (0, -1, 0), 'b': (0, 1, 0), 'l': (-1, 0, 0), 'r': (1, 0, 0)}; bm.normal_update(); dead = [f for f in bm.faces if any(f.normal.dot(Vector(dirs[s])) > .9 for s in skip)]
    if dead: bmesh.ops.delete(bm, geom=dead, context='FACES')
    if r > 0: bmesh.ops.bevel(bm, geom=[e for e in bm.edges if len(e.link_faces) == 2], offset=min(r, .49 * min(x1 - x0, y1 - y0, z1 - z0)), segments=seg, profile=.5, affect='EDGES')
    me = bpy.data.meshes.new('box'); bm.to_mesh(me); bm.free(); c = P((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2); me.transform(Matrix.Translation(c))
    if tex: world_uv(me, tex, grain)
    if turn: q = Matrix.Translation(P(*about) if about else c); me.transform(q @ turn @ q.inverted())
    ob = add(me, 'box', m, tint, group); w = ob.modifiers.new('n', 'WEIGHTED_NORMAL'); w.keep_sharp = True; bake_mods(ob); return ob

def rot(axis, deg):
    return Matrix.Rotation(math.radians(deg), 4, P(*{'x': (1, 0, 0), 'y': (0, 1, 0), 'z': (0, 0, 1)}[axis]))

def lathe(pts, m, base=(0, 0, 0), axis=(0, 1, 0), n=48, tex=None, grain='y', group='far', tint=None, turn=None, angle=35, arc=1.0):
    """车削：pts 是 (半径, 高)"""
    bm = bmesh.new(); rings = []; UV = bm.loops.layers.uv.new('UVMap'); run = row = 0
    for r, h in pts: rings.append([bm.verts.new((r * math.cos(a), r * math.sin(a), h)) for a in [i / n * math.tau * arc for i in range(n if arc == 1 else n + 1)]] if r > 1e-6 else [bm.verts.new((0, 0, h))])
    for A, B in zip(rings, rings[1:]):
        k = max(len(A), len(B)); 
        va, vb = run, run + math.dist(pts[row], pts[row + 1]); run = vb; row += 1
        for i in range(k if arc == 1 else k - 1):
            j = (i + 1) % k; q = [(A[i % len(A)], i, va), (A[j % len(A)], i + 1, va), (B[j % len(B)], i + 1, vb), (B[i % len(B)], i, vb)]; seen = {}; [seen.setdefault(v, (u_, w_)) for v, u_, w_ in q]
            if len(seen) > 2:
                fa = bm.faces.new(list(seen))
                # 拉丝沿圆周走，车出来的金属高光才对
                for lo in fa.loops: u_, w_ = seen[lo.vert]; lo[UV].uv = (u_ / n * 3, w_ / 3)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces) if (pts[0][0] < 1e-6 and pts[-1][0] < 1e-6) else None
    me = bpy.data.meshes.new('lathe'); bm.to_mesh(me); bm.free(); me.transform(Matrix.Translation(P(*base)) @ (turn or Matrix.Identity(4)) @ Vector((0, 0, 1)).rotation_difference(P(*axis).normalized()).to_matrix().to_4x4())
    if tex: world_uv(me, tex, grain)
    return add(me, 'lathe', m, tint, group, angle=angle)

def rod(a, b, r0, r1, m, n=20, cap=.02, **k):
    d = P(*b) - P(*a); L = d.length; w = (d.x, d.z, -d.y); return lathe([(0, 0), (r0 - cap, 0), (r0, cap), (r1, L - cap), (r1 - cap, L), (0, L)], m, a, w, n, **k)

def spline(pts, n):
    p = [Vector(q) for q in pts]; p = [2 * p[0] - p[1]] + p + [2 * p[-1] - p[-2]]; out = []
    for i in range(1, len(p) - 2):
        for k in range(n):
            t = k / n; a, b, c, d = p[i - 1:i + 3]; out.append(.5 * ((2 * b) + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3))
    return out + [p[-2]]

def tube(pts, r, m, n=10, seg=8, flat=1.0, **k):
    """沿曲线扫出一根管子；r 可以是数或 函数(0..1)"""
    c = [P(*q) for q in spline(pts, seg)]; bm = bmesh.new(); rings = []; up = Vector((0, 0, 1)); rr = r if callable(r) else (lambda t: r)
    for i, q in enumerate(c):
        t = (c[min(i + 1, len(c) - 1)] - c[max(i - 1, 0)]).normalized(); s = t.cross(up); s = s.normalized() if s.length > 1e-3 else Vector((1, 0, 0)); u = s.cross(t).normalized(); up = u; R = rr(i / (len(c) - 1)); rings.append([bm.verts.new(q + s * math.cos(a) * R + u * math.sin(a) * R * flat) for a in [j / n * math.tau for j in range(n)]])
    for A, B in zip(rings, rings[1:]):
        for i in range(n): bm.faces.new([A[i], A[(i + 1) % n], B[(i + 1) % n], B[i]])
    for g in (rings[0], rings[-1]): bm.faces.new(g)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces); me = bpy.data.meshes.new('tube'); bm.to_mesh(me); bm.free(); tex = k.pop('tex', None); gr = k.pop('grain', 'x')
    if tex: world_uv(me, tex, gr)
    return add(me, 'tube', m, k.get('tint'), k.get('group', 'far'))

def sheet(f, nu, nv, m, flip=False, uv=None, **k):
    """曲面：f(u,v) → 网页坐标，u、v 在 0..1"""
    bm = bmesh.new(); L = bm.loops.layers.uv.new('UVMap'); g = [[bm.verts.new(P(*f(i / nu, j / nv))) for j in range(nv + 1)] for i in range(nu + 1)]
    for i in range(nu):
        for j in range(nv):
            q = [(i, j), (i + 1, j), (i + 1, j + 1), (i, j + 1)]; q = q[::-1] if flip else q; fa = bm.faces.new([g[a][b] for a, b in q])
            for lo, (a, b) in zip(fa.loops, q): lo[L].uv = (uv(a / nu, b / nv) if uv else (a / nu, b / nv))
    me = bpy.data.meshes.new('sheet'); bm.to_mesh(me); bm.free(); return add(me, 'sheet', m, k.get('tint'), k.get('group', 'far'), angle=k.get('angle', 80))

def cushion(w, t, d, m, place, tex='cloth', seed=1, puff=1.0, tint=None, group='far', res=26):
    """靠垫：缝好的布套充气，用布料模拟跑出边上的褶子。w 宽 t 厚 d 深"""
    bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1); bmesh.ops.scale(bm, vec=(w, d, t * .72), verts=bm.verts); bmesh.ops.bevel(bm, geom=bm.edges[:], offset=t * .12, segments=2, profile=.5, affect='EDGES')
    me = bpy.data.meshes.new('cushion'); bm.to_mesh(me); bm.free(); ob = bpy.data.objects.new('cushion', me); bpy.context.collection.objects.link(ob); r = ob.modifiers.new('r', 'REMESH'); r.mode = 'VOXEL'; r.voxel_size = max(w, d) / res / 2; bake_mods(ob); s0 = ob.modifiers.new('s', 'SMOOTH'); s0.iterations = 2; bake_mods(ob); co = np.empty(len(ob.data.vertices) * 3); ob.data.vertices.foreach_get('co', co)
    c = ob.modifiers.new('c', 'CLOTH'); s = c.settings; s.quality = 6; s.mass = .3; s.tension_stiffness = s.compression_stiffness = 25; s.shear_stiffness = 8; s.bending_stiffness = .35; s.use_pressure = True; s.uniform_pressure_force = 9 * puff; s.shrink_min = -.045; s.effector_weights.gravity = 0; c.collision_settings.use_collision = False; c.point_cache.frame_end = 40
    sc = bpy.context.scene
    for f in range(1, 34): sc.frame_set(f)
    bake_mods(ob); sc.frame_set(1); sm = ob.modifiers.new('s', 'SMOOTH'); sm.iterations = 2; dc = ob.modifiers.new('d', 'DECIMATE'); dc.ratio = .55; me = bake_mods(ob); bpy.data.objects.remove(ob)
    world_uv(me, tex, 'x'); me.transform(place); return add(me, 'cushion', m, tint, group, angle=80)

def join(obs, name):
    bpy.ops.object.select_all(action='DESELECT')
    for o in obs: o.select_set(True)
    bpy.context.view_layer.objects.active = obs[0]; bpy.ops.object.join(); o = bpy.context.view_layer.objects.active; o.name = o.data.name = name; return o

def light_uv(ob, margin=.0015, pack=True):
    """第二套贴图坐标，烘焙光照用"""
    me = ob.data; L = me.uv_layers.new(name='Light'); me.uv_layers.active = L; bpy.ops.object.select_all(action='DESELECT'); ob.select_set(True); bpy.context.view_layer.objects.active = ob; bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.uv.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=math.radians(60), island_margin=0, area_weight=.3); bpy.ops.uv.average_islands_scale(); pack and bpy.ops.uv.pack_islands(margin=margin, margin_method='FRACTION', rotate=True); bpy.ops.object.mode_set(mode='OBJECT')

def denoise(a):
    """Blender 自带的 OpenImageDenoise，"""
    import ctypes as C, glob, os
    import sys; p = [f for d in sys.path for f in glob.glob(os.path.join(d, 'bpy', 'lib', 'libOpenImageDenoise.so*'))]; L = C.CDLL(p[0]); V = C.c_void_p; Z = C.c_size_t
    for n, r, t in (('oidnNewDevice', V, [C.c_int]), ('oidnCommitDevice', None, [V]), ('oidnNewFilter', V, [V, C.c_char_p]), ('oidnSetSharedFilterImage', None, [V, C.c_char_p, V, C.c_int, Z, Z, Z, Z, Z]), ('oidnSetFilterBool', None, [V, C.c_char_p, C.c_bool]), ('oidnCommitFilter', None, [V]), ('oidnExecuteFilter', None, [V]), ('oidnGetDeviceError', C.c_int, [V, C.POINTER(C.c_char_p)])): f = getattr(L, n); f.restype = r; f.argtypes = t
    a = np.ascontiguousarray(a, np.float32); o = np.zeros_like(a); h, w = a.shape[:2]; d = L.oidnNewDevice(0); L.oidnCommitDevice(d); f = L.oidnNewFilter(d, b'RT')
    L.oidnSetSharedFilterImage(f, b'color', a.ctypes.data, 3, w, h, 0, 0, 0); L.oidnSetSharedFilterImage(f, b'output', o.ctypes.data, 3, w, h, 0, 0, 0); L.oidnSetFilterBool(f, b'hdr', True); L.oidnCommitFilter(f); L.oidnExecuteFilter(f); e = C.c_char_p(); c = L.oidnGetDeviceError(d, C.byref(e)); print('降噪', c, e.value); return o if not c else a

# ---------- 唱机这类硬表面用的 ----------
state = {'group': 'static'}
def raw(me, name='cut'):
    ob = bpy.data.objects.new(name, me); bpy.context.collection.objects.link(ob); return ob

def outline(x0, x1, z0, z1, rc, n=8):
    """圆角矩形的一圈点"""
    if rc <= 0: return [(x0, z0), (x1, z0), (x1, z1), (x0, z1)]
    out = []
    for cx, cz, a in ((x1 - rc, z0 + rc, -90), (x1 - rc, z1 - rc, 0), (x0 + rc, z1 - rc, 90), (x0 + rc, z0 + rc, 180)): out += [(cx + rc * math.cos(math.radians(a + 90 * k / n)), cz + rc * math.sin(math.radians(a + 90 * k / n))) for k in range(n + 1)]
    return out

def prism(pts, y0, y1, rb=0, seg=4, both=True):
    bm = bmesh.new(); lo = [bm.verts.new(P(x, y0, z)) for x, z in pts]; hi = [bm.verts.new(P(x, y1, z)) for x, z in pts]; bm.faces.new(lo); bm.faces.new(hi); n = len(pts)
    for i in range(n): bm.faces.new([lo[i], lo[(i + 1) % n], hi[(i + 1) % n], hi[i]])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    if rb: es = [e for e in bm.edges if (e.verts[0] in hi and e.verts[1] in hi) or (both and e.verts[0] in lo and e.verts[1] in lo)]; bmesh.ops.bevel(bm, geom=es, offset=rb, segments=seg, profile=.5, affect='EDGES')
    me = bpy.data.meshes.new('prism'); bm.to_mesh(me); bm.free(); return me

def ccut(x, z, r, y0, y1, n=96): return prism([(x + r * math.cos(i / n * math.tau), z + r * math.sin(i / n * math.tau)) for i in range(n)], y0, y1)
def bcut(x0, x1, z0, z1, y0, y1, rc=.02): return prism(outline(x0, x1, z0, z1, rc, 4), y0, y1)

def plate(x0, x1, z0, z1, y0, y1, m, rc=.12, rb=.04, seg=4, cuts=(), fine=.01, tex=None, grain='x', both=True, tint=None, group=None, pts=None, off=None):
    """带圆角、开了孔槽的板子：外沿大倒角，开口处细倒角"""
    if rc and not pts: rb = min(rb, rc * .75)  # 倒角和圆角一样大时，角上会塌成一个点，开孔就全没了
    ob = raw(prism(pts or outline(x0, x1, z0, z1, rc), y0, y1, rb, seg, both), 'plate'); tmp = []
    for c in cuts: k = raw(c); tmp.append(k); b = ob.modifiers.new('b', 'BOOLEAN'); b.object = k; b.operation = 'DIFFERENCE'; b.solver = 'EXACT'
    if fine: v = ob.modifiers.new('v', 'BEVEL'); v.width = fine; v.segments = 2; v.limit_method = 'ANGLE'; v.angle_limit = math.radians(35)
    bpy.context.view_layer.update(); me = bake_mods(ob); bpy.data.objects.remove(ob)
    for k in tmp: bpy.data.objects.remove(k)
    if not me.polygons: raise RuntimeError(f'开孔把整块都挖没了：{(x0, x1, z0, z1, y0, y1)}')
    if tex: world_uv(me, tex, grain, off)
    o = add(me, 'plate', m, tint, group or state['group'], angle=35); w = o.modifiers.new('n', 'WEIGHTED_NORMAL'); w.keep_sharp = True; bake_mods(o); return o

def knurled(pts, m, base=(0, 0, 0), axis=(0, 1, 0), teeth=90, depth=.006, band=(0, 1), n=None, **k):
    """滚花：band 这段高度上一圈细齿"""
    n = n or teeth * 2; o = lathe(pts, m, (0, 0, 0), (0, 1, 0), n, group=k.pop('group', state['group']), angle=k.pop('angle', 30), **k); me = o.data
    for v in me.vertices:
        r = math.hypot(v.co.x, v.co.y)
        if r > 1e-4 and band[0] - 1e-5 <= v.co.z <= band[1] + 1e-5: i = round((math.atan2(v.co.y, v.co.x) % math.tau) / math.tau * n); q = (r - depth * (i % 2)) / r; v.co.x *= q; v.co.y *= q
    me.transform(Matrix.Translation(P(*base)) @ Vector((0, 0, 1)).rotation_difference(P(*axis).normalized()).to_matrix().to_4x4()); return o

def turned(pts, m, base=(0, 0, 0), axis=(0, 1, 0), n=64, b=.008, **k):
    """车削件，每个硬转角自动磨一刀"""
    out = []
    for i, p in enumerate(pts):
        if 0 < i < len(pts) - 1 and p[0] > 1e-6:
            a, c, q = Vector(pts[i - 1]), Vector(pts[i + 1]), Vector(p); u, w = a - q, c - q
            if u.length > 1e-6 and w.length > 1e-6 and abs(u.normalized().dot(w.normalized())) < .97: d = min(b, u.length * .45, w.length * .45); out += [tuple(q + u.normalized() * d), tuple(q + (u.normalized() + w.normalized()) * d * .29), tuple(q + w.normalized() * d)]; continue
        out.append(p)
    return lathe(out, m, base, axis, n, group=k.pop('group', state['group']), angle=k.pop('angle', 50), **k)

FONT = {}
def text(t, x, y, z, size, m, face='top', align='CENTER', turn=0, path=None, space=1.0):
    """印上去的字：直接用字形做成薄片，凑多近都清楚"""
    c = bpy.data.curves.new('t', 'FONT'); c.body = t; c.size = size; c.align_x = align; c.align_y = 'CENTER'; c.resolution_u = 3; c.space_character = space
    if path or FONT: c.font = FONT.get('f') or FONT.setdefault('f', bpy.data.fonts.load(path))
    o = raw(c, 't'); bpy.context.view_layer.update(); me = bpy.data.meshes.new_from_object(o.evaluated_get(bpy.context.evaluated_depsgraph_get())); bpy.data.objects.remove(o)
    R = {'top': Matrix.Identity(4), 'front': Matrix.Rotation(math.pi / 2, 4, 'X'), 'back': Matrix.Rotation(math.pi, 4, 'Z') @ Matrix.Rotation(math.pi / 2, 4, 'X')}[face]; me.transform(Matrix.Translation(P(x, y, z)) @ R @ Matrix.Rotation(math.radians(turn), 4, 'Z')); return add(me, 'text', m, None, state['group'], smooth=False)

def strip(x0, x1, y, z0, z1, m, **k):
    """印在台面上的一条线"""
    me = bpy.data.meshes.new('s'); me.from_pydata([P(x0, y, z1), P(x1, y, z1), P(x1, y, z0), P(x0, y, z0)], [], [(0, 1, 2, 3)]); return add(me, 'strip', m, None, state['group'], smooth=False)

def screw(x, y, z, r, m, axis=(0, 1, 0), dark=None, kind='slot'):
    """圆头螺丝，一字槽或内六角"""
    lathe([(0, 0), (r, 0), (r, r * .25), (r * .82, r * .5), (r * .45, r * .62), (0, r * .64)], m, (x, y, z), axis, 24, group=state['group'], angle=80)
    if dark and kind == 'hex': lathe([(0, 0), (r * .42, 0), (r * .42, .001), (0, .001)], dark, tuple(a + b * r * .63 for a, b in zip((x, y, z), axis)), axis, 6, group=state['group'])

def moved(mark, matrix):
    for o in bag[mark:]: o.data.transform(matrix)


def node(n): state['group'] = n
def g(): return dict(group=state['group'])

def quad3(c, u, v, m):
    c, u, v = Vector(c), Vector(u), Vector(v); me = bpy.data.meshes.new('q'); me.from_pydata([P(*(c - u - v)), P(*(c + u - v)), P(*(c + u + v)), P(*(c - u + v))], [], [(0, 1, 2, 3)]); return add(me, 'q', m, None, state['group'], smooth=False)

def strip_r(cx, cz, r0, r1, a, w, y, m):
    d, s = (math.cos(a), math.sin(a)), (-math.sin(a) * w, math.cos(a) * w); me = bpy.data.meshes.new('t'); me.from_pydata([P(cx + d[0] * r0 + s[0], y, cz + d[1] * r0 + s[1]), P(cx + d[0] * r1 + s[0], y, cz + d[1] * r1 + s[1]), P(cx + d[0] * r1 - s[0], y, cz + d[1] * r1 - s[1]), P(cx + d[0] * r0 - s[0], y, cz + d[1] * r0 - s[1])], [], [(0, 1, 2, 3)])
    if me.polygons[0].normal.z < 0: me.flip_normals()
    return add(me, 't', m, None, state['group'], smooth=False)

def strip_f(x0, x1, y0, y1, z, m):
    me = bpy.data.meshes.new('s'); me.from_pydata([P(x0, y0, z), P(x1, y0, z), P(x1, y1, z), P(x0, y1, z)], [], [(0, 1, 2, 3)]); return add(me, 'sf', m, None, state['group'], smooth=False)

def finish(out, w, res, spp, alone):
    """按部件合并、烤环境光遮蔽、导出。alone(部件名) 相同的几样互相挡光；桌面也挡，除非以 ~ 开头"""
    os.makedirs(out, exist_ok=True); sc = bpy.context.scene
    nodes = {}
    for o in bag: nodes.setdefault(o['group'], []).append(o)
    # 印的字、刻度和透明罩子不参加烘焙，单独一份，名字后面带 ~
    flat = {n + '~': [o for o in l if o.data.materials[0].name in ('ink', 'inkl', 'inkb', 'clear')] for n, l in nodes.items()}; nodes = {n: [o for o in l if o not in flat[n + '~']] for n, l in nodes.items()}; flat = {n: join(l, n) for n, l in flat.items() if l}; nodes = {n: join(l, n) for n, l in nodes.items()}
    for o in nodes.values(): print('展开', o.name, len(o.data.polygons), [l.name for l in o.data.uv_layers]); light_uv(o, pack=False)
    bpy.ops.object.select_all(action='DESELECT')
    for o in nodes.values(): o.select_set(True)
    bpy.context.view_layer.objects.active = next(iter(nodes.values())); bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.uv.select_all(action='SELECT'); bpy.ops.uv.average_islands_scale(); bpy.ops.uv.pack_islands(margin=.003, margin_method='FRACTION', rotate=True, shape_method='AABB'); bpy.ops.object.mode_set(mode='OBJECT')
    sc.render.engine = 'CYCLES'; sc.cycles.samples = spp; sc.cycles.use_adaptive_sampling = False; wd = bpy.data.worlds.new('w'); sc.world = wd; wd.light_settings.distance = 1.6
    # 桌面也挡光
    bpy.ops.mesh.primitive_plane_add(size=30, location=(0, 0, 0)); floor = bpy.context.active_object
    img = bpy.data.images.new('ao', res, res, float_buffer=True); 
    for m in bpy.data.materials: m.use_nodes = True; nt = m.node_tree; n = nt.nodes.new('ShaderNodeTexImage'); n.image = img; nt.nodes.active = n
    sc.render.bake.margin = 4
    for o in flat.values(): o.hide_render = True
    for n, o in nodes.items():
        for k, q in list(nodes.items()): q.hide_render = alone(k) != alone(n)
        floor.hide_render = alone(n)[0] == '~'; bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active = o; bpy.ops.object.bake(type='AO', use_clear=False, margin=4)
    a = np.empty(res * res * 4, np.float32); img.pixels.foreach_get(a); a = denoise(a.reshape(res, res, 4)[::-1, :, :3].copy()); Image.fromarray((np.clip(a[..., 0], 0, 1) * 255 + .5).astype(np.uint8)).save(f'{out}/{w}.webp', quality=82, method=6)
    bpy.data.objects.remove(floor); bpy.ops.object.select_all(action='DESELECT')
    for o in nodes.values(): o.data.uv_layers.active = o.data.uv_layers['UVMap']; o.data.uv_layers['UVMap'].active_render = True; o.data.color_attributes.remove(o.data.color_attributes['Col']); o.select_set(True)
    for o in flat.values(): o.data.color_attributes.remove(o.data.color_attributes['Col']); o.select_set(True)
    bpy.ops.export_scene.gltf(filepath=f'{out}/{w}.glb', export_format='GLB', use_selection=True, export_materials='EXPORT', export_image_format='NONE', export_yup=True); print('完成', w, {n: len(o.data.polygons) for n, o in nodes.items()}, os.path.getsize(f'{out}/{w}.glb') // 1024, 'KB')
