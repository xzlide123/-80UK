import bpy
import bmesh
import json
import math
import os
import numpy as np
from mathutils import Vector, Matrix

ROOT_DIR = r"D:\Merida_BigNine80"
CONFIG_PATH = os.path.join(ROOT_DIR, "config", "geo_m_size.json")
REF_IMAGE_PATH = os.path.join(ROOT_DIR, "refs", "side_view.png")
CHECKPOINT_DIR = os.path.join(ROOT_DIR, "checkpoints")
TEXTURE_DIR = os.path.join(ROOT_DIR, "textures")
CHECKS_DIR = os.path.join(ROOT_DIR, "renders", "checks")
FINAL_DIR = os.path.join(ROOT_DIR, "renders", "final")


def load_geo():
    with open(CONFIG_PATH, "r", encoding="utf-8") as f:
        return json.load(f)


def ensure_collection(name, parent=None):
    col = bpy.data.collections.get(name)
    if col is None:
        col = bpy.data.collections.new(name)
        if parent is None:
            bpy.context.scene.collection.children.link(col)
        else:
            parent.children.link(col)
    return col


def link_to_collection(obj, col):
    for c in list(obj.users_collection):
        c.objects.unlink(obj)
    col.objects.link(obj)


def set_smooth(mesh):
    if len(mesh.polygons) > 0:
        mesh.polygons.foreach_set("use_smooth", [True] * len(mesh.polygons))
    mesh.update()


def add_bevel_and_weighted_normal(obj, width=0.0004, segments=2, angle_deg=35.0):
    bev = obj.modifiers.new(name="Bevel", type='BEVEL')
    bev.width = width
    bev.segments = segments
    bev.limit_method = 'ANGLE'
    bev.angle_limit = math.radians(angle_deg)
    bev.harden_normals = False
    bev.use_clamp_overlap = True

    wn = obj.modifiers.new(name="WeightedNormal", type='WEIGHTED_NORMAL')
    wn.keep_sharp = False
    return bev, wn


def add_subsurf(obj, levels=2, render_levels=2):
    mod = obj.modifiers.new(name="Subsurf", type='SUBSURF')
    mod.levels = levels
    mod.render_levels = render_levels
    return mod


def get_or_create_material(name, base_color=(0.2, 0.2, 0.2, 1.0), metallic=0.0,
                           roughness=0.4, coat_weight=0.0, coat_roughness=0.05):
    mat = bpy.data.materials.get(name)
    if mat is None:
        mat = bpy.data.materials.new(name)
    # Sync Viewport Display with Shader so real-time viewport matches Cycles
    mat.diffuse_color = (base_color[0], base_color[1], base_color[2], 1.0)
    mat.metallic = metallic
    mat.roughness = roughness

    nt = mat.node_tree
    if nt is not None:
        bsdf = next((n for n in nt.nodes if n.type == "BSDF_PRINCIPLED"), None)
        if bsdf is not None:
            bsdf.inputs["Base Color"].default_value = base_color
            bsdf.inputs["Metallic"].default_value = metallic
            bsdf.inputs["Roughness"].default_value = roughness
            if "Coat Weight" in bsdf.inputs:
                bsdf.inputs["Coat Weight"].default_value = coat_weight
            if "Coat Roughness" in bsdf.inputs:
                bsdf.inputs["Coat Roughness"].default_value = coat_roughness
    return mat


def assign_material(obj, mat):
    if obj.data.materials:
        obj.data.materials[0] = mat
    else:
        obj.data.materials.append(mat)


