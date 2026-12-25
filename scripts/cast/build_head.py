"""Models the match's head in Blender, from Padel Rush's tools/blender/build_props.py:

  blender -b --factory-startup -P scripts/cast/build_head.py -- out

Head space: a 0.15 m skull at the origin, the face along +x, y up (cast.js scales it).
"""
import math
import os
import sys

import bmesh
import bpy
from mathutils import Matrix, Vector

OUT = sys.argv[sys.argv.index("--") + 1]
os.makedirs(OUT, exist_ok=True)
R = 0.15  # the skull
TAU = math.tau


def g2b(v):
    return Vector((v[0], -v[2], v[1]))


def b2g(v):
    return Vector((v[0], v[2], -v[1]))


def clear():
    for ob in list(bpy.data.objects):
        bpy.data.objects.remove(ob, do_unlink=True)
    for me in list(bpy.data.meshes):
        bpy.data.meshes.remove(me)


def to_object(bm, name):
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    return ob


# --- shapes (Godot space) ----------------------------------------------------------------

def grid_surface(rows):
    """rows: list of rings (lists of Godot points, same length), joined as a closed tube;
    the first and last rings are capped."""
    bm = bmesh.new()
    vs = [[bm.verts.new(g2b(p)) for p in ring] for ring in rows]
    n = len(rows[0])
    for j in range(len(vs) - 1):
        for k in range(n):
            bm.faces.new((vs[j][k], vs[j][(k + 1) % n], vs[j + 1][(k + 1) % n], vs[j + 1][k]))
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-6)
    bmesh.ops.holes_fill(bm, edges=bm.edges, sides=0)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return bm


def ellipsoid(c, radii, rot=None, seg=32):
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=seg, v_segments=seg // 2, radius=1.0)
    for v in bm.verts:
        p = b2g(v.co)
        p = Vector((p.x * radii[0], p.y * radii[1], p.z * radii[2]))
        if rot:
            p = rot @ p
        v.co = g2b(p + Vector(c))
    return bm


def rot_z(a):
    return Matrix.Rotation(a, 3, "Z")  # about Godot z (sideways): tilts the front up/down


def loft(path, radii, seg=24, squash=1.0, twist=0.0, groove=0.0, grooves=0):
    """A tube along `path` (Godot points) with per-point radii; optional lock grooves."""
    rings = []
    for i, p in enumerate(path):
        p = Vector(p)
        t = (Vector(path[min(i + 1, len(path) - 1)]) - Vector(path[max(i - 1, 0)])).normalized()
        a = Vector((0, 0, 1)) if abs(t.z) < 0.9 else Vector((1, 0, 0))
        u = t.cross(a).normalized()
        w = t.cross(u).normalized()
        ring = []
        for k in range(seg):
            th = TAU * k / seg + twist * i / len(path)
            r = radii[i] * (1.0 - groove * (0.5 + 0.5 * math.cos(grooves * th)) ** 2 if grooves else 1.0)
            ring.append(p + u * math.cos(th) * r * squash + w * math.sin(th) * r)
        rings.append(ring)
    return grid_surface(rings)


def fuse(bms, name, voxel, smooth, faces):
    bm = bmesh.new()
    for b in bms:
        tmp = bpy.data.meshes.new("tmp")
        b.to_mesh(tmp)
        bm.from_mesh(tmp)
        bpy.data.meshes.remove(tmp)
        b.free()
    ob = to_object(bm, name)
    rm = ob.modifiers.new("remesh", "REMESH")
    rm.mode = "VOXEL"
    rm.voxel_size = voxel
    if smooth:
        sm = ob.modifiers.new("smooth", "SMOOTH")
        sm.factor = 0.5
        sm.iterations = smooth
    apply_mods(ob)
    if faces:
        bpy.ops.object.select_all(action="DESELECT")
        ob.select_set(True)
        bpy.context.view_layer.objects.active = ob
        bpy.ops.object.quadriflow_remesh(target_faces=faces, use_mesh_symmetry=False, use_preserve_sharp=False,
                                         use_preserve_boundary=False, smooth_normals=False, mode="FACES", seed=1)
        if len(ob.data.polygons) > faces * 2:
            # QuadriFlow refuses some thin, open-ish shapes; fall back to collapsing.
            dec = ob.modifiers.new("decimate", "DECIMATE")
            dec.ratio = faces / len(ob.data.polygons)
        sm = ob.modifiers.new("relax", "SMOOTH")
        sm.factor = 0.4
        sm.iterations = 2
        apply_mods(ob)
    smooth_shade(ob)
    return ob


def apply_mods(ob):
    dg = bpy.context.evaluated_depsgraph_get()
    me = bpy.data.meshes.new_from_object(ob.evaluated_get(dg))
    ob.modifiers.clear()
    ob.data = me


def smooth_shade(ob):
    ob.data.polygons.foreach_set("use_smooth", [True] * len(ob.data.polygons))


def plain(bm, name):
    ob = to_object(bm, name)
    smooth_shade(ob)
    return ob


MATS = {}


def material(ob, name):
    if name not in MATS:
        MATS[name] = bpy.data.materials.new(name)
    ob.data.materials.clear()
    ob.data.materials.append(MATS[name])
    return ob


def export(obs, name):
    bpy.ops.object.select_all(action="DESELECT")
    for ob in obs:
        ob.select_set(True)
    path = os.path.join(OUT, name + ".glb")
    bpy.ops.export_scene.gltf(filepath=path, export_format="GLB", use_selection=True,
                              export_animations=False, export_yup=True, export_materials="EXPORT")
    print("wrote", path, sum(len(o.data.polygons) for o in obs), "faces")
    clear()


# --- the head ----------------------------------------------------------------------------

def head():
    parts = [
        # The skull is the game's ball, so its hair and hats fit; below it one soft jaw. Nothing
        # else is modelled: toon light turns every bump into a dark patch across the face.
        ellipsoid((0, 0, 0), (R, R, R), seg=48),
        ellipsoid((0.014, -0.05, 0), (0.132, 0.108, 0.134), seg=48),
        ellipsoid((0.152, -0.04, 0), (0.019, 0.017, 0.021)),  # a button nose
    ]
    for s in (-1, 1):
        parts.append(ellipsoid((-0.012, -0.02, s * 0.146), (0.026, 0.036, 0.016)))  # ears
    ob = fuse(parts, "head", 0.0018, 30, 5000)
    # The face is drawn by face.gdshader from a sphere's UVs; project the same ones onto the
    # sculpted head from its centre so the eyes, mouth and beard land where they did.
    me = ob.data
    uv = me.uv_layers.new(name="UVMap")
    for loop in me.loops:
        d = b2g(me.vertices[loop.vertex_index].co).normalized()
        u = (math.atan2(d.x, d.z) / TAU) % 1.0
        v = math.acos(max(-1.0, min(1.0, d.y))) / math.pi
        uv.data[loop.index].uv = (u, 1.0 - v)
    material(ob, "face")
    export([ob], "head")


clear()
head()
