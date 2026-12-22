"""The grey solids a drawer paints over: an object as plain grey 3D, seen by the game's camera, at its final size in art pixels.

  blender -b --factory-startup --offline-mode -P tools/kit-gen/angle-ref/solids.py -- <pit|ring|ring_lit> <out.png> [pitch] [tint]

`tint` gives each material one flat colour of the sprite's own ramps instead of grey, for a drawer that starts from the picture's own
pixels (image to image) and so keeps the grey as well as the shape.

Orthographic, 30 degrees from the horizon (DECISIONS 2026-12-07), one sun from above and a soft fill, so left and right read even
(STYLE section 2, "Baked light comes from above"). What stands is scaled by 1/cos(pitch) so it is seen at its full height
(DECISIONS 2026-12-12). SS samples an art pixel; the picture is cut to hard art pixels by `flatten.py`. 1 unit = 1 art pixel.
"""
import math, random, sys
import bpy
import bmesh
from mathutils import Vector

kind, out = sys.argv[sys.argv.index("--") + 1:][:2]
rest = sys.argv[sys.argv.index("--") + 3:]
PITCH = math.radians(float(rest[0]) if rest else 30.0)
SIDE, SS = 64, 8
UP = 1 / math.cos(PITCH)
rnd = random.Random(7)

bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene


TINT = "tint" in rest
FLAT = {"stone": "9aa7b0", "wood": "7f452a", "earth": "cc8e55", "wall": "7f452a", "deep": "3f1e17", "dark": "1f1210", "ash": "3f1e17"}   # steps of the stone and bark ramps (palette.ts)
linear = lambda c: c / 12.92 if c <= .04045 else ((c + .055) / 1.055) ** 2.4


def mat(name, v):
    c = [linear(int(FLAT[name][i:i + 2], 16) / 255) for i in (0, 2, 4)] if TINT else (v, v, v)
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (*c, 1)
    b.inputs["Roughness"].default_value = 1
    return m


STONE, WOOD, EARTH, DARK = mat("stone", .55), mat("wood", .3), mat("earth", .5), mat("dark", .02)
ASH, WALL, DEEP = mat("ash", .09), mat("wall", .3), mat("deep", .1)


def mesh(name, verts, faces, m, smooth=False):
    me = bpy.data.meshes.new(name)
    me.from_pydata(verts, [], faces)
    me.update()
    o = bpy.data.objects.new(name, me)
    o.data.materials.append(m)
    sc.collection.objects.link(o)
    for p in me.polygons:
        p.use_smooth = smooth
    return o


def stone(x, y, rx, ry, h, turn):
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=2, radius=1)
    for v in bm.verts:
        k = 1 + rnd.uniform(-.08, .08)
        # a flattened lump: its sides are full, its foot sits in the ground
        v.co = Vector((v.co.x * rx * k, v.co.y * ry * k, max(-.25, v.co.z) * h * k * UP))
    me = bpy.data.meshes.new("stone")
    bm.to_mesh(me)
    o = bpy.data.objects.new("stone", me)
    o.data.materials.append(STONE)
    o.location, o.rotation_euler = (x, y, 0), (0, 0, turn)
    sc.collection.objects.link(o)


def log(x, y, length, r, turn, lift, lean):
    bpy.ops.mesh.primitive_cylinder_add(vertices=14, radius=r, depth=length, location=(x, y, lift * UP), rotation=(0, math.pi / 2 - lean, turn))
    bpy.context.object.data.materials.append(WOOD)


def ring(width):
    """Fourteen stones on a circle, `width` across their outer edges, and crossed logs inside."""
    n, h = 14, 3.2
    rad = width / 2 - 3.6
    for i in range(n):
        a = 2 * math.pi * (i + .5) / n
        stone(rad * math.cos(a), rad * math.sin(a), 3.7 * rnd.uniform(.9, 1.06), 4.9 * rnd.uniform(.92, 1.08), h * rnd.uniform(.85, 1.1), a)
    # the ash bed inside the stones, and two logs crossed on it
    mesh("ash", [((rad - 1) * math.cos(2 * math.pi * i / 48), (rad - 1) * math.sin(2 * math.pi * i / 48), .3) for i in range(48)], [tuple(range(48))], ASH)
    log(0, -2, 27, 2.1, math.radians(24), 1.6, 0)
    log(0, -3, 26, 2.0, math.radians(-28), 3.6, 0)


