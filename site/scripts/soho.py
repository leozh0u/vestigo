"""Render the loft and approach with Blender 4.5. Units are metres, +Z up."""

import argparse
import json
import random
import runpy
import time
from math import cos, pi, sin
from pathlib import Path

import bpy
from bpy_extras.object_utils import world_to_camera_view
from mathutils import Euler, Vector

site = Path(__file__).resolve().parents[1]
base = site / "media/continuous"
assets = base / "assets"
out = site.parent / "output"
parser = argparse.ArgumentParser()
parser.add_argument("--width", type=int, default=720)
parser.add_argument("--samples", type=int, default=8)
parser.add_argument("--frames", default="105,151,187,212")
parser.add_argument("--prefix", default="test")
args = parser.parse_args()
rng = random.Random(811)
bpy.ops.wm.read_factory_settings(use_empty=True)
s = bpy.context.scene
s.render.engine = "CYCLES"
pr = bpy.context.preferences.addons["cycles"].preferences
pr.compute_device_type = "METAL"
pr.get_devices()
for device in pr.devices:
    device.use = device.type == "METAL"
s.cycles.device = "GPU"
s.cycles.samples = args.samples
s.cycles.use_denoising = True
s.cycles.max_bounces = 4
s.cycles.diffuse_bounces = 3
s.cycles.glossy_bounces = 3
s.cycles.sample_clamp_indirect = 4
s.cycles.adaptive_threshold = 0.045
s.render.resolution_x = args.width
s.render.resolution_y = round(args.width * 9 / 16)
s.render.resolution_percentage = 100
s.render.image_settings.file_format = "PNG"
s.render.image_settings.color_mode = "RGBA"
s.render.fps = 24
s.render.film_transparent = True
s.render.use_persistent_data = True
s.render.use_motion_blur = True
s.render.motion_blur_shutter = 0.27
s.view_settings.view_transform = "AgX"
s.view_settings.look = "AgX - Medium High Contrast"
s.frame_start = 0
s.frame_end = 239