def catmull_rom(pts, samples_per_seg=8):
    pts = [Vector(p) for p in pts]
    if len(pts) < 2:
        return pts
    ext = [pts[0] + (pts[0] - pts[1])] + pts + [pts[-1] + (pts[-1] - pts[-2])]
    out = []
    for i in range(len(pts) - 1):
        p0, p1, p2, p3 = ext[i], ext[i + 1], ext[i + 2], ext[i + 3]
        for s in range(samples_per_seg):
            t = s / float(samples_per_seg)
            t2 = t * t
            t3 = t2 * t
            pos = 0.5 * (
                (2.0 * p1)
                + (-p0 + p2) * t
                + (2.0 * p0 - 5.0 * p1 + 4.0 * p2 - p3) * t2
                + (-p0 + 3.0 * p1 - 3.0 * p2 + p3) * t3
            )
            out.append(pos)
    out.append(pts[-1].copy())
    return out


def cubic_bezier(p0, p1, p2, p3, steps=24):
    p0, p1, p2, p3 = Vector(p0), Vector(p1), Vector(p2), Vector(p3)
    out = []
    for i in range(steps + 1):
        t = i / float(steps)
        mt = 1.0 - t
        pos = (mt**3) * p0 + 3 * (mt**2) * t * p1 + 3 * mt * (t**2) * p2 + (t**3) * p3
        out.append(pos)
    return out


def parallel_transport_frames(points, init_up=Vector((0, 1, 0))):
    n = len(points)
    tangents = []
    for i in range(n):
        if i == 0:
            t = points[1] - points[0]
        elif i == n - 1:
            t = points[-1] - points[-2]
        else:
            t = points[i + 1] - points[i - 1]
        t = Vector((1, 0, 0)) if t.length < 1e-9 else t.normalized()
        tangents.append(t)

    up = init_up.normalized()
    if abs(tangents[0].dot(up)) > 0.94:
        up = Vector((0, 0, 1)) if abs(tangents[0].z) < 0.9 else Vector((1, 0, 0))
    b0 = tangents[0].cross(up).normalized()
    n0 = b0.cross(tangents[0]).normalized()

    frames = [(tangents[0], n0, b0)]
    prev_t, prev_n = tangents[0], n0
    for i in range(1, n):
        t = tangents[i]
        axis = prev_t.cross(t)
        if axis.length > 1e-7:
            angle = math.acos(max(-1.0, min(1.0, prev_t.dot(t))))
            rot = Matrix.Rotation(angle, 3, axis.normalized())
            curr_n = (rot @ prev_n).normalized()
        else:
            curr_n = prev_n.copy()
        curr_b = t.cross(curr_n).normalized()
        curr_n = curr_b.cross(t).normalized()
        frames.append((t, curr_n, curr_b))
        prev_t, prev_n = t, curr_n
    return frames


def create_loft_mesh(name, points, radii_fn, segs=24, profile_fn=None,
                     cap_start=True, cap_end=True, init_up=Vector((0, 1, 0)),
                     uv_map=False, col=None, mat=None):
    """Create a smooth quad-topology loft mesh along a 3D spine with optional UV mapping."""
    bm = bmesh.new()
    frames = parallel_transport_frames(points, init_up=init_up)
    n_pts = len(points)
    rings = []

    # Compute cumulative arc length for clean UV u-coordinate
    arc = [0.0]
    for i in range(1, n_pts):
        arc.append(arc[-1] + (points[i] - points[i - 1]).length)
    total_len = max(1e-6, arc[-1])

    for i, p in enumerate(points):
        u = arc[i] / total_len
        t_vec, n_vec, b_vec = frames[i]
        r_info = radii_fn(u)
        if isinstance(r_info, (tuple, list)):
            rn, rb = r_info[0], r_info[1]
        else:
            rn, rb = r_info, r_info
        ring = []
        for j in range(segs):
            ang = 2.0 * math.pi * j / segs
            cn, sb = math.cos(ang), math.sin(ang)
            if profile_fn is not None:
                cn, sb = profile_fn(u, ang, cn, sb)
            pos = p + n_vec * (rn * cn) + b_vec * (rb * sb)
            ring.append(bm.verts.new(pos))
        rings.append(ring)

    uv_layer = bm.loops.layers.uv.new("UVMap") if uv_map else None

    for i in range(n_pts - 1):
        r0, r1 = rings[i], rings[i + 1]
        u0 = arc[i] / total_len
        u1 = arc[i + 1] / total_len
        for j in range(segs):
            jn = (j + 1) % segs
            v0 = j / float(segs)
            v1 = (j + 1) / float(segs)
            f = bm.faces.new((r0[j], r0[jn], r1[jn], r1[j]))
            if uv_layer is not None:
                uvs = [(u0, v0), (u0, v1), (u1, v1), (u1, v0)]
                for loop, uv in zip(f.loops, uvs):
                    loop[uv_layer].uv = uv

    if cap_start and rings:
        f = bm.faces.new(list(reversed(rings[0])))
        if uv_layer is not None:
            for loop in f.loops:
                loop[uv_layer].uv = (0.0, 0.0)
    if cap_end and rings:
        f = bm.faces.new(rings[-1])
        if uv_layer is not None:
            for loop in f.loops:
                loop[uv_layer].uv = (1.0, 0.0)

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    set_smooth(mesh)

    obj = bpy.data.objects.new(name, mesh)
    if col is not None:
        col.objects.link(obj)
    else:
        bpy.context.scene.collection.objects.link(obj)
    if mat is not None:
        assign_material(obj, mat)
    return obj


