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


def smoothstep(e0, e1, x):
    t = max(0.0, min(1.0, (x - e0) / (e1 - e0)))
    return t * t * (3.0 - 2.0 * t)


def squircle_xz_profile(exp_lat=0.80, exp_vert=0.82, top_flat=0.0):
    """Profile for loft with init_up=(0,1,0): n_vec is +Y (lateral), b_vec is XZ-vertical."""
    def _prof(u, ang, cn, sb):
        # cn = lateral (+Y), sb = vertical (in XZ plane, direction t x +Y)
        c_s = (abs(cn) ** exp_lat) * (1.0 if cn >= 0 else -1.0)
        s_s = (abs(sb) ** exp_vert) * (1.0 if sb >= 0 else -1.0)
        if top_flat != 0.0:
            # Flatten the specified vertical side (sign of top_flat picks +sb or -sb)
            sgn = 1.0 if top_flat > 0 else -1.0
            if s_s * sgn > 0.35:
                s_s -= sgn * abs(top_flat) * (abs(s_s) - 0.35)
        return c_s, s_s
    return _prof


def build_frame(anchors, dims, scene, col_frame, col_proto, mat_blue, mat_black, mat_steel):
    bb = Vector(anchors["bb_center"])
    ra = Vector(anchors["rear_axle"])
    st_top = Vector(anchors["seat_tube_top"])
    ht_top = Vector(anchors["head_tube_top"])
    ht_bot = Vector(anchors["head_tube_bottom"])

    u_ht = (ht_top - ht_bot).normalized()
    u_st = (st_top - bb).normalized()
    ht_len = (ht_top - ht_bot).length

    # --------------------------------------------------------
    # 1. X-Taper Conical Head Tube (trimmed 6mm above ht_bot to seat black lower headset cup cleanly!)
    # --------------------------------------------------------
    r_bot = dims["head_tube_bottom_od"] * 0.5  # 0.0310 m
    r_top = dims["head_tube_top_od"] * 0.5     # 0.0250 m
    ht_prof = [
        (r_bot - 0.0035, 0.006),
        (r_bot,          0.0075),
        (r_bot,          0.024),
        (r_bot - 0.0018, 0.038),
        (0.0256,         0.066),
        (0.0250,         0.090),
        (r_top + 0.0010, 0.104),
        (r_top + 0.0010, ht_len - 0.0015),
        (r_top - 0.0028, ht_len),
        (r_top - 0.0035, ht_len - 0.004),
        (r_bot - 0.0050, 0.010),
    ]
    ht_obj = common.create_lathe_mesh(
        "Frame_HeadTube", ht_prof, segs=48, axis='Z',
        center=(0, 0, 0), closed=True, col=col_frame, mat=mat_blue
    )
    ht_obj.location = ht_bot
    ht_obj.rotation_euler = u_ht.to_track_quat('Z', 'Y').to_euler()
    common.add_bevel_and_weighted_normal(ht_obj, width=0.0004, segments=2, angle_deg=35.0)

    # --------------------------------------------------------
    # 2. Hydroformed Down Tube with Iconic Merida Subtle S-Bend (HIGH junction near TT on Head Tube!)
    # --------------------------------------------------------
    # In side_view.png, DT climbs cleanly behind the fork crown and bends gracefully UP into the middle/upper HT
    # so TT and DT nearly kiss on the rear face of the X-Taper head tube!
    ht_dt_join = ht_bot + u_ht * 0.052
    dt_ctrl = [
        bb + Vector((0.004, 0.0, 0.008)),
        bb + Vector((0.092, 0.0, 0.145)),
        bb + Vector((0.188, 0.0, 0.296)),
        bb + Vector((0.278, 0.0, 0.435)),   # Pulled ~22mm rearward/upward to match photo MERIDA line!
        bb + Vector((0.332, 0.0, 0.512)),   # Subtle S-bend curving smoothly upward-forward into HT!
        ht_dt_join + Vector((-0.032, 0.0, -0.016)),
        ht_dt_join + Vector((0.002, 0.0, 0.002)),
    ]
    dt_pts = common.catmull_rom(dt_ctrl, samples_per_seg=8)

    def dt_radii(u):
        # NOTE: With init_up=(0,1,0): rn = LATERAL half-width (+Y), rb = VERTICAL half-height (XZ plane)!
        flare_bb = 0.0040 * (1.0 - smoothstep(0.0, 0.14, u))
        flare_ht = 0.0060 * smoothstep(0.76, 1.0, u)
        r_lat = 0.0205 + 0.0018 * u + flare_bb * 0.8 + flare_ht * 0.6   # ~41mm -> ~50mm lateral width
        r_vert = 0.0215 + 0.0045 * u + flare_bb * 0.7 + flare_ht * 1.1  # ~43mm -> ~62mm tall hydroformed profile
        return (r_lat, r_vert)

    dt_obj = common.create_loft_mesh(
        "Frame_DownTube", dt_pts, dt_radii, segs=32,
        profile_fn=squircle_xz_profile(exp_lat=0.80, exp_vert=0.84),
        cap_start=True, cap_end=True, init_up=Vector((0, 1, 0)),
        uv_map=True, col=col_frame, mat=mat_blue
    )
    common.add_subsurf(dt_obj, levels=1, render_levels=2)

    # Molded Black Internal Cable Routing Ports on both sides of upper Down Tube
    p_port_center = dt_pts[int(len(dt_pts) * 0.82)]
    t_port = (dt_pts[int(len(dt_pts) * 0.82) + 1] - dt_pts[int(len(dt_pts) * 0.82) - 1]).normalized()
    for side, sname in [(+1.0, "L"), (-1.0, "R")]:
        port_pos = Vector((p_port_center.x, side * 0.0215, p_port_center.z + 0.003))
        scene[f"dt_port_{sname}"] = [port_pos.x, port_pos.y, port_pos.z]
        grom = common.create_cylinder_between(
            f"Frame_CablePort_{sname}",
            port_pos - t_port * 0.011,
            port_pos + t_port * 0.011,
            0.0050, 0.0050, segs=16, col=col_frame, mat=mat_black
        )
        grom.scale = (1.0, 0.55, 1.0)
        common.add_bevel_and_weighted_normal(grom, width=0.0003, segments=1)

    # Under-BB cable exit guide (flush against underside of BB shell, zero stray hanging tab!)
    bb_exit = bb + Vector((-0.010, 0.0, -0.0205))
    scene["bb_cable_exit"] = [bb_exit.x, bb_exit.y, bb_exit.z]
    bb_guide = common.create_cylinder_between(
        "Frame_BB_CableGuide",
        bb_exit + Vector((-0.008, 0.0, 0.002)),
        bb_exit + Vector((+0.008, 0.0, 0.002)),
        0.0045, 0.0045, segs=12, col=col_frame, mat=mat_black
    )
    bb_guide.scale = (1.0, 1.8, 0.45)

    # --------------------------------------------------------
    # 3. Hydroformed Flattened Sloping Top Tube (dropped ~20mm at seat tube + subtle Merida rear concave cradle!)
    # --------------------------------------------------------
    ht_tt_join = ht_top - u_ht * 0.022
    st_tt_join = st_top - u_st * 0.074  # ~74mm below seat_tube_top -> matches photo top-tube slope & exposed ST stub!
    tt_ctrl = [
        ht_tt_join + Vector((0.004, 0.0, 0.001)),
        ht_tt_join + Vector((-0.062, 0.0, -0.028)),
        Vector((0.220, 0.0, 0.822)),
        Vector((0.088, 0.0, 0.752)),
        Vector((-0.018, 0.0, 0.692)),   # Subtle concave kink ~115mm ahead of seat tube!
        Vector((-0.068, 0.0, 0.664)),
        st_tt_join + Vector((-0.004, 0.0, -0.002)),
    ]
    tt_pts = common.catmull_rom(tt_ctrl, samples_per_seg=8)

    def tt_radii(u):
        # NOTE: init_up=(0,1,0) -> rn = LATERAL width (wide!), rb = VERTICAL height (sleek & flattened!)
        flare_ht = 0.0045 * (1.0 - smoothstep(0.0, 0.16, u))
        flare_st = 0.0030 * smoothstep(0.84, 1.0, u)
        r_lat = 0.0225 - 0.0055 * u + flare_ht * 0.4 + flare_st * 0.25  # Wide flattened top surface
        r_vert = 0.0165 - 0.0048 * u + flare_ht * 0.8 + flare_st * 0.6  # Sleek ~33mm -> ~23mm vertical height!
        return (r_lat, r_vert)

    # For TopTube going -X (from HT to ST), tangent is (-0.88, 0, -0.47). t x +Y = (+0.47, 0, -0.88) (DOWNWARD!).
    # So TOP (+Z) is -sb! Use top_flat = -0.18 to flatten the top surface cleanly!
    tt_obj = common.create_loft_mesh(
        "Frame_TopTube", tt_pts, tt_radii, segs=32,
        profile_fn=squircle_xz_profile(exp_lat=0.80, exp_vert=0.78, top_flat=-0.18),
        cap_start=True, cap_end=True, init_up=Vector((0, 1, 0)),
        uv_map=True, col=col_frame, mat=mat_blue
    )
    common.add_subsurf(tt_obj, levels=1, render_levels=2)

    # --------------------------------------------------------
    # 4. Seat Tube (34.9mm OD, 73 deg) & BSA 73mm BB Shell + External Bearing Cups
    # --------------------------------------------------------
    r_st = dims["seat_tube_od"] * 0.5  # 0.01745 m
    st_pts = common.catmull_rom([
        bb,
        bb + u_st * 0.07,
        bb + u_st * 0.22,
        bb + u_st * 0.36,
        st_top,
    ], samples_per_seg=6)

    def st_radii(u):
        flare_bb = 0.0025 * (1.0 - smoothstep(0.0, 0.14, u))
        return (r_st + flare_bb, r_st + flare_bb)

    st_obj = common.create_loft_mesh(
        "Frame_SeatTube", st_pts, st_radii, segs=32,
        cap_start=True, cap_end=True, init_up=Vector((0, 1, 0)),
        uv_map=True, col=col_frame, mat=mat_blue
    )
    common.add_bevel_and_weighted_normal(st_obj, width=0.0004, segments=2)

    # BSA 73mm BB Shell
    bb_half = dims["bb_shell_width"] * 0.5
    bb_r = dims["bb_shell_outer_diameter"] * 0.5
    bb_prof = [
        (0.0155, -bb_half),
        (bb_r,   -bb_half),
        (bb_r,   +bb_half),
        (0.0155, +bb_half),
    ]
    bb_obj = common.create_lathe_mesh(
        "Frame_BB_Shell", bb_prof, segs=40, axis='Y', center=bb,
        closed=True, col=col_frame, mat=mat_blue
    )
    common.add_bevel_and_weighted_normal(bb_obj, width=0.0004, segments=2)

    # External Shimano BSA Bearing Cups
    for side, sname in [(-1.0, "R_Drive"), (+1.0, "L_ND")]:
        y0 = side * bb_half
        y1 = side * (bb_half + 0.0110)
        cup_prof = [
            (0.0122, y0),
            (0.0218, y0),
            (0.0222, y0 + side * 0.0025),
            (0.0222, y1 - side * 0.0018),
            (0.0205, y1),
            (0.0122, y1),
        ]
        if side < 0:
            cup_prof = list(reversed(cup_prof))
        cup = common.create_lathe_mesh(
            f"BB_Cup_{sname}", cup_prof, segs=32, axis='Y', center=bb,
            closed=True, col=col_frame, mat=mat_black
        )
        common.add_bevel_and_weighted_normal(cup, width=0.0003, segments=1)

    # --------------------------------------------------------
    # 5. Smooth Welding Organic Junction Fillets (HT/DT/TT & ST/TT)
    # --------------------------------------------------------
    gusset_pts = common.catmull_rom([
        ht_dt_join + Vector((-0.024, 0.0, -0.012)),
        ht_bot + u_ht * 0.072 + Vector((-0.014, 0.0, 0.0)),
        ht_tt_join + Vector((-0.024, 0.0, -0.010)),
    ], 5)
    gusset = common.create_loft_mesh(
        "Frame_SmoothWeld_HT_Gusset", gusset_pts,
        lambda u: (0.021 * (0.94 + 0.08 * math.sin(u * math.pi)), 0.022),
        segs=24, init_up=Vector((0, 1, 0)), col=col_frame, mat=mat_blue
    )
    common.add_subsurf(gusset, levels=1, render_levels=2)

    st_weld = common.create_cylinder_between(
        "Frame_SmoothWeld_ST_Junction",
        st_tt_join - u_st * 0.028,
        st_tt_join + u_st * 0.020,
        0.0198, 0.0188, segs=28, col=col_frame, mat=mat_blue
    )
    common.add_subsurf(st_weld, levels=1, render_levels=2)

    # --------------------------------------------------------
    # 6. Hydroformed Asymmetric Chainstays, Continuous-Line Seatstays & Forged Dropouts
    # --------------------------------------------------------
    half_old_r = dims["rear_hub_old"] * 0.5  # 0.0675 m

    for side, sname in [(+1.0, "L_Disc"), (-1.0, "R_Drive")]:
        y_drop = side * (half_old_r + 0.0045)
        bm_d = bmesh.new()
        outline = [
            (ra.x - 0.018, ra.z + 0.009),
            (ra.x - 0.009, ra.z + 0.022),
            (ra.x + 0.020, ra.z + 0.028),  # Lowered seatstay reception lug matching photo!
            (ra.x + 0.036, ra.z + 0.004),  # Lowered chainstay reception lug matching photo!
            (ra.x + 0.028, ra.z - 0.017),
            (ra.x - 0.008, ra.z - 0.018),
            (ra.x - 0.020, ra.z - 0.006),
        ]
        vf = [bm_d.verts.new((px, y_drop + 0.0042, pz)) for px, pz in outline]
        vb = [bm_d.verts.new((px, y_drop - 0.0042, pz)) for px, pz in outline]
        bm_d.faces.new(vf)
        bm_d.faces.new(list(reversed(vb)))
        for k in range(len(outline)):
            kn = (k + 1) % len(outline)
            bm_d.faces.new((vf[k], vb[k], vb[kn], vf[kn]))
        bmesh.ops.recalc_face_normals(bm_d, faces=bm_d.faces)
        me_d = bpy.data.meshes.new(f"Frame_Dropout_{sname}")
        bm_d.to_mesh(me_d)
        bm_d.free()
        common.set_smooth(me_d)
        obj_d = bpy.data.objects.new(f"Frame_Dropout_{sname}", me_d)
        col_frame.objects.link(obj_d)
        common.assign_material(obj_d, mat_blue)
        common.add_bevel_and_weighted_normal(obj_d, width=0.0014, segments=2, angle_deg=30.0)

    # Replaceable Black Rear Derailleur Hanger on -Y dropout
    rd_hanger_bolt = Vector((ra.x + 0.006, -(half_old_r + 0.0105), ra.z - 0.031))
    scene["rd_hanger_pos"] = [rd_hanger_bolt.x, rd_hanger_bolt.y, rd_hanger_bolt.z]
    bm_h = bmesh.new()
    h_pts = [
        (ra.x - 0.008, ra.z + 0.006),
        (ra.x + 0.010, ra.z + 0.006),
        (ra.x + 0.015, ra.z - 0.028),
        (ra.x + 0.010, ra.z - 0.041),
        (ra.x - 0.002, ra.z - 0.041),
        (ra.x - 0.009, ra.z - 0.022),
    ]
    yh = -(half_old_r + 0.0105)
    vf = [bm_h.verts.new((px, yh + 0.0032, pz)) for px, pz in h_pts]
    vb = [bm_h.verts.new((px, yh - 0.0032, pz)) for px, pz in h_pts]
    bm_h.faces.new(vf)
    bm_h.faces.new(list(reversed(vb)))
    for k in range(len(h_pts)):
        kn = (k + 1) % len(h_pts)
        bm_h.faces.new((vf[k], vb[k], vb[kn], vf[kn]))
    bmesh.ops.recalc_face_normals(bm_h, faces=bm_h.faces)
    me_h = bpy.data.meshes.new("Frame_DerailleurHanger")
    bm_h.to_mesh(me_h)
    bm_h.free()
    common.set_smooth(me_h)
    obj_h = bpy.data.objects.new("Frame_DerailleurHanger", me_h)
    col_frame.objects.link(obj_h)
    common.assign_material(obj_h, mat_black)
    common.add_bevel_and_weighted_normal(obj_h, width=0.0005, segments=2)

    # Asymmetric Hydroformed Chainstays (drive-side inward yoke clears 30T chainring at Y=-0.052 by >15mm AND clears 2.2" tire!)
    for side, sname in [(+1.0, "L_Disc"), (-1.0, "R_Drive")]:
        if side < 0:
            # Drive-side (-Y): stay tucked at Y=-0.030 past rear edge of 30T ring (X=-0.064), then smooth S-flare around tire!
            cs_ctrl = [
                Vector((bb.x - 0.006, -0.024, bb.z - 0.008)),
                Vector((-0.058, -0.030, bb.z - 0.004)),   # Outer face at Y=-0.0355 -> 16.5mm CLEAR of 30T chainring at -0.052!
                Vector((-0.118, -0.044, bb.z + 0.002)),   # Smooth S-bend out around rear tire shoulder!
                Vector((-0.215, -0.056, bb.z + 0.014)),
                Vector((-0.325, -0.064, bb.z + 0.030)),
                Vector((ra.x + 0.026, -(half_old_r + 0.003), ra.z - 0.006)),
            ]
        else:
            cs_ctrl = [
                Vector((bb.x - 0.006, +0.025, bb.z - 0.008)),
                Vector((-0.075, +0.044, bb.z - 0.003)),
                Vector((-0.185, +0.055, bb.z + 0.010)),
                Vector((-0.315, +0.064, bb.z + 0.029)),
                Vector((ra.x + 0.026, +(half_old_r + 0.003), ra.z - 0.006)),
            ]
        cs_pts = common.catmull_rom(cs_ctrl, samples_per_seg=7)

        def cs_radii(u, is_drive=(side < 0)):
            # init_up=(0,1,0): rn = LATERAL half-width, rb = VERTICAL half-height!
            dimple = math.exp(-((u - 0.16) / 0.10) ** 2) if is_drive else 0.0
            r_lat = 0.0088 * (1.0 - 0.22 * u) - 0.0035 * dimple
            r_vert = 0.0140 * (1.0 - 0.34 * u) + 0.0020 * dimple
            return (max(0.0048, r_lat), max(0.0065, r_vert))

        cs_obj = common.create_loft_mesh(
            f"Frame_Chainstay_{sname}", cs_pts, cs_radii, segs=22,
            profile_fn=squircle_xz_profile(exp_lat=0.80, exp_vert=0.80),
            init_up=Vector((0, 1, 0)), col=col_frame, mat=mat_blue
        )
        common.add_subsurf(cs_obj, levels=1, render_levels=2)

    # Chainstay bridge behind BB shell
    common.create_cylinder_between(
        "Frame_Chainstay_Bridge",
        (-0.045, -0.036, bb.z - 0.004),
        (-0.045, +0.038, bb.z - 0.004),
        0.0080, 0.0080, segs=16, col=col_frame, mat=mat_blue
    )

    # Continuous-line Sloping Seatstays (dropped ~22mm to align continuously with lowered Top Tube & dropout!)
    st_ss_join = st_top - u_st * 0.090
    for side, sname in [(+1.0, "L_Disc"), (-1.0, "R_Drive")]:
        ss_ctrl = [
            Vector((st_ss_join.x, side * 0.014, st_ss_join.z)),
            Vector((st_ss_join.x - 0.068, side * 0.046, st_ss_join.z - 0.056)),
            Vector((-0.268, side * 0.057, 0.502)),
            Vector((-0.365, side * 0.064, 0.422)),
            Vector((ra.x + 0.016, side * (half_old_r + 0.004), ra.z + 0.016)),
        ]
        ss_pts = common.catmull_rom(ss_ctrl, samples_per_seg=7)

        def ss_radii(u):
            # init_up=(0,1,0): rn = lateral, rb = vertical
            r_lat = 0.0068 * (1.0 - 0.16 * u)
            r_vert = 0.0092 * (1.0 - 0.20 * u)
            return (r_lat, r_vert)

        ss_obj = common.create_loft_mesh(
            f"Frame_Seatstay_{sname}", ss_pts, ss_radii, segs=20,
            profile_fn=squircle_xz_profile(exp_lat=0.84, exp_vert=0.84),
            init_up=Vector((0, 1, 0)), col=col_frame, mat=mat_blue
        )
        common.add_subsurf(ss_obj, levels=1, render_levels=2)

    # Seatstay bridge
    common.create_cylinder_between(
        "Frame_Seatstay_Bridge",
        (-0.185, -0.048, 0.568),
        (-0.185, +0.048, 0.568),
        0.0062, 0.0062, segs=16, col=col_frame, mat=mat_blue
    )

    # --------------------------------------------------------
    # 7. Inboard Chainstay Post-Mount Disc Brake Tabs (inside rear triangle on +Y chainstay!)
    # --------------------------------------------------------
    rear_rotor_y = float(scene["rear_rotor_y"])  # +0.0522 m
    pm_rear_a = Vector((ra.x + 0.056, rear_rotor_y, ra.z + 0.010))
    pm_rear_b = Vector((ra.x + 0.128, rear_rotor_y, ra.z - 0.006))
    v_pm = (pm_rear_b - pm_rear_a).normalized()
    pm_rear_b = pm_rear_a + v_pm * 0.0742
    scene["rear_pm_rear"] = [pm_rear_a.x, pm_rear_a.y, pm_rear_a.z]
    scene["rear_pm_front"] = [pm_rear_b.x, pm_rear_b.y, pm_rear_b.z]

    for idx, p_top in enumerate((pm_rear_a, pm_rear_b)):
        p_bot = p_top + Vector((0.0, 0.008, -0.020))
        boss = common.create_cylinder_between(
            f"Frame_RearBrakeBoss_{idx}", p_bot, p_top, 0.0065, 0.0058, segs=18, col=col_frame, mat=mat_blue
        )
        common.add_bevel_and_weighted_normal(boss, width=0.0003, segments=1)
    common.create_cylinder_between(
        "Frame_RearBrakeWeb",
        pm_rear_a + Vector((0.0, 0.005, -0.012)),
        pm_rear_b + Vector((0.0, 0.005, -0.012)),
        0.0072, 0.0068, segs=14, col=col_frame, mat=mat_blue
    )

    # --------------------------------------------------------
    # 8. Instanced M5 Stainless Bottle Cage Bolts (2 on DownTube, 2 on SeatTube)
    # --------------------------------------------------------
    proto_m5 = common.create_bolt_prototype("Proto_M5_Bolt", head_r=0.0042, head_h=0.0042, shaft_r=0.0025, shaft_h=0.010, mat=mat_steel, col=col_proto)

    dt_p1 = dt_pts[int(len(dt_pts) * 0.34)]
    dt_t1 = (dt_pts[int(len(dt_pts) * 0.34) + 1] - dt_pts[int(len(dt_pts) * 0.34) - 1]).normalized()
    dt_n1 = Vector((-dt_t1.z, 0.0, dt_t1.x)).normalized()
    for k, s_off in enumerate((-0.032, +0.032)):
        loc = dt_p1 + dt_t1 * s_off + dt_n1 * 0.0235
        common.instance_bolt(f"Bolt_Bottle_DT_{k}", proto_m5, loc, dt_n1, col=col_frame)

    st_n = Vector((u_st.z, 0.0, -u_st.x)).normalized()
    for k, h in enumerate((0.155, 0.219)):
        loc = bb + u_st * h + st_n * (r_st + 0.0005)
        common.instance_bolt(f"Bolt_Bottle_ST_{k}", proto_m5, loc, st_n, col=col_frame)


