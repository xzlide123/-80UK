import os
import sys
import math
import subprocess
import bpy
import bmesh
from mathutils import Vector

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
if SCRIPT_DIR not in sys.path:
    sys.path.insert(0, SCRIPT_DIR)

import common


def get_socket(node, name, stype=None, is_output=False):
    sockets = node.outputs if is_output else node.inputs
    for s in sockets:
        if s.name == name and (stype is None or s.type == stype):
            return s
    return sockets[name]


def generate_decal_textures():
    ps1 = os.path.join(SCRIPT_DIR, "generate_decals.ps1")
    res = subprocess.run(
        ["powershell", "-NoProfile", "-ExecutionPolicy", "Bypass", "-File", ps1],
        capture_output=True, text=True
    )
    if res.returncode != 0:
        raise RuntimeError(f"generate_decals.ps1 failed:\n{res.stderr}")
    for line in res.stdout.splitlines():
        if "GENERATED:" in line:
            print(f"[DECAL] {line.strip()}")


def project_planar_uv(obj, uv_name, origin, u_axis, v_axis, u_range, v_range,
                      flip_u_on_pos_y=False, side_filter=None):
    """Write a dedicated distortion-free planar UV map onto `obj` in world coordinates.
    Faces outside `side_filter(normal)` are sent to (-1, -1) so CLIP texture extension stays 100% transparent!"""
    me = obj.data
    uv_layer = me.uv_layers.get(uv_name)
    if uv_layer is None:
        uv_layer = me.uv_layers.new(name=uv_name)

    o = Vector(origin)
    ua = Vector(u_axis).normalized()
    va = Vector(v_axis).normalized()
    u0, u1 = u_range
    v0, v1 = v_range
    du = max(1e-6, u1 - u0)
    dv = max(1e-6, v1 - v0)

    mw = obj.matrix_world
    rot3 = mw.to_3x3()

    for poly in me.polygons:
        wn = (rot3 @ poly.normal).normalized()
        if side_filter is not None and not side_filter(wn):
            for li in poly.loop_indices:
                uv_layer.data[li].uv = (-2.0, -2.0)
            continue
        flip_u = flip_u_on_pos_y and (wn.y > 0.0)
        for li in poly.loop_indices:
            vi = me.loops[li].vertex_index
            wp = mw @ me.vertices[vi].co
            rel = wp - o
            u = (rel.dot(ua) - u0) / du
            v = (rel.dot(va) - v0) / dv
            if flip_u:
                u = 1.0 - u
            uv_layer.data[li].uv = (u, v)
    me.update()


