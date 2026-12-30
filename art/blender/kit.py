"""Modelling helpers for the game's Blender scripts.

Everything is written in the game's own axes (x right, y up, -z forward, metres). A root object turned 90 degrees keeps the .blend file upright in Blender.
Each part remembers its bone (what it moves with). `export` writes plain arrays that scripts/build-blender.mjs packs for the game.
"""
import bpy, bmesh, math, json, struct, os
from mathutils import Matrix, Vector, Euler, Quaternion

H = math.pi / 2


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def scrub(path):
    """Takes this computer's user folder out of a saved .blend file. Blender's file window stores it there."""
    import zstandard
    with open(path, 'rb') as f:
        data = zstandard.ZstdDecompressor().stream_reader(f, read_across_frames=True).read()
    home = os.path.expanduser('~')
    for h in {home, home.replace('\\', '/')}:
        data = data.replace(h.encode(), bytes(len(h.encode())))
    with open(path, 'wb') as f:
        f.write(zstandard.ZstdCompressor(level=9).compress(data))


def save(path):
    bpy.ops.wm.save_as_mainfile(filepath=path, compress=True)
    scrub(path)


def srgb(hex_):
    c = [((hex_ >> s) & 255) / 255 for s in (16, 8, 0)]
    return [x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in c]


class Mat:
    """Surface: colour, roughness, metalness, glow. `edge` names the worn material used on bevels."""
    all = {}

    def __init__(self, name, color, rough=0.5, metal=0.0, glow=0.0, edge=None):
        self.name, self.color, self.rough, self.metal, self.glow, self.edge = name, color, rough, metal, glow, edge
        Mat.all[name] = self
        self._bl = None

    @property
    def bl(self):
        if self._bl is None or self._bl.name not in bpy.data.materials:
            m = bpy.data.materials.new(self.name)
            m.use_nodes = True
            b = next(n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
            c = (*srgb(self.color), 1)
            b.inputs['Base Color'].default_value = c
            b.inputs['Roughness'].default_value = self.rough
            b.inputs['Metallic'].default_value = self.metal
            if self.glow:
                b.inputs['Emission Color'].default_value = c
                b.inputs['Emission Strength'].default_value = self.glow * 2.8
            m.diffuse_color = c
            self._bl = m
        return self._bl


class Kit:
    def __init__(self, name):
        self.root = bpy.data.objects.new(name, None)
        bpy.context.scene.collection.objects.link(self.root)
        self.root.rotation_euler = (H, 0, 0)
        self.stack = [Matrix()]
        self.bone = 0
        self.tag = 0  # which switchable light this part belongs to, 0 = none
        self.objects = []
        self.density = 1.0  # share of the light map this part gets

    # ---- transforms
    def at(self, pos=(0, 0, 0), rot=(0, 0, 0), scale=(1, 1, 1)):
        """with kit.at(...): nested placement. rot is XYZ euler, the same convention as three.js."""
        return _Push(self, Matrix.Translation(pos) @ _euler(rot) @ Matrix.Diagonal((*scale, 1)))

    # ---- turning a bmesh into an object
    def add(self, bm, mat, bevel=0.0, seg=2, angle=32, smooth=True, sub=0, pos=(0, 0, 0), rot=(0, 0, 0), scale=(1, 1, 1), name='part', density=None, solid=0.0):
        me = bpy.data.meshes.new(name)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        bm.to_mesh(me)
        bm.free()
        o = bpy.data.objects.new(name, me)
        bpy.context.scene.collection.objects.link(o)
        o.parent = self.root
        M = self.stack[-1] @ Matrix.Translation(pos) @ _euler(rot) @ Matrix.Diagonal((*scale, 1))
        me.transform(M)
        if M.determinant() < 0:
            me.flip_normals()
        me.materials.append(mat.bl)
        if mat.edge and bevel:
            me.materials.append(Mat.all[mat.edge].bl)
        if smooth:
            me.shade_smooth()
        else:
            me.shade_flat()
        if sub:
            s = o.modifiers.new('sub', 'SUBSURF')
            s.levels = s.render_levels = sub
        if solid:
            s = o.modifiers.new('solid', 'SOLIDIFY')
            s.thickness = solid
        if bevel:
            b = o.modifiers.new('bevel', 'BEVEL')
            b.width, b.segments, b.limit_method, b.angle_limit = bevel, seg, 'ANGLE', math.radians(angle)
            b.harden_normals = True
            b.use_clamp_overlap = True
            if mat.edge:
                b.material = 1
        elif smooth:
            me.set_sharp_from_angle(angle=math.radians(angle))
        o['bone'] = self.bone
        o['tag'] = self.tag
        o['density'] = self.density if density is None else density
        self.objects.append(o)
        return o

    # ---- shapes
    def box(self, size, pos=(0, 0, 0), mat=None, bevel=None, taper=(1, 1), shift=(0, 0), **k):
        """taper / shift: scale and offset (x, z) of the top (+y) face."""
        bm = bmesh.new()
        w, h, d = size[0] / 2, size[1] / 2, size[2] / 2
        v = [bm.verts.new((x * w * (taper[0] if y > 0 else 1) + (shift[0] if y > 0 else 0), y * h, z * d * (taper[1] if y > 0 else 1) + (shift[1] if y > 0 else 0))) for y in (-1, 1) for z in (-1, 1) for x in (-1, 1)]
        for f in ((0, 1, 3, 2), (4, 5, 7, 6), (0, 1, 5, 4), (2, 3, 7, 6), (0, 2, 6, 4), (1, 3, 7, 5)):
            bm.faces.new([v[i] for i in f])
        return self.add(bm, mat, bevel=min(size) * 0.14 if bevel is None else bevel, pos=pos, **k)

    def lathe(self, profile, pos=(0, 0, 0), mat=None, n=28, axis='y', bevel=0.0, arc=2 * math.pi, **k):
        """profile: [(radius, height)] turned around `axis`."""
        bm = bmesh.new()
        full = abs(arc - 2 * math.pi) < 1e-6
        cnt = n if full else n + 1
        rings = []
        for r, y in profile:
            if r < 1e-6:
                rings.append([bm.verts.new((0, y, 0))])
            else:
                rings.append([bm.verts.new((math.sin(arc * i / n) * r, y, math.cos(arc * i / n) * r)) for i in range(cnt)])
        for a, b in zip(rings, rings[1:]):
            for i in range(n):
                j = (i + 1) % cnt
                if len(a) == 1 and len(b) == 1:
                    continue
                q = [a[0], b[i], b[j]] if len(a) == 1 else [a[i], a[j], b[0]] if len(b) == 1 else [a[i], a[j], b[j], b[i]]
                bm.faces.new(q)
        rot = {'y': (0, 0, 0), 'x': (0, 0, -H), 'z': (H, 0, 0)}[axis]
        base = k.pop('rot', None)
        if base is None:
            return self.add(bm, mat, bevel=bevel, pos=pos, rot=rot, **k)
        with self.at(pos, base):
            return self.add(bm, mat, bevel=bevel, rot=rot, **k)

    def cyl(self, r, h, pos=(0, 0, 0), mat=None, axis='y', n=24, r2=None, bevel=None, **k):
        r2 = r if r2 is None else r2
        b = min(r, r2, h) * 0.12 if bevel is None else bevel
        b = min(b, r * 0.9, r2 * 0.9, h * 0.45)
        p = [(0, -h / 2), (r - b, -h / 2), (r, -h / 2 + b), (r2, h / 2 - b), (r2 - b, h / 2), (0, h / 2)] if b > 0 else [(0, -h / 2), (r, -h / 2), (r2, h / 2), (0, h / 2)]
        return self.lathe(p, pos, mat, n=n, axis=axis, **k)

    def ring(self, r, tube, pos=(0, 0, 0), mat=None, axis='y', n=32, m=10, flat=1.0, **k):
        return self.lathe([(r + math.cos(2 * math.pi * i / m) * tube, math.sin(2 * math.pi * i / m) * tube * flat) for i in range(m + 1)], pos, mat, n=n, axis=axis, angle=80, **k)

    def ball(self, r, pos=(0, 0, 0), mat=None, n=20, m=12, **k):
        return self.lathe([(math.sin(math.pi * i / m) * r, -math.cos(math.pi * i / m) * r) for i in range(m + 1)], pos, mat, n=n, angle=80, **k)

    def loft(self, sections, mat=None, n=28, power=2.6, caps=True, axis='z', **k):
        """sections: [(z, width, height, x, y)] with optional corner power as a sixth value. Super-ellipse rings joined into a skin."""
        bm = bmesh.new()
        rings = []
        for s in sections:
            z, w, h = s[:3]
            x, y = (s[3], s[4]) if len(s) > 4 else (0, 0)
            p = s[5] if len(s) > 5 else power
            ring = []
            for i in range(n):
                a = 2 * math.pi * (i + 0.5) / n
                c, t = math.cos(a), math.sin(a)
                ring.append(bm.verts.new((x + math.copysign(abs(c) ** (2 / p), c) * w / 2, y + math.copysign(abs(t) ** (2 / p), t) * h / 2, z)))
            rings.append(ring)
        for a, b in zip(rings, rings[1:]):
            for i in range(n):
                j = (i + 1) % n
                bm.faces.new((a[i], a[j], b[j], b[i]))
        if caps:
            bm.faces.new(rings[0])
            bm.faces.new(rings[-1])
        rot = {'z': (0, 0, 0), 'y': (-H, 0, 0), 'x': (0, H, 0)}[axis]
        base = k.pop('rot', None)
        if base is None:
            return self.add(bm, mat, rot=rot, **k)
        with self.at(k.pop('pos', (0, 0, 0)), base):
            return self.add(bm, mat, rot=rot, **k)

    def prism(self, outline, depth, mat=None, bevel=0.0, **k):
        """Outline in the xy plane, given thickness along z (centred)."""
        bm = bmesh.new()
        a = [bm.verts.new((x, y, depth / 2)) for x, y in outline]
        b = [bm.verts.new((x, y, -depth / 2)) for x, y in outline]
        bm.faces.new(a)
        bm.faces.new(b)
        for i in range(len(a)):
            j = (i + 1) % len(a)
            bm.faces.new((a[i], a[j], b[j], b[i]))
        return self.add(bm, mat, bevel=bevel, **k)

    def tube(self, pts, r, mat=None, n=10, res=6, ribs=0.0, caps=True, **k):
        """Smooth hose through the points. ribs: ring spacing for a corrugated hose."""
        path = _catmull([Vector(p) for p in pts], res)
        if ribs:
            L = sum((b - a).length for a, b in zip(path, path[1:]))
            path = _resample(path, max(4, int(L / ribs) * 2))
        bm = bmesh.new()
        up = Vector((0, 1, 0))
        t0 = (path[1] - path[0]).normalized()
        if abs(t0.dot(up)) > 0.9:
            up = Vector((1, 0, 0))
        nrm = (up - t0 * up.dot(t0)).normalized()
        rings = []
        for i, p in enumerate(path):
            t = (path[min(i + 1, len(path) - 1)] - path[max(i - 1, 0)]).normalized()
            nrm = (nrm - t * nrm.dot(t)).normalized()
            bi = t.cross(nrm)
            rr = r * (1.0 if not ribs else (1.12 if i % 2 else 0.86))
            rings.append([bm.verts.new(p + (nrm * math.cos(2 * math.pi * j / n) + bi * math.sin(2 * math.pi * j / n)) * rr) for j in range(n)])
        for a, b in zip(rings, rings[1:]):
            for j in range(n):
                bm.faces.new((a[j], a[(j + 1) % n], b[(j + 1) % n], b[j]))
        if caps:
            bm.faces.new(rings[0])
            bm.faces.new(rings[-1])
        return self.add(bm, mat, angle=70, **k)

    def rod(self, a, b, r, mat=None, n=14, bevel=0.0, r2=None, **k):
        a, b = Vector(a), Vector(b)
        d = b - a
        q = Vector((0, 1, 0)).rotation_difference(d.normalized())
        self.stack.append(self.stack[-1] @ Matrix.Translation((a + b) / 2) @ q.to_matrix().to_4x4())
        o = self.cyl(r, d.length, (0, 0, 0), mat, n=n, bevel=bevel, r2=r2, **k)
        self.stack.pop()
        return o

    def beam(self, a, b, w, d, mat=None, bevel=0.006, up=(0, 0, 1), **k):
        """Rectangular bar from a to b. w across, d along `up`."""
        a, b = Vector(a), Vector(b)
        y = (b - a).normalized()
        z = Vector(up)
        z = (z - y * z.dot(y)).normalized()
        x = y.cross(z)
        M = Matrix((x, y, z)).transposed().to_4x4()
        self.stack.append(self.stack[-1] @ Matrix.Translation((a + b) / 2) @ M)
        o = self.box((w, (b - a).length, d), (0, 0, 0), mat, bevel=bevel, **k)
        self.stack.pop()
        return o

    def bolt(self, pos, r=0.006, mat=None, axis='y', **k):
        return self.lathe([(0, -r * 0.4), (r * 1.3, -r * 0.4), (r * 1.3, 0), (r * 0.95, r * 0.12), (r * 0.95, r * 0.8), (r * 0.7, r), (0, r)], pos, mat, n=6, axis=axis, angle=20, **k)

    def text(self, body, size, mat=None, depth=0.001, pos=(0, 0, 0), rot=(0, 0, 0), font=None, res=1, **k):
        """Raised lettering in the xy plane, facing +z."""
        c = bpy.data.curves.new('t', 'FONT')
        c.body, c.size, c.extrude, c.align_x, c.align_y, c.resolution_u = body, size, depth / 2, 'CENTER', 'CENTER', res
        if font:
            c.font = font
        o = bpy.data.objects.new('t', c)
        bpy.context.scene.collection.objects.link(o)
        dg = bpy.context.evaluated_depsgraph_get()
        me = bpy.data.meshes.new_from_object(o.evaluated_get(dg))
        bpy.data.objects.remove(o)
        bm = bmesh.new()
        bm.from_mesh(me)
        bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.calc_center_median().z < -depth * 0.4], context='FACES')  # the back is never seen
        return self.add(bm, mat, pos=pos, rot=rot, angle=20, **k)

    def quilt(self, w, d, nx, nz, h, pos=(0, 0, 0), mat=None, k=4, **kw):
        """Upholstery: a padded sheet facing +y, sewn into nx by nz cushions."""
        bm = bmesh.new()
        X, Z = nx * k, nz * k
        f = lambda t, n: max(0.0, 1 - abs(2 * ((t * n) % 1.0) - 1) ** 3) if 0 < t < 1 else 0.0
        g = [[bm.verts.new(((i / X - 0.5) * w, h * math.sqrt(f(i / X, nx) * f(j / Z, nz)), (j / Z - 0.5) * d)) for j in range(Z + 1)] for i in range(X + 1)]
        for i in range(X):
            for j in range(Z):
                bm.faces.new((g[i][j], g[i][j + 1], g[i + 1][j + 1], g[i + 1][j]))
        return self.add(bm, mat, pos=pos, angle=70, **kw)

    def seam(self, pts, mat, r=0.0011, dash=0.0075, gap=0.005):
        """Stitches along a path."""
        path = _catmull([Vector(p) for p in pts], 8)
        L = sum((b - a).length for a, b in zip(path, path[1:]))
        n = max(1, int(L / (dash + gap)))
        line = _resample(path, n * 4)
        for i in range(n):
            self.rod(line[i * 4], line[i * 4 + 2], r, mat, n=4)

    # ---- light map
    def unwrap(self):
        """One light map layout for all parts. Each part's `density` scales its share."""
        for o in bpy.context.selected_objects:
            o.select_set(False)
        dg = bpy.context.evaluated_depsgraph_get()
        for o in self.objects:  # bevels and other modifiers become real geometry first
            me = bpy.data.meshes.new_from_object(o.evaluated_get(dg), preserve_all_data_layers=True, depsgraph=dg)
            o.modifiers.clear()
            o.data = me
            if not me.uv_layers:
                me.uv_layers.new(name='LM')
        for o in self.objects:
            o.select_set(True)
        bpy.context.view_layer.objects.active = self.objects[0]
        bpy.ops.object.mode_set(mode='EDIT')
        bpy.ops.mesh.select_all(action='SELECT')
        bpy.ops.uv.smart_project(angle_limit=math.radians(58), island_margin=0.0, area_weight=0.0, correct_aspect=False, scale_to_bounds=False)
        bpy.ops.uv.average_islands_scale()
        bpy.ops.object.mode_set(mode='OBJECT')
        for o in self.objects:
            uv = o.data.uv_layers.active.data
            for l in uv:
                l.uv = l.uv * o['density']
        bpy.ops.object.mode_set(mode='EDIT')
        bpy.ops.mesh.select_all(action='SELECT')
        bpy.ops.uv.select_all(action='SELECT')
        bpy.ops.uv.pack_islands(rotate=True, scale=True, margin_method='FRACTION', margin=0.0011, shape_method='AABB')
        bpy.ops.object.mode_set(mode='OBJECT')

    # ---- output
    def _eval(self):
        dg = bpy.context.evaluated_depsgraph_get()
        for o in self.objects:
            e = o.evaluated_get(dg)
            yield o, e, e.to_mesh()
            e.to_mesh_clear()

    def triangles(self):
        n = 0
        for _, _, me in self._eval():
            me.calc_loop_triangles()
            n += len(me.loop_triangles)
        return n

    def export(self, path, meta=None):
        mats = list(Mat.all.values())
        pos, nor, uv, mid, bone, tag, idx = [], [], [], [], [], [], []
        for o, e, me in self._eval():
            me.calc_loop_triangles()
            cn = me.corner_normals
            layer = me.uv_layers.active
            seen = {}
            for t in me.loop_triangles:
                m = me.materials[t.material_index].name
                for l in t.loops:
                    v = me.loops[l].vertex_index
                    n = cn[l].vector
                    u = layer.data[l].uv if layer else (0.0, 0.0)
                    key = (v, round(n.x * 200), round(n.y * 200), round(n.z * 200), round(u[0] * 16384), round(u[1] * 16384), m)
                    i = seen.get(key)
                    if i is None:
                        i = seen[key] = len(pos) // 3
                        pos.extend(me.vertices[v].co)
                        nor.extend(n)
                        uv.extend(u)
                        mid.append(next(k for k, x in enumerate(mats) if x.name == m))
                        bone.append(o['bone'])
                        tag.append(o['tag'])
                    idx.append(i)
        head = {'verts': len(bone), 'tris': len(idx) // 3, 'mats': [[m.name, m.color, m.rough, m.metal, m.glow] for m in mats], 'meta': meta or {}}
        os.makedirs(os.path.dirname(path), exist_ok=True)
        js = json.dumps(head).encode()
        js += b' ' * (-len(js) % 4)
        with open(path, 'wb') as f:
            f.write(struct.pack('<I', len(js)) + js)
            for fmt, a in (('f', pos), ('f', nor), ('f', uv), ('I', mid), ('I', bone), ('I', tag), ('I', idx)):
                f.write(struct.pack(f'<{len(a)}{fmt}', *a))
        print(f'EXPORT {path}: {head["tris"]} triangles, {head["verts"]} vertices, {len(self.objects)} parts')


class _Push:
    def __init__(self, kit, M):
        self.kit, self.M = kit, M

    def __enter__(self):
        self.kit.stack.append(self.kit.stack[-1] @ self.M)
        return self.kit

    def __exit__(self, *a):
        self.kit.stack.pop()


def _euler(r):
    """three.js 'XYZ': R = Rx * Ry * Rz."""
    return Matrix.Rotation(r[0], 4, 'X') @ Matrix.Rotation(r[1], 4, 'Y') @ Matrix.Rotation(r[2], 4, 'Z')


def _catmull(p, res):
    if len(p) == 2:
        return p
    out = []
    q = [p[0] * 2 - p[1], *p, p[-1] * 2 - p[-2]]
    for i in range(1, len(q) - 2):
        a, b, c, d = q[i - 1:i + 3]
        for s in range(res):
            t = s / res
            out.append(0.5 * ((2 * b) + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3))
    return out + [p[-1]]


def _resample(p, n):
    acc = [0.0]
    for a, b in zip(p, p[1:]):
        acc.append(acc[-1] + (b - a).length)
    out, k = [], 0
    for i in range(n + 1):
        s = acc[-1] * i / n
        while k < len(p) - 2 and acc[k + 1] < s:
            k += 1
        f = (s - acc[k]) / max(1e-9, acc[k + 1] - acc[k])
        out.append(p[k].lerp(p[k + 1], min(1, f)))
    return out


def preview(path, cam, target, fov=45, size=(960, 720), samples=24, world=0.5, sun=2.5):
    """Quick picture of the current scene. cam and target are in game axes."""
    S = bpy.context.scene
    conv = lambda v: Vector((v[0], -v[2], v[1]))
    c = bpy.data.cameras.new('cam')
    c.angle = math.radians(fov)
    c.clip_start = 0.01
    o = bpy.data.objects.new('cam', c)
    S.collection.objects.link(o)
    o.location = conv(cam)
    o.rotation_euler = (conv(target) - conv(cam)).to_track_quat('-Z', 'Y').to_euler()
    S.camera = o
    if not S.world:
        w = S.world = bpy.data.worlds.new('w')
        w.use_nodes = True
    bg = next(n for n in S.world.node_tree.nodes if n.type == 'BACKGROUND')
    bg.inputs[0].default_value = (0.62, 0.7, 0.8, 1)
    bg.inputs[1].default_value = world
    L = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN'))
    L.data.energy, L.data.angle = sun, 0.2
    L.rotation_euler = (0.7, 0.35, 0.4)
    S.collection.objects.link(L)
    gpu()
    S.cycles.samples, S.cycles.use_denoising = samples, True
    S.render.resolution_x, S.render.resolution_y, S.render.resolution_percentage = *size, 100
    S.view_settings.view_transform = 'AgX'
    S.render.filepath = path
    S.render.image_settings.file_format = 'JPEG'
    bpy.ops.render.render(write_still=True)
    bpy.data.objects.remove(o)
    bpy.data.objects.remove(L)


def gpu():
    S = bpy.context.scene
    S.render.engine = 'CYCLES'
    p = bpy.context.preferences.addons['cycles'].preferences
    for t in ('OPTIX', 'CUDA', 'HIP', 'METAL', 'ONEAPI'):
        try:
            p.compute_device_type = t
        except TypeError:
            continue
        p.get_devices()
        got = [d for d in p.devices if d.type == t]
        if got:
            for d in p.devices:
                d.use = d.type == t
            S.cycles.device = 'GPU'
            return t
    S.cycles.device = 'CPU'
    return 'CPU'


def bake(kit, size, samples, name, world, lamps):
    """Gathers light into an image through Cycles. The result is what a white surface would reflect."""
    S = bpy.context.scene
    print('BAKE', name, gpu())
    img = bpy.data.images.new(name, size, size, alpha=False, float_buffer=True)
    img.colorspace_settings.name = 'Non-Color'
    for m in {s.material for o in kit.objects for s in o.material_slots}:
        t = m.node_tree
        n = t.nodes.get('BAKE') or t.nodes.new('ShaderNodeTexImage')
        n.name, n.image = 'BAKE', img
        t.nodes.active = n
        b = next(x for x in t.nodes if x.type == 'BSDF_PRINCIPLED')
        d = Mat.all[m.name]
        b.inputs['Metallic'].default_value = 0  # metal has no diffuse light to bake, so gather as if painted
        b.inputs['Specular IOR Level'].default_value = 0
        b.inputs['Emission Strength'].default_value = d.glow * lamps
    if not S.world:
        S.world = bpy.data.worlds.new('w')
        S.world.use_nodes = True
    bg = next(n for n in S.world.node_tree.nodes if n.type == 'BACKGROUND')
    bg.inputs[0].default_value = (1, 1, 1, 1)
    bg.inputs[1].default_value = world
    S.cycles.samples, S.cycles.use_adaptive_sampling, S.cycles.max_bounces, S.cycles.diffuse_bounces, S.cycles.sample_clamp_indirect = samples, False, 4, 4, 4
    B = S.render.bake
    B.use_pass_direct, B.use_pass_indirect, B.use_pass_color, B.margin, B.margin_type, B.use_clear, B.use_selected_to_active = True, True, False, 5, 'EXTEND', True, False
    for o in bpy.context.selected_objects:
        o.select_set(False)
    # one joined copy bakes in a single pass; part by part would restart the renderer hundreds of times
    for o in kit.objects:
        o.hide_render = False
        o.select_set(True)
    bpy.context.view_layer.objects.active = kit.objects[0]
    bpy.ops.object.duplicate()
    bpy.ops.object.join()
    whole = bpy.context.view_layer.objects.active
    for o in kit.objects:
        o.hide_render = True
    bpy.ops.object.bake(type='DIFFUSE')
    bpy.data.objects.remove(whole, do_unlink=True)
    for o in kit.objects:
        o.hide_render = False
    import numpy as np
    a = np.empty(size * size * 4, dtype=np.float32)
    img.pixels.foreach_get(a)
    return a.reshape(size, size, 4)[:, :, :3]