def build_rockshox_judy_fork(anchors, dims, scene, col_fork, mat_black, mat_chrome, mat_dark_dial, mat_rubber):
    """RockShox Judy TK Coil 100mm (506mm ATC, 46mm offset, BRIGHT CHROME 30mm stanchions + Black crown/lowers, zero clipping!)."""
    fa = Vector(anchors["front_axle"])
    fc = Vector(anchors["fork_crown"])
    ht_top = Vector(anchors["head_tube_top"])
    ht_bot = Vector(anchors["head_tube_bottom"])

    u_up = (ht_top - ht_bot).normalized()
    u_dn = -u_up
    u_fwd = Vector((u_up.z, 0.0, -u_up.x)).normalized()

    v_fc_fa = fa - fc
    d_dn = v_fc_fa.dot(u_dn)    # ~0.5042 m
    d_fwd = v_fc_fa.dot(u_fwd)  # ~0.0465 m

    # Use 126mm stanchion center spacing (inner leg clearance 15.5mm per side around 2.2" tire shoulders!)
    half_span = 0.0630
    r_stanchion = dims["fork_stanchion_od"] * 0.5  # 0.0150 m (30mm)
    r_lower = dims["fork_lower_od"] * 0.5          # 0.0195 m (39mm)
    half_old_f = dims["front_hub_old"] * 0.5       # 0.0500 m

    # Black Lower Headset Cup cleanly seated in the 6mm gap right above fork crown (eliminates paint-to-crown clash!)
    hs_lo = common.create_cylinder_between(
        "Headset_LowerCup_Base", fc - u_up * 0.002, ht_bot + u_up * 0.007,
        0.0295, 0.0308, segs=36, col=col_fork, mat=mat_black
    )
    common.add_bevel_and_weighted_normal(hs_lo, width=0.0004, segments=1)

    # Crown shoulder center: drops 20mm BELOW fc along u_dn & sweeps 28mm FORWARD -> ZERO clipping with HT/DT!
    crown_drop = 0.020
    crown_offset = 0.028
    leg_top_center = fc + u_dn * crown_drop + u_fwd * crown_offset

    # 1. Internal Tapered Steerer Tube
    steerer_top = ht_top + u_up * 0.068
    common.create_cylinder_between(
        "Fork_Steerer", fc - u_up * 0.012, steerer_top,
        0.0195, 0.0143, segs=24, col=col_fork, mat=mat_black
    )

    # 2. Sculpted Forged Black Aluminum Fork Crown (sloping gracefully down-forward from steerer seat to stanchions, NO underside cones!)
    crown_ctrl = [
        leg_top_center + Vector((0, -half_span - 0.010, 0)),
        leg_top_center + Vector((0, -half_span * 0.58, 0)) + u_up * 0.008 - u_fwd * 0.008,
        fc + u_dn * 0.007 + u_fwd * 0.004,
        leg_top_center + Vector((0, +half_span * 0.58, 0)) + u_up * 0.008 - u_fwd * 0.008,
        leg_top_center + Vector((0, +half_span + 0.010, 0)),
    ]
    crown_pts = common.catmull_rom(crown_ctrl, samples_per_seg=6)

    def crown_radii(u):
        center_bulge = 0.005 * math.exp(-((u - 0.5) / 0.16) ** 2)
        end_bulge = 0.003 * (math.exp(-(u / 0.14) ** 2) + math.exp(-((1.0 - u) / 0.14) ** 2))
        return (0.0175 + center_bulge + end_bulge, 0.0155 + center_bulge * 0.5 + end_bulge * 0.4)

    crown = common.create_loft_mesh(
        "Fork_Crown", crown_pts, crown_radii, segs=24,
        profile_fn=squircle_xz_profile(exp_lat=0.78, exp_vert=0.78),
        init_up=u_up, col=col_fork, mat=mat_black
    )
    common.add_subsurf(crown, levels=1, render_levels=2)

    # Clean flat-bottomed Crown Stanchion Sockets & Compact Dark-Anodized Top Caps (18mm clear of frame!)
    for side, sname in [(+1.0, "L"), (-1.0, "R")]:
        p_boss = leg_top_center + Vector((0, side * half_span, 0))
        # Flat-bottomed forged socket collar (starts flush at bottom of crown, zero hanging cones!)
        boss = common.create_cylinder_between(
            f"Fork_CrownBoss_{sname}", p_boss + u_dn * 0.008, p_boss + u_up * 0.011,
            0.0198, 0.0192, segs=24, col=col_fork, mat=mat_black
        )
        common.add_bevel_and_weighted_normal(boss, width=0.0007, segments=2)

        # Compact black/dark-gunmetal TurnKey lockout dial (R) & preload cap (L) — clear of frame!
        cap_top = p_boss + u_up * 0.019
        cap = common.create_cylinder_between(
            f"Fork_TopCap_{sname}", p_boss + u_up * 0.010, cap_top,
            0.0145, 0.0138, segs=20, col=col_fork, mat=mat_dark_dial if side < 0 else mat_black
        )
        common.add_bevel_and_weighted_normal(cap, width=0.0005, segments=2)

        if side < 0:
            # Compact TurnKey lockout lever tab pointing forward-outward (away from head tube!)
            tab = common.create_loft_mesh(
                "Fork_Lockout_Lever",
                [cap_top - u_up * 0.003, cap_top - u_up * 0.002 + u_fwd * 0.018 + Vector((0, -0.006, 0))],
                lambda u: (0.0045 * (1.0 - 0.35 * u), 0.0026),
                segs=10, init_up=u_up, col=col_fork, mat=mat_dark_dial
            )

    # 3. Twin BRIGHT CHROME SILVER Stanchions (30mm OD, exact 104mm exposed travel!)
    stanchion_expose = 0.104
    for side, sname in [(+1.0, "L"), (-1.0, "R")]:
        p_st_top = leg_top_center + Vector((0, side * half_span, 0)) + u_dn * 0.007
        p_st_bot = p_st_top + u_dn * (stanchion_expose + 0.022)
        common.create_cylinder_between(
            f"Fork_Stanchion_{sname}", p_st_top, p_st_bot,
            r_stanchion, r_stanchion, segs=32, col=col_fork, mat=mat_chrome
        )

        # Distinct 11mm tall stepped Black Rubber Dust Wiper Seal + Bright Silver Retention Spring!
        p_seal_top = p_st_top + u_dn * stanchion_expose
        seal_prof = [
            (r_stanchion + 0.0004, 0.000),
            (r_stanchion + 0.0034, 0.0015),
            (r_stanchion + 0.0046, 0.0055),
            (r_stanchion + 0.0042, 0.0085),
            (r_lower + 0.0020,     0.0105),
            (r_lower + 0.0020,     0.0160),
            (r_stanchion + 0.0004, 0.0160),
        ]
        seal = common.create_lathe_mesh(
            f"Fork_DustWiper_{sname}", seal_prof, segs=32, axis='Z',
            center=(0, 0, 0), closed=True, col=col_fork, mat=mat_rubber
        )
        seal.location = p_seal_top
        seal.rotation_euler = u_dn.to_track_quat('Z', 'Y').to_euler()

        spr = common.create_lathe_mesh(
            f"Fork_WiperSpring_{sname}",
            [(r_stanchion + 0.0036, 0.0022), (r_stanchion + 0.0046, 0.0032), (r_stanchion + 0.0036, 0.0042)],
            segs=28, axis='Z', center=(0, 0, 0), closed=True, col=col_fork, mat=mat_chrome
        )
        spr.location = p_seal_top
        spr.rotation_euler = u_dn.to_track_quat('Z', 'Y').to_euler()

    # 4. Sculpted Matte-Black Magnesium Lower Legs (39mm OD tapering smoothly to 33mm, outer UV for ROCKSHOX decal!)
    lower_start_d = 0.007 + stanchion_expose + 0.013  # 0.124m down from leg_top_center (higher than before -> huge tire arch room!)
    lower_end_d = d_dn - crown_drop - 0.004           # Reaches cleanly to front axle elevation along leg axis
    for side, sname in [(+1.0, "L"), (-1.0, "R")]:
        p0 = leg_top_center + Vector((0, side * half_span, 0)) + u_dn * lower_start_d
        p1 = leg_top_center + Vector((0, side * half_span, 0)) + u_dn * lower_end_d
        leg_pts = [p0.lerp(p1, i / 18.0) for i in range(19)]

        def lower_radii(u):
            collar = 0.0014 * (1.0 - smoothstep(0.0, 0.09, u))
            r = r_lower - 0.0032 * u + collar
            return (r, r * 0.96)

        leg_obj = common.create_loft_mesh(
            f"Fork_Lower_{sname}", leg_pts, lower_radii, segs=32,
            cap_start=True, cap_end=True, init_up=Vector((0, 1, 0)),
            uv_map=True, col=col_fork, mat=mat_black
        )
        common.add_bevel_and_weighted_normal(leg_obj, width=0.0005, segments=2)

    # 5. Forward-Swept Forged Magnesium RockShox Fork Brace Arch (Guaranteed 20mm radial clearance above 365mm tire!)
    # Compute arch apex strictly from front_axle + 0.394m radial distance (centerline at 394mm, underside at 385mm -> 20mm daylight over 365mm knobs!)
    p_arch_root_L = leg_top_center + Vector((0, +half_span, 0)) + u_dn * (lower_start_d + 0.022)
    p_arch_root_R = leg_top_center + Vector((0, -half_span, 0)) + u_dn * (lower_start_d + 0.022)
    # Apex sits 0.395m above front_axle along u_up, shifted +14mm FORWARD ahead of the stanchions (signature RockShox silhouette!)
    p_arch_apex = fa + u_up * 0.395 + u_fwd * 0.018
    arch_ctrl = [
        p_arch_root_R,
        p_arch_root_R.lerp(p_arch_apex, 0.45) + Vector((0, -0.020, 0)) + u_up * 0.012 + u_fwd * 0.016,
        p_arch_apex,
        p_arch_root_L.lerp(p_arch_apex, 0.45) + Vector((0, +0.020, 0)) + u_up * 0.012 + u_fwd * 0.016,
        p_arch_root_L,
    ]
    arch_pts = common.catmull_rom(arch_ctrl, samples_per_seg=7)

    def arch_radii(u):
        mid = math.sin(u * math.pi)
        return (0.0105 - 0.0020 * mid, 0.0072 - 0.0012 * mid)

    arch = common.create_loft_mesh(
        "Fork_Arch", arch_pts, arch_radii, segs=20,
        profile_fn=squircle_xz_profile(exp_lat=0.78, exp_vert=0.78),
        init_up=u_up, col=col_fork, mat=mat_black
    )
    common.add_subsurf(arch, levels=1, render_levels=2)

    # Verify minimum clearance from Fork_Arch to front_axle!
    min_arch_r = min((p - fa).length for p in arch_pts)
    print(f"[STAGE 3] Fork arch min radial distance from front_axle = {min_arch_r*1000:.1f}mm (tire R=365.0mm -> clearance ~{(min_arch_r-0.373)*1000:.1f}mm)")

    # 6. Forward-Offset Forged Dropouts reaching exact front_axle (654.1mm, ±50mm, 365mm -> exact 46mm fork offset!)
    for side, sname in [(+1.0, "L"), (-1.0, "R")]:
        p_leg_bot = leg_top_center + Vector((0, side * half_span, 0)) + u_dn * (lower_end_d - 0.016)
        p_axle_side = Vector((fa.x, side * (half_old_f + 0.0045), fa.z))
        do_pts = common.catmull_rom([
            p_leg_bot,
            p_leg_bot.lerp(p_axle_side, 0.5) + u_fwd * 0.004,
            p_axle_side,
        ], 5)
        do_obj = common.create_loft_mesh(
            f"Fork_Dropout_{sname}", do_pts,
            lambda u: (0.0065, 0.0140 * (1.0 - 0.14 * u)),
            segs=16, profile_fn=squircle_xz_profile(exp_lat=0.78, exp_vert=0.78),
            init_up=Vector((0, 1, 0)), col=col_fork, mat=mat_black
        )
        common.add_bevel_and_weighted_normal(do_obj, width=0.0006, segments=2)

    # 7. Front Post-Mount Disc Brake Bosses WELDED DIRECTLY into +Y Fork Lower Leg (zero floating gap!)
    front_rotor_y = float(scene["front_rotor_y"])  # +0.0347 m
    # Place PM seat line strictly OUTSIDE the 80mm rotor radius (85mm radial offset behind axle along -u_fwd!)
    pm_mid = Vector((fa.x, front_rotor_y, fa.z)) - u_fwd * 0.085 + u_up * 0.034
    pm_bot = pm_mid + u_dn * 0.0371
    pm_top = pm_mid + u_up * 0.0371
    scene["front_pm_bot"] = [pm_bot.x, pm_bot.y, pm_bot.z]
    scene["front_pm_top"] = [pm_top.x, pm_top.y, pm_top.z]

    # Exact centerline of +Y Fork Lower Leg: leg_origin + u_dn * s
    leg_origin_L = leg_top_center + Vector((0, +half_span, 0))
    leg_roots = []
    for idx, p_seat in enumerate((pm_bot, pm_top)):
        # Project p_seat cleanly onto the exact Fork_Lower_L centerline so pedestal merges 100% monolithically inside the leg!
        s_proj = (p_seat - leg_origin_L).dot(u_dn)
        p_leg_axis = leg_origin_L + u_dn * s_proj
        leg_roots.append(p_leg_axis)
        # Sculpted tapered forged magnesium post-mount pedestal from inside fork lower leg -> exact bolt seat p_seat!
        ped_pts = common.catmull_rom([
            p_leg_axis,
            p_leg_axis.lerp(p_seat, 0.55) + Vector((0, +0.004, 0)),
            p_seat,
        ], 5)
        boss = common.create_loft_mesh(
            f"Fork_PostMountBoss_{idx}", ped_pts,
            lambda u: (0.0095 * (1.0 - 0.34 * u), 0.0085 * (1.0 - 0.26 * u)),
            segs=18, init_up=u_up, col=col_fork, mat=mat_black
        )
        common.add_bevel_and_weighted_normal(boss, width=0.0004, segments=1)
    # Reinforcement web bridging upper & lower pedestals cleanly against rear wall of Fork_Lower_L
    common.create_cylinder_between(
        "Fork_PostMountWeb",
        leg_roots[0].lerp(pm_bot, 0.45),
        leg_roots[1].lerp(pm_top, 0.45),
        0.0068, 0.0068, segs=14, col=col_fork, mat=mat_black
    )


