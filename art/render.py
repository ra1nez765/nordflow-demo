# Renders the product pictures for the demo. Run: blender -b -P art/render.py -- <out_dir> <size> <samples> [names]
import bpy, sys, math, os
from mathutils import Vector

args = sys.argv[sys.argv.index("--") + 1:]
OUT, SIZE, SAMPLES = args[0], int(args[1]), int(args[2])
ONLY = args[3].split(",") if len(args) > 3 and args[3] != "all" else None
WOOD = args[4] if len(args) > 4 else "oak"
CUT = len(args) > 5 and args[5] == "cut"  # transparent picture: the object with its shadow, the backdrop colour comes from CSS
SHIFT = 0
os.makedirs(OUT, exist_ok=True)


def srgb(h):
    h = h.lstrip("#")
    c = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return tuple(x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in c) + (1,)


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    s = bpy.context.scene
    s.render.engine = "CYCLES"
    s.cycles.device = "CPU"
    s.cycles.samples = SAMPLES
    s.cycles.use_denoising = True
    s.cycles.max_bounces = 5
    s.render.threads_mode = "FIXED"
    s.render.threads = 6
    s.render.resolution_x = s.render.resolution_y = SIZE
    s.render.image_settings.file_format = "PNG"
    s.view_settings.view_transform = "Standard"
    w = bpy.data.worlds.new("w")
    w.use_nodes = True
    s.world = w
    bg = next(n for n in w.node_tree.nodes if n.type == "BACKGROUND")
    bg.inputs["Color"].default_value = (1, 1, 1, 1)
    bg.inputs["Strength"].default_value = 0.42
    return s


def mat(name, color, rough=0.5, metal=0.0, wood=None, weave=False):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    b = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
    b.inputs["Base Color"].default_value = srgb(color)
    b.inputs["Roughness"].default_value = rough
    b.inputs["Metallic"].default_value = metal
    if wood:
        tc = nt.nodes.new("ShaderNodeTexCoord")
        mp = nt.nodes.new("ShaderNodeMapping")
        mp.inputs["Scale"].default_value = wood[1]
        nz = nt.nodes.new("ShaderNodeTexNoise")
        nz.inputs["Scale"].default_value = 3.2
        nz.inputs["Detail"].default_value = 7
        nz.inputs["Distortion"].default_value = 0.8
        rp = nt.nodes.new("ShaderNodeValToRGB")
        rp.color_ramp.elements[0].position = 0.32
        rp.color_ramp.elements[1].position = 0.72
        rp.color_ramp.elements[0].color = srgb(wood[0])
        rp.color_ramp.elements[1].color = srgb(color)
        nt.links.new(tc.outputs["Object"], mp.inputs["Vector"])
        nt.links.new(mp.outputs["Vector"], nz.inputs["Vector"])
        nt.links.new(nz.outputs["Fac"], rp.inputs["Fac"])
        nt.links.new(rp.outputs["Color"], b.inputs["Base Color"])
    if weave:
        tc = nt.nodes.new("ShaderNodeTexCoord")
        nz = nt.nodes.new("ShaderNodeTexNoise")
        nz.inputs["Scale"].default_value = 160
        bp = nt.nodes.new("ShaderNodeBump")
        bp.inputs["Strength"].default_value = 0.35
        bp.inputs["Distance"].default_value = 0.01
        nt.links.new(tc.outputs["Object"], nz.inputs["Vector"])
        nt.links.new(nz.outputs["Fac"], bp.inputs["Height"])
        nt.links.new(bp.outputs["Normal"], b.inputs["Normal"])
    return m


def finish(o, m, bevel=0.008, seg=3):
    o.data.materials.append(m)
    if bevel:
        md = o.modifiers.new("b", "BEVEL")
        md.width = bevel
        md.segments = seg
        md.limit_method = "ANGLE"
    for p in o.data.polygons:
        p.use_smooth = True
    md = o.modifiers.new("n", "WEIGHTED_NORMAL")
    md.keep_sharp = True
    return o