def create_lathe_mesh(name, profile_rz, segs=64, axis='Y', center=(0, 0, 0),
                      closed=True, col=None, mat=None, uv_polar=False):
    """Revolve a list of (radius, axial_coord) points around an axis ('X', 'Y', or 'Z')."""
    bm = bmesh.new()
    n_p = len(profile_rz)
    cx, cy, cz = center
    rings = []
    for k in range(segs):
        ang = 2.0 * math.pi * k / segs
        ca, sa = math.cos(ang), math.sin(ang)
        ring = []
        for r, a in profile_rz:
            if axis == 'Y':
                x = cx + r * ca
                y = cy + a
                z = cz + r * sa
            elif axis == 'Z':
                x = cx + r * ca
                y = cy + r * sa
                z = cz + a
            else:
                x = cx + a
                y = cy + r * ca
                z = cz + r * sa
            ring.append(bm.verts.new((x, y, z)))
        rings.append(ring)

    uv_layer = bm.loops.layers.uv.new("UVMap") if uv_polar else None
    r_max = max(max(p[0] for p in profile_rz), 1e-5)

    for k in range(segs):
        kn = (k + 1) % segs
        r0, r1 = rings[k], rings[kn]
        limit = n_p if closed else n_p - 1
        for i in range(limit):
            inext = (i + 1) % n_p
            if r0[i] == r0[inext] or r1[i] == r1[inext]:
                continue
            try:
                f = bm.faces.new((r0[i], r1[i], r1[inext], r0[inext]))
                if uv_layer is not None:
                    for loop in f.loops:
                        co = loop.vert.co
                        if axis == 'Y':
                            dx, dz = (co.x - cx) / r_max, (co.z - cz) / r_max
                        elif axis == 'Z':
                            dx, dz = (co.x - cx) / r_max, (co.y - cy) / r_max
                        else:
                            dx, dz = (co.y - cy) / r_max, (co.z - cz) / r_max
                        loop[uv_layer].uv = (0.5 + 0.5 * dx, 0.5 + 0.5 * dz)
            except ValueError:
                pass

    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-6)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    set_smooth(mesh)

    obj = bpy.data.objects.new(name, mesh)
    if col is not None:
        col.objects.link(obj)
    else:
        bpy.context.scene.collection.objects.link(obj)
    if mat is not None:
        assign_material(obj, mat)
    return obj


