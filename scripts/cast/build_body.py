"""Builds a cast player's body in Blender: one continuous, skinned mesh on the game's rig.

  blender -b --factory-startup -P scripts/cast/build_body.py -- scripts/cast/rig_broad.json out/body_broad.glb

From Padel Rush (tools/blender), with narrower, sloping shoulders and slimmer arms for the web
match. The rig (joint frames in a bind pose) is the game's with the arms moved in, in its body
space (Godot: y up, the player faces +x). The body is sculpted from smooth volumes laid on
those joints, then fused into a single surface (voxel remesh) so shoulders, elbows, hips
and knees flow into each other, smoothed, and reduced to a game-sized mesh. Clothes are
their own shells, a little larger, with real hems. Every vertex is weighted to the bones
by distance, and the whole thing is exported as glTF for Godot, where player_view.gd drives
the bones from the same rig nodes the swings already animate.
"""
import json
import math
import os
import sys

import bmesh
import bpy
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree

argv = sys.argv[sys.argv.index("--") + 1:]
rig = json.load(open(argv[0]))
OUT = argv[1]
T = rig["t"]
B = rig["b"]
BEL = 0.05 if rig["belly"] else 0.0


def g2b(v):
    """Godot (y up) to Blender (z up); the glTF exporter turns it back."""
    return Vector((v[0], -v[2], v[1]))


def b2g(v):
    return Vector((v[0], v[2], -v[1]))


def frame(name):
    x = rig["bones"][name]
    return (Vector(x[9:12]), Vector(x[0:3]), Vector(x[3:6]), Vector(x[6:9]))


def at(fr, lx, ly, lz):
    o, X, Y, Z = fr
    return o + X * lx + Y * ly + Z * lz


def shifted(fr, dy):
    o, X, Y, Z = fr
    return (o + Y * dy, X, Y, Z)


FR = {name: frame(name) for name in rig["bones"]}
# Up and forward in body space, for details that don't follow a limb's own twist.
UP = Vector((0, 1, 0))
FWD = Vector((1, 0, 0))


# --- volumes -----------------------------------------------------------------------------