def box(c, s, m, bevel=0.008, rot=(0, 0, 0), seg=3):
    bpy.ops.mesh.primitive_cube_add(size=1, location=c, rotation=rot)
    o = bpy.context.object
    o.scale = s
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    return finish(o, m, bevel, seg)


def cyl(c, r, h, m, bevel=0.006, rot=(0, 0, 0), v=72, r2=None):
    if r2 is None:
        bpy.ops.mesh.primitive_cylinder_add(radius=r, depth=h, location=c, rotation=rot, vertices=v)
    else:
        bpy.ops.mesh.primitive_cone_add(radius1=r, radius2=r2, depth=h, location=c, rotation=rot, vertices=v)
    return finish(bpy.context.object, m, bevel)


def rod(a, b, r, m, r2=None):
    a, b = Vector(a), Vector(b)
    d = b - a
    q = d.to_track_quat("Z", "Y").to_euler()
    return cyl((a + b) / 2, r, d.length, m, 0.003, q, 32, r2)


def cushion(c, s, m, soft=0.07, rot=(0, 0, 0)):
    return box(c, s, m, soft, rot, 10)


TONES = {"oak": ("#D9AE78", "#B98247"), "walnut": ("#8A5A3A", "#5A3521"), "ash": ("#EAD9BC", "#CDB38A")}


def oak(axis="x"):
    """The wood the client asked for. All products are made of the same three species."""
    sc = {"x": (0.5, 7, 7), "y": (7, 0.5, 7), "z": (7, 7, 0.5)}[axis]
    return mat("wood" + axis, TONES[WOOD][0], 0.42, wood=(TONES[WOOD][1], sc))


walnut = oak


def table():
    t, l = oak("x"), oak("z")
    box((0, 0, 0.73), (1.9, 0.92, 0.045), t, 0.016)
    for y in (-0.33, 0.33):
        box((0, y, 0.67), (1.5, 0.03, 0.07), t)
    for x in (-1, 1):
        for y in (-1, 1):
            rod((x * 0.84, y * 0.39, 0), (x * 0.72, y * 0.33, 0.71), 0.02, l, 0.034)
    v = mat("vase", "#F4F1EA", 0.35)
    cyl((0.35, 0.05, 0.85), 0.075, 0.2, v, 0.02, r2=0.045)
    return (0, 0, 0.42), 3.5


def desk():
    t, l, k = walnut("x"), mat("steel", "#1C1D20", 0.35, 0.6), mat("front", "#F3EFE6", 0.5)
    box((0, 0, 0.73), (1.5, 0.7, 0.04), t, 0.012)
    box((0.42, 0.02, 0.62), (0.56, 0.6, 0.16), k, 0.01)
    box((0.42, -0.285, 0.62), (0.2, 0.02, 0.016), l, 0.004)
    for x in (-0.68, 0.68):
        rod((x, -0.3, 0.71), (x, -0.3, 0), 0.016, l)
        rod((x, 0.3, 0.71), (x, 0.3, 0), 0.016, l)
        rod((x, -0.3, 0.016), (x, 0.3, 0.016), 0.016, l)
    s = mat("shade", "#F6C445", 0.4)
    cyl((-0.45, 0.12, 0.765), 0.09, 0.025, s, 0.008)
    rod((-0.45, 0.12, 0.77), (-0.45, 0.12, 1.1), 0.01, s)
    cyl((-0.45, 0.12, 1.14), 0.15, 0.15, s, 0.01, r2=0.07)
    box((0.35, 0.1, 0.765), (0.26, 0.19, 0.03), mat("b2", "#D6452B", 0.6), 0.004, (0, 0, 0.2))
    box((0.35, 0.1, 0.792), (0.23, 0.17, 0.024), mat("b1", "#E9E4D8", 0.6), 0.004, (0, 0, -0.1))
    return (0, 0, 0.55), 3.15


