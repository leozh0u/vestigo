"""A graphite notebook. Local measurements in millimetres, relative to the panel."""

import math

import bpy
from mathutils import Vector


def build(box, mat):
    origin = Vector((0.2, 4.44, 0.925))
    scene = bpy.context.scene
    half_pi = math.pi / 2
    upright = (half_pi, 0, 0)

    def world(x, y, z):
        return origin + Vector((x, y, z)) * 0.001

    def mesh(name, points, faces, surface, at, rot=(0, 0, 0)):
        data = bpy.data.meshes.new(name)
        data.from_pydata(
            [(0.001 * x, 0.001 * y, 0.001 * z) for x, y, z in points], [], faces
        )
        data.update()
        obj = bpy.data.objects.new(name, data)
        obj.location = world(*at)
        obj.rotation_euler = rot
        data.materials.append(surface)
        scene.collection.objects.link(obj)
        return obj

    def plate(name, at, size, radius, surface, lip=0, rot=(0, 0, 0)):
        # Roll the edges independently of the much larger corner radii.
        w, h, depth = size
        r = min(radius, w / 2, h / 2)
        steps = 10 if r > 4 else 5
        verts = []
        for z in (-depth / 2, depth / 2):
            for quadrant, (ex, ey) in enumerate(((1, 1), (-1, 1), (-1, -1), (1, -1))):
                for i in range(steps + 1):
                    a = half_pi * (quadrant + i / steps)
                    verts.append(
                        (
                            ex * (w / 2 - r) + r * math.cos(a),
                            ey * (h / 2 - r) + r * math.sin(a),
                            z,
                        )
                    )
        n = len(verts) // 2
        faces = [tuple(reversed(range(n))), tuple(range(n, 2 * n))]
        for i in range(n):
            j = (i + 1) % n
            faces.append((i, j, j + n, i + n))
        obj = mesh(name, verts, faces, surface, at, rot)
        if lip:
            mod = obj.modifiers.new("Edge polish", "BEVEL")
            mod.width = 0.001 * min(lip, 0.47 * depth)
            mod.limit_method = "ANGLE"
            mod.angle_limit = 0.8
            mod.segments = 3
            mod.harden_normals = True
            obj.modifiers.new("Machined normals", "WEIGHTED_NORMAL")
        return obj

    def legend(label, x, y, size):
        curve = bpy.data.curves.new("Legend", "FONT")
        curve.body = label
        curve.align_x = "CENTER"
        curve.align_y = "CENTER"
        curve.size = size * 0.001
        curve.resolution_u = 3
        curve.materials.append(ink)
        obj = bpy.data.objects.new("Key " + label, curve)
        obj.location = world(x, y, -119.68)
        scene.collection.objects.link(obj)

    alloy = mat("Anodised graphite", (0.206, 0.218, 0.239), 0.335, 0.84)
    bright = mat("Diamond cut", (0.49, 0.51, 0.55), 0.21, 0.94)
    rubber = mat("Seals", (0.013, 0.014, 0.017), 0.67)
    black = mat("Perforations", (0.002, 0.002, 0.003), 0.75)
    glass = mat("Frit", (0.006, 0.007, 0.009), 0.19)
    lens = mat("Lens coating", (0.008, 0.033, 0.046), 0.09, 0.4)
    key = mat("Moulded keys", (0.023, 0.024, 0.028), 0.44)
    ink = mat("Key legends", (0.66, 0.69, 0.73), 0.5)
    track = mat("Etched touch surface", (0.152, 0.162, 0.179), 0.39, 0.51)
    panel = mat("Display matte", (0.001, 0.001, 0.002), 0.36)
    panel.node_tree.nodes.get("Principled BSDF").inputs[
        "Specular IOR Level"
    ].default_value = 0.03

    # A shadow gap above four rubber feet and the return around the lower shell.
    for x in (-149, 149):
        for y in (-222, -20):
            plate("Foot", (x, y, -133.8), (17, 15, 2.4), 7, rubber, 0.6)
    plate("Lower housing", (0, -121, -129.2), (353, 243, 7.2), 14, alloy, 3.25)
    plate("Housing seam", (0, -121, -125.86), (354, 244, 0.46), 13, rubber)
    plate("Unibody", (0, -121, -123.6), (355, 245, 4.8), 13, alloy, 0.86)
    plate("Touchpad relief", (0, -186, -121.13), (156, 95.8, 0.2), 6, black)
    plate("Touchpad trim", (0, -186, -121.01), (155.2, 95, 0.23), 5.7, bright, 0.075)
    plate("Trackpad", (0, -186, -120.89), (154.6, 94.4, 0.26), 5.45, track, 0.08)
    plate(
        "Opening recess", (0, -243.5, -123), (60, 0.3 + 2, 0.14), 1, rubber, rot=upright
    )

    # Individual switch rows follow a 19 mm US layout with a shortened function row.
    plate("Key well", (0, -72, -121.15), (288, 114.2, 0.33), 4, rubber, 0.12)

    def keycap(x, y, width, height, label):
        plate("Cap", (x, y, -120.37), (width, height, 1.3), 1.85, key, 0.46)
        if label:
            legend(label, x, y, 4.5 if len(label) == 1 else 3.25)

    top = ["esc"] + ["F" + str(i) for i in range(1, 13)] + [""]
    for i, name in enumerate(top):
        x = (i - 6.5) * 285 / 14
        keycap(x, -23.5, 18.2, 12, name)
        if i == 13:
            plate("Touch sensor", (x, -23.5, -119.68), (9.2, 9.2, 0.1), 4.59, glass)
    rows = [
        list("`1234567890-=") + [("delete", 2)],
        [("tab", 1.5)] + list("QWERTYUIOP[]") + [("\\", 1.5)],
        [("caps lock", 1.75)] + list("ASDFGHJKL;'") + [("return", 2.25)],
        [("shift", 2.25)] + list("ZXCVBNM,./") + [("shift", 2.75)],
        [
            "fn",
            "ctrl",
            "alt",
            ("cmd", 1.25),
            ("", 5.5),
            ("cmd", 1.25),
            "alt",
            "<",
            "arrows",
            ">",
        ],
    ]
    for j, row in enumerate(rows):
        cursor, y = -142.5, -42.5 - j * 19
        for item in row:
            label, units = item if isinstance(item, tuple) else (item, 1)
            x = cursor + units * 9.5
            cursor += units * 19
            if label == "arrows":
                keycap(x, y + 4.45, 16.6, 7.8, "^")
                keycap(x, y - 4.45, 16.6, 7.8, "v")
            else:
                keycap(x, y, units * 19 - 2.4, 16.35, label)
        assert abs(cursor - 142.5) < 0.001

    # A single mesh per speaker strip keeps the thousands of apertures inexpensive.
    for side in (-1, 1):
        points, faces = [], []
        for j in range(105):
            for i in range(17):
                x = i * 1.06 - 8.48 + (j % 2) * 0.53
                y = (j - 52) * 1.06
                base = len(points)
                for k in range(8):
                    a = math.pi * k / 4
                    points.append((x + 0.35 * math.cos(a), y + 0.35 * math.sin(a), 0))
                faces.append(tuple(range(base, base + 8)))
        mesh("Speaker holes", points, faces, black, (side * 159, -72, -121.16))
        for pos in (-24, -49):
            rotation = (half_pi, 0, side * half_pi)
            plate(
                "Port surround",
                (side * 177.5, pos, -124),
                (10, 3.7, 0.14),
                1.75,
                bright,
                rot=rotation,
            )
            plate(
                "USB-C",
                (side * 177.6, pos, -124),
                (9.1, 3.1, 0.14),
                1.5,
                black,
                rot=rotation,
            )
            plate(
                "Contacts",
                (side * 177.7, pos, -124),
                (6.9, 0.84, 0.12),
                0.4,
                alloy,
                rot=rotation,
            )

    plate("Hinge", (0, -4, -118), (291, 9.8, 8), 3.8, rubber, 2.8)
    plate("Hinge trim", (0, -7, -117), (281, 4, 4), 1.9, alloy, 1.8)
    plate("Panel back", (0, 3.65, -7), (355, 222, 5.8), 8, alloy, 1.75, upright)
    plate(
        "Display gasket",
        (0, 0.78, -7),
        (353.6, 220.6, 1.1),
        7.45,
        rubber,
        0.32,
        upright,
    )
    plate("Display glass", (0, 0.34, -7), (352, 219, 0.51), 6.7, glass, 0.16, upright)
    plate(
        "Camera ring", (0, 0.02, 99.35), (3.26, 3.26, 0.17), 1.625, rubber, rot=upright
    )
    plate("Webcam", (0, -0.08, 99.35), (2.25, 2.25, 0.08), 1.12, lens, rot=upright)
    # The front surface sits exactly at y=4.44. Keep the corners square to
    # match the four-point projective mapping used by the live page.
    screen = [(-172, 0, -96.75), (172, 0, -96.75), (172, 0, 96.75), (-172, 0, 96.75)]
    mesh("Active panel", screen, [(0, 1, 2, 3)], panel, (0, 0, 0))
    return [world(*vertex) for vertex in screen]