def loft(rings, fr, seg=32):
    """Rings [y, rx, rz, (cx)] along the frame's +y, capped at both ends; rx is along the
    frame's x (front to back for the torso), rz along z."""
    bm = bmesh.new()
    rows = []
    for ring in rings:
        y, rx, rz = ring[0], ring[1], ring[2]
        cx = ring[3] if len(ring) > 3 else 0.0
        row = []
        for k in range(seg):
            th = math.tau * k / seg
            row.append(bm.verts.new(g2b(at(fr, cx + rx * math.cos(th), y, rz * math.sin(th)))))
        rows.append(row)
    for j in range(len(rows) - 1):
        for k in range(seg):
            bm.faces.new((rows[j][k], rows[j][(k + 1) % seg], rows[j + 1][(k + 1) % seg], rows[j + 1][k]))
    bm.faces.new(rows[0])
    bm.faces.new(rows[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return bm


def limb(length, radii, squash=1.0):
    """Like CastParts.limb: a tapering tube from 0 to length, round at both ends."""
    rings = []
    r0 = radii[0]
    for i in range(5):
        ph = math.pi / 2 * i / 4
        r = max(r0 * math.sin(ph), 0.001)
        rings.append([-r0 * math.cos(ph) * 0.8, r * squash, r])
    for i in range(1, len(radii) - 1):
        r = radii[i]
        rings.append([length * i / (len(radii) - 1), r * squash, r])
    r1 = radii[-1]
    for i in range(5):
        ph = math.pi / 2 * i / 4
        r = max(r1 * math.cos(ph), 0.001)
        rings.append([length + r1 * math.sin(ph) * 0.8, r * squash, r])
    return rings


def ellipsoid(centre, axes, radii, seg=24):
    """centre in body space; axes three body-space unit vectors; radii along them."""
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=seg, v_segments=seg // 2, radius=1.0)
    m = Matrix.Identity(4)
    for c in range(3):
        a = g2b(axes[c]) * radii[c]
        for r in range(3):
            m[r][c] = a[r]
    t = g2b(centre)
    for r in range(3):
        m[r][3] = t[r]
    bmesh.ops.transform(bm, matrix=m, verts=bm.verts)
    return bm


def fuse(parts, voxel, smooth_iter, faces, name):
    """Joins the volumes into one surface, rounds the joins, and brings it to `faces`."""
    bm = bmesh.new()
    for p in parts:
        tmp = bpy.data.meshes.new("tmp")
        p.to_mesh(tmp)
        bm.from_mesh(tmp)
        bpy.data.meshes.remove(tmp)
        p.free()
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    rm = ob.modifiers.new("remesh", "REMESH")
    rm.mode = "VOXEL"
    rm.voxel_size = voxel
    rm.adaptivity = 0.0
    sm = ob.modifiers.new("smooth", "SMOOTH")
    sm.factor = 0.5
    sm.iterations = smooth_iter
    dg = bpy.context.evaluated_depsgraph_get()
    dense = bpy.data.meshes.new_from_object(ob.evaluated_get(dg))
    ob.modifiers.clear()
    ob.data = dense
    # Even quads that follow the form (what a modeller would retopologise to), so the
    # shading and the outline stay clean.
    bpy.ops.object.select_all(action="DESELECT")
    ob.select_set(True)
    bpy.context.view_layer.objects.active = ob
    bpy.ops.object.quadriflow_remesh(target_faces=faces, use_mesh_symmetry=False, use_preserve_sharp=False,
                                     use_preserve_boundary=False, smooth_normals=False, mode="FACES", seed=1)
    sm = ob.modifiers.new("relax", "SMOOTH")
    sm.factor = 0.4
    sm.iterations = 2
    dg = bpy.context.evaluated_depsgraph_get()
    final = bpy.data.meshes.new_from_object(ob.evaluated_get(dg))
    ob.modifiers.clear()
    ob.data = final
    final.polygons.foreach_set("use_smooth", [True] * len(final.polygons))
    print(f"{name}: {len(dense.polygons)} -> {len(final.polygons)} faces")
    return ob


# --- the body ----------------------------------------------------------------------------

tor = FR["torso"]
shirt_rings = [
    [0.15 * T, 0.135 + BEL, 0.158 * B, BEL],
    [0.26 * T, 0.142 + BEL * 0.6, 0.172 * B, BEL * 0.6],
    [0.37 * T, 0.148, 0.18 * B],
    [0.45 * T, 0.138, 0.18 * B],
    [0.5 * T, 0.12, 0.168 * B],
    [0.545 * T, 0.09, 0.128 * B],
    [0.57 * T, 0.045, 0.06],
    [0.58 * T, 0.001, 0.001],
]
shorts_rings = [
    [-0.1, 0.001, 0.001],
    [-0.095, 0.08, 0.12 * B],
    [-0.06, 0.13, 0.172 * B],
    [0.02, 0.15, 0.178 * B],
    [0.12, 0.145, 0.168 * B],
    [0.16, 0.13, 0.158 * B],
    [0.165, 0.001, 0.001],
]


def scaled(rings, k):
    return [[r[0], r[1] * k, r[2] * k] + r[3:] for r in rings]


skin = []
# The trunk under the clothes, so arms, legs and neck have something to grow out of.
skin.append(loft(scaled([[0.06 * T, 0.12 + BEL * 0.4, 0.15 * B, BEL * 0.5]] + shirt_rings, 0.9), tor))
skin.append(loft(scaled(shorts_rings, 0.9), tor))
# Neck, a touch wider where it meets the shoulders (trapezius).
skin.append(loft(limb(0.17, [0.07, 0.058, 0.055, 0.054]), shifted(tor, 0.47 * T)))
for s in ("R", "L"):
    up, fo, ha = FR["upper_" + s], FR["fore_" + s], FR["hand_" + s]
    ua = rig["upper"] if s == "R" else rig["off_upper"]
    fa = rig["fore"] if s == "R" else rig["off_fore"]
    # Upper arm (its shoulder is the shirt's), a forearm that swells below the elbow.
    skin.append(loft(limb(ua, [0.054, 0.056, 0.052, 0.046]), up))
    skin.append(loft(limb(fa, [0.045, 0.053, 0.048, 0.038]), fo))
    skin.append(ellipsoid(at(fo, -0.035, 0.0, 0.0), (fo[1], fo[2], fo[3]), (0.03, 0.035, 0.03)))  # elbow point
    # A mitten hand: a closed fist round the grip, with a thumb across it.
    skin.append(ellipsoid(at(ha, 0, 0.02, 0), (ha[1], ha[2], ha[3]), (0.05, 0.062, 0.058)))
    skin.append(ellipsoid(at(ha, 0.03, 0.03, 0.0), (ha[1], ha[2], ha[3]), (0.024, 0.04, 0.03)))
    # Knuckles: four lumps across the end of the fist, so it reads as a hand, not a stump.
    for k in range(4):
        skin.append(ellipsoid(at(ha, 0.012, 0.072, -0.033 + k * 0.022), (ha[1], ha[2], ha[3]), (0.02, 0.016, 0.0125)))
for s in ("R", "L"):
    th, sh = FR["thigh_" + s], FR["shin_" + s]
    skin.append(loft(limb(rig["thigh"], [0.092, 0.094, 0.084, 0.07]), th))
    skin.append(loft(limb(rig["shin"], [0.064, 0.077, 0.068, 0.052, 0.046]), sh))
    # Knee cap and the calf's bulge at the back.
    skin.append(ellipsoid(at(sh, 0, 0.012, 0) + FWD * 0.04, (FWD, UP, FWD.cross(UP)), (0.035, 0.045, 0.045)))
    skin.append(ellipsoid(at(sh, 0, 0.09, 0) - FWD * 0.022, (FWD, UP, FWD.cross(UP)), (0.05, 0.075, 0.058)))
skin_ob = fuse(skin, 0.0035, 24, 9000, "skin")

# Shirt: the body with a flat hem at the waist. The sleeves are their own pieces riding on
# the arms, each with a rounded cap over the shoulder (a raglan): a sleeve fused into the
# body tears at the shoulder when the arm goes out level or overhead.
# Its hem tucks just under the shorts' waistband, so bending at the hips can't push it
# through. A belly hangs out over the waistband instead, so that shirt comes down over it.
hem = [[0.035 * T, 0.13 + BEL, 0.155 * B, BEL], [0.09, 0.136 + BEL, 0.157 * B, BEL]] if BEL else [[0.125, 0.132, 0.156 * B, 0.0]]
# A collar, so the neck comes out of a clean edge.
collar = loft([[0.52 * T, 0.001, 0.001], [0.52 * T, 0.08, 0.084], [0.555 * T, 0.08, 0.084], [0.58 * T, 0.074, 0.077], [0.582 * T, 0.001, 0.001]], tor)
shirt_ob = fuse([loft(hem + shirt_rings, tor), collar], 0.003, 10, 6000, "shirt")
sleeves = []
for s in ("R", "L"):
    up = FR["upper_" + s]
    cap = [[-0.056 + 0.056 * (1 - math.cos(a)), 0.061 * math.sin(a), 0.061 * math.sin(a)] for a in (0.05, 0.4, 0.75, 1.1, 1.4)]
    sleeves.append(loft(cap + [[0.0, 0.061, 0.061], [0.05, 0.066, 0.066], [0.105, 0.075, 0.075]], up))
sleeve_ob = fuse(sleeves, 0.003, 8, 3000, "sleeves")

# Shorts: the seat and two legs that flare a little to a hem.
shorts = [loft(shorts_rings, tor)]
for s in ("R", "L"):
    th = FR["thigh_" + s]
    shorts.append(loft([[-0.07, 0.1, 0.1], [0.0, 0.106, 0.106], [0.08, 0.11, 0.11], [0.13, 0.116, 0.116]], th))
shorts_ob = fuse(shorts, 0.003, 12, 5000, "shorts")


# --- hide what's under the clothes -------------------------------------------------------

def bvh(ob):
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    tree = BVHTree.FromBMesh(bm)
    bm.free()
    return tree


# The whole body surface, before any of it is hidden: clothes take their weights from it.
skin_tree = bvh(skin_ob)
trees = [bvh(shirt_ob), bvh(sleeve_ob), bvh(shorts_ob)]


def sink_under_clothes():
    """Skin well under the clothes is cut away; skin just under them is pulled in close to its
    bone, so however a joint turns it can't reach the cloth. The cut edges stay deep inside,
    away from the hems, where the outline can't catch them."""
    me = skin_ob.data
    deep = set()
    sunk = 0
    for v in me.vertices:
        depth = 0.0
        for tree in trees:
            hit = tree.find_nearest(v.co)
            if hit[0] is not None:
                depth = max(depth, -(v.co - hit[0]).dot(hit[1]))
        if depth <= 0.0:
            continue
        if depth > 0.007:
            deep.add(v.index)
        p = b2g(v.co)
        best, axis = 1e9, p
        for name, (a, b, r) in SEGS.items():
            ab = b - a
            q = a + ab * max(0.0, min(1.0, (p - a).dot(ab) / ab.length_squared))
            if (p - q).length - r < best:
                best, axis = (p - q).length - r, q
        k = min(1.0, depth / 0.004)
        v.co = g2b(axis + (p - axis) * (1.0 - 0.75 * k))
        sunk += 1
    bm = bmesh.new()
    bm.from_mesh(me)
    bm.verts.ensure_lookup_table()
    gone = [f for f in bm.faces if all(v.index in deep for v in f.verts)]
    bmesh.ops.delete(bm, geom=gone, context="FACES")
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context="VERTS")
    bm.to_mesh(me)
    bm.free()
    print(f"skin: cut {len(gone)} faces, ", end="")
    print(f"skin: sank {sunk} vertices under the clothes")



# --- materials ---------------------------------------------------------------------------

def material(name, colour):
    m = bpy.data.materials.new(name)
    m.diffuse_color = colour
    return m


MAT = {n: material(n, c) for n, c in [
    ("skin", (0.82, 0.6, 0.45, 1)), ("sock", (1, 1, 1, 1)),
    ("shirt", (0.8, 0.2, 0.2, 1)), ("shorts", (0.1, 0.1, 0.15, 1))]}
skin_ob.data.materials.append(MAT["skin"])
skin_ob.data.materials.append(MAT["sock"])
shirt_ob.data.materials.append(MAT["shirt"])
sleeve_ob.data.materials.append(MAT["shirt"])
shorts_ob.data.materials.append(MAT["shorts"])

# Socks: the last stretch of each shin, cut along a clean line round the leg.
bm = bmesh.new()
bm.from_mesh(skin_ob.data)
for s in ("R", "L"):
    o, X, Y, Z = FR["shin_" + s]
    near = [f for f in bm.faces if (lambda c: 0.0 < (c - o).dot(Y) < rig["shin"] + 0.1 and (c - o - Y * (c - o).dot(Y)).length < 0.12)(b2g(f.calc_center_median()))]
    edges = list({e for f in near for e in f.edges})
    geom = list({v for f in near for v in f.verts}) + edges + near
    cut = o + Y * (rig["shin"] - 0.105)
    bmesh.ops.bisect_plane(bm, geom=geom, plane_co=g2b(cut), plane_no=g2b(Y))
    for f in bm.faces:
        c = b2g(f.calc_center_median())
        y = (c - o).dot(Y)
        if y > rig["shin"] - 0.105 and (c - o - Y * y).length < 0.12:
            f.material_index = 1
bmesh.ops.triangulate(bm, faces=[f for f in bm.faces if len(f.verts) > 4])
bm.to_mesh(skin_ob.data)
bm.free()


# --- skeleton and weights ----------------------------------------------------------------

def seg(name, length, radius):
    o, X, Y, Z = FR[name]
    return (o, o + Y * length, radius)


def part(name, frame_name, start, end, radius):
    o, X, Y, Z = FR[frame_name]
    return (o + Y * start, o + Y * end, radius)


# Shoulder helpers own the first stretch of each upper arm (they turn half as far).
HELPERS = os.environ.get("HELPERS", "1") == "1"
HELP = 0.07 if HELPERS else 0.0
SEGS = {
    "torso": (FR["torso"][0] - UP * 0.08, FR["torso"][0] + UP * (0.6 * T + 0.35), 0.12 * B),
    "upper_R": part("upper_R", "upper_R", HELP, rig["upper"], 0.066),
    "fore_R": seg("fore_R", rig["fore"], 0.055),
    "hand_R": seg("hand_R", 0.06, 0.05),
    "upper_L": part("upper_L", "upper_L", HELP, rig["off_upper"], 0.066),
    "fore_L": seg("fore_L", rig["off_fore"], 0.055),
    "hand_L": seg("hand_L", 0.06, 0.05),
    "thigh_R": seg("thigh_R", rig["thigh"], 0.09),
    "shin_R": seg("shin_R", rig["shin"], 0.068),
    "thigh_L": seg("thigh_L", rig["thigh"], 0.09),
    "shin_L": seg("shin_L", rig["shin"], 0.068),
}
PARENT = {"upper_R": "torso", "fore_R": "upper_R", "hand_R": "fore_R",
          "upper_L": "torso", "fore_L": "upper_L", "hand_L": "fore_L",
          "thigh_R": "torso", "shin_R": "thigh_R", "thigh_L": "torso", "shin_L": "thigh_L"}
if HELPERS:
    for s_ in ("R", "L"):
        SEGS["shoulder_" + s_] = part("shoulder_" + s_, "upper_" + s_, -0.02, HELP, 0.068)
        PARENT["shoulder_" + s_] = "torso"
        PARENT["upper_" + s_] = "shoulder_" + s_
# Nothing above a shoulder or a hip follows that limb.
STARTS = {"shoulder_R", "shoulder_L", "thigh_R", "thigh_L"} | (set() if HELPERS else {"upper_R", "upper_L"})

arm_data = bpy.data.armatures.new("rig")
arm_ob = bpy.data.objects.new("rig", arm_data)
bpy.context.scene.collection.objects.link(arm_ob)
bpy.context.view_layer.objects.active = arm_ob
bpy.ops.object.mode_set(mode="EDIT")
for name, (a, b, r) in SEGS.items():
    eb = arm_data.edit_bones.new(name)
    eb.head = g2b(a)
    eb.tail = g2b(b)
for name, parent in PARENT.items():
    arm_data.edit_bones[name].parent = arm_data.edit_bones[parent]
bpy.ops.object.mode_set(mode="OBJECT")

BLEND = 0.04


def weigh(ob, from_skin=False, blend=BLEND):
    """Weights by distance to each bone. Clothes use the body point under them, so cloth and
    skin move as one and the body never pokes through."""
    groups = {n: ob.vertex_groups.new(name=n) for n in SEGS}
    for v in ob.data.vertices:
        p = b2g(skin_tree.find_nearest(v.co)[0] if from_skin else v.co)
        score = {}
        for name, (a, b, r) in SEGS.items():
            ab = b - a
            u = (p - a).dot(ab) / ab.length_squared
            d = (p - (a + ab * max(0.0, min(1.0, u)))).length - r
            if name in STARTS and u < 0:
                d += -u * ab.length * 3.0
            score[name] = d
        best = min(score.values())
        w = {n: max(0.0, 1.0 - (d - best) / blend) ** 2 for n, d in score.items()}
        top = sorted(w.items(), key=lambda kv: -kv[1])[:3]
        total = sum(x for _, x in top)
        for n, x in top:
            if x > 0:
                groups[n].add([v.index], x / total, "REPLACE")
    ob.parent = arm_ob
    mod = ob.modifiers.new("rig", "ARMATURE")
    mod.object = arm_ob


weigh(skin_ob)
sink_under_clothes()
# Cloth bends over a longer stretch than skin, so it folds less at shoulders and hips.
weigh(shorts_ob, True, 0.08)


def rigid(ob, bones):
    """Every vertex follows the nearest of `bones` alone."""
    groups = {n: ob.vertex_groups.new(name=n) for n in bones}
    for v in ob.data.vertices:
        p = b2g(v.co)
        near = min(bones, key=lambda n: (p - (SEGS[n][0] + SEGS[n][1]) * 0.5).length)
        groups[near].add([v.index], 1.0, "REPLACE")
    ob.parent = arm_ob
    ob.modifiers.new("rig", "ARMATURE").object = arm_ob


rigid(shirt_ob, ["torso"])
rigid(sleeve_ob, ["upper_R", "upper_L"])

bpy.ops.object.select_all(action="DESELECT")
for ob in (arm_ob, skin_ob, shirt_ob, sleeve_ob, shorts_ob):
    ob.select_set(True)
bpy.ops.export_scene.gltf(filepath=OUT, export_format="GLB", use_selection=True,
                          export_skins=True, export_animations=False, export_yup=True,
                          export_materials="EXPORT")
print("wrote", OUT)