def create_cylinder_between(name, p1, p2, r1, r2=None, segs=24, col=None, mat=None, cap=True):
    if r2 is None:
        r2 = r1
    p1, p2 = Vector(p1), Vector(p2)
    vec = p2 - p1
    length = vec.length
    bm = bmesh.new()
    bmesh.ops.create_cone(
        bm, cap_ends=cap, cap_tris=False, segments=segs,
        radius1=r1, radius2=r2, depth=length
    )
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    set_smooth(mesh)

    obj = bpy.data.objects.new(name, mesh)
    obj.location = 0.5 * (p1 + p2)
    obj.rotation_euler = vec.normalized().to_track_quat('Z', 'Y').to_euler()
    if col is not None:
        col.objects.link(obj)
    else:
        bpy.context.scene.collection.objects.link(obj)
    if mat is not None:
        assign_material(obj, mat)
    return obj


def create_bolt_prototype(name="Proto_M5_Bolt", head_r=0.0042, head_h=0.0045, shaft_r=0.0025, shaft_h=0.012, mat=None, col=None):
    """Reusable M5/M6 hex socket cap screw prototype (for instancing)."""
    existing = bpy.data.objects.get(name)
    if existing is not None:
        return existing
    bm = bmesh.new()
    # Shaft along -Z, head on +Z
    prof = [
        (0.0, -shaft_h),
        (shaft_r, -shaft_h),
        (shaft_r, 0.0),
        (head_r, 0.0),
        (head_r, head_h - 0.0005),
        (head_r - 0.0005, head_h),
        (head_r * 0.55, head_h),
        (head_r * 0.50, head_h - 0.0026),
        (0.0, head_h - 0.0026),
    ]
    n_seg = 18
    rings = []
    for k in range(n_seg):
        ang = 2.0 * math.pi * k / n_seg
        ca, sa = math.cos(ang), math.sin(ang)
        ring = [bm.verts.new((r * ca, r * sa, z)) for r, z in prof]
        rings.append(ring)
    for k in range(n_seg):
        kn = (k + 1) % n_seg
        for i in range(len(prof) - 1):
            try:
                bm.faces.new((rings[k][i], rings[kn][i], rings[kn][i + 1], rings[k][i + 1]))
            except ValueError:
                pass
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-6)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    set_smooth(mesh)
    obj = bpy.data.objects.new(name, mesh)
    if col is not None:
        col.objects.link(obj)
    if mat is not None:
        assign_material(obj, mat)
    obj.hide_viewport = True
    obj.hide_render = True
    return obj


def instance_bolt(name, proto_obj, loc, normal_dir, scale=1.0, col=None):
    """Create a lightweight mesh-data instance of a hex socket cap screw."""
    inst = bpy.data.objects.new(name, proto_obj.data)
    inst.location = Vector(loc)
    inst.rotation_euler = Vector(normal_dir).normalized().to_track_quat('Z', 'X').to_euler()
    inst.scale = (scale, scale, scale)
    if col is not None:
        col.objects.link(inst)
    else:
        bpy.context.scene.collection.objects.link(inst)
    return inst