def build_glossy_blue_paint_material(name, decal_path=None, uv_name="DecalUV", decal_coat=True):
    """2021 Merida Glossy Metallic Blue Automotive Paint (Deep Cobalt Linear Albedo + Clearcoat + Micro-Flakes)."""
    mat = bpy.data.materials.get(name)
    if mat is None:
        mat = bpy.data.materials.new(name)
    mat.diffuse_color = (0.008, 0.14, 0.48, 1.0)
    mat.metallic = 0.72
    mat.roughness = 0.18

    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])

    # Microscopic metallic aluminum paint flake sparkle
    tc = nt.nodes.new("ShaderNodeTexCoord")
    vor = nt.nodes.new("ShaderNodeTexVoronoi")
    vor.inputs["Scale"].default_value = 1800.0
    nt.links.new(tc.outputs["Object"], vor.inputs["Vector"])

    # Deep vibrant Merida Metallic Cobalt Blue (calibrated linear RGB matching refs/side_view.png!)
    ramp_blue = nt.nodes.new("ShaderNodeValToRGB")
    ramp_blue.color_ramp.elements[0].position = 0.15
    ramp_blue.color_ramp.elements[0].color = (0.0025, 0.068, 0.340, 1.0)  # Deep cobalt metallic shadow
    ramp_blue.color_ramp.elements[1].position = 0.85
    ramp_blue.color_ramp.elements[1].color = (0.010, 0.185, 0.560, 1.0)   # Electric metallic blue flake highlight
    nt.links.new(vor.outputs["Distance"], ramp_blue.inputs["Fac"])

    ramp_rough = nt.nodes.new("ShaderNodeValToRGB")
    ramp_rough.color_ramp.elements[0].position = 0.0
    ramp_rough.color_ramp.elements[0].color = (0.16, 0.16, 0.16, 1.0)
    ramp_rough.color_ramp.elements[1].position = 1.0
    ramp_rough.color_ramp.elements[1].color = (0.24, 0.24, 0.24, 1.0)
    nt.links.new(vor.outputs["Distance"], ramp_rough.inputs["Fac"])

    base_col_out = ramp_blue.outputs["Color"]
    metallic_out = None
    rough_out = ramp_rough.outputs["Color"]

    if decal_path is not None:
        uv_node = nt.nodes.new("ShaderNodeUVMap")
        uv_node.uv_map = uv_name
        tex = nt.nodes.new("ShaderNodeTexImage")
        tex.image = bpy.data.images.load(decal_path, check_existing=True)
        tex.extension = 'CLIP'
        nt.links.new(uv_node.outputs["UV"], tex.inputs["Vector"])

        mix_col = nt.nodes.new("ShaderNodeMix")
        mix_col.data_type = 'RGBA'
        nt.links.new(tex.outputs["Alpha"], get_socket(mix_col, "Factor", "VALUE"))
        nt.links.new(base_col_out, get_socket(mix_col, "A", "RGBA"))
        nt.links.new(tex.outputs["Color"], get_socket(mix_col, "B", "RGBA"))
        base_col_out = get_socket(mix_col, "Result", "RGBA", is_output=True)

        mix_met = nt.nodes.new("ShaderNodeMix")
        mix_met.data_type = 'FLOAT'
        nt.links.new(tex.outputs["Alpha"], get_socket(mix_met, "Factor", "VALUE"))
        get_socket(mix_met, "A", "VALUE").default_value = 0.72
        get_socket(mix_met, "B", "VALUE").default_value = 0.02
        metallic_out = get_socket(mix_met, "Result", "VALUE", is_output=True)

    nt.links.new(base_col_out, bsdf.inputs["Base Color"])
    if metallic_out is not None:
        nt.links.new(metallic_out, bsdf.inputs["Metallic"])
    else:
        bsdf.inputs["Metallic"].default_value = 0.72
    nt.links.new(rough_out, bsdf.inputs["Roughness"])

    # High-gloss automotive clearcoat (Blender 5.x Coat Weight & Coat Roughness!)
    bsdf.inputs["Coat Weight"].default_value = 1.0 if decal_coat else 0.9
    bsdf.inputs["Coat Roughness"].default_value = 0.032
    bsdf.inputs["Coat IOR"].default_value = 1.52
    bsdf.inputs["Specular IOR Level"].default_value = 0.52
    return mat


def build_anodized_black_material(name, base_rgb=(0.014, 0.015, 0.018), metallic=0.62, roughness=0.32,
                                  decal_path=None, uv_name="DecalUV", decal_metallic=0.05, decal_roughness=0.38):
    mat = bpy.data.materials.get(name)
    if mat is None:
        mat = bpy.data.materials.new(name)
    mat.diffuse_color = (base_rgb[0], base_rgb[1], base_rgb[2], 1.0)
    mat.metallic = metallic
    mat.roughness = roughness

    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])

    # Subtle bead-blasted anodized aluminum micro-grain
    tc = nt.nodes.new("ShaderNodeTexCoord")
    ns = nt.nodes.new("ShaderNodeTexNoise")
    ns.inputs["Scale"].default_value = 420.0
    ns.inputs["Detail"].default_value = 5.0
    nt.links.new(tc.outputs["Object"], ns.inputs["Vector"])

    bump = nt.nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = 0.035
    bump.inputs["Distance"].default_value = 0.0004
    nt.links.new(ns.outputs["Fac"], bump.inputs["Height"])
    nt.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])

    if decal_path is not None:
        uv_node = nt.nodes.new("ShaderNodeUVMap")
        uv_node.uv_map = uv_name
        tex = nt.nodes.new("ShaderNodeTexImage")
        tex.image = bpy.data.images.load(decal_path, check_existing=True)
        tex.extension = 'CLIP'
        nt.links.new(uv_node.outputs["UV"], tex.inputs["Vector"])

        mix_c = nt.nodes.new("ShaderNodeMix")
        mix_c.data_type = 'RGBA'
        nt.links.new(tex.outputs["Alpha"], get_socket(mix_c, "Factor", "VALUE"))
        get_socket(mix_c, "A", "RGBA").default_value = (base_rgb[0], base_rgb[1], base_rgb[2], 1.0)
        nt.links.new(tex.outputs["Color"], get_socket(mix_c, "B", "RGBA"))
        nt.links.new(get_socket(mix_c, "Result", "RGBA", is_output=True), bsdf.inputs["Base Color"])

        mix_m = nt.nodes.new("ShaderNodeMix")
        mix_m.data_type = 'FLOAT'
        nt.links.new(tex.outputs["Alpha"], get_socket(mix_m, "Factor", "VALUE"))
        get_socket(mix_m, "A", "VALUE").default_value = metallic
        get_socket(mix_m, "B", "VALUE").default_value = decal_metallic
        nt.links.new(get_socket(mix_m, "Result", "VALUE", is_output=True), bsdf.inputs["Metallic"])

        mix_r = nt.nodes.new("ShaderNodeMix")
        mix_r.data_type = 'FLOAT'
        nt.links.new(tex.outputs["Alpha"], get_socket(mix_r, "Factor", "VALUE"))
        get_socket(mix_r, "A", "VALUE").default_value = roughness
        get_socket(mix_r, "B", "VALUE").default_value = decal_roughness
        nt.links.new(get_socket(mix_r, "Result", "VALUE", is_output=True), bsdf.inputs["Roughness"])
    else:
        bsdf.inputs["Base Color"].default_value = (base_rgb[0], base_rgb[1], base_rgb[2], 1.0)
        bsdf.inputs["Metallic"].default_value = metallic
        bsdf.inputs["Roughness"].default_value = roughness

    bsdf.inputs["Coat Weight"].default_value = 0.14
    bsdf.inputs["Coat Roughness"].default_value = 0.22
    return mat