def pit(width):
    """A round mouth with a low broken earth rim; the shaft's far wall falls away into black."""
    seg, r = 72, width / 2
    waves = [(rnd.uniform(0, 6.28), k, amp) for k, amp in ((3, .020), (5, .018), (9, .014), (14, .010))]
    rough = lambda a: 1 + sum(amp * math.sin(k * a + ph) for ph, k, amp in waves)
    chips = [1.0 if rnd.random() > .28 else .35 for _ in range(24)]
    prof = lambda a: chips[int(a / (2 * math.pi) * 24) % 24]
    rows = []
    for i in range(seg):
        a = 2 * math.pi * i / seg
        k, top, c, s = rough(a), 1.5 * prof(a) * UP, math.cos(a), math.sin(a)
        ring_r = [(r * k, 0), (r * k - 1.4, top), (r * k - 4.2, top * .8), (r * k - 5.0, -1.5 * UP), (r * k - 5.3, -4.5 * UP), (r * k - 5.6, -8 * UP), (r * k - 5.8, -40 * UP)]
        rows.append([(q * c, q * s, z) for q, z in ring_r])
    m = len(rows[0])
    verts = [v for row in rows for v in row]
    faces = [(i * m + j, ((i + 1) % seg) * m + j, ((i + 1) % seg) * m + j + 1, i * m + j + 1) for i in range(seg) for j in range(m - 1)]
    o = mesh("pit", verts, faces, EARTH)
    for q in (WALL, DEEP, DARK):
        o.data.materials.append(q)
    for p in o.data.polygons:
        p.material_index = {m - 2: 3, m - 3: 2, m - 4: 1}.get(p.index % (m - 1), 0)
    mesh("floor", [((r * 1.0 - 5.8) * math.cos(2 * math.pi * i / seg), (r - 5.8) * math.sin(2 * math.pi * i / seg), -40 * UP) for i in range(seg)], [tuple(range(seg))], DARK)


    # the ground round the mouth: it hides the shaft from outside and is itself not drawn
    edge = [(r * rough(2 * math.pi * i / seg) - .05, 2 * math.pi * i / seg) for i in range(seg)]
    g = [(q * math.cos(a), q * math.sin(a), 0) for q, a in edge] + [(200 * math.cos(a), 200 * math.sin(a), 0) for _, a in edge]
    ground = mesh("ground", g, [(i, (i + 1) % seg, seg + (i + 1) % seg, seg + i) for i in range(seg)], EARTH)
    ground.is_holdout = True


{"pit": lambda: pit(44), "ring": lambda: ring(51), "ring_lit": lambda: ring(51)}[kind]()

cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
cam.data.type, cam.data.ortho_scale, cam.data.clip_end = "ORTHO", SIDE, 1000
cam.location = (0, -300 * math.cos(PITCH), 300 * math.sin(PITCH))
cam.rotation_euler = (math.pi / 2 - PITCH, 0, 0)
sc.collection.objects.link(cam)
sc.camera = cam
sun = bpy.data.objects.new("sun", bpy.data.lights.new("sun", "SUN"))
sun.data.energy, sun.data.angle, sun.rotation_euler = 3.2, .5, (math.radians(24), 0, 0)   # from above and a little toward the viewer's side, so the far wall and the front faces are both lit
sc.collection.objects.link(sun)
w = bpy.data.worlds.new("w")
sc.world, w.use_nodes = w, True
w.node_tree.nodes["Background"].inputs[1].default_value = .35
sc.render.engine, sc.cycles.samples, sc.cycles.use_denoising = "CYCLES", 48, False
sc.render.threads_mode, sc.render.threads = "FIXED", 3
sc.render.film_transparent = True
sc.view_settings.view_transform = "Standard"
sc.render.resolution_x = sc.render.resolution_y = SIDE * SS
sc.render.image_settings.file_format, sc.render.image_settings.color_mode = "PNG", "RGBA"
sc.render.filepath = out
bpy.ops.render.render(write_still=True)