def build_gn_instancer(name, points, rotations_euler, scales, proto_obj, col):
    """Build a Geometry Nodes point-cloud instancer (ultra-low VRAM, RTX 4060 friendly)."""
    mesh = bpy.data.meshes.new(name + "_Pts")
    mesh.from_pydata([tuple(p) for p in points], [], [])
    mesh.update()

    # Store per-point rotation & scale attributes
    rot_attr = mesh.attributes.new(name="inst_rot", type='FLOAT_VECTOR', domain='POINT')
    scl_attr = mesh.attributes.new(name="inst_scale", type='FLOAT_VECTOR', domain='POINT')
    rot_flat = [c for r in rotations_euler for c in (r[0], r[1], r[2])]
    scl_flat = [c for s in scales for c in (s[0], s[1], s[2])]
    rot_attr.data.foreach_set("vector", rot_flat)
    scl_attr.data.foreach_set("vector", scl_flat)

    obj = bpy.data.objects.new(name, mesh)
    col.objects.link(obj)

    mod = obj.modifiers.new(name="GN_Instance", type='NODES')
    ng = bpy.data.node_groups.new(name + "_GN", 'GeometryNodeTree')
    mod.node_group = ng

    ng.interface.new_socket(name="Geometry", in_out='INPUT', socket_type='NodeSocketGeometry')
    ng.interface.new_socket(name="Geometry", in_out='OUTPUT', socket_type='NodeSocketGeometry')

    n_in = ng.nodes.new("NodeGroupInput")
    n_out = ng.nodes.new("NodeGroupOutput")
    n_obj = ng.nodes.new("GeometryNodeObjectInfo")
    n_obj.inputs["Object"].default_value = proto_obj
    n_obj.transform_space = 'RELATIVE'

    n_rot = ng.nodes.new("GeometryNodeInputNamedAttribute")
    n_rot.data_type = 'FLOAT_VECTOR'
    n_rot.inputs["Name"].default_value = "inst_rot"

    n_scl = ng.nodes.new("GeometryNodeInputNamedAttribute")
    n_scl.data_type = 'FLOAT_VECTOR'
    n_scl.inputs["Name"].default_value = "inst_scale"

    n_inst = ng.nodes.new("GeometryNodeInstanceOnPoints")

    ng.links.new(n_in.outputs["Geometry"], n_inst.inputs["Points"])
    ng.links.new(n_obj.outputs["Geometry"], n_inst.inputs["Instance"])
    ng.links.new(n_rot.outputs["Attribute"], n_inst.inputs["Rotation"])
    ng.links.new(n_scl.outputs["Attribute"], n_inst.inputs["Scale"])
    ng.links.new(n_inst.outputs["Instances"], n_out.inputs["Geometry"])
    return obj


def save_checkpoint(stage_num):
    os.makedirs(CHECKPOINT_DIR, exist_ok=True)
    path = os.path.join(CHECKPOINT_DIR, f"stage_0{stage_num}.blend")
    bpy.ops.wm.save_as_mainfile(filepath=path)
    print(f"[CHECKPOINT] Saved {path}")
    return path


def open_checkpoint(stage_num):
    path = os.path.join(CHECKPOINT_DIR, f"stage_0{stage_num}.blend")
    bpy.ops.wm.open_mainfile(filepath=path)
    print(f"[CHECKPOINT] Loaded {path}")
    return path


def setup_cycles_optix(scene, samples=32, res_x=1280, res_y=754):
    scene.render.engine = 'CYCLES'
    scene.cycles.samples = samples
    scene.cycles.use_adaptive_sampling = True
    scene.cycles.adaptive_threshold = 0.02
    scene.cycles.use_denoising = True
    try:
        scene.cycles.denoiser = 'OPTIX'
    except Exception:
        pass
    scene.cycles.max_bounces = 8
    scene.cycles.diffuse_bounces = 4
    scene.cycles.glossy_bounces = 4
    scene.cycles.transmission_bounces = 4
    scene.cycles.transparent_max_bounces = 8

    prefs = bpy.context.preferences.addons.get('cycles')
    if prefs:
        cp = prefs.preferences
        enabled_gpu = False
        for dt in ('OPTIX', 'CUDA'):
            try:
                cp.compute_device_type = dt
                cp.get_devices()
                for d in cp.devices:
                    if d.type == dt:
                        d.use = True
                        enabled_gpu = True
                    elif d.type == 'CPU':
                        d.use = False
                if enabled_gpu:
                    break
            except Exception:
                pass
        if enabled_gpu:
            scene.cycles.device = 'GPU'

    scene.render.resolution_x = res_x
    scene.render.resolution_y = res_y
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = 'PNG'
    scene.render.image_settings.color_mode = 'RGBA'
    try:
        scene.view_settings.view_transform = 'AgX'
        scene.view_settings.look = 'AgX - Medium High Contrast'
    except Exception:
        pass