def run(render_checks=True):
    common.open_checkpoint(2)
    scene = bpy.context.scene
    geo = common.load_geo()
    anchors = geo["anchors_world_m"]
    dims = geo["y_axis_widths_and_diameters_m"]

    col_proto = common.ensure_collection("00_Prototypes")
    col_frame = common.ensure_collection("03_Frame_TFS3")
    col_fork = common.ensure_collection("03_Fork_JudyTK")

    mat_blue = common.get_or_create_material(
        "Mat_FrameBlue", (0.014, 0.215, 0.620, 1.0),
        metallic=0.62, roughness=0.17, coat_weight=1.0, coat_roughness=0.03
    )
    mat_black = common.get_or_create_material("Mat_BlackAnodized", (0.042, 0.045, 0.049, 1.0), metallic=0.80, roughness=0.30)
    # Satin-bright nickel-chrome stanchions (roughness 0.15 so cylindrical metallic form pops clearly!)
    mat_chrome = common.get_or_create_material("Mat_Chrome", (0.84, 0.86, 0.88, 1.0), metallic=0.94, roughness=0.15)
    mat_steel = common.get_or_create_material("Mat_StainlessSteel", (0.78, 0.80, 0.82, 1.0), metallic=0.96, roughness=0.18)
    mat_dark_dial = common.get_or_create_material("Mat_DarkGunmetal", (0.10, 0.11, 0.12, 1.0), metallic=0.75, roughness=0.32)
    mat_rubber = common.get_or_create_material("Mat_RubberBlack", (0.030, 0.032, 0.034, 1.0), metallic=0.0, roughness=0.78)

    build_frame(anchors, dims, scene, col_frame, col_proto, mat_blue, mat_black, mat_steel)
    build_rockshox_judy_fork(anchors, dims, scene, col_fork, mat_black, mat_chrome, mat_dark_dial, mat_rubber)

    common.save_checkpoint(3)
    print("[STAGE 3] TFS III Frame + RockShox Judy TK Fork complete (Check 1 Round 1 refined).")

    if render_checks:
        os.makedirs(common.CHECKS_DIR, exist_ok=True)
        common.render_side_overlay_image(
            os.path.join(common.CHECKS_DIR, "check_s3_side_overlay.png"),
            samples=20, width=1200, height=706, mode='overlay'
        )
        common.render_camera_shot(
            os.path.join(common.CHECKS_DIR, "check_s3_headtube_fork.png"),
            cam_loc=(1.05, -0.78, 0.82),
            target_loc=(0.48, 0.0, 0.68),
            lens=55.0, samples=24, width=1024, height=768
        )


if __name__ == "__main__":
    run(render_checks=True)
