import os
import sys
import math
import bpy
import bmesh
from mathutils import Vector, Matrix

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
if SCRIPT_DIR not in sys.path:
    sys.path.insert(0, SCRIPT_DIR)

import common


def build_headset_stem_handlebar(anchors, dims, scene, col_cockpit, col_proto, mat_black, mat_rubber, mat_steel):
    ht_top = Vector(anchors["head_tube_top"])
    ht_bot = Vector(anchors["head_tube_bottom"])
    fc = Vector(anchors["fork_crown"])
    stem_target = Vector(anchors["stem_clamp_center_est"])

    u_up = (ht_top - ht_bot).normalized()
    u_fwd = Vector((u_up.z, 0.0, -u_up.x)).normalized()

    proto_m5 = common.create_bolt_prototype("Proto_M5_Bolt", head_r=0.0042, head_h=0.0042, shaft_r=0.0025, shaft_h=0.010, mat=mat_steel, col=col_proto)
    proto_m6 = common.create_bolt_prototype("Proto_M6_Bolt", head_r=0.0050, head_h=0.0048, shaft_r=0.0030, shaft_h=0.012, mat=mat_steel, col=col_proto)

    # 1. MERIDA M2345 Semi-Integrated Headset (Lower Cup + Upper Conical Dust Cover + 3x 5mm Spacers)
    # Lower cup bridging ht_bot and fork_crown
    lo_cup = common.create_cylinder_between(
        "Headset_LowerCup", fc - u_up * 0.001, ht_bot + u_up * 0.002,
        0.0295, 0.0308, segs=36, col=col_cockpit, mat=mat_black
    )
    common.add_bevel_and_weighted_normal(lo_cup, width=0.0004, segments=2)

    # Upper conical headset bearing cover (13mm tall)
    up_cover_prof = [
        (0.0145, 0.000),
        (0.0252, 0.000),
        (0.0248, 0.003),
        (0.0185, 0.013),
        (0.0145, 0.013),
    ]
    up_cover = common.create_lathe_mesh(
        "Headset_UpperCover", up_cover_prof, segs=36, axis='Z',
        center=(0, 0, 0), closed=True, col=col_cockpit, mat=mat_black
    )
    up_cover.location = ht_top
    up_cover.rotation_euler = u_up.to_track_quat('Z', 'Y').to_euler()
    common.add_bevel_and_weighted_normal(up_cover, width=0.0004, segments=2)

    # 3 stacked 5mm black spacers (15mm total)
    z_cursor = 0.013
    for i in range(3):
        p0 = ht_top + u_up * (z_cursor + 0.0003)
        p1 = ht_top + u_up * (z_cursor + 0.0049)
        sp = common.create_cylinder_between(
            f"Headset_Spacer_{i}", p0, p1, 0.0172, 0.0172, segs=32, col=col_cockpit, mat=mat_black
        )
        common.add_bevel_and_weighted_normal(sp, width=0.00035, segments=1)
        z_cursor += 0.005

    # 2. MERIDA CC 80mm Stem (31.8mm clamp, +6 deg angle, 4-bolt faceplate)
    stem_h = 0.039
    stem_steerer_c = ht_top + u_up * (z_cursor + stem_h * 0.5)
    # Direction from steerer clamp center to exact stem_clamp_center_est, normalized to exact 80mm!
    stem_dir = (stem_target - stem_steerer_c).normalized()
    stem_len = dims["stem_length"]  # 0.080 m
    bar_center = stem_steerer_c + stem_dir * stem_len
    scene["bar_center"] = [bar_center.x, bar_center.y, bar_center.z]

    # Rear steerer clamp barrel
    clamp_rear = common.create_cylinder_between(
        "Stem_SteererClamp",
        ht_top + u_up * z_cursor,
        ht_top + u_up * (z_cursor + stem_h),
        0.0195, 0.0195, segs=32, col=col_cockpit, mat=mat_black
    )
    common.add_bevel_and_weighted_normal(clamp_rear, width=0.0006, segments=2)

    # Top cap + M6 bolt
    topcap_pos = ht_top + u_up * (z_cursor + stem_h)
    topcap = common.create_cylinder_between(
        "Headset_TopCap", topcap_pos, topcap_pos + u_up * 0.0055,
        0.0165, 0.0155, segs=32, col=col_cockpit, mat=mat_black
    )
    common.add_bevel_and_weighted_normal(topcap, width=0.0005, segments=2)
    common.instance_bolt("Bolt_HeadsetTopCap", proto_m6, topcap_pos + u_up * 0.0045, u_up, col=col_cockpit)

    # Rear pinch bolt ears & 2 alternating M5 stainless bolts
    for k, dz in enumerate((-0.010, +0.010)):
        side = 1.0 if k == 0 else -1.0
        p_ear = stem_steerer_c - u_fwd * 0.021 + u_up * dz
        common.create_cylinder_between(
            f"Stem_RearPinchLug_{k}",
            p_ear + Vector((0, -0.013, 0)),
            p_ear + Vector((0, +0.013, 0)),
            0.0062, 0.0062, segs=16, col=col_cockpit, mat=mat_black
        )
        common.instance_bolt(f"Bolt_StemRear_{k}", proto_m5, p_ear + Vector((0, side * 0.012, 0)), Vector((0, side, 0)), col=col_cockpit)

    # Sculpted CNC-forged aluminum stem main beam
    stem_pts = [stem_steerer_c.lerp(bar_center, i / 10.0) for i in range(11)]

    def stem_rad(u):
        # Tapered athletic stem waist flaring at steerer & faceplate ends
        waist = 1.0 - 0.14 * math.sin(u * math.pi)
        return (0.0165 * waist, 0.0175 * waist)

    stem_body = common.create_loft_mesh(
        "Stem_Body", stem_pts, stem_rad, segs=24,
        profile_fn=lambda u, ang, cn, sb: ((abs(cn)**0.72) * (1 if cn >= 0 else -1), (abs(sb)**0.72) * (1 if sb >= 0 else -1)),
        init_up=Vector((0, 1, 0)), col=col_cockpit, mat=mat_black
    )
    common.add_bevel_and_weighted_normal(stem_body, width=0.0006, segments=2)

    # Front handlebar clamp + 4-bolt removable faceplate (31.8mm bore)
    fc_clamp = common.create_cylinder_between(
        "Stem_BarClamp",
        bar_center + Vector((0, -0.021, 0)),
        bar_center + Vector((0, +0.021, 0)),
        0.0212, 0.0212, segs=32, col=col_cockpit, mat=mat_black
    )
    common.add_bevel_and_weighted_normal(fc_clamp, width=0.0008, segments=2)

    # 4 Faceplate stainless M5 bolts
    stem_perp_z = Vector((-stem_dir.z, 0.0, stem_dir.x)).normalized()
    for iy, sy in enumerate((-0.014, +0.014)):
        for iz, sz in enumerate((-0.0145, +0.0145)):
            loc = bar_center + stem_dir * 0.021 + stem_perp_z * sz + Vector((0, sy, 0))
            common.instance_bolt(f"Bolt_StemFace_{iy}_{iz}", proto_m5, loc, stem_dir, col=col_cockpit)

    # 3. MERIDA CC 690mm Riser Handlebar (15mm rise, 31.8mm -> 22.2mm, 7 deg backsweep, 4 deg upsweep)
    half_w = dims["handlebar_width"] * 0.5   # 0.345 m
    r_clamp = dims["handlebar_clamp_od"] * 0.5  # 0.0159 m
    r_grip = dims["handlebar_grip_od"] * 0.5    # 0.0111 m
    rise = dims["handlebar_rise"]               # 0.015 m

    # Define symmetric control points along Y from -half_w to +half_w
    def bar_point(y):
        ay = abs(y)
        # Smooth rise between 45mm and 130mm from center
        t_rise = max(0.0, min(1.0, (ay - 0.045) / 0.085))
        s_rise = t_rise * t_rise * (3.0 - 2.0 * t_rise)
        # Backsweep (~7 deg) + subtle upsweep (~4 deg) beyond 90mm
        outer = max(0.0, ay - 0.085)
        dx = -outer * math.tan(math.radians(7.0))
        dz = rise * s_rise + outer * math.tan(math.radians(4.0))
        return bar_center + Vector((dx, y, dz))

    n_bar = 44
    bar_pts = [bar_point(-half_w + 2.0 * half_w * i / n_bar) for i in range(n_bar + 1)]

    def bar_radius(u):
        y = -half_w + 2.0 * half_w * u
        ay = abs(y)
        if ay <= 0.042:
            r = r_clamp
        elif ay <= 0.115:
            t = (ay - 0.042) / (0.115 - 0.042)
            s = t * t * (3.0 - 2.0 * t)
            r = r_clamp * (1.0 - s) + r_grip * s
        else:
            r = r_grip
        return (r, r)

    bar_obj = common.create_loft_mesh(
        "Handlebar_MeridaCC", bar_pts, bar_radius, segs=28,
        cap_start=True, cap_end=True, init_up=Vector((0, 0, 1)),
        col=col_cockpit, mat=mat_black
    )
    common.add_bevel_and_weighted_normal(bar_obj, width=0.0003, segments=1)

    # 4. MERIDA EC Textured Black Rubber Grips (132mm length on outer ends)
    for side, sname in [(+1.0, "L"), (-1.0, "R")]:
        y_in = side * (half_w - 0.132)
        y_out = side * (half_w + 0.002)
        g_pts = [bar_point(y_in + (y_out - y_in) * k / 18.0) for k in range(19)]

        def grip_rad(u):
            # Subtle ergonomic flange ribs at inner/outer edges + micro-ribbed grip texture
            flange = 0.0014 if (u < 0.06 or u > 0.94) else 0.0
            rib = 0.00035 * math.sin(u * 28.0 * math.pi)
            r = 0.0154 + flange + rib
            return (r, r)

        grip = common.create_loft_mesh(
            f"Grip_MeridaEC_{sname}", g_pts, grip_rad, segs=24,
            cap_start=True, cap_end=True, init_up=Vector((0, 0, 1)),
            col=col_cockpit, mat=mat_rubber
        )
        common.add_bevel_and_weighted_normal(grip, width=0.0003, segments=1)

    # Store bar clamp positions & tangent directions for brake levers (|Y|=0.195) and right shifter (Y=-0.165)
    for side, sname in [(+1.0, "L"), (-1.0, "R")]:
        p_lev = bar_point(side * 0.195)
        t_lev = (bar_point(side * 0.215) - bar_point(side * 0.175)).normalized()
        scene[f"bar_lever_{sname}"] = [p_lev.x, p_lev.y, p_lev.z]
        scene[f"bar_tan_{sname}"] = [t_lev.x, t_lev.y, t_lev.z]
    p_sh = bar_point(-0.162)
    scene["bar_shifter_R"] = [p_sh.x, p_sh.y, p_sh.z]

    return bar_center, proto_m5, proto_m6