def render_side_overlay_image(out_path, samples=24, width=1400, height=824, mode='overlay'):
    """Render orthographic side view (exact 1000:589 frame of refs/side_view.png) and blend/compare."""
    scene = bpy.context.scene
    prev_cam = scene.camera
    prev_film = scene.render.film_transparent

    cam = bpy.data.objects.get("Cam_SideCheck")
    if cam is None:
        cam_data = bpy.data.cameras.new("Cam_SideCheck")
        cam_data.type = 'ORTHO'
        cam_data.ortho_scale = 1.820
        cam_data.clip_start = 0.05
        cam_data.clip_end = 25.0
        cam = bpy.data.objects.new("Cam_SideCheck", cam_data)
        bpy.context.scene.collection.objects.link(cam)
    cam.location = (0.1091, -4.5, 0.5360)
    cam.rotation_euler = (math.radians(90.0), 0.0, 0.0)
    cam.data.ortho_scale = 1.820

    # Temporarily hide Ref_SideView empty and any studio backdrop during transparent cutout render
    ref_obj = bpy.data.objects.get("Ref_SideView")
    ref_prev_hide = ref_obj.hide_render if ref_obj else None
    if ref_obj:
        ref_obj.hide_render = True
    studio_col = bpy.data.collections.get("06_Studio_Backdrop") or bpy.data.collections.get("Studio_Backdrop")
    studio_prev_hide = studio_col.hide_render if studio_col else None
    if studio_col:
        studio_col.hide_render = True

    # Ensure there is light for check renders
    temp_light = None
    if not any(o.type == 'LIGHT' and not o.hide_render for o in bpy.data.objects):
        ld = bpy.data.lights.new("TempCheckLight", type='SUN')
        ld.energy = 3.5
        ld.angle = math.radians(15.0)
        temp_light = bpy.data.objects.new("TempCheckLight", ld)
        temp_light.rotation_euler = (math.radians(55), math.radians(-20), math.radians(-30))
        scene.collection.objects.link(temp_light)
        if scene.world is None:
            scene.world = bpy.data.worlds.new("CheckWorld")
        nt = scene.world.node_tree
        bg = next((n for n in nt.nodes if n.type == "BACKGROUND"), None)
        if bg:
            bg.inputs["Color"].default_value = (0.75, 0.78, 0.82, 1.0)
            bg.inputs["Strength"].default_value = 0.9

    setup_cycles_optix(scene, samples=samples, res_x=width, res_y=height)
    scene.camera = cam
    scene.render.film_transparent = True
    tmp_render = out_path.replace(".png", "_raw3d.png")
    scene.render.filepath = tmp_render
    bpy.ops.render.render(write_still=True)

    # Restore visibility
    if ref_obj is not None:
        ref_obj.hide_render = ref_prev_hide
    if studio_col is not None:
        studio_col.hide_render = studio_prev_hide
    if temp_light is not None:
        ld = temp_light.data
        bpy.data.objects.remove(temp_light, do_unlink=True)
        bpy.data.lights.remove(ld)
    scene.camera = prev_cam
    scene.render.film_transparent = prev_film

    # Composite with refs/side_view.png using Blender image + numpy (zero PIL dependency!)
    img3d = bpy.data.images.load(tmp_render, check_existing=False)
    imgref = bpy.data.images.load(REF_IMAGE_PATH, check_existing=False)
    imgref.scale(width, height)

    arr3d = np.array(img3d.pixels[:], dtype=np.float32).reshape(height, width, 4)
    arrref = np.array(imgref.pixels[:], dtype=np.float32).reshape(height, width, 4)

    a = arr3d[:, :, 3:4]
    # Clean 3D on pure white background
    white_bg = np.ones((height, width, 3), dtype=np.float32) * 0.97
    clean3d = arr3d[:, :, :3] * a + white_bg * (1.0 - a)

    # Overlay: 62% 3D model over 38% photo where 3D exists, photo elsewhere, plus subtle cyan silhouette rim
    ref_rgb = arrref[:, :, :3]
    overlay_rgb = np.where(a > 0.05, arr3d[:, :, :3] * 0.62 + ref_rgb * 0.38, ref_rgb)

    if mode == 'split':
        # Vertical 2-panel comparison: Top = Clean 3D Orthographic Render, Bottom = 50/50 Overlay on Reference Photo
        gap = 8
        out_h = height * 2 + gap
        out_arr = np.ones((out_h, width, 4), dtype=np.float32)
        out_arr[:, :, :3] = 0.85
        # Blender pixel row 0 is bottom! So bottom panel = overlay, top panel = clean3d
        out_arr[:height, :, :3] = np.clip(overlay_rgb, 0.0, 1.0)
        out_arr[height + gap:, :, :3] = np.clip(clean3d, 0.0, 1.0)
        out_img = bpy.data.images.new("OutOverlaySplit", width=width, height=out_h, alpha=False)
        out_img.pixels.foreach_set(out_arr.ravel())
    else:
        out_arr = np.ones((height, width, 4), dtype=np.float32)
        out_arr[:, :, :3] = np.clip(overlay_rgb, 0.0, 1.0)
        out_img = bpy.data.images.new("OutOverlay", width=width, height=height, alpha=False)
        out_img.pixels.foreach_set(out_arr.ravel())

    out_img.filepath_raw = out_path
    out_img.file_format = 'PNG'
    out_img.save()

    bpy.data.images.remove(img3d)
    bpy.data.images.remove(imgref)
    bpy.data.images.remove(out_img)
    if os.path.exists(tmp_render):
        os.remove(tmp_render)
    print(f"[RENDER] Saved side overlay: {out_path}")