def shelf():
    w, l = oak("x"), mat("steel", "#22242A", 0.35, 0.6)
    for z in (0.12, 0.56, 1.0, 1.44, 1.88):
        box((0, 0, z), (1.2, 0.36, 0.036), w, 0.008)
    for x in (-0.55, 0.55):
        for y in (-0.15, 0.15):
            rod((x, y, 0), (x, y, 1.98), 0.014, l)
    cols = ["#D6452B", "#F3EFE6", "#1F4FD8", "#F6C445", "#F3EFE6", "#24685A", "#D6452B"]
    ms = [mat("c%d" % i, c, 0.6) for i, c in enumerate(cols)]
    x = -0.48
    for i, m in enumerate(ms):
        h = 0.24 + 0.05 * ((i * 7) % 3)
        box((x, 0, 1.018 + h / 2), (0.05, 0.22, h), m, 0.004)
        x += 0.056
    cyl((0.28, 0, 0.66), 0.1, 0.16, mat("vase", "#F4F1EA", 0.35), 0.04)
    cyl((-0.25, 0, 1.52), 0.075, 0.13, ms[2], 0.02, r2=0.1)
    box((0.22, 0, 1.55), (0.36, 0.24, 0.18), mat("bx", "#E3B98A", 0.7), 0.012)
    box((-0.3, 0, 0.23), (0.4, 0.28, 0.18), ms[5], 0.012)
    return (0, 0, 0.99), 4.15


def armchair():
    f, l = mat("fabric", "#F2EBDD", 0.95, weave=True), oak("z")
    cushion((0, -0.02, 0.42), (0.7, 0.72, 0.2), f, 0.085)
    cushion((0, 0.34, 0.72), (0.7, 0.2, 0.62), f, 0.09, (-0.2, 0, 0))
    for x in (-1, 1):
        cushion((x * 0.41, 0.0, 0.5), (0.15, 0.76, 0.4), f, 0.07)
        for y in (-0.3, 0.3):
            rod((x * 0.41, y * 1.12, 0), (x * 0.36, y, 0.34), 0.016, l, 0.026)
    return (0, 0.03, 0.5), 2.75


def dresser():
    w, k, l = walnut("x"), mat("front", "#EDE6D8", 0.55), oak("z")
    box((0, 0, 0.5), (1.5, 0.46, 0.62), w, 0.014)
    for r in range(2):
        for c in range(3):
            box((-0.485 + c * 0.485, -0.232, 0.355 + r * 0.29), (0.465, 0.02, 0.27), k, 0.008)
            cyl((-0.485 + c * 0.485, -0.255, 0.355 + r * 0.29), 0.02, 0.03, w, 0.005, (math.pi / 2, 0, 0))
    for x in (-0.62, 0.62):
        for y in (-0.15, 0.15):
            rod((x * 1.05, y * 1.15, 0), (x, y, 0.2), 0.015, l, 0.024)
    cyl((-0.42, 0, 0.91), 0.09, 0.2, mat("v", "#D6452B", 0.4), 0.02, r2=0.05)
    cyl((0.3, 0, 0.83), 0.13, 0.05, mat("p", "#F6C445", 0.6), 0.015, r2=0.17)
    return (0, 0, 0.5), 2.95


def bench():
    w, l = oak("x"), oak("z")
    box((0, 0, 0.44), (1.4, 0.38, 0.05), w, 0.018)
    for x in (-0.5, 0.5):
        box((x, 0, 0.21), (0.05, 0.32, 0.42), l, 0.012)
    box((0, 0, 0.17), (0.98, 0.05, 0.06), w, 0.01)
    cushion((-0.3, 0, 0.505), (0.62, 0.36, 0.08), mat("fab", "#24685A", 0.95, weave=True), 0.035)
    return (0, 0, 0.27), 2.55


def bed():
    w, l = oak("x"), oak("z")
    s, b, p = mat("sheet", "#F7F4EE", 0.9, weave=True), mat("blanket", "#2B57C9", 0.95, weave=True), mat("pil", "#FFFFFF", 0.9, weave=True)
    box((0, 0, 0.26), (1.7, 2.1, 0.12), w, 0.02)
    box((0, 1.05, 0.6), (1.74, 0.06, 0.8), w, 0.02)
    for x in (-0.75, 0.75):
        for y in (-0.92, 0.95):
            rod((x, y, 0), (x, y, 0.22), 0.026, l, 0.036)
    cushion((0, -0.02, 0.41), (1.6, 1.98, 0.22), s, 0.08)
    cushion((0, -0.42, 0.5), (1.68, 1.2, 0.11), b, 0.045)
    for x in (-0.4, 0.4):
        cushion((x, 0.68, 0.59), (0.68, 0.42, 0.16), p, 0.075, (0.25, 0, 0))
    return (0, 0.05, 0.35), 4.3