def build_seatpost_and_saddle(anchors, dims, col_cockpit, proto_m6, mat_black, mat_saddle, mat_steel):
    bb = Vector(anchors["bb_center"])
    st_top = Vector(anchors["seat_tube_top"])
    rail_c = Vector(anchors["saddle_rail_center_est"])
    u_st = (st_top - bb).normalized()

    # 1. MERIDA COMP Quick-Release Seatpost Clamp at seat_tube_top
    clamp_h = 0.016
    collar = common.create_cylinder_between(
        "SeatClamp_Collar",
        st_top - u_st * 0.012,
        st_top + u_st * 0.004,
        0.0196, 0.0196, segs=32, col=col_cockpit, mat=mat_black
    )
    common.add_bevel_and_weighted_normal(collar, width=0.0005, segments=2)

    # Sleek tucked MERIDA COMP seat clamp bolt & compact low-profile QR tab (matches side_view.png cleanly!)
    u_back = Vector((-u_st.z, 0.0, u_st.x)).normalized()
    p_qr = st_top - u_st * 0.004 + u_back * 0.020
    common.create_cylinder_between(
        "SeatClamp_QR_Barrel",
        p_qr + Vector((0, -0.012, 0)),
        p_qr + Vector((0, +0.012, 0)),
        0.0048, 0.0048, segs=16, col=col_cockpit, mat=mat_black
    )
    # Tucked curved QR lever wrapping forward neatly around +Y side of collar (doesn't stick straight out back!)
    qr_pts = common.catmull_rom([
        p_qr + Vector((0, +0.012, 0)),
        p_qr + Vector((+0.008, +0.022, 0.0)),
        p_qr + Vector((+0.026, +0.021, 0.0)),
    ], 4)
    common.create_loft_mesh(
        "SeatClamp_QR_Lever", qr_pts,
        lambda u: (0.0042 * (0.75 + 0.30 * u), 0.0022),
        segs=10, init_up=Vector((0, 0, 1)), col=col_cockpit, mat=mat_black
    )

    # 2. MERIDA CC 30.9mm Seatpost with 15mm Setback & Clean Side UV for Vertical White MERIDA Decal!
    # Raise saddle rail center +12mm in Z to match side_view.png exact saddle height!
    rail_c = rail_c + Vector((0.0, 0.0, 0.012))
    r_sp = dims["seatpost_od"] * 0.5  # 0.01545 m
    # Compute exact exposed length along u_st so setback head lands at rail_c.z (~0.925m)
    s_post = (rail_c.z - 0.010 - st_top.z) / u_st.z  # ~0.208 m exposed above seat tube top!
    p_post_bot = st_top - u_st * 0.060  # Extends safely inside seat tube
    p_post_top = st_top + u_st * s_post
    sp_pts = [p_post_bot.lerp(p_post_top, i / 20.0) for i in range(21)]
    sp_obj = common.create_loft_mesh(
        "Seatpost_MeridaCC", sp_pts,
        lambda u: (r_sp, r_sp), segs=32,
        cap_start=True, cap_end=True, init_up=Vector((0, 1, 0)),
        uv_map=True, col=col_cockpit, mat=mat_black
    )
    common.add_bevel_and_weighted_normal(sp_obj, width=0.0003, segments=1)

    # Forged 15mm setback saddle clamp head & twin-bolt rail cradle
    head_pts = common.catmull_rom([
        p_post_top - u_st * 0.008,
        p_post_top + u_st * 0.008 + Vector((-0.008, 0.0, 0.0)),
        rail_c + Vector((0.0, 0.0, -0.006)),
    ], 5)
    sp_head = common.create_loft_mesh(
        "Seatpost_SetbackHead", head_pts,
        lambda u: (0.0165 + 0.004 * u, 0.0145 + 0.007 * u),
        segs=18, init_up=Vector((0, 1, 0)), col=col_cockpit, mat=mat_black
    )
    common.add_bevel_and_weighted_normal(sp_head, width=0.0005, segments=2)

    # Lower & upper rail clamping jaws around Y = ±22mm rails
    for dz, name_s in [(-0.005, "Lower"), (+0.006, "Upper")]:
        jaw = common.create_cylinder_between(
            f"Seatpost_RailJaw_{name_s}",
            rail_c + Vector((-0.018, 0.0, dz)),
            rail_c + Vector((+0.018, 0.0, dz)),
            0.0045, 0.0045, segs=12, col=col_cockpit, mat=mat_black
        )
        jaw.scale = (1.0, 5.2, 1.0)
    common.instance_bolt("Bolt_SaddleClamp_F", proto_m6, rail_c + Vector((+0.012, 0.0, -0.014)), Vector((0, 0, -1)), col=col_cockpit)
    common.instance_bolt("Bolt_SaddleClamp_R", proto_m6, rail_c + Vector((-0.012, 0.0, -0.014)), Vector((0, 0, -1)), col=col_cockpit)

    # 3. MERIDA Sport Comfort Ergonomic MTB Saddle (275mm long x 145mm wide + Twin 7mm Steel Rails)
    s_len = dims["saddle_length"]  # 0.275 m
    s_wid = dims["saddle_width"]   # 0.145 m
    # Position nose forward of rail_c by ~138mm, tail back by ~137mm
    x_tail = rail_c.x - 0.137
    x_nose = rail_c.x + 0.138
    z_rail = rail_c.z

    # Sculpted ergonomic saddle padding shell (26 longitudinal stations x 24 perimeter stations)
    bm = bmesh.new()
    n_u = 26
    n_v = 24
    rings = []
    for iu in range(n_u):
        u = iu / float(n_u - 1)  # 0 = tail, 1 = nose
        x = x_tail + u * s_len

        # Classic sporty XC saddle top-view half-width profile:
        # Rounded tail (0..0.28) peaking at 72.5mm -> sleek curved waist (0.35..0.60) -> slim nose (21mm)
        if u < 0.22:
            t = u / 0.22
            hw = (s_wid * 0.5) * (0.58 + 0.42 * math.sin(t * math.pi * 0.5))
        elif u < 0.55:
            t = (u - 0.22) / 0.33
            s = t * t * (3.0 - 2.0 * t)
            hw = (s_wid * 0.5) * (1.0 - s) + 0.025 * s
        else:
            t = (u - 0.55) / 0.45
            hw = 0.025 * (1.0 - 0.24 * t) * (1.0 - 0.45 * max(0.0, (u - 0.90) / 0.10)**1.5)

        # Level athletic XC contour: slight rear kick-up, comfortable center cradle, level nose matching side_view.png!
        z_top = z_rail + 0.044 + 0.010 * ((1.0 - min(1.0, u / 0.32))**1.8) + 0.003 * max(0.0, (u - 0.65) / 0.35)
        thick = 0.022 + 0.005 * math.exp(-((u - 0.20) / 0.18)**2) - 0.004 * max(0.0, (u - 0.78) / 0.22)
        if iu == 0 or iu == n_u - 1:
            thick *= 0.42
            hw *= 0.48
        z_mid = z_top - thick * 0.5
        hz = thick * 0.5

        ring = []
        for iv in range(n_v):
            ang = 2.0 * math.pi * iv / n_v
            ca, sa = math.cos(ang), math.sin(ang)  # ca=+1 top, ca=-1 bottom, sa=lateral Y
            py = hw * (abs(sa)**0.86) * (1.0 if sa >= 0 else -1.0)
            pz = z_mid + hz * (abs(ca)**0.88) * (1.0 if ca >= 0 else -1.0)

            # Ergonomic central pressure-relief channel along top center (ca > 0.4, |sa| < 0.45)
            if ca > 0.35 and 0.12 < u < 0.78:
                ch = math.exp(-(sa / 0.26)**2) * math.sin(((u - 0.12) / 0.66) * math.pi)
                pz -= 0.0042 * ch * (ca - 0.35) / 0.65
            # Slight downward skirted edges on underside so rails tuck cleanly under shell
            if ca < -0.2:
                pz += 0.005 * (1.0 - abs(sa)) * (-ca)
            ring.append(bm.verts.new((x, py, pz)))
        rings.append(ring)

    for iu in range(n_u - 1):
        r0, r1 = rings[iu], rings[iu + 1]
        for iv in range(n_v):
            ivn = (iv + 1) % n_v
            bm.faces.new((r0[iv], r0[ivn], r1[ivn], r1[iv]))
    # Close tail & nose caps cleanly
    bm.faces.new(list(reversed(rings[0])))
    bm.faces.new(rings[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me_s = bpy.data.meshes.new("Saddle_MeridaSport")
    bm.to_mesh(me_s)
    bm.free()
    common.set_smooth(me_s)
    saddle_obj = bpy.data.objects.new("Saddle_MeridaSport", me_s)
    col_cockpit.objects.link(saddle_obj)
    common.assign_material(saddle_obj, mat_saddle)
    common.add_subsurf(saddle_obj, levels=1, render_levels=2)

    # Twin 7mm Black Steel Saddle Rails (44mm center-to-center spacing)
    for side, sname in [(+1.0, "L"), (-1.0, "R")]:
        rail_pts = common.catmull_rom([
            (x_tail + 0.032, side * 0.036, z_rail + 0.028),
            (x_tail + 0.068, side * 0.026, z_rail + 0.005),
            (rail_c.x - 0.042, side * 0.022, z_rail),
            (rail_c.x + 0.036, side * 0.022, z_rail),
            (x_nose - 0.032, side * 0.011, z_rail + 0.018),
            (x_nose - 0.016, side * 0.006, z_rail + 0.024),
        ], 6)
        common.create_loft_mesh(
            f"Saddle_Rail_{sname}", rail_pts,
            lambda u: (0.0035, 0.0035), segs=12, init_up=Vector((0, 0, 1)),
            col=col_cockpit, mat=mat_black
        )


def build_vp_flat_pedals(anchors, dims, col_cockpit, mat_black, mat_steel, mat_amber):
    """VP VPE-891 Black Flat Pedals (Right at 3 o'clock +X, Left at 9 o'clock -X)."""
    bb = Vector(anchors["bb_center"])
    crank_len = dims["crank_arm_length"]  # 0.175 m
    half_q = dims["crank_q_factor"] * 0.5  # 0.088 m

    for side, sname, x_sign in [(-1.0, "R_Drive", +1.0), (+1.0, "L_ND", -1.0)]:
        px = bb.x + x_sign * crank_len
        pz = bb.z
        y_crank_out = side * half_q
        y_ped_c = side * (half_q + 0.056)  # Center of 96mm pedal platform

        # Chromoly steel pedal spindle + wrench flats
        common.create_cylinder_between(
            f"Pedal_Spindle_{sname}",
            (px, y_crank_out - side * 0.004, pz),
            (px, y_crank_out + side * 0.018, pz),
            0.0058, 0.0052, segs=18, col=col_cockpit, mat=mat_steel
        )
        # Central pedal axle barrel
        common.create_cylinder_between(
            f"Pedal_Barrel_{sname}",
            (px, y_crank_out + side * 0.014, pz),
            (px, y_crank_out + side * 0.102, pz),
            0.0092, 0.0085, segs=18, col=col_cockpit, mat=mat_black
        )

        # Sculpted hollow open-frame VP VPE-891 flat pedal cage (100mm long x 90mm wide x 20mm thick)
        bm = bmesh.new()
        half_lx = 0.050
        half_ly = 0.044
        half_hz = 0.0105
        # Build front bar, rear bar, inner bridge, outer cage bow with molded traction teeth!
        bars = [
            # Front grip rail
            ((px + half_lx - 0.006, y_ped_c, pz), (0.012, half_ly * 2.0, half_hz * 2.0)),
            # Rear grip rail
            ((px - half_lx + 0.006, y_ped_c, pz), (0.012, half_ly * 2.0, half_hz * 2.0)),
            # Inner side strut
            ((px, y_ped_c - side * (half_ly - 0.007), pz), (half_lx * 2.0, 0.014, half_hz * 1.7)),
            # Outer side strut
            ((px, y_ped_c + side * (half_ly - 0.007), pz), (half_lx * 2.0, 0.014, half_hz * 1.7)),
            # Center rib
            ((px, y_ped_c, pz), (half_lx * 1.9, 0.015, half_hz * 1.5)),
        ]
        for (bx, by, bz), (sx, sy, sz) in bars:
            mat_t = Matrix.Translation((bx, by, bz)) @ Matrix.Diagonal((sx, sy, sz, 1.0))
            bmesh.ops.create_cube(bm, size=1.0, matrix=mat_t)

        # Molded top & bottom traction grip pins along front/rear rails
        for dx in (-half_lx + 0.006, +half_lx - 0.006):
            for dy_off in (-0.032, -0.012, +0.012, +0.032):
                for sz_dir in (-1.0, +1.0):
                    mp = Matrix.Translation((px + dx, y_ped_c + dy_off, pz + sz_dir * (half_hz + 0.0018)))
                    bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=6,
                                          radius1=0.0024, radius2=0.0012, depth=0.0038, matrix=mp)

        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        me_p = bpy.data.meshes.new(f"Pedal_Body_{sname}")
        bm.to_mesh(me_p)
        bm.free()
        common.set_smooth(me_p)
        p_obj = bpy.data.objects.new(f"Pedal_Body_{sname}", me_p)
        col_cockpit.objects.link(p_obj)
        common.assign_material(p_obj, mat_black)
        common.add_bevel_and_weighted_normal(p_obj, width=0.0005, segments=1)

        # Front & Rear Amber Pedal Reflectors
        for dx_r in (-half_lx - 0.001, +half_lx + 0.001):
            bm_r = bmesh.new()
            mr = Matrix.Translation((px + dx_r, y_ped_c, pz)) @ Matrix.Diagonal((0.003, 0.044, 0.011, 1.0))
            bmesh.ops.create_cube(bm_r, size=1.0, matrix=mr)
            me_r = bpy.data.meshes.new(f"Pedal_Refl_{sname}_{'F' if dx_r > 0 else 'R'}")
            bm_r.to_mesh(me_r)
            bm_r.free()
            common.set_smooth(me_r)
            r_obj = bpy.data.objects.new(me_r.name, me_r)
            col_cockpit.objects.link(r_obj)
            common.assign_material(r_obj, mat_amber)


def build_mt200_brake_levers(scene, col_brakes, proto_m5, mat_black, mat_steel):
    """Shimano BL-MT200 Hydraulic Brake Levers (Master Cylinder Reservoir + Clamp + 3-Finger Lever Blade)."""
    for side, sname in [(+1.0, "L_Front"), (-1.0, "R_Rear")]:
        key = "L" if side > 0 else "R"
        p_bar = Vector(scene[f"bar_lever_{key}"])
        t_out = Vector(scene[f"bar_tan_{key}"])  # Points outward toward grip tip
        if side < 0:
            t_out = -t_out  # Ensure t_out points toward grip tip on both sides
        t_in = -t_out
        # Forward-down ergonomic orientation (~28 deg down from horizontal)
        u_fwd = Vector((0.88, -side * 0.10, -0.46)).normalized()
        u_up = t_out.cross(u_fwd).normalized()
        if u_up.z < 0:
            u_up = -u_up

        # 1. Split Bar Clamp Ring
        clamp = common.create_cylinder_between(
            f"BrakeLever_Clamp_{sname}",
            p_bar - t_out * 0.0085,
            p_bar + t_out * 0.0085,
            0.0152, 0.0152, segs=24, col=col_brakes, mat=mat_black
        )
        common.add_bevel_and_weighted_normal(clamp, width=0.0004, segments=1)
        common.instance_bolt(f"Bolt_BrakeClamp_{sname}", proto_m5, p_bar - u_fwd * 0.016, -u_fwd, scale=0.85, col=col_brakes)

        # 2. Angled Master Cylinder Reservoir Body (classic Shimano BL-MT200 sleek rectangular pod!)
        p_mc0 = p_bar + u_fwd * 0.022 + t_out * 0.010
        p_mc1 = p_mc0 + t_in * 0.062 + u_fwd * 0.008
        mc_pts = [p_mc0.lerp(p_mc1, k / 6.0) for k in range(7)]
        mc = common.create_loft_mesh(
            f"BrakeLever_Reservoir_{sname}", mc_pts,
            lambda u: (0.0115 * (1.0 - 0.16 * u), 0.0088 * (1.0 - 0.12 * u)),
            segs=16,
            profile_fn=lambda u, ang, cn, sb: ((abs(cn)**0.62) * (1 if cn >= 0 else -1), (abs(sb)**0.62) * (1 if sb >= 0 else -1)),
            init_up=u_up, col=col_brakes, mat=mat_black
        )
        common.add_bevel_and_weighted_normal(mc, width=0.0006, segments=2)

        # Hose compression nut exit at inboard tip of master cylinder
        hose_exit = p_mc1 + t_in * 0.010
        common.create_cylinder_between(
            f"BrakeLever_HoseNut_{sname}", p_mc1, hose_exit,
            0.0046, 0.0040, segs=12, col=col_brakes, mat=mat_black
        )
        scene[f"lever_hose_{key}"] = [hose_exit.x, hose_exit.y, hose_exit.z]

        # 3. Sculpted 3-Finger Black Alloy Brake Lever Blade (86mm ergonomic sweep)
        p_piv = p_mc0 + u_fwd * 0.006 + t_out * 0.004
        # Pivot pin
        common.create_cylinder_between(
            f"BrakeLever_Pivot_{sname}",
            p_piv - u_up * 0.012, p_piv + u_up * 0.012,
            0.0032, 0.0032, segs=12, col=col_brakes, mat=mat_steel
        )
        blade_pts = common.catmull_rom([
            p_piv,
            p_piv + u_fwd * 0.018 + t_out * 0.025,
            p_piv + u_fwd * 0.024 + t_out * 0.058,
            p_piv + u_fwd * 0.018 + t_out * 0.086,
            p_piv + u_fwd * 0.026 + t_out * 0.098,  # Flared safety ball tip
        ], 5)
        blade = common.create_loft_mesh(
            f"BrakeLever_Blade_{sname}", blade_pts,
            lambda u: (0.0072 * (0.85 + 0.30 * math.sin(u * math.pi)), 0.0028 * (1.0 + 0.35 * max(0.0, u - 0.85) / 0.15)),
            segs=12, init_up=u_up, col=col_brakes, mat=mat_black
        )
        common.add_bevel_and_weighted_normal(blade, width=0.0003, segments=1)


def build_mt200_caliper(name, pm_a, pm_b, axle_center, rotor_y, is_front, col_brakes, proto_m6, mat_black, mat_steel, mat_pad):
    """Build detailed Shimano BR-MT200 dual-piston hydraulic caliper straddling the 160mm RT10 rotor with ZERO clipping!"""
    pa = Vector(pm_a)
    pb = Vector(pm_b)
    ac = Vector((axle_center[0], rotor_y, axle_center[2]))
    pm_mid = 0.5 * (pa + pb)

    # Local orthogonal basis for the caliper strictly centered on Y = rotor_y:
    # u_tan = direction from pm_a to pm_b (tangent along post mount bosses, 74.2mm apart)
    u_tan = (pb - pa).normalized()
    u_lat = Vector((0.0, 1.0, 0.0))  # Lateral axis (+Y outboard)
    # u_rad_out = perpendicular to u_tan in XZ plane pointing AWAY from axle center!
    u_rad_out = u_tan.cross(u_lat).normalized()
    if u_rad_out.dot(pm_mid - ac) < 0:
        u_rad_out = -u_rad_out
    u_rad_in = -u_rad_out  # Points inward toward axle (where pistons clamp rotor braking track!)

    # Compute exact radial distance from axle to rotor braking track center (R = 0.072m)
    # Build caliper center at exact R_pad = 0.0725m radially from axle along pm_mid direction!
    dir_from_axle = (pm_mid - ac).normalized()
    pad_center = ac + dir_from_axle * 0.0725
    # Bridge sits strictly OUTSIDE 80mm rotor outer edge -> R = 0.0865m (6.5mm clear above rotor teeth!)
    bridge_center = ac + dir_from_axle * 0.0865

    def to_world(t_off, y_off, r_off):
        """Local (tangent, lateral_from_rotor_y, radial_out_from_pad_center) -> World."""
        return pad_center + u_tan * t_off + u_lat * y_off + u_rad_out * r_off

    # 1. Twin Caliper Halves (+Y Outboard & -Y Inboard) straddling rotor with crystal-clear 5.2mm open center slot!
    # Rotor occupies Y in [-0.0009, +0.0009] relative to rotor_y -> each half starts at ±0.0026m (1.7mm clean daylight per side!)
    for side_y, sname in [(+1.0, "Out"), (-1.0, "In")]:
        bm = bmesh.new()
        y0 = side_y * 0.0026
        y1 = side_y * 0.0172
        if y0 > y1:
            y0, y1 = y1, y0
        # Sculpted hexagonal-rounded dual-piston body half (56mm along tangent x 24mm radially)
        poly_tr = [
            (-0.028, -0.009),
            (+0.028, -0.009),
            (+0.032, +0.005),
            (+0.022, +0.016),
            (-0.022, +0.016),
            (-0.032, +0.005),
        ]
        v0 = [bm.verts.new(to_world(t, y0, r)) for t, r in poly_tr]
        v1 = [bm.verts.new(to_world(t, y1, r)) for t, r in poly_tr]
        bm.faces.new(list(reversed(v0)))
        bm.faces.new(v1)
        for k in range(len(poly_tr)):
            kn = (k + 1) % len(poly_tr)
            bm.faces.new((v0[k], v0[kn], v1[kn], v1[k]))
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        me = bpy.data.meshes.new(f"{name}_Half_{sname}")
        bm.to_mesh(me)
        bm.free()
        common.set_smooth(me)
        obj = bpy.data.objects.new(f"{name}_Half_{sname}", me)
        col_brakes.objects.link(obj)
        common.assign_material(obj, mat_black)
        common.add_bevel_and_weighted_normal(obj, width=0.0012, segments=2, angle_deg=30.0)

        # Machined Circular Piston Cap Boss on outer face of each caliper half
        p_cap0 = to_world(0.0, side_y * 0.0155, 0.000)
        p_cap1 = to_world(0.0, side_y * 0.0195, 0.000)
        cap = common.create_cylinder_between(
            f"{name}_PistonCap_{sname}", p_cap0, p_cap1, 0.0105, 0.0095, segs=24, col=col_brakes, mat=mat_black
        )
        common.add_bevel_and_weighted_normal(cap, width=0.0005, segments=1)

    # 2. Outer Arch Bridge joining both halves STRICTLY outside rotor outer diameter (R >= 84mm)
    for t_b, bname in [(-0.020, "A"), (+0.020, "B")]:
        p0 = bridge_center + u_tan * t_b + u_lat * (-0.0155)
        p1 = bridge_center + u_tan * t_b + u_lat * (+0.0155)
        br = common.create_cylinder_between(
            f"{name}_Bridge_{bname}", p0, p1, 0.0055, 0.0055, segs=16, col=col_brakes, mat=mat_black
        )
        common.add_bevel_and_weighted_normal(br, width=0.0004, segments=1)

    # 3. Exposed Resin Brake Pad Backing Tabs & Stainless Cotter Retention Pin (inside top window!)
    for side_y, sname in [(+1.0, "Out"), (-1.0, "In")]:
        bm_p = bmesh.new()
        y_p = side_y * 0.0016
        # Thin 1.2mm backing plate sitting 0.7mm clear of rotor!
        p_tr = [(-0.014, -0.007), (+0.014, -0.007), (+0.012, +0.015), (-0.012, +0.015)]
        vp0 = [bm_p.verts.new(to_world(t, y_p - 0.0005, r)) for t, r in p_tr]
        vp1 = [bm_p.verts.new(to_world(t, y_p + 0.0005, r)) for t, r in p_tr]
        bm_p.faces.new(list(reversed(vp0)))
        bm_p.faces.new(vp1)
        for k in range(4):
            kn = (k + 1) % 4
            bm_p.faces.new((vp0[k], vp0[kn], vp1[kn], vp1[k]))
        bmesh.ops.recalc_face_normals(bm_p, faces=bm_p.faces)
        me_p = bpy.data.meshes.new(f"{name}_BrakePad_{sname}")
        bm_p.to_mesh(me_p)
        bm_p.free()
        common.set_smooth(me_p)
        obj_p = bpy.data.objects.new(me_p.name, me_p)
        col_brakes.objects.link(obj_p)
        common.assign_material(obj_p, mat_pad)

    # Stainless pad retention cotter pin spanning top window
    common.create_cylinder_between(
        f"{name}_PadPin",
        to_world(0.0, -0.018, 0.013),
        to_world(0.0, +0.018, 0.013),
        0.0014, 0.0014, segs=10, col=col_brakes, mat=mat_steel
    )

    # 4. Twin Mounting Ears connecting caliper body directly to post-mount seats (pm_a, pm_b) + M6 Stainless Bolts!
    for idx, p_seat in enumerate((pa, pb)):
        # Mounting ear block seated cleanly on boss p_seat, extending along u_rad_out by 12mm
        p_ear_top = p_seat + u_rad_out * 0.013
        ear = common.create_cylinder_between(
            f"{name}_MountEar_{idx}", p_seat, p_ear_top, 0.0072, 0.0068, segs=18, col=col_brakes, mat=mat_black
        )
        common.add_bevel_and_weighted_normal(ear, width=0.0004, segments=1)
        # Connect ear back into caliper half smoothly
        p_cal_tie = to_world(+0.024 if idx == 1 else -0.024, 0.0, 0.013)
        common.create_cylinder_between(
            f"{name}_EarStrut_{idx}", p_seat + u_rad_out * 0.007, p_cal_tie,
            0.0065, 0.0060, segs=14, col=col_brakes, mat=mat_black
        )
        # Instanced M6 stainless caliper mounting bolt + spherical washer
        common.instance_bolt(f"Bolt_{name}_PM_{idx}", proto_m6, p_ear_top + u_rad_out * 0.001, u_rad_out, scale=1.08, col=col_brakes)

    # 5. Bleed Nipple + Hose Entry Fitting (exact anchor for Stage 5 hydraulic hose!)
    bleed_pos = to_world(-0.014, +0.014, 0.015)
    common.create_cylinder_between(
        f"{name}_BleedNipple", bleed_pos, bleed_pos + u_rad_out * 0.010,
        0.0034, 0.0028, segs=12, col=col_brakes, mat=mat_steel
    )
    hose_port = to_world(+0.018, +0.012, 0.014)
    hose_tip = hose_port + (u_tan * 0.014 if is_front else u_tan * 0.014)
    common.create_cylinder_between(
        f"{name}_HoseFitting", hose_port, hose_tip,
        0.0044, 0.0038, segs=12, col=col_brakes, mat=mat_steel
    )
    return hose_tip


def run():
    common.open_checkpoint(3)
    scene = bpy.context.scene
    geo = common.load_geo()
    anchors = geo["anchors_world_m"]
    dims = geo["y_axis_widths_and_diameters_m"]

    col_proto = common.ensure_collection("00_Prototypes")
    col_cockpit = common.ensure_collection("04_Cockpit_Saddle_Pedals")
    col_brakes = common.ensure_collection("04_Brakes_MT200")

    mat_black = common.get_or_create_material("Mat_BlackAnodized", (0.045, 0.048, 0.052, 1.0), metallic=0.82, roughness=0.28)
    mat_rubber = common.get_or_create_material("Mat_RubberBlack", (0.035, 0.036, 0.038, 1.0), metallic=0.0, roughness=0.72)
    mat_saddle = common.get_or_create_material("Mat_SaddleLeather", (0.045, 0.046, 0.049, 1.0), metallic=0.0, roughness=0.52)
    mat_steel = common.get_or_create_material("Mat_StainlessSteel", (0.78, 0.80, 0.82, 1.0), metallic=0.96, roughness=0.18)
    mat_amber = common.get_or_create_material("Mat_PedalAmber", (0.88, 0.34, 0.02, 1.0), metallic=0.0, roughness=0.14, coat_weight=0.9)
    mat_pad = common.get_or_create_material("Mat_BrakePad", (0.14, 0.14, 0.15, 1.0), metallic=0.35, roughness=0.55)

    _, proto_m5, proto_m6 = build_headset_stem_handlebar(anchors, dims, scene, col_cockpit, col_proto, mat_black, mat_rubber, mat_steel)
    build_seatpost_and_saddle(anchors, dims, col_cockpit, proto_m6, mat_black, mat_saddle, mat_steel)
    build_vp_flat_pedals(anchors, dims, col_cockpit, mat_black, mat_steel, mat_amber)
    build_mt200_brake_levers(scene, col_brakes, proto_m5, mat_black, mat_steel)

    # Front BR-MT200 Caliper on Judy Post Mount (+Y rotor plane)
    front_hose = build_mt200_caliper(
        "Caliper_MT200_Front",
        scene["front_pm_bot"], scene["front_pm_top"],
        anchors["front_axle"], float(scene["front_rotor_y"]), True,
        col_brakes, proto_m6, mat_black, mat_steel, mat_pad
    )
    scene["caliper_hose_front"] = [front_hose.x, front_hose.y, front_hose.z]

    # Rear BR-MT200 Caliper on Inboard Chainstay Mount (+Y rotor plane inside rear triangle!)
    rear_hose = build_mt200_caliper(
        "Caliper_MT200_Rear",
        scene["rear_pm_rear"], scene["rear_pm_front"],
        anchors["rear_axle"], float(scene["rear_rotor_y"]), False,
        col_brakes, proto_m6, mat_black, mat_steel, mat_pad
    )
    scene["caliper_hose_rear"] = [rear_hose.x, rear_hose.y, rear_hose.z]

    print("[STAGE 4] Cockpit, Seatpost/Saddle, VP Pedals & Shimano MT200 Brakes complete.")
    common.save_checkpoint(4)


if __name__ == "__main__":
    run()
