"""Loft frontage. World-space dimensions in metres, +Y indoors."""

import math
import random
from collections import defaultdict

import bpy
from mathutils import Vector


def build(box, mat, pbr):
    rng = random.Random(1911)
    brick = pbr("red_brick_03", 1.08)
    concrete = pbr("worn_concrete_floor", 2.9)
    stone = mat("Indiana limestone", (0.43, 0.356, 0.253), 0.82)
    chalk = mat("Drip moulding", (0.56, 0.49, 0.378), 0.77)
    trim = mat("Verdigris enamel", (0.028, 0.061, 0.055), 0.41, 0.25)
    soot = mat("Old iron", (0.016, 0.019, 0.017), 0.52, 0.62)
    zinc = mat("Weathered lead flashing", (0.17, 0.19, 0.2), 0.55, 0.59)
    tar = mat("Asphalt felt", (0.046, 0.043, 0.041), 0.95)
    copper = mat("Drain copper", (0.113, 0.061, 0.029), 0.54, 0.59)
    brass = mat("Sash hardware", (0.43, 0.24, 0.07), 0.32, 0.73)
    inside = mat("Deep reveal", (0.025, 0.018, 0.013), 0.91)
    shades = [
        mat("Cotton shade", c, 0.92)
        for c in (
            (0.4, 0.35, 0.26),
            (0.18, 0.17, 0.146),
            (0.29, 0.315, 0.305),
            (0.56, 0.52, 0.41),
        )
    ]
    glass = mat("Sky on old plate glass", (0.088, 0.128, 0.163), 0.18, 0.59)
    panes = [
        glass,
        mat("Dark sash", (0.032, 0.048, 0.052), 0.157, 0.61),
        mat("Warm reflection", (0.133, 0.126, 0.1), 0.24, 0.44),
    ]

    # The shared PBR helper uses world coordinates to align mortar courses.
    for surface, scale, strength in [
        (stone, 7, 0.45),
        (chalk, 12, 0.31),
        (trim, 69, 0.31),
        (soot, 36, 0.48),
        (tar, 1.8, 0.53),
        (copper, 6, 0.67),
    ]:
        nodes, link = surface.node_tree.nodes, surface.node_tree.links.new
        bs = next(n for n in nodes if n.type == "BSDF_PRINCIPLED")
        rgb = tuple(bs.inputs["Base Color"].default_value[:3])
        noise = nodes.new("ShaderNodeTexNoise")
        noise.inputs["Scale"].default_value = scale
        noise.inputs["Detail"].default_value = 4
        link(nodes.new("ShaderNodeTexCoord").outputs["Object"], noise.inputs[0])
        ramp = nodes.new("ShaderNodeValToRGB")
        for el, pos, factor in zip(
            ramp.color_ramp.elements, (0.25, 0.71), (1 - strength, 1.12)
        ):
            el.position = pos
            el.color = (*[c * factor for c in rgb], 1)
        link(noise.outputs["Fac"], ramp.inputs[0])
        link(ramp.outputs[0], bs.inputs["Base Color"])
        bump = nodes.new("ShaderNodeBump")
        bump.inputs["Strength"].default_value = 0.31
        bump.inputs["Distance"].default_value = 0.003
        link(noise.outputs["Fac"], bump.inputs["Height"])
        link(bump.outputs[0], bs.inputs["Normal"])

    # One mesh per finish and edge radius. All projections are real geometry.
    batches = defaultdict(lambda: ([], []))

    def block(m, x, y, z, w, d, h, edge=0):
        vs, fs = batches[m, edge]
        k = len(vs)
        for c in (-1, 1):
            for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
                vs.append((x + a * w / 2, y + b * d / 2, z + c * h / 2))
        fs.extend([(k + 3, k + 2, k + 1, k), (k + 4, k + 5, k + 6, k + 7)])
        for j in range(4):
            l = (j + 1) % 4
            fs.append((k + j, k + l, k + l + 4, k + j + 4))

    def rod(m, p, q, radius, n=12):
        vs, fs = batches[m, 0]
        k = len(vs)
        axis = (Vector(q) - Vector(p)).normalized()
        u = axis.orthogonal().normalized() * radius
        v = axis.cross(u)
        for pos in map(Vector, (p, q)):
            for j in range(n):
                a = j * math.tau / n
                vs.append(tuple(pos + u * math.cos(a) + v * math.sin(a)))
        fs.extend([tuple(range(k + n - 1, k - 1, -1)), tuple(range(k + n, k + 2 * n))])
        for j in range(n):
            l = (j + 1) % n
            fs.append((k + j, k + l, k + l + n, k + j + n))

    x0 = -0.4
    for side in (-1, 1):
        block(brick, x0 + side * 9.85, 6.85, 5, 0.3, 14.3, 28)
    block(brick, x0, 13.88, 5, 19.4, 0.24, 28)
    for floor in range(-2, 6):
        z = 3.15 * floor
        block(brick, x0, -0.15, z + 0.325, 20, 0.30, 0.65)
        block(brick, x0, -0.15, z + 3, 20, 0.30, 0.30)
        block(stone, x0, -0.347, z + 0.39, 20, 0.127, 0.138, 0.009)
        block(chalk, x0, -0.41, z + 0.465, 20, 0.066, 0.045, 0.006)
        for j in range(-2, 4):
            a = x0 + 4 * j - 2
            sign = 1 if j == -2 else -1 if j == 3 else 0
            block(
                brick,
                a + sign * 0.375,
                -0.15,
                z + 1.75,
                1.5 if not sign else 0.75,
                0.30,
                2.20,
            )
            if not sign:
                block(stone, a, -0.35, z + 1.71, 0.41, 0.187, 2.68, 0.009)
                for offset in (-0.14, 0.14):
                    block(
                        chalk, a + offset, -0.449, z + 1.76, 0.036, 0.032, 2.33, 0.006
                    )
                for ht, w, h in (
                    (0.59, 0.58, 0.23),
                    (0.745, 0.495, 0.075),
                    (2.85, 0.515, 0.115),
                    (2.97, 0.615, 0.10),
                ):
                    block(chalk, a, -0.406, z + ht, w, 0.212, h, 0.008)

        for j in range(-2, 3):
            x = x0 + 4 * j
            hero = j == 0 and floor == 0
            block(stone, x, -0.236, z + 0.621, 2.83, 0.581, 0.146, 0.01)
            block(chalk, x, -0.52, z + 0.648, 2.92, 0.109, 0.081, 0.007)
            block(stone, x, -0.34, z + 2.954, 2.84, 0.188, 0.222, 0.012)
            block(chalk, x, -0.44, z + 3.071, 3.02, 0.197, 0.066, 0.007)
            block(chalk, x, -0.45, z + 2.962, 0.242, 0.116, 0.263, 0.008)
            for side in (-1, 1):
                a = x + side * 1.218
                block(trim, a, -0.192, z + 1.75, 0.084, 0.195, 2.21, 0.006)
                block(
                    soot, a - side * 0.044, -0.16, z + 1.75, 0.023, 0.027, 2.16, 0.003
                )
                block(
                    stone,
                    a + side * 0.116,
                    -0.329,
                    z + 1.75,
                    0.143,
                    0.113,
                    2.203,
                    0.007,
                )
                block(
                    trim, a + side * 0.02, -0.303, z + 1.75, 0.051, 0.028, 2.192, 0.004
                )
                if hero:
                    for ht in (0.84, 1.29, 1.74, 2.19):
                        rod(brass, (a, -0.29, ht), (a, -0.298, ht), 0.009)
            for ht in (0.711, 2.811, 2.422):
                block(trim, x, -0.196, z + ht, 2.39, 0.155, 0.081, 0.005)
            for i in range(5):
                block(glass, x + (i - 2) * 0.47, -0.172, z + 2.615, 0.467, 0.017, 0.313)
                if i < 4:
                    block(
                        trim,
                        x + (i - 1.5) * 0.47,
                        -0.204,
                        z + 2.615,
                        0.036,
                        0.109,
                        0.342,
                        0.003,
                    )
            if hero:
                for off in (-0.84, 0.84):
                    block(brass, x + off, -0.284, z + 2.414, 0.151, 0.023, 0.038, 0.005)
                    rod(
                        brass,
                        (x + off - 0.05, -0.322, 2.414),
                        (x + off + 0.05, -0.322, 2.414),
                        0.011,
                    )
                    for s in (-1, 1):
                        rod(
                            brass,
                            (x + off + s * 0.05, -0.322, 2.414),
                            (x + off + s * 0.05, -0.284, 2.414),
                            0.01,
                        )
                continue
            block(inside, x, 0.051, z + 1.58, 2.4, 0.055, 1.68)
            depth = rng.uniform(0.06, 1.12)
            blind = rng.choice(shades)
            for i in (-1, 0, 1):
                a = x + i * 0.786
                block(rng.choice(panes), a, -0.123, z + 1.561, 0.784, 0.02, 1.66)
                if rng.random() < 0.72:
                    drop = min(1.51, depth + rng.uniform(-0.095, 0.25))
                    if drop > 0.035:
                        block(
                            blind, a, -0.147, z + 2.395 - drop / 2, 0.773, 0.018, drop
                        )
                        block(inside, a, -0.16, z + 2.4 - drop, 0.77, 0.029, 0.023)
                block(trim, a, -0.219, z + 1.502, 0.799, 0.094, 0.057, 0.004)
            for dx in (-0.393, 0.393):
                block(trim, x + dx, -0.224, z + 1.556, 0.062, 0.116, 1.67, 0.005)

    # An open fire escape bay, with each diagonal brace anchored to a pier.
    for dx in (-1.57, 1.57):
        x = x0 + dx
        for y in (-0.51, -1.755):
            block(soot, x, y, 0.942, 0.053, 0.054, 1.094, 0.006)
            rod(soot, (x, y, 1.43), (x, y, 1.51), 0.039)
        for i in range(9):
            y = -0.635 - 0.125 * i
            rod(soot, (x, y, 0.433), (x, y, 1.453), 0.011)
        for z, r in ((0.54, 0.016), (1.46, 0.028)):
            rod(soot, (x, -0.29, z), (x, -1.78, z), r)
        rod(soot, (x, -0.39, -0.58), (x, -1.69, 0.369), 0.034)
        block(soot, x, -0.318, 1.46, 0.135, 0.044, 0.155, 0.007)
        block(soot, x, -1.04, 0.385, 0.073, 1.537, 0.107, 0.006)
    for y in (-0.487, -1.13, -1.74):
        block(soot, x0, y, 0.378, 3.21, 0.07, 0.128, 0.006)
        for dx in (-1.56, -1.46, 1.46, 1.56):
            rod(
                copper, (x0 + dx, y - 0.035, 0.38), (x0 + dx, y - 0.051, 0.38), 0.022, 6
            )
    for i in range(-24, 25):
        block(soot, x0 + i * 0.065, -1.106, 0.452, 0.024, 1.401, 0.037, 0.002)
    for x in (-2.82, 2.121, 6.025):
        rod(copper, (x, -0.52, -5), (x, -0.52, 18.64), 0.065, 20)
        for i in range(-3, 12):
            z = i * 1.575 + 0.31
            rod(soot, (x, -0.52, z), (x, -0.52, z + 0.06), 0.079, 16)
            block(soot, x, -0.414, z, 0.21, 0.206, 0.038)
    for j in range(3):
        for i in range(28):

            def cable(k, j=j):
                return (
                    -2.816 + 4.938 * k / 28,
                    -0.611 - j * 0.01,
                    3.86 - 0.07 * j - 0.32 * math.sin(k * math.pi / 28),
                )

            rod(soot, cable(i), cable(i + 1), 0.008, 6)

    # Cornice and roof. The membrane seams and curb flashing read in the dive.
    block(tar, x0, 6.83, 18.762, 20, 14.34, 0.31)
    for y in (-0.17, 13.87):
        block(concrete, x0, y, 19.08, 20, 0.29, 0.444)
        block(zinc, x0, y, 19.33, 20, 0.36, 0.065, 0.012)
    for x in (x0 - 9.855, x0 + 9.855):
        block(concrete, x, 6.85, 19.08, 0.29, 13.74, 0.444)
    for i in range(-9, 10):
        block(soot, x0 + i, 6.84, 18.921, 0.03, 13.72, 0.012)
    for h, d, t in (
        (18.34, 0.22, 0.13),
        (18.56, 0.47, 0.23),
        (18.78, 0.59, 0.15),
        (18.94, 0.72, 0.115),
    ):
        block(trim, x0, -0.27 - d / 2, h, 20.16, d, t, 0.012)
    for i in range(-24, 25):
        block(trim, x0 + i * 0.399, -0.587, 18.351, 0.109, 0.45, 0.301, 0.009)
    for x, y in ((-7, 3), (4.8, 5), (-2, 10)):
        block(concrete, x, y, 19.07, 2.43, 1.44, 0.33, 0.018)
        block(zinc, x, y, 19.62, 2.22, 1.26, 0.841, 0.021)
        for k in range(10):
            block(soot, x, y - 0.637, 19.33 + k * 0.061, 1.84, 0.023, 0.023)
        for dx in (-0.52, 0.52):
            rod(soot, (x + dx, y, 20.04), (x + dx, y, 20.09), 0.405, 32)
            rod(zinc, (x + dx, y, 20.09), (x + dx, y, 20.113), 0.092)
        rod(zinc, (x + 1, y, 19.36), (x + 2, y, 19.36), 0.08)
        rod(zinc, (x + 2, y, 19.36), (x + 2, y, 18.89), 0.08)
    for x in (-8.61, 7.76):
        block(brick, x, 8, 20.04, 1.46, 0.87, 2.31)
        block(stone, x, 8, 21.22, 1.59, 0.986, 0.173, 0.015)
        for dx in (-0.37, 0, 0.37):
            rod(copper, (x + dx, 8, 21.28), (x + dx, 8, 21.69), 0.133, 16)
            rod(soot, (x + dx, 8, 21.69), (x + dx, 8, 21.70), 0.099, 16)

    for (material, radius), (verts, faces) in batches.items():
        name = "Loft / " + material.name
        mesh = bpy.data.meshes.new(name)
        mesh.from_pydata(verts, [], faces)
        mesh.update()
        obj = bpy.data.objects.new(name, mesh)
        bpy.context.collection.objects.link(obj)
        mesh.materials.append(material)
        if radius:
            mod = obj.modifiers.new("Catching edges", "BEVEL")
            mod.width = radius
            mod.segments = 2
            mod.harden_normals = True