def upgrade_all_materials_and_decals(anchors, dims):
    bb = Vector(anchors["bb_center"])
    st_top = Vector(anchors["seat_tube_top"])
    ht_top = Vector(anchors["head_tube_top"])
    ht_bot = Vector(anchors["head_tube_bottom"])
    fc = Vector(anchors["fork_crown"])
    u_ht = (ht_top - ht_bot).normalized()
    u_st = (st_top - bb).normalized()
    u_dn = -u_ht

    # 1. Base Glossy Metallic Blue Frame Paint (Head tube, Seat tube, Stays, Dropouts)
    build_glossy_blue_paint_material("Mat_FrameBlue", decal_path=None)

    # 2. Down Tube with Italic White "MERIDA" Decal on BOTH sides (-Y & +Y)
    dt_obj = bpy.data.objects.get("Frame_DownTube")
    if dt_obj:
        # Axis running diagonally UP along the straight mid-section of the Down Tube
        dt_p0 = bb + Vector((0.085, 0.0, 0.132))
        dt_p1 = bb + Vector((0.305, 0.0, 0.472))
        u_dt = (dt_p1 - dt_p0).normalized()
        v_dt = Vector((-u_dt.z, 0.0, u_dt.x)).normalized()  # Up-left perpendicular across DT flank
        dt_len = (dt_p1 - dt_p0).length
        project_planar_uv(
            dt_obj, "DecalUV", dt_p0, u_dt, v_dt,
            u_range=(0.0, dt_len), v_range=(-0.025, +0.025),
            flip_u_on_pos_y=True,
            side_filter=lambda wn: abs(wn.y) > 0.40
        )
        mat_dt = build_glossy_blue_paint_material(
            "Mat_FrameBlue_DownTube",
            decal_path=os.path.join(common.TEXTURE_DIR, "decal_merida_downtube.png"),
            uv_name="DecalUV"
        )
        common.assign_material(dt_obj, mat_dt)

    # 3. Top Tube with Glossy White Decorative Tapered Top Stripe
    tt_obj = bpy.data.objects.get("Frame_TopTube")
    if tt_obj:
        tt_p0 = ht_top - u_ht * 0.015
        tt_p1 = st_top - u_st * 0.074
        u_tt = (tt_p1 - tt_p0).normalized()
        v_tt = Vector((0.0, 1.0, 0.0))
        tt_len = (tt_p1 - tt_p0).length
        project_planar_uv(
            tt_obj, "DecalUV", tt_p0, u_tt, v_tt,
            u_range=(0.015, tt_len * 0.88), v_range=(-0.024, +0.024),
            flip_u_on_pos_y=False,
            side_filter=lambda wn: wn.z > 0.48
        )
        mat_tt = build_glossy_blue_paint_material(
            "Mat_FrameBlue_TopTube",
            decal_path=os.path.join(common.TEXTURE_DIR, "decal_toptube_stripe.png"),
            uv_name="DecalUV"
        )
        common.assign_material(tt_obj, mat_tt)

    # 4. Black Seatpost with Upper Side Vertical White "MERIDA" + Triangle Decal
    sp_obj = bpy.data.objects.get("Seatpost_MeridaCC")
    if sp_obj:
        # Expose band on upper half of exposed black seatpost (0.065m to 0.175m above seat_tube_top)
        sp_origin = st_top + u_st * 0.068
        v_sp_horiz = Vector((u_st.z, 0.0, -u_st.x)).normalized()  # Forward perpendicular across seatpost side
        project_planar_uv(
            sp_obj, "DecalUV", sp_origin, v_sp_horiz, u_st,
            u_range=(-0.015, +0.015), v_range=(0.0, 0.105),
            flip_u_on_pos_y=True,
            side_filter=lambda wn: abs(wn.y) > 0.42
        )
        mat_sp = build_anodized_black_material(
            "Mat_Seatpost_Merida", base_rgb=(0.012, 0.013, 0.016),
            metallic=0.60, roughness=0.32,
            decal_path=os.path.join(common.TEXTURE_DIR, "decal_merida_seatpost.png"),
            uv_name="DecalUV", decal_metallic=0.04, decal_roughness=0.25
        )
        common.assign_material(sp_obj, mat_sp)

    # 5. RockShox Judy Fork Lowers (L & R) with Vertical Stealth Gray "ROCKSHOX" Decal!
    u_fwd = Vector((u_ht.z, 0.0, -u_ht.x)).normalized()
    leg_top_c = fc + u_dn * 0.020 + u_fwd * 0.028
    rs_origin = leg_top_c + u_dn * 0.385
    mat_rs = build_anodized_black_material(
        "Mat_ForkLower_RockShox", base_rgb=(0.013, 0.014, 0.017),
        metallic=0.45, roughness=0.38,
        decal_path=os.path.join(common.TEXTURE_DIR, "decal_rockshox_fork.png"),
        uv_name="DecalUV", decal_metallic=0.10, decal_roughness=0.46
    )
    for sname, y_sign in [("L", +1.0), ("R", -1.0)]:
        leg = bpy.data.objects.get(f"Fork_Lower_{sname}")
        if leg:
            project_planar_uv(
                leg, "DecalUV", rs_origin, u_fwd, u_ht,
                u_range=(-0.022, +0.022), v_range=(0.0, 0.195),
                flip_u_on_pos_y=True,
                side_filter=(lambda wn, ys=y_sign: wn.y * ys > 0.42)
            )
            common.assign_material(leg, mat_rs)

    # 6. Right Deore Crank Arm with Crisp Light-Gray "DEORE" Logo on Outer (-Y) Flank
    crank_r = bpy.data.objects.get("Crank_Arm_R_Drive")
    if crank_r:
        project_planar_uv(
            crank_r, "DecalUV", bb + Vector((0.042, 0.0, 0.0)),
            Vector((1.0, 0.0, 0.0)), Vector((0.0, 0.0, 1.0)),
            u_range=(0.0, 0.098), v_range=(-0.0155, +0.0155),
            flip_u_on_pos_y=False,
            side_filter=lambda wn: wn.y < -0.52
        )
        mat_crank_decal = build_anodized_black_material(
            "Mat_DeoreCrank_Decal", base_rgb=(0.018, 0.020, 0.024),
            metallic=0.68, roughness=0.30,
            decal_path=os.path.join(common.TEXTURE_DIR, "decal_deore_crank.png"),
            uv_name="DecalUV", decal_metallic=0.22, decal_roughness=0.35
        )
        common.assign_material(crank_r, mat_crank_decal)

    # 7. Deep Matte Black MTB Tire Rubber + Subtle Stealth Hollow-Outlined "MERIDA" Sidewall Decal
    mat_tire = bpy.data.materials.get("Mat_TireRubber")
    if mat_tire:
        mat_tire.diffuse_color = (0.010, 0.011, 0.012, 1.0)
        mat_tire.metallic = 0.0
        mat_tire.roughness = 0.82
        nt = mat_tire.node_tree
        nt.nodes.clear()
        out = nt.nodes.new("ShaderNodeOutputMaterial")
        bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
        nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])

        tc = nt.nodes.new("ShaderNodeTexCoord")
        ns = nt.nodes.new("ShaderNodeTexNoise")
        ns.inputs["Scale"].default_value = 340.0
        ns.inputs["Detail"].default_value = 6.0
        nt.links.new(tc.outputs["Object"], ns.inputs["Vector"])

        bp = nt.nodes.new("ShaderNodeBump")
        bp.inputs["Strength"].default_value = 0.11
        bp.inputs["Distance"].default_value = 0.0012
        nt.links.new(ns.outputs["Fac"], bp.inputs["Height"])
        nt.links.new(bp.outputs["Normal"], bsdf.inputs["Normal"])

        geom = nt.nodes.new("ShaderNodeNewGeometry")
        sep = nt.nodes.new("ShaderNodeSeparateXYZ")
        nt.links.new(geom.outputs["Normal"], sep.inputs["Vector"])
        abs_ny = nt.nodes.new("ShaderNodeMath")
        abs_ny.operation = 'ABSOLUTE'
        nt.links.new(sep.outputs["Y"], abs_ny.inputs[0])
        side_mask = nt.nodes.new("ShaderNodeMath")
        side_mask.operation = 'GREATER_THAN'
        side_mask.inputs[1].default_value = 0.42
        nt.links.new(abs_ny.outputs["Value"], side_mask.inputs[0])

        uv_n = nt.nodes.new("ShaderNodeUVMap")
        uv_n.uv_map = "UVMap"
        tex = nt.nodes.new("ShaderNodeTexImage")
        tex.image = bpy.data.images.load(os.path.join(common.TEXTURE_DIR, "decal_tire_sidewall.png"), check_existing=True)
        tex.extension = 'CLIP'
        nt.links.new(uv_n.outputs["UV"], tex.inputs["Vector"])

        alpha_mask = nt.nodes.new("ShaderNodeMath")
        alpha_mask.operation = 'MULTIPLY'
        nt.links.new(tex.outputs["Alpha"], alpha_mask.inputs[0])
        nt.links.new(side_mask.outputs["Value"], alpha_mask.inputs[1])

        mix_c = nt.nodes.new("ShaderNodeMix")
        mix_c.data_type = 'RGBA'
        nt.links.new(alpha_mask.outputs["Value"], get_socket(mix_c, "Factor", "VALUE"))
        get_socket(mix_c, "A", "RGBA").default_value = (0.0085, 0.0092, 0.0102, 1.0)
        nt.links.new(tex.outputs["Color"], get_socket(mix_c, "B", "RGBA"))
        nt.links.new(get_socket(mix_c, "Result", "RGBA", is_output=True), bsdf.inputs["Base Color"])
        bsdf.inputs["Roughness"].default_value = 0.82
        bsdf.inputs["Metallic"].default_value = 0.0
        bsdf.inputs["Specular IOR Level"].default_value = 0.24

    # 8. Upgrade Shared Metal, Rubber, Chrome, Cassette, Rotor, Saddle & Anodized Black Shaders
    build_anodized_black_material("Mat_BlackAnodized", base_rgb=(0.013, 0.014, 0.017), metallic=0.62, roughness=0.32)
    build_anodized_black_material("Mat_DeoreCrank", base_rgb=(0.018, 0.020, 0.024), metallic=0.68, roughness=0.30)

    # Deep matte black grips, wiper seals & cable housings
    m_rub = bpy.data.materials.get("Mat_RubberBlack")
    if m_rub:
        m_rub.diffuse_color = (0.009, 0.010, 0.011, 1.0)
        bsdf = next(n for n in m_rub.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
        bsdf.inputs["Base Color"].default_value = (0.008, 0.009, 0.010, 1.0)
        bsdf.inputs["Roughness"].default_value = 0.78
        bsdf.inputs["Specular IOR Level"].default_value = 0.25

    m_cab = bpy.data.materials.get("Mat_CableHousing")
    if m_cab:
        m_cab.diffuse_color = (0.009, 0.010, 0.012, 1.0)
        bsdf = next(n for n in m_cab.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
        bsdf.inputs["Base Color"].default_value = (0.008, 0.009, 0.011, 1.0)
        bsdf.inputs["Roughness"].default_value = 0.36
        bsdf.inputs["Coat Weight"].default_value = 0.28

    # Bright gleaming nickel-chrome Judy stanchions
    m_ch = common.get_or_create_material("Mat_Chrome", (0.80, 0.82, 0.85, 1.0), metallic=0.98, roughness=0.10, coat_weight=0.20, coat_roughness=0.05)
    nt = m_ch.node_tree
    bsdf = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
    bsdf.inputs["Anisotropic"].default_value = 0.32

    # Brushed Stainless Rotors & Silver 10-51T Cassette (rich metallic contrast, never blown out white!)
    for mname, col_rgb, r_lo, r_hi in [
        ("Mat_BrushedRotor", (0.56, 0.58, 0.61), 0.18, 0.28),
        ("Mat_CassetteSilver", (0.62, 0.64, 0.67), 0.16, 0.26),
        ("Mat_ChainSilver", (0.52, 0.54, 0.57), 0.20, 0.30),
        ("Mat_StainlessSteel", (0.68, 0.70, 0.73), 0.14, 0.22),
    ]:
        m = bpy.data.materials.get(mname)
        if m:
            m.diffuse_color = (col_rgb[0], col_rgb[1], col_rgb[2], 1.0)
            m.metallic = 0.94
            m.roughness = 0.5 * (r_lo + r_hi)
            nt = m.node_tree
            nt.nodes.clear()
            out = nt.nodes.new("ShaderNodeOutputMaterial")
            bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
            nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
            tc = nt.nodes.new("ShaderNodeTexCoord")
            ns = nt.nodes.new("ShaderNodeTexNoise")
            ns.inputs["Scale"].default_value = 180.0
            ns.inputs["Detail"].default_value = 6.0
            nt.links.new(tc.outputs["Object"], ns.inputs["Vector"])
            rr = nt.nodes.new("ShaderNodeValToRGB")
            rr.color_ramp.elements[0].position = 0.2
            rr.color_ramp.elements[0].color = (r_lo, r_lo, r_lo, 1.0)
            rr.color_ramp.elements[1].position = 0.8
            rr.color_ramp.elements[1].color = (r_hi, r_hi, r_hi, 1.0)
            nt.links.new(ns.outputs["Fac"], rr.inputs["Fac"])
            bsdf.inputs["Base Color"].default_value = (col_rgb[0], col_rgb[1], col_rgb[2], 1.0)
            bsdf.inputs["Metallic"].default_value = 0.94
            nt.links.new(rr.outputs["Color"], bsdf.inputs["Roughness"])
            bsdf.inputs["Anisotropic"].default_value = 0.40

    # Deep Matte Black Saddle Leather with fine pebble grain (zero white glow!)
    m_sad = bpy.data.materials.get("Mat_SaddleLeather")
    if m_sad:
        m_sad.diffuse_color = (0.010, 0.011, 0.013, 1.0)
        nt = m_sad.node_tree
        bsdf = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
        tc = nt.nodes.new("ShaderNodeTexCoord")
        vor = nt.nodes.new("ShaderNodeTexVoronoi")
        vor.inputs["Scale"].default_value = 280.0
        nt.links.new(tc.outputs["Object"], vor.inputs["Vector"])
        bp = nt.nodes.new("ShaderNodeBump")
        bp.inputs["Strength"].default_value = 0.08
        bp.inputs["Distance"].default_value = 0.0008
        nt.links.new(vor.outputs["Distance"], bp.inputs["Height"])
        nt.links.new(bp.outputs["Normal"], bsdf.inputs["Normal"])
        bsdf.inputs["Base Color"].default_value = (0.009, 0.010, 0.012, 1.0)
        bsdf.inputs["Roughness"].default_value = 0.52
        bsdf.inputs["Specular IOR Level"].default_value = 0.30
        bsdf.inputs["Sheen Weight"].default_value = 0.04


def build_studio_cyclorama_and_lights():
    """Seamless commercial photography Infinity Cove Backdrop + 3-Point Softbox Lighting."""
    col_bg = common.ensure_collection("06_Studio_Backdrop")
    col_lt = common.ensure_collection("06_Studio_Lights")

    # Remove old studio objects if re-running Stage 6
    for c in (col_bg, col_lt):
        for o in list(c.objects):
            d = o.data
            bpy.data.objects.remove(o, do_unlink=True)
            if d and d.users == 0:
                if isinstance(d, bpy.types.Mesh):
                    bpy.data.meshes.remove(d)
                elif isinstance(d, bpy.types.Light):
                    bpy.data.lights.remove(d)

    # 1. 360-Degree Seamless Commercial Studio Infinity Bowl Cyclorama (NEVER shows an edge or horizon seam from any angle!)
    prof_rz = [(0.0, 0.0), (1.0, 0.0), (2.4, 0.0), (3.6, 0.0)]
    r_cove = 3.4
    for k in range(1, 21):
        ang = -math.pi * 0.5 + (math.pi * 0.5) * (k / 20.0)
        prof_rz.append((3.6 + r_cove * math.cos(ang), r_cove + r_cove * math.sin(ang)))
    prof_rz.append((3.6 + r_cove, 9.0))
    cyc = common.create_lathe_mesh(
        "Studio_Cyclorama", prof_rz, segs=64, axis='Z',
        center=(0.10, 0.0, 0.0), closed=False, col=col_bg
    )
    mat_cyc = common.get_or_create_material("Mat_StudioCyc", (0.58, 0.60, 0.63, 1.0), metallic=0.0, roughness=0.64)
    common.assign_material(cyc, mat_cyc)

    # 2. Calibrated Studio World Gradient (rich specular studio bands without ambient washout!)
    scene = bpy.context.scene
    if scene.world is None:
        scene.world = bpy.data.worlds.new("StudioWorld")
    nt = scene.world.node_tree
    nt.nodes.clear()
    w_out = nt.nodes.new("ShaderNodeOutputWorld")
    bg = nt.nodes.new("ShaderNodeBackground")
    tc = nt.nodes.new("ShaderNodeTexCoord")
    sep = nt.nodes.new("ShaderNodeSeparateXYZ")
    nt.links.new(tc.outputs["Generated"], sep.inputs["Vector"])
    ramp = nt.nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].position = 0.0
    ramp.color_ramp.elements[0].color = (0.18, 0.20, 0.23, 1.0)
    e_hor = ramp.color_ramp.elements.new(0.45)
    e_hor.color = (0.48, 0.51, 0.56, 1.0)
    e_sky = ramp.color_ramp.elements.new(0.76)
    e_sky.color = (0.88, 0.91, 0.96, 1.0)
    ramp.color_ramp.elements[1].position = 1.0
    ramp.color_ramp.elements[1].color = (0.72, 0.76, 0.82, 1.0)
    nt.links.new(sep.outputs["Z"], ramp.inputs["Fac"])
    nt.links.new(ramp.outputs["Color"], bg.inputs["Color"])
    bg.inputs["Strength"].default_value = 0.22
    nt.links.new(bg.outputs["Background"], w_out.inputs["Surface"])

    # 3. Calibrated Commercial 3-Point Studio Softbox Lighting Rig (rich contrast, zero clipping, soft grounded tire shadows!)
    def add_softbox(name, loc, target, energy, size_x, size_y, color=(1.0, 0.99, 0.97)):
        ld = bpy.data.lights.new(name, type='AREA')
        ld.shape = 'RECTANGLE'
        ld.size = size_x
        ld.size_y = size_y
        ld.energy = energy
        ld.color = color
        ld.spread = math.radians(95.0)
        obj = bpy.data.objects.new(name, ld)
        obj.location = Vector(loc)
        obj.rotation_euler = (Vector(target) - Vector(loc)).normalized().to_track_quat('-Z', 'Y').to_euler()
        col_lt.objects.link(obj)
        return obj

    center = Vector((0.10, 0.0, 0.52))
    # Key Light: Overhead automotive strip softbox (carves sleek metallic blue clearcoat & chrome highlights + grounded contact shadow!)
    add_softbox("Light_Studio_KeyOverhead", (0.20, -1.15, 2.55), center, energy=125.0, size_x=2.6, size_y=0.75, color=(1.0, 0.99, 0.97))
    # Fill Light: Controlled drive-side diffuser (reveals MERIDA blue, DEORE crank & 10-51T cassette without blowing out!)
    add_softbox("Light_Studio_FillDrive", (1.75, -2.35, 1.05), center, energy=52.0, size_x=2.0, size_y=1.4, color=(0.98, 0.99, 1.0))
    # Rim/Kicker Light: Crisp rear-left elevated cool strip (separates black tires, saddle & chrome stanchions!)
    add_softbox("Light_Studio_RimBack", (-1.55, +1.85, 2.15), center, energy=92.0, size_x=2.2, size_y=0.65, color=(0.92, 0.96, 1.0))
    # Gentle Disc-Side Fill (illuminates RT10 rotor slots, BR-MT200 caliper & stealth ROCKSHOX decal cleanly!)
    add_softbox("Light_Studio_FillDiscSide", (0.85, +1.95, 0.95), (0.55, 0.05, 0.42), energy=36.0, size_x=1.5, size_y=1.1, color=(0.98, 0.99, 1.0))


def render_final_deliverables():
    os.makedirs(common.FINAL_DIR, exist_ok=True)
    # 1. 01_side_overlay.png — 2-panel HD Orthographic Side Render + Direct Overlay on refs/side_view.png
    common.render_side_overlay_image(
        os.path.join(common.FINAL_DIR, "01_side_overlay.png"),
        samples=64, width=1600, height=942, mode='split'
    )

    # 2. 02_studio_front45.png — Hero Studio Front 45° (Full bike comfortably framed with ~10% clean studio margin!)
    common.render_camera_shot(
        os.path.join(common.FINAL_DIR, "02_studio_front45.png"),
        cam_loc=(2.32, -2.48, 0.96),
        target_loc=(0.11, 0.0, 0.51),
        lens=54.0, samples=96, width=1920, height=1200
    )

    # 3. 03_studio_rear45.png — Studio Rear 45° Drive Side (Full bike framed with grounded shadows & 10-51T showcase!)
    common.render_camera_shot(
        os.path.join(common.FINAL_DIR, "03_studio_rear45.png"),
        cam_loc=(-2.18, -2.42, 0.94),
        target_loc=(0.08, 0.0, 0.51),
        lens=54.0, samples=96, width=1920, height=1200
    )

    # 4. 04_closeup_drivetrain.png — Macro Close-up (Full 10-51T cassette, RD-M6100 + lower 13T pulley, 30T, & full DEORE crank!)
    common.render_camera_shot(
        os.path.join(common.FINAL_DIR, "04_closeup_drivetrain.png"),
        cam_loc=(-0.15, -1.16, 0.32),
        target_loc=(-0.15, -0.04, 0.29),
        lens=54.0, samples=112, width=1920, height=1200
    )

    # 5. 05_closeup_front_brake.png — Macro Close-up (Full uncropped 160mm RT10 rotor, BR-MT200 caliper, QR lever & ROCKSHOX lower!)
    common.render_camera_shot(
        os.path.join(common.FINAL_DIR, "05_closeup_front_brake.png"),
        cam_loc=(0.28, +0.76, 0.48),
        target_loc=(0.58, +0.04, 0.42),
        lens=56.0, samples=112, width=1920, height=1200
    )


def run(do_render=True):
    common.open_checkpoint(5)
    geo = common.load_geo()
    anchors = geo["anchors_world_m"]
    dims = geo["y_axis_widths_and_diameters_m"]

    generate_decal_textures()
    upgrade_all_materials_and_decals(anchors, dims)
    build_studio_cyclorama_and_lights()

    scene = bpy.context.scene
    cam_hero_data = bpy.data.cameras.new("Cam_Studio_Front45")
    cam_hero_data.lens = 54.0
    cam_hero = bpy.data.objects.new("Cam_Studio_Front45", cam_hero_data)
    cam_hero.location = Vector((2.32, -2.48, 0.96))
    cam_hero.rotation_euler = (Vector((0.11, 0.0, 0.51)) - cam_hero.location).normalized().to_track_quat('-Z', 'Y').to_euler()
    common.ensure_collection("06_Studio_Lights").objects.link(cam_hero)
    scene.camera = cam_hero

    # Configure Cycles OptiX GPU defaults + calibrated commercial studio exposure (-0.35 EV on AgX Medium High Contrast!)
    common.setup_cycles_optix(scene, samples=96, res_x=1920, res_y=1200)
    scene.view_settings.exposure = -0.35

    # Pack ALL textures (decals + side reference image) into the .blend file!
    bpy.ops.file.pack_all()
    print(f"[PACK] Packed {len([img for img in bpy.data.images if img.packed_file])} images into .blend")

    common.save_checkpoint(6)
    final_blend = os.path.join(common.ROOT_DIR, "merida_bignine80_final.blend")
    bpy.ops.wm.save_as_mainfile(filepath=final_blend)
    print(f"[STAGE 6] Saved final master .blend: {final_blend}")

    if do_render:
        render_final_deliverables()
        print("[STAGE 6] All 5 final studio renders completed!")


if __name__ == "__main__":
    run(do_render=True)