def render_camera_shot(out_path, cam_loc, target_loc, lens=65.0, samples=28, width=1280, height=900):
    scene = bpy.context.scene
    prev_cam = scene.camera
    cam_data = bpy.data.cameras.new("TempShotCam")
    cam_data.lens = lens
    cam_data.clip_start = 0.02
    cam_data.clip_end = 50.0
    cam = bpy.data.objects.new("TempShotCam", cam_data)
    scene.collection.objects.link(cam)
    cam.location = Vector(cam_loc)
    direction = (Vector(target_loc) - Vector(cam_loc)).normalized()
    cam.rotation_euler = direction.to_track_quat('-Z', 'Y').to_euler()

    ref_obj = bpy.data.objects.get("Ref_SideView")
    ref_prev = ref_obj.hide_render if ref_obj else None
    if ref_obj:
        ref_obj.hide_render = True

    temp_light = None
    if not any(o.type == 'LIGHT' and not o.hide_render for o in bpy.data.objects):
        ld = bpy.data.lights.new("TempShotLight", type='SUN')
        ld.energy = 3.5
        ld.angle = math.radians(15.0)
        temp_light = bpy.data.objects.new("TempShotLight", ld)
        temp_light.rotation_euler = (math.radians(52), math.radians(-22), math.radians(-35))
        scene.collection.objects.link(temp_light)
        if scene.world is None:
            scene.world = bpy.data.worlds.new("CheckWorld")
        nt = scene.world.node_tree
        bg = next((n for n in nt.nodes if n.type == "BACKGROUND"), None)
        if bg:
            bg.inputs["Color"].default_value = (0.78, 0.80, 0.84, 1.0)
            bg.inputs["Strength"].default_value = 0.85

    setup_cycles_optix(scene, samples=samples, res_x=width, res_y=height)
    scene.camera = cam
    scene.render.film_transparent = False
    scene.render.filepath = out_path
    bpy.ops.render.render(write_still=True)

    if ref_obj is not None:
        ref_obj.hide_render = ref_prev
    if temp_light is not None:
        ld = temp_light.data
        bpy.data.objects.remove(temp_light, do_unlink=True)
        bpy.data.lights.remove(ld)
    scene.camera = prev_cam
    bpy.data.objects.remove(cam, do_unlink=True)
    bpy.data.cameras.remove(cam_data)
    print(f"[RENDER] Saved shot: {out_path}")