def mat(name, rgb, roughness=0.6, metallic=0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    m.diffuse_color = (*rgb, 1)
    bs = m.node_tree.nodes.get("Principled BSDF").inputs
    bs["Base Color"].default_value = (*rgb, 1)
    bs["Roughness"].default_value = roughness
    bs["Metallic"].default_value = metallic
    return m


def texture(m, path, socket, coord=None, projection="FLAT", bump=0.0):
    n = m.node_tree.nodes
    link = m.node_tree.links.new
    t = n.new("ShaderNodeTexImage")
    t.image = bpy.data.images.load(str(path), check_existing=True)
    t.projection = projection
    if coord:
        link(coord, t.inputs[0])
    if socket != "Base Color":
        t.image.colorspace_settings.name = "Non-Color"
    color = t.outputs["Color"]
    if bump:
        b = n.new("ShaderNodeBump")
        b.inputs["Distance"].default_value = bump
        b.inputs["Strength"].default_value = 0.6
        link(color, b.inputs["Height"])
        color = b.outputs["Normal"]
    link(color, n.get("Principled BSDF").inputs[socket])
    return t


def pbr(name, scale=2):
    m = mat(name, (0.48, 0.43, 0.38))
    n = m.node_tree.nodes
    link = m.node_tree.links.new
    geo = n.new("ShaderNodeNewGeometry")
    v = n.new("ShaderNodeVectorMath")
    v.operation = "SCALE"
    v.inputs[3].default_value = 1 / scale
    link(geo.outputs["Position"], v.inputs[0])
    for a, b, d in [
        ("Diffuse", "Base Color", 0),
        ("Rough", "Roughness", 0),
        ("Displacement", "Normal", 0.018 if "brick" in name else 0.004),
    ]:
        f = assets / name / (a + ".jpg")
        if f.exists():
            texture(m, f, b, v.outputs[0], "BOX", d)
    return m


def mesh(name, verts, faces, m):
    geo = bpy.data.meshes.new(name)
    geo.from_pydata(verts, [], faces)
    geo.materials.append(m)
    o = bpy.data.objects.new(name, geo)
    s.collection.objects.link(o)
    return o


def box(name, center, dimensions, material, bevel=0):
    x, y, z = [d / 2 for d in dimensions]
    v = [
        (-x, -y, -z),
        (x, -y, -z),
        (x, y, -z),
        (-x, y, -z),
        (-x, -y, z),
        (x, -y, z),
        (x, y, z),
        (-x, y, z),
    ]
    o = mesh(
        name,
        v,
        [
            (0, 3, 2, 1),
            (4, 5, 6, 7),
            (0, 1, 5, 4),
            (1, 2, 6, 5),
            (2, 3, 7, 6),
            (3, 0, 4, 7),
        ],
        material,
    )
    o.location = center
    if bevel:
        b = o.modifiers.new("Rounded edges", "BEVEL")
        b.width = bevel
        b.segments = 3
        o.modifiers.new("Normals", "WEIGHTED_NORMAL")
    return o


def wire(name, points, radius, m):
    c = bpy.data.curves.new(name, "CURVE")
    c.dimensions = "3D"
    c.bevel_depth = radius
    c.bevel_resolution = 3
    sp = c.splines.new("POLY")
    sp.points.add(len(points) - 1)
    for p, v in zip(sp.points, points):
        p.co = (*v, 1)
    o = bpy.data.objects.new(name, c)
    s.collection.objects.link(o)
    o.data.materials.append(m)
    return o


def scanned(name, pos, height, yaw=0):
    with bpy.data.libraries.load(str(assets / name / (name + ".blend"))) as (lib, data):
        data.objects = lib.objects
    objs = [o for o in data.objects if o]
    for o in objs:
        s.collection.objects.link(o)
    bpy.context.view_layer.update()
    corners = [
        o.matrix_world @ Vector(p)
        for o in objs
        if o.type == "MESH" and not o.hide_render and not o.name.startswith("wdg_")
        for p in o.bound_box
    ]
    low, hi = [
        Vector([fn(v[k] for v in corners) for k in range(3)]) for fn in [min, max]
    ]
    root = bpy.data.objects.new(name, None)
    s.collection.objects.link(root)
    for o in objs:
        if o.name.startswith("wdg_"):
            o.hide_render = True
        if o.parent not in objs:
            w = o.matrix_world.copy()
            o.parent = root
            o.matrix_world = w
    if name == "painted_wooden_chair_01":
        for material in {
            slot.material for o in objs for slot in o.material_slots if slot.material
        }:
            if not material.use_nodes:
                continue
            nodes = material.node_tree.nodes
            for shader in list(nodes):
                if shader.type != "BSDF_PRINCIPLED":
                    continue
                color = shader.inputs["Base Color"]
                if not color.is_linked:
                    continue
                mix = nodes.new("ShaderNodeMixRGB")
                mix.blend_type = "MULTIPLY"
                mix.inputs[0].default_value = 1
                mix.inputs[2].default_value = (0.105, 0.062, 0.039, 1)
                material.node_tree.links.new(color.links[0].from_socket, mix.inputs[1])
                material.node_tree.links.new(mix.outputs[0], color)
    scale = height / (hi.z - low.z)
    root.scale = (scale,) * 3
    root.rotation_euler.z = yaw
    pivot = (hi + low) / 2
    pivot.z = low.z
    root.location = Vector(pos) - root.rotation_euler.to_matrix() @ (pivot * scale)
    print(name, tuple(round(v, 3) for v in (hi - low) * scale))
    return root


oak = pbr("oak_veneer_01", 1.2)
wall = pbr("plastered_wall_02", 1.41)
n = wall.node_tree.nodes
l = wall.node_tree.links.new
g = n.new("ShaderNodeNewGeometry")
tex = n.new("ShaderNodeTexNoise")
tex.inputs["Scale"].default_value = 165
tex.inputs["Detail"].default_value = 4
l(g.outputs["Position"], tex.inputs[0])
b = n.new("ShaderNodeBump")
b.inputs["Distance"].default_value = 0.0028
b.inputs["Strength"].default_value = 0.73
l(tex.outputs[0], b.inputs["Height"])
l(n.get("Bump").outputs["Normal"], b.inputs["Normal"])
l(b.outputs[0], n.get("Principled BSDF").inputs["Normal"])
floor = pbr("old_wood_floor", 1.9)
navy = mat("Indigo linen", (0.013, 0.024, 0.061), 0.92)
black = mat("Soft black", (0.012, 0.009, 0.008), 0.48)
bone = mat("Ivory", (0.81, 0.75, 0.62))
brass = mat("Brass", (0.5, 0.26, 0.08), 0.32, 0.8)
steel = mat("Enamel", (0.046, 0.067, 0.059), 0.38, 0.55)
paper = mat("Paper", (0.72, 0.65, 0.53), 0.87)
box("Floorboards", (0, 2.5, -0.08), (5.5, 5.1, 0.16), floor)
box("Limewash", (0, 5.1, 1.65), (5.7, 0.2, 3.4), wall)
box("Ceiling", (0, 2.5, 3.35), (5.5, 5, 0.2), wall)
# Woven runner with faded borders and imperfect fringes.
rust = mat("Madder", (0.21, 0.047, 0.018), 0.93)
flax = mat("Flax", (0.41, 0.266, 0.124), 0.89)
box("Runner", (-0.015, 2.62, 0.007), (2.45, 2.56, 0.014), rust, 0.006)
for j in range(7):
    box(
        "Border",
        (-0.015, 2.62, 0.014 + j * 0.00028),
        (2.39 - j * 0.069, 2.50 - j * 0.069, 0.00028),
        [navy, flax, rust, navy, rust, flax, navy][j],
    )
for j in range(-5, 6):
    for k in range(-5, 6):
        for a in range(3):
            size = [0.125, 0.095, 0.04][a]
            o = box(
                "Medallion",
                (-0.015 + j * 0.173, 2.62 + k * 0.182, 0.016 + a * 0.00026),
                (size, size, 0.00026),
                [rust, navy, flax][a],
            )
            o.rotation_euler.z = pi / 4
for side in [-1, 1]:
    for k in range(150):
        x = -1.2 + k * 0.016
        wire(
            "Fringe",
            [
                (x, 2.62 + side * 1.275, 0.008),
                (
                    x + rng.uniform(-0.014, 0.014),
                    2.62 + side * rng.uniform(1.31, 1.35),
                    0.004,
                ),
            ],
            0.003,
            flax,
        )
box("Skirt", (0, 4.977, 0.085), (5.3, 0.046, 0.17), bone, 0.006)
for sign in [-1, 1]:
    box("Wall", (sign * 2.75, 2.5, 1.6), (0.2, 5, 3.4), wall)
    box("Molding", (sign * 2.627, 2.5, 0.085), (0.046, 5, 0.17), bone, 0.006)
    box("Floor joist", (0, 2.45 + sign * 1.14, 3.15), (5.35, 0.18, 0.2), oak, 0.006)
# Slab desk with two trestles, pencil drawer and inset handles.
box("Oiled oak", (0.2, 4.46, 0.7625), (1.84, 0.83, 0.055), oak, 0.009)
for x in [-0.56, 0.96]:
    for y in [4.16, 4.76]:
        box("Trestle leg", (x, y, 0.3675), (0.06, 0.06, 0.735), oak, 0.005)
    box("Crosspiece", (x, 4.46, 0.224), (0.04, 0.61, 0.074), oak, 0.003)
box("Apron", (0.2, 4.74, 0.684), (1.49, 0.06, 0.11), oak, 0.004)
box("Drawer", (0.62, 4.37, 0.682), (0.60, 0.58, 0.095), oak, 0.004)
wire(
    "Bail",
    [(0.55, 4.07, 0.68), (0.55, 4.05, 0.68), (0.69, 4.05, 0.68), (0.69, 4.07, 0.68)],
    0.005,
    brass,
)
scanned("potted_plant_02", (-0.409, 4.53, 0.79), 0.54, 0.88)
scanned("painted_wooden_chair_01", (-0.33, 3.35, 0.016), 0.895, -0.45)
scanned("wooden_bookshelf_worn", (1.91, 4.67, 0), 2.19)
scanned("potted_plant_02", (2.08, 4.64, 2.19), 0.609, 1.4)
scanned("vintage_day_bed", (-1.86, 3.25, 0), 1.10, pi / 2)
scanned("throw_pillows_01", (-1.82, 3.84, 0.55), 0.36, -0.28)
# The sun passes through the upper sash, casting its frame on the plaster.
screen = runpy.run_path(str(site / "scripts/soho-laptop.py"))["build"](box, mat)
exterior = site / "scripts/soho-exterior.py"
runpy.run_path(str(exterior))["build"](box, mat, pbr)


def lettering(body, x, y, z, h, material):
    c = bpy.data.curves.new("Letterpress", "FONT")
    c.body = body
    c.align_x = "CENTER"
    c.align_y = "CENTER"
    c.font = bpy.data.fonts.load(
        "/System/Library/Fonts/Supplemental/Georgia Bold.ttf", check_existing=True
    )
    c.size = h
    c.space_character = 1.09
    o = bpy.data.objects.new("Lettering", c)
    s.collection.objects.link(o)
    o.location = x, y, z
    o.rotation_euler.x = pi / 2
    c.materials.append(material)


def cloth(name, n, m, fn, material):
    verts = [fn(i / n, j / m) for j in range(m + 1) for i in range(n + 1)]
    faces = [
        (k, k + 1, k + n + 2, k + n + 1)
        for k in range(len(verts) - n - 2)
        if k % (n + 1) < n
    ]
    o = mesh(name, verts, faces, material)
    for f in o.data.polygons:
        f.use_smooth = True
    o.modifiers.new("Hem", "SOLIDIFY").thickness = 0.002
    return o


def flag(u, v):
    return (
        -2.38 + u * 1.28,
        4.952 - 0.012 * sin(25 * u + 2 * v) - 0.009 * sin(54 * u + v) - 0.024 * (1 - v),
        1.43 + v * 0.826 - 0.085 * sin(pi * u) + 0.034 * u,
    )


cloth("Rice flag", 100, 40, flag, navy)
lettering("RICE", -1.74, 4.89, 1.81, 0.326, bone)
lettering("H O U S T O N", -1.74, 4.89, 1.614, 0.043, bone)
for u in [0.02, 0.98]:
    x, y, z = flag(u, 0.97)
    box("Pin", (x, y - 0.01, z), (0.014, 0.016, 0.014), brass, 0.005)
# A small framed pair of foils.
box("Walnut frame", (1.015, 4.967, 1.946), (0.514, 0.051, 0.72), black, 0.006)
box("Cotton mat", (1.015, 4.939, 1.946), (0.48, 0.005, 0.683), paper)
box("Ink", (1.015, 4.935, 1.946), (0.425, 0.002, 0.625), navy)
lettering("É P É E", 1.015, 4.93, 2.158, 0.054, bone)
for sign in [-1, 1]:
    x = 1.015 + sign * 0.101
    wire(
        "Blade", [(x, 4.931, 1.788), (1.015 - sign * 0.143, 4.931, 2.084)], 0.002, bone
    )
    wire(
        "Guard",
        [
            (x + sign * 0.024 * cos(a * 0.25), 4.931, 1.788 + 0.024 * sin(a * 0.25))
            for a in range(27)
        ],
        0.003,
        brass,
    )
    wire("Grip", [(x, 4.931, 1.788), (x + sign * 0.043, 4.931, 1.735)], 0.006, bone)
# Gallery prints with paper borders, from the recorded cases.
photos = sorted((site / "public/photos").glob("im2gps*.jpg"))
for j, (x, z, w, angle) in enumerate(
    [
        (-0.14, 1.714, 0.32, 0.055),
        (0.224, 1.831, 0.31, -0.064),
        (0.484, 1.588, 0.248, 0.07),
        (0.122, 1.497, 0.336, -0.043),
        (-0.235, 1.98, 0.21, 0.025),
    ]
):
    h = w * 0.636
    box(
        "Deckle edge", (x, 4.989, z), (w, 0.006, h), paper, 0.002
    ).rotation_euler.y = angle
    pm = mat("Photo", (0.5,) * 3, 0.78)
    pm.node_tree.nodes.get("Principled BSDF").inputs[
        "Specular IOR Level"
    ].default_value = 0.12
    texture(pm, photos[[3, 6, 4, 2, 8][j]], "Base Color")
    o = mesh(
        "Print",
        [
            (u * (w - 0.019), 0, v * (h - 0.019))
            for u, v in [(-0.5, -0.5), (0.5, -0.5), (0.5, 0.5), (-0.5, 0.5)]
        ],
        [(0, 1, 2, 3)],
        pm,
    )
    o.location = x, 4.984, z
    o.rotation_euler.y = angle
    uv = o.data.uv_layers.new()
    for loop, pt in zip(uv.data, [(0, 0), (1, 0), (1, 1), (0, 1)]):
        loop.uv = pt
    box("Tape", (x, 4.979, z + h / 2), (0.074, 0.002, 0.021), bone).rotation_euler.y = (
        -angle * 2
    )


def blanket(u, v):
    fold = max(0, (u - 0.69) / 0.31)
    return (
        -2.32 + 0.97 * min(1, u / 0.69) + 0.022 * fold * sin(v * 42),
        2.46 + v * 0.98 + 0.027 * sin(4 * u + 2 * v),
        0.61
        - 0.465 * fold
        + 0.023 * sin(27 * v + 4 * u)
        + 0.014 * sin(47 * v - 18 * u)
        + 0.008 * cos(83 * u + 21 * v),
    )


cloth("Navy quilt", 95, 64, blanket, navy)
for side in [-1, 1]:

    def curtain(u, v, side=side):
        x = (-1.61 if side < 0 else 0.84) + side * (
            0.29 * u - 0.18 + 0.056 * sin(4 * v)
        )
        return (
            x,
            0.19
            + 0.054 * sin(36 * u + 0.61 * sin(v * 5))
            + 0.013 * sin(83 * u + v * 3),
            0.15 + v * 2.91 + 0.016 * sin(19 * u),
        )

    cloth("Pleated linen", 85, 50, curtain, bone)
# Library, two dozen scanned bindings instanced in uneven runs.
with bpy.data.libraries.load(
    str(assets / "decorative_book_set_01/decorative_book_set_01.blend")
) as (src, dest):
    dest.objects = src.objects
books = [o for o in dest.objects if o and o.type == "MESH" and not o.hide_render]
bpy.context.view_layer.update()


def bind(i, x, y, z, angle=0, scale=1, flat=False):
    book = books[i % len(books)].copy()
    s.collection.objects.link(book)
    book.scale = (scale,) * 3
    book.rotation_euler = (0, pi / 2 if flat else 0, angle)
    R = book.rotation_euler.to_matrix()
    pts = [R @ (Vector(p) * scale) for p in book.bound_box]
    lo, hi = [Vector([fn(p[k] for p in pts) for k in range(3)]) for fn in [min, max]]
    book.location = Vector((x, y, z)) - lo
    return hi - lo


for j, z in enumerate([0.119, 0.416, 0.714, 1.022, 1.361, 1.764]):
    x = 1.255 + rng.uniform(0, 0.09)
    for k in range(43):
        if x > 2.49:
            break
        if k == 9 and j in (1, 3, 4):
            x += 0.27
        x += (
            bind(
                rng.choice([1, 4, 5, 8, 10, 16, 20, 25, 29, 30, 35, 41]),
                x,
                4.43 + rng.uniform(-0.02, 0.04),
                z,
                rng.uniform(-0.045, 0.04),
                rng.uniform(0.78, 0.94),
            ).x
            + 0.003
        )
z = 0.791
for i, a in enumerate([0.04, -0.127, 0.012]):
    z += (
        bind([5, 28, 40][i], 0.758 + i * 0.008, 4.23 + i * 0.035, z, a, 1.02, True).z
        + 0.0005
    )


# A thrown ceramic cup, turned rim, coffee and handle.
def lathe(name, x, y, coords, material):
    n = 60
    pts = [
        (x + r * cos(i * 2 * pi / n), y + r * sin(i * 2 * pi / n), z)
        for r, z in coords
        for i in range(n)
    ]
    faces = [
        (j * n + i, j * n + (i + 1) % n, (j + 1) * n + (i + 1) % n, (j + 1) * n + i)
        for j in range(len(coords) - 1)
        for i in range(n)
    ]
    o = mesh(name, pts, faces, material)
    for p in o.data.polygons:
        p.use_smooth = True


clay = mat("Glazed celadon", (0.114, 0.241, 0.178), 0.19)
lathe(
    "Mug",
    0.548,
    4.285,
    [
        (0.027, 0.790),
        (0.034, 0.793),
        (0.039, 0.815),
        (0.042, 0.882),
        (0.041, 0.884),
        (0.039, 0.884),
        (0.038, 0.88),
        (0.035, 0.84),
    ],
    clay,
)
wire(
    "Handle",
    [
        (0.58 + 0.036 * sin(i * pi / 32), 4.285, 0.838 + 0.031 * cos(i * pi / 32))
        for i in range(33)
    ],
    0.006,
    clay,
)
lathe(
    "Coffee",
    0.548,
    4.285,
    [(0.039, 0.861), (0.037, 0.86), (0, 0.86)],
    mat("Coffee", (0.018, 0.005, 0.002), 0.13),
)
lathe(
    "Pencil pot",
    -0.109,
    4.64,
    [(0.035, 0.79), (0.036, 0.9), (0.034, 0.901), (0.032, 0.87)],
    steel,
)
for i in range(9):
    a = 2 * pi * i / 9
    wire(
        "Pencil",
        [
            (-0.109 + 0.014 * cos(a), 4.64 + 0.014 * sin(a), 0.8),
            (-0.109 + 0.04 * cos(a), 4.64 + 0.04 * sin(a), 0.97 + rng.random() * 0.05),
        ],
        0.004,
        [black, oak, brass][i % 3],
    )
for i in range(5):
    box(
        "Journal",
        (-0.158, 4.216, 0.793 + i * 0.002),
        (0.202, 0.148, 0.002),
        paper,
        0.001,
    ).rotation_euler.z = 0.156 + 0.006 * i
wire("Pen", [(-0.239, 4.223, 0.805), (-0.13, 4.177, 0.805)], 0.004, steel)
# Project the exterior balustrade to an inset shadow plane along the solar
# direction. Keep the shadow pass separate so the light rig can be sampled
# without also shadowing the brickwork with the same rail twice.
iron_finish = mat("Blackened iron", (0.018, 0.016, 0.014), 0.52, 0.66)
rail_y = -1.755
dx, dz = (rail_y - 0.12) * 0.085, (rail_y - 0.12) * -0.073


def iron(name, center, dims, slope=0):
    obj = box(name, center, dims, iron_finish, 0.003)
    obj.rotation_euler.y = slope
    obj.visible_shadow = False
    obj.visible_glossy = False
    obj.visible_diffuse = False
    return obj


for z, depth in [(3.246, 1.48), (2.015, 0.047), (1.39, 0.043), (0.84, 0.066)]:
    slat = box("Canopy", (-0.41, 0.12, z - 0.228), (15, 0.055, depth), steel)
    slat.rotation_euler.y = 0.39
    slat.visible_camera = False
    center_z = z - 0.228 + dz + (dx - 0.01) * 0.411
    right = min(1.57, (center_z - 0.443) / 0.411)
    mid = (right - 1.57) / 2
    iron(
        "Stair stringer",
        (-0.4 + mid, rail_y, center_z - mid * 0.411),
        ((right + 1.57) / cos(0.39), 0.055, depth if depth < 1 else 0.135),
        0.39,
    )
for x, width in [(-2.39, 1.43), (-0.662, 0.047), (0.95, 1.42)]:
    bar = box("Cast iron post", (x + 0.265, 0.12, 1.76), (width, 0.078, 12), steel)
    bar.visible_camera = False
iron("Newel", (-0.662 + 0.265 + dx, rail_y, 1.795), (0.047, 0.078, 2.76))
for x, h in [(-1.97, 3.77), (1.17, 2.48)]:
    iron("Stair support", (x, rail_y, h / 2 + 0.21), (0.055, 0.055, h - 0.42))
wire(
    "Charging lead",
    [(0.025, 4.393, 0.798), (-0.021, 4.391, 0.798)]
    + [
        (
            -0.021 - 0.164 * sin(i * pi / 40),
            4.391 + 0.313 * (1 - cos(i * pi / 40)),
            0.792,
        )
        for i in range(1, 33)
    ],
    0.0024,
    black,
)

files = {f.name: f for f in assets.rglob("*") if f.is_file()}
for img in bpy.data.images:
    if Path(img.filepath).is_file():
        continue
    if Path(img.filepath).name in files:
        img.filepath = str(files[Path(img.filepath).name])
        img.reload()

# The book spines occupy only a few pixels even in the close shot.
for img in bpy.data.images:
    if "decorative_book_set_01" in img.filepath and max(img.size) > 512:
        w, h = img.size
        img.scale(round(w * 512 / max(w, h)), round(h * 512 / max(w, h)))
world = s.world = bpy.data.worlds.new("Late light")
world.use_nodes = True
n = world.node_tree.nodes
env = n.new("ShaderNodeTexEnvironment")
env.image = bpy.data.images.load(str(assets / "courtyard.hdr"))
world.node_tree.links.new(env.outputs["Color"], n["Background"].inputs[0])
n["Background"].inputs[1].default_value = 0.22
world.cycles.sampling_method = "NONE"


def lamp(kind, loc, direction, color, power, extent):
    data = bpy.data.lights.new(kind, kind)
    ob = bpy.data.objects.new(kind, data)
    s.collection.objects.link(ob)
    ob.location = loc
    ob.rotation_euler = Vector(direction).to_track_quat("-Z", "Y").to_euler()
    data.energy = power
    data.color = color
    if kind == "SUN":
        data.angle = extent
    else:
        data.size = extent


lamp("SUN", (0, -6, 6), (0.085, 1, -0.073), (1, 0.50, 0.224), 5.6, 0.008)
lamp("AREA", (-0.46, -0.55, 1.87), (0.12, 1, -0.12), (0.71, 0.81, 1), 33, 2.22)
lamp("AREA", (-1.68, 3.85, 2.65), (0.5, 0.2, -1), (1, 0.77, 0.49), 5.3, 1.45)

camera = bpy.data.objects.new("Flight", bpy.data.cameras.new("Flight"))
s.collection.objects.link(camera)
s.camera = camera
cam = camera.data
cam.clip_start = 0.012
cam.clip_end = 2000
cam.dof.use_dof = True
cam.dof.aperture_blades = 7
s.render.use_simplify = True
s.render.simplify_subdivision_render = 1
track = json.loads((base / "exterior-rebuild-1/camera.json").read_text())


def smooth(t):
    t = max(0, min(1, t))
    return t * t * (3 - 2 * t)


def spline(knots, i):
    for j in range(len(knots) - 1):
        a, b = knots[j], knots[j + 1]
        if i > b[0]:
            continue
        c = knots[max(j - 1, 0)]
        d = knots[min(j + 2, len(knots) - 1)]
        dt = b[0] - a[0]
        t = (i - a[0]) / dt
        f = smooth(t)
        return [
            a[k] * (1 - f)
            + b[k] * f
            + t
            * (1 - t)
            * dt
            * (
                (1 - t) * (b[k] - c[k]) / (b[0] - c[0])
                - t * (d[k] - a[k]) / (d[0] - a[0])
            )
            for k in range(1, len(a))
        ]


end = 4.44 - 0.344 * 37 / 36


def pose(i):
    if i < 96:
        p = track[i]
        t = smooth((i - 46) / 50)
        a, b, c = p["position"]
        loc = Vector((a - 1.24 * t, b - 0.85 * t, c + 0.18 * t))
        rot = Euler(p["rotation"]).to_quaternion()
        target = Vector((-0.41, -0.3, 1.64))
        rot = rot.slerp((target - loc).to_track_quat("-Z", "Y"), smooth((i - 80) / 16))
        return loc, rot, 26.37652588, (target - loc).length, 9
    x, y, z, tx, tz, bank, lens = spline(
        [
            (96, -1.24, -5.85, 2.1, -0.41, 1.64, 0, 26.37652588),
            (118, -1.02, -3.25, 1.91, -0.29, 1.54, -1.45, 25),
            (142, -0.45, 0, 1.55, 0.12, 1.34, -1.7, 24),
            (162, 0.12, 1.97, 1.31, 0.30, 1.19, 1.4, 25),
            (183, 0.49, 3.23, 1.18, 0.23, 1.00, 1.1, 28),
            (203, 0.355, 3.80, 1.062, 0.20, 0.935, -0.55, 31),
            (222, 0.236, 4.006, 0.964, 0.20, 0.925, -0.22, 34),
            (239, 0.2, end, 0.925, 0.20, 0.925, 0, 37),
            (256, 0.236, 4.006, 0.964, 0.20, 0.925, 0.22, 34),
        ],
        i,
    )
    loc = Vector((x, y, z))
    u = smooth((i - 96) / 44)
    target = Vector((tx, -0.3 * (1 - u) + 4.44 * u, tz))
    rot = (target - loc).to_track_quat("-Z", "Y") @ Euler(
        (0, 0, bank * pi / 180)
    ).to_quaternion()
    focus = (1 - u) * max(0.5, -y) + u * (Vector((0.2, 4.44, 0.925)) - loc).length
    return loc, rot, lens, focus, 5.6 + 5 * smooth((i - 183) / 46)


camera.rotation_mode = "QUATERNION"
for i in range(240):
    (
        camera.location,
        camera.rotation_quaternion,
        cam.lens,
        cam.dof.focus_distance,
        cam.dof.aperture_fstop,
    ) = pose(i)
    for prop in ["location", "rotation_quaternion"]:
        camera.keyframe_insert(prop, frame=i)
    for prop in ["lens", "dof.focus_distance", "dof.aperture_fstop"]:
        cam.keyframe_insert(prop, frame=i)
frames = []
for i in range(96, 240):
    s.frame_set(i)
    quad = [world_to_camera_view(s, camera, Vector(v)) for v in screen]
    frames.append([[v.x, 1 - v.y] for v in quad])
(out / (args.prefix + "-screen.json")).write_text(json.dumps(frames))
print("Endpoint", frames[-1], flush=True)
for item in args.frames.split(","):
    for i in range(*map(int, item.split(":"))) if ":" in item else [int(item)]:
        s.frame_set(i)
        s.view_settings.exposure = -0.62 + 0.66 * smooth((i - 92) / 60)
        s.cycles.samples = args.samples if i >= 95 else min(10, args.samples)
        if (out / f"{args.prefix}-{i:03}.png").exists() and args.prefix == "soho":
            continue
        s.render.filepath = str(out / f"{args.prefix}-{i:03}.png")
        bpy.ops.render.render(write_still=True)
        print("DONE", i, time.time(), flush=True)