def stool():
    w, l = oak("x"), oak("z")
    cyl((0, 0, 0.62), 0.2, 0.05, w, 0.018)
    for i in range(4):
        a = math.pi / 4 + i * math.pi / 2
        c, s = math.cos(a), math.sin(a)
        rod((c * 0.22, s * 0.22, 0), (c * 0.13, s * 0.13, 0.6), 0.014, l, 0.02)
    bpy.ops.mesh.primitive_torus_add(major_radius=0.187, minor_radius=0.008, location=(0, 0, 0.23), major_segments=80)
    finish(bpy.context.object, mat("ring", "#1C1D20", 0.35, 0.6), 0)
    return (0, 0, 0.33), 1.75


# name: builder, backdrop colour, camera azimuth, elevation
SET = {
    "table": (table, "#E4573D", -32, 17),
    "desk": (desk, "#8FB7E8", -28, 15),
    "shelf": (shelf, "#F2B632", -30, 10),
    "armchair": (armchair, "#2E5BD7", -34, 16),
    "dresser": (dresser, "#9CC5A9", -28, 13),
    "bench": (bench, "#F0A7A0", -30, 18),
    "bed": (bed, "#E9C9A6", -36, 24),
    "stool": (stool, "#24685A", -28, 17),
}

for name, (build, bgc, az, el) in SET.items():
    if ONLY and name not in ONLY:
        continue
    s = reset()
    target, dist = build()
    # seamless studio sweep in the backdrop colour
    n = 24
    prof = [(-14, 0)] + [(3 + 2.2 * math.sin(i / n * math.pi / 2), 2.2 - 2.2 * math.cos(i / n * math.pi / 2)) for i in range(n + 1)] + [(5.2, 12)]
    vs = [(x, y, z) for y, z in prof for x in (-16, 16)]
    fs = [(2 * i, 2 * i + 1, 2 * i + 3, 2 * i + 2) for i in range(len(prof) - 1)]
    me = bpy.data.meshes.new("sweep")
    me.from_pydata(vs, [], fs)
    sweep = bpy.data.objects.new("sweep", me)
    s.collection.objects.link(sweep)
    if CUT:
        s.render.film_transparent = True
        s.render.image_settings.color_mode = "RGBA"
        sweep.is_shadow_catcher = True
    me.materials.append(mat("bg", bgc, 0.95))
    for p in me.polygons:
        p.use_smooth = True
    t = Vector(target)
    a, e = math.radians(az), math.radians(el)
    d = dist * 1.2
    pos = t + Vector((d * math.sin(a) * math.cos(e), -d * math.cos(a) * math.cos(e), d * math.sin(e)))
    cam = bpy.data.cameras.new("c")
    cam.lens = 62
    cam.shift_y = -SHIFT
    co = bpy.data.objects.new("c", cam)
    co.location = pos
    co.rotation_euler = (t - pos).to_track_quat("-Z", "Y").to_euler()
    s.collection.objects.link(co)
    s.camera = co
    sweep.rotation_euler[2] = a  # the sweep turns with the camera so the horizon never shows

    def area(loc, size, power):
        l = bpy.data.lights.new("a", "AREA")
        l.size = size
        l.energy = power
        lo = bpy.data.objects.new("a", l)
        lo.location = loc
        lo.rotation_euler = (t - Vector(loc)).to_track_quat("-Z", "Y").to_euler()
        s.collection.objects.link(lo)

    k = dist / 3
    area((-3.2 * k, -2.2 * k, 4.2 * k), 1.6 * k, 210 * k * k)
    area((3.5 * k, -3.0 * k, 2.2 * k), 3.5 * k, 45 * k * k)
    s.render.filepath = os.path.join(OUT, name + ".png")
    bpy.ops.render.render(write_still=True)
    print("DONE", name, flush=True)
