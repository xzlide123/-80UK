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


def create_gear_sprocket(name, center_xz, y_pos, n_teeth, thickness, bore_r,
                         cutouts=0, cutout_r_in=0.0, cutout_r_out=0.0,
                         col=None, mat=None, narrow_wide=False):
    """Create a precision machined bicycle sprocket/chainring with exact 12.7mm pitch teeth & optional spider cutouts."""
    pitch = 0.0127
    r_pitch = (n_teeth * pitch) / (2.0 * math.pi)
    r_tip = r_pitch + 0.0033
    r_root = max(bore_r + 0.003, r_pitch - 0.0037)
    cx, cz = center_xz
    half_t = thickness * 0.5

    bm = bmesh.new()
    # 4 angular vertices per tooth: root_left, tip_left, tip_right, root_right
    n_ang = n_teeth * 4
    # Radial bands: bore -> cutout_in -> cutout_out -> root_ring -> tooth_perimeter
    has_cut = (cutouts > 0 and cutout_r_out > cutout_r_in + 0.004 and r_root > cutout_r_out + 0.003)
    if has_cut:
        r_bands = [bore_r, cutout_r_in, cutout_r_out, r_root]
    else:
        r_bands = [bore_r, r_root]

    # Build rings on +Y (front) and -Y (back)
    grid_f, grid_b = [], []
    for ir, rb in enumerate(r_bands):
        rf, rbk = [], []
        for ia in range(n_ang):
            ang = 2.0 * math.pi * ia / n_ang
            x = cx + rb * math.cos(ang)
            z = cz + rb * math.sin(ang)
            rf.append(bm.verts.new((x, y_pos + half_t, z)))
            rbk.append(bm.verts.new((x, y_pos - half_t, z)))
        grid_f.append(rf)
        grid_b.append(rbk)

    # Outer toothed perimeter ring (stepped inward/outward per tooth with beveled tips)
    tooth_f, tooth_b = [], []
    for t_idx in range(n_teeth):
        a0 = 2.0 * math.pi * t_idx / n_teeth
        da = 2.0 * math.pi / n_teeth
        # Narrow-wide tooth thickness modulation
        t_ht = half_t * (1.05 if (narrow_wide and t_idx % 2 == 0) else 0.72)
        tooth_pts = [
            (a0 + 0.00 * da, r_root, half_t),
            (a0 + 0.24 * da, r_tip,  t_ht * 0.65),
            (a0 + 0.44 * da, r_tip,  t_ht * 0.65),
            (a0 + 0.68 * da, r_root, half_t),
        ]
        for ang, r_cur, ht_cur in tooth_pts:
            x = cx + r_cur * math.cos(ang)
            z = cz + r_cur * math.sin(ang)
            tooth_f.append(bm.verts.new((x, y_pos + ht_cur, z)))
            tooth_b.append(bm.verts.new((x, y_pos - ht_cur, z)))

    grid_f.append(tooth_f)
    grid_b.append(tooth_b)
    n_bands = len(grid_f) - 1  # Number of radial cell rings

    # Mark solid vs cutout cells
    solid = [[True] * n_ang for _ in range(n_bands)]
    if has_cut:
        # Band 1 is between cutout_r_in and cutout_r_out
        for ia in range(n_ang):
            ang = 2.0 * math.pi * ia / n_ang
            sector = (ang * cutouts / (2.0 * math.pi)) % 1.0
            # Keep solid radial arms of angular width ~26% of each sector, hollow out 74%
            if 0.14 < sector < 0.86:
                solid[1][ia] = False

    # Construct solid faces + internal cutout walls + outer tooth perimeter walls
    for ir in range(n_bands):
        for ia in range(n_ang):
            if not solid[ir][ia]:
                continue
            ian = (ia + 1) % n_ang
            bm.faces.new((grid_f[ir][ia], grid_f[ir + 1][ia], grid_f[ir + 1][ian], grid_f[ir][ian]))
            bm.faces.new((grid_b[ir][ia], grid_b[ir][ian], grid_b[ir + 1][ian], grid_b[ir + 1][ia]))
            # Inner boundary wall
            if ir == 0 or not solid[ir - 1][ia]:
                bm.faces.new((grid_b[ir][ia], grid_f[ir][ia], grid_f[ir][ian], grid_b[ir][ian]))
            # Outer boundary wall
            if ir == n_bands - 1 or not solid[ir + 1][ia]:
                bm.faces.new((grid_f[ir + 1][ia], grid_b[ir + 1][ia], grid_b[ir + 1][ian], grid_f[ir + 1][ian]))
            # Side walls around cutout windows
            iap = (ia - 1) % n_ang
            if not solid[ir][iap]:
                bm.faces.new((grid_b[ir][ia], grid_b[ir + 1][ia], grid_f[ir + 1][ia], grid_f[ir][ia]))
            if not solid[ir][ian]:
                bm.faces.new((grid_f[ir][ian], grid_f[ir + 1][ian], grid_b[ir + 1][ian], grid_b[ir][ian]))

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    common.set_smooth(mesh)
    obj = bpy.data.objects.new(name, mesh)
    if col is not None:
        col.objects.link(obj)
    if mat is not None:
        common.assign_material(obj, mat)
    common.add_bevel_and_weighted_normal(obj, width=0.0002, segments=1, angle_deg=40.0)
    return obj, r_pitch


def build_deore_crankset(anchors, dims, col_drive, proto_m6, mat_crank, mat_black, mat_steel):
    """Shimano Deore FC-M6100 175mm Hollowtech II Crankset (Right at 3 o'clock +X) + 30T Narrow-Wide Chainring."""
    bb = Vector(anchors["bb_center"])
    crank_len = dims["crank_arm_length"]     # 0.175 m
    half_q = dims["crank_q_factor"] * 0.5    # 0.088 m
    chainline_y = dims["chainline_y_offset"]  # -0.052 m

    # 1. Hollowtech II 24mm Hollow Steel Spindle (visibly hollow through center!)
    sp_prof = [
        (0.0085, -half_q + 0.002),
        (0.0120, -half_q + 0.002),
        (0.0120, +half_q - 0.004),
        (0.0085, +half_q - 0.004),
    ]
    common.create_lathe_mesh("Crank_HollowSpindle", sp_prof, segs=28, axis='Y', center=bb, closed=True, col=col_drive, mat=mat_steel)

    # 2. Sculpted Right & Left Deore M6100 Crank Arms
    # Right Drive Arm points HORIZONTALLY FORWARD (3 o'clock, +X); Left Arm points BACKWARD (9 o'clock, -X)
    for side, sname, x_dir in [(-1.0, "R_Drive", +1.0), (+1.0, "L_ND", -1.0)]:
        # Path from behind BB center (-0.016) to beyond pedal axle (+0.192), curving gently outward to exact Q-factor!
        pts = common.catmull_rom([
            (bb.x - x_dir * 0.016, side * 0.068, bb.z),
            (bb.x + x_dir * 0.025, side * 0.072, bb.z),
            (bb.x + x_dir * 0.095, side * 0.078, bb.z),
            (bb.x + x_dir * 0.165, side * 0.081, bb.z),
            (bb.x + x_dir * 0.190, side * 0.081, bb.z),
        ], 6)

        def arm_radii(u):
            # init_up=(0,1,0) -> rn = LATERAL half-thickness (+Y, 13.6mm total), rb = VERTICAL half-height (39mm -> 30mm)!
            end_round = 1.0 - 0.35 * ((1.0 - min(1.0, u / 0.10))**2 + (max(0.0, (u - 0.90) / 0.10))**2)
            hz = (0.0195 - 0.0045 * u) * end_round
            hy = 0.0068 * end_round
            return (hy, hz)

        def arm_prof(u, ang, cn, sb):
            # Crisp faceted Deore rectangular-beveled profile (flat outer flank for crisp DEORE decal!)
            c_s = (abs(cn) ** 0.58) * (1.0 if cn >= 0 else -1.0)
            s_s = (abs(sb) ** 0.55) * (1.0 if sb >= 0 else -1.0)
            return c_s, s_s

        arm_obj = common.create_loft_mesh(
            f"Crank_Arm_{sname}", pts, arm_radii, segs=24,
            profile_fn=arm_prof, cap_start=True, cap_end=True,
            init_up=Vector((0, 1, 0)), uv_map=True, col=col_drive, mat=mat_crank
        )
        common.add_bevel_and_weighted_normal(arm_obj, width=0.0005, segments=2)

        # BB Hollow Ring Boss on Right Arm / Preload Star Cap + 2 Pinch Bolts on Left Arm
        if side < 0:
            ring_prof = [
                (0.0105, -0.0755),
                (0.0185, -0.0755),
                (0.0185, -0.0705),
                (0.0120, -0.0705),
                (0.0120, -0.0735),
                (0.0105, -0.0735),
            ]
            common.create_lathe_mesh("Crank_HollowRing_R", ring_prof, segs=28, axis='Y', center=bb, closed=True, col=col_drive, mat=mat_black)
        else:
            # Left arm preload cap + 2 alternating M6 pinch bolts
            common.create_cylinder_between(
                "Crank_PreloadCap_L",
                (bb.x, +0.072, bb.z), (bb.x, +0.077, bb.z),
                0.0115, 0.0115, segs=18, col=col_drive, mat=mat_black
            )
            common.instance_bolt("Bolt_CrankPinch_1", proto_m6, (bb.x - 0.014, +0.071, bb.z + 0.019), Vector((0, 0, +1)), scale=0.95, col=col_drive)
            common.instance_bolt("Bolt_CrankPinch_2", proto_m6, (bb.x - 0.025, +0.071, bb.z - 0.019), Vector((0, 0, -1)), scale=0.95, col=col_drive)

    # 3. Direct-Mount 4-Arm Asymmetric Spider + 30T Black Narrow-Wide Chainring at Y = -0.052m!
    ring_obj, r_pitch_30 = create_gear_sprocket(
        "Chainring_30T_Deore", (bb.x, bb.z), chainline_y, 30, 0.0032,
        bore_r=0.021, cutouts=4, cutout_r_in=0.026, cutout_r_out=0.049,
        col=col_drive, mat=mat_black, narrow_wide=True
    )
    # Sculpted 4-arm spider collar transitioning from right crank arm (Y=-0.068) inboard to chainring (Y=-0.052)
    for k, deg in enumerate((20.0, 110.0, 200.0, 290.0)):
        ang = math.radians(deg)
        p0 = Vector((bb.x + 0.018 * math.cos(ang), -0.066, bb.z + 0.018 * math.sin(ang)))
        p1 = Vector((bb.x + 0.036 * math.cos(ang), -0.058, bb.z + 0.036 * math.sin(ang)))
        p2 = Vector((bb.x + 0.048 * math.cos(ang), chainline_y - 0.002, bb.z + 0.048 * math.sin(ang)))
        pts = common.catmull_rom([p0, p1, p2], 4)
        arm = common.create_loft_mesh(
            f"Chainring_SpiderArm_{k}", pts,
            lambda u: (0.0038, 0.0075 * (1.1 - 0.3 * u)),
            segs=10, init_up=Vector((0, 1, 0)), col=col_drive, mat=mat_crank
        )
        # Chainring mounting bolt
        common.create_cylinder_between(
            f"Chainring_Bolt_{k}",
            (p2.x, chainline_y - 0.0045, p2.z),
            (p2.x, chainline_y + 0.0035, p2.z),
            0.0042, 0.0042, segs=14, col=col_drive, mat=mat_steel
        )

    return r_pitch_30


def build_deore_cassette_12s(anchors, col_drive, mat_silver, mat_dark_spider):
    """Shimano Deore CS-M6100 12-Speed All-Silver 10-51T Cassette on Rear Micro Spline Freehub."""
    ra = Vector(anchors["rear_axle"])
    # Exact Shimano 12-speed Micro Spline 10-51T cog progression (inner -> outer)
    cogs = [51, 45, 39, 33, 28, 24, 21, 18, 16, 14, 12, 10]
    y_start = -0.0235   # Largest 51T cog safely 4.5mm outboard of right hub flange (-0.019)
    cog_pitch = 0.00355  # Standard 12-speed 3.55mm cog center spacing

    active_idx = 5  # 6th cog = 24T (matches side_view.png horizontal-slight-slope upper chainline!)
    active_cog_info = None

    for i, n_t in enumerate(cogs):
        y_cog = y_start - i * cog_pitch
        pitch_r = (n_t * 0.0127) / (2.0 * math.pi)
        # Large cogs have pronounced triangular/trapezoidal weight-saving cutouts!
        if n_t >= 39:
            n_cut, r_in, r_out = 7, 0.028, pitch_r - 0.011
        elif n_t >= 24:
            n_cut, r_in, r_out = 6, 0.024, pitch_r - 0.009
        else:
            n_cut, r_in, r_out = 0, 0.0, 0.0
        bore = 0.0172 if n_t >= 14 else 0.0145
        _, rp = create_gear_sprocket(
            f"Cassette_Cog_{i + 1:02d}_{n_t}T", (ra.x, ra.z), y_cog, n_t,
            thickness=0.0016, bore_r=bore,
            cutouts=n_cut, cutout_r_in=r_in, cutout_r_out=r_out,
            col=col_drive, mat=mat_silver
        )
        # Spacer ring between adjacent cogs
        if i < len(cogs) - 1:
            common.create_cylinder_between(
                f"Cassette_Spacer_{i}",
                (ra.x, y_cog - 0.0008, ra.z),
                (ra.x, y_cog - cog_pitch + 0.0008, ra.z),
                0.0205, 0.0205, segs=24, col=col_drive, mat=mat_dark_spider
            )
        if i == active_idx:
            active_cog_info = (n_t, y_cog, rp)

    # Outer 12-speed Micro Spline cassette lockring
    y_lock = y_start - (len(cogs) - 1) * cog_pitch - 0.0018
    lock_prof = [
        (0.0115, y_lock + 0.001),
        (0.0178, y_lock + 0.001),
        (0.0178, y_lock - 0.0022),
        (0.0140, y_lock - 0.0032),
        (0.0115, y_lock - 0.0032),
    ]
    common.create_lathe_mesh("Cassette_Lockring", lock_prof, segs=28, axis='Y', center=(ra.x, 0.0, ra.z), closed=True, col=col_drive, mat=mat_silver)
    return active_cog_info  # (24, y_cog, r_pitch_24)


def build_deore_rd_m6100(anchors, scene, y_cog, r_cog, col_drive, proto_m5, mat_black, mat_dark, mat_steel):
    """Shimano Deore RD-M6100 SGS Shadow+ Long-Cage Rear Derailleur with Clutch Lever & Twin 13T Toothed Pulleys."""
    ra = Vector(anchors["rear_axle"])
    hanger = Vector(scene["rd_hanger_pos"])

    # Exact 13T pulley pitch radius
    r_pulley = (13 * 0.0127) / (2.0 * math.pi)  # 0.02628 m
    # Position upper guide pulley neatly under active 24T cog, and sweep SGS long cage rearward toward ~7 o'clock matching side_view.png!
    p_guide = Vector((ra.x - 0.010, y_cog, ra.z - r_cog - r_pulley - 0.011))  # (-0.446, -0.0413, 0.279)
    p_tens = Vector((ra.x - 0.042, y_cog, p_guide.z - 0.102))                 # (-0.478, -0.0413, 0.177) -> 107mm SGS cage angled ~18 deg back!

    # 1. B-Knuckle Mount & Shadow Direct Link from Hanger to Parallelogram
    common.create_cylinder_between(
        "RD_BKnuckle_Boss",
        hanger + Vector((0, +0.005, 0)), hanger + Vector((0, -0.010, 0)),
        0.0095, 0.0090, segs=20, col=col_drive, mat=mat_black
    )
    common.instance_bolt("Bolt_RD_Mount", proto_m5, hanger + Vector((0, -0.009, 0)), Vector((0, -1, 0)), scale=1.2, col=col_drive)

    # Shadow link arm curving cleanly inward & back from hanger toward P-knuckle
    p_para_top = Vector((hanger.x - 0.022, y_cog - 0.016, hanger.z - 0.012))
    link_pts = common.catmull_rom([hanger + Vector((0, -0.004, 0)), hanger.lerp(p_para_top, 0.5) + Vector((-0.008, -0.005, 0.004)), p_para_top], 4)
    common.create_loft_mesh("RD_BLink", link_pts, lambda u: (0.0075, 0.0050), segs=14, init_up=Vector((0, 0, 1)), col=col_drive, mat=mat_black)

    # 2. Angled Parallelogram Linkage Body (Outer sculpted Deore faceplate + Inner link + 4 Pivot Pins)
    p_pknuckle = Vector((p_guide.x + 0.002, y_cog - 0.012, p_guide.z + 0.014))
    for off_z, lname in [(+0.009, "OuterPlate"), (-0.009, "InnerPlate")]:
        pts_l = common.catmull_rom([
            p_para_top + Vector((0, 0, off_z)),
            p_para_top.lerp(p_pknuckle, 0.5) + Vector((0.003, -0.003 if off_z > 0 else +0.003, off_z)),
            p_pknuckle + Vector((0, 0, off_z)),
        ], 4)
        pl = common.create_loft_mesh(
            f"RD_Parallelogram_{lname}", pts_l,
            lambda u: (0.0042, 0.0085 * (0.9 + 0.2 * math.sin(u * math.pi))),
            segs=12, init_up=Vector((0, 1, 0)), col=col_drive, mat=mat_black
        )
        common.add_bevel_and_weighted_normal(pl, width=0.0004, segments=1)

    # Shift cable entry barrel adjuster seated neatly at top-rear of B-knuckle (clean Shimano Shadow+ straight-entry cable routing!)
    rd_cable_port = hanger + Vector((+0.012, -0.008, +0.012))
    common.create_cylinder_between(
        "RD_CableStop", p_para_top + Vector((+0.010, -0.004, +0.010)), rd_cable_port,
        0.0045, 0.0036, segs=12, col=col_drive, mat=mat_black
    )
    scene["rd_cable_port"] = [rd_cable_port.x, rd_cable_port.y, rd_cable_port.z]

    # 3. Shadow+ Stabilizer Clutch Drum & Gray/Black ON/OFF Clutch Switch Lever!
    common.create_cylinder_between(
        "RD_ShadowPlus_ClutchDrum",
        (p_pknuckle.x, y_cog - 0.025, p_pknuckle.z),
        (p_pknuckle.x, y_cog - 0.007, p_pknuckle.z),
        0.0135, 0.0135, segs=24, col=col_drive, mat=mat_black
    )
    clutch_pts = common.catmull_rom([
        (p_pknuckle.x + 0.004, y_cog - 0.025, p_pknuckle.z + 0.004),
        (p_pknuckle.x + 0.022, y_cog - 0.029, p_pknuckle.z + 0.018),
        (p_pknuckle.x + 0.032, y_cog - 0.028, p_pknuckle.z + 0.028),
    ], 4)
    common.create_loft_mesh(
        "RD_ClutchLever", clutch_pts,
        lambda u: (0.0045 * (1.0 - 0.25 * u), 0.0028),
        segs=10, init_up=Vector((0, 0, 1)), col=col_drive, mat=mat_dark
    )

    # 4. Twin 13-Tooth Jockey Pulleys (Upper Guide + Lower Tension)
    _, r_p_up = create_gear_sprocket(
        "RD_Pulley_Upper13T", (p_guide.x, p_guide.z), y_cog, 13,
        thickness=0.0038, bore_r=0.006, cutouts=5, cutout_r_in=0.009, cutout_r_out=0.018,
        col=col_drive, mat=mat_dark
    )
    _, r_p_lo = create_gear_sprocket(
        "RD_Pulley_Lower13T", (p_tens.x, p_tens.z), y_cog, 13,
        thickness=0.0038, bore_r=0.006, cutouts=5, cutout_r_in=0.009, cutout_r_out=0.018,
        col=col_drive, mat=mat_dark
    )

    # 5. Long SGS Inner & Outer Derailleur Cage Plates straddling pulleys & chain cleanly (Y = y_cog ± 0.0072m!)
    for side_y, cname in [(-1.0, "Outer"), (+1.0, "Inner")]:
        yc = y_cog + side_y * 0.0075
        bm = bmesh.new()
        # Contoured sporty SGS cage silhouette connecting upper guide & lower tension pulleys
        outline = [
            (p_guide.x - 0.017, p_guide.z + 0.016),
            (p_guide.x + 0.017, p_guide.z + 0.014),
            (p_guide.x + 0.013, p_guide.z - 0.030),
            (p_tens.x + 0.016,  p_tens.z + 0.012),
            (p_tens.x + 0.015,  p_tens.z - 0.017),
            (p_tens.x - 0.015,  p_tens.z - 0.017),
            (p_tens.x - 0.016,  p_tens.z + 0.015),
            (p_guide.x - 0.012, p_guide.z - 0.032),
        ]
        v0 = [bm.verts.new((px, yc - 0.0013, pz)) for px, pz in outline]
        v1 = [bm.verts.new((px, yc + 0.0013, pz)) for px, pz in outline]
        bm.faces.new(list(reversed(v0)))
        bm.faces.new(v1)
        for k in range(len(outline)):
            kn = (k + 1) % len(outline)
            bm.faces.new((v0[k], v0[kn], v1[kn], v1[k]))
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        me = bpy.data.meshes.new(f"RD_SGS_Cage_{cname}")
        bm.to_mesh(me)
        bm.free()
        common.set_smooth(me)
        obj = bpy.data.objects.new(me.name, me)
        col_drive.objects.link(obj)
        common.assign_material(obj, mat_black)
        common.add_bevel_and_weighted_normal(obj, width=0.0004, segments=1)

    # Pulley M5 stainless pivot bolts
    common.instance_bolt("Bolt_RD_GuidePulley", proto_m5, (p_guide.x, y_cog - 0.009, p_guide.z), Vector((0, -1, 0)), scale=0.88, col=col_drive)
    common.instance_bolt("Bolt_RD_TensPulley", proto_m5, (p_tens.x, y_cog - 0.009, p_tens.z), Vector((0, -1, 0)), scale=0.88, col=col_drive)

    return p_guide, p_tens, r_p_up


def tangent_segment_2d(c1, r1, s1, c2, r2, s2):
    """Exact common tangent between circle (c1, r1, spin s1 in {+1 CCW, -1 CW}) and (c2, r2, spin s2).
    Returns (angle1, angle2) in standard math radians where radius vector is (cos a, sin a)."""
    dx = c2[0] - c1[0]
    dz = c2[1] - c1[1]
    d = math.hypot(dx, dz)
    base = math.atan2(dz, dx)
    # Outward normal at tangent point satisfies: n . (c2 - c1) = r1*s1_eff - r2*s2_eff
    # Tangent direction t is perpendicular to n: for spin s (+1=CCW, -1=CW), t = (-s*n_z, s*n_x)
    # Wait: let's solve directly: at tangent point p1 = c1 + r1*n1, p2 = c2 + r2*n2
    # Unit tangent u = (p2 - p1)/|p2 - p1|. For spin s (+1 CCW means center is to the LEFT of u -> n = (u_z, -u_x)*s?):
    # Check: if u = (1, 0) (going +X), CCW center is ABOVE (+Z), so radial vector from center to point is (0, -1) = -s*( -u_z, u_x ) = (u_z, -u_x) for s=+1!
    # Therefore n_i = s_i * (u_z, -u_x)!
    # Let phi = angle of u: u = (cos phi, sin phi), then n_i = s_i * (sin phi, -cos phi)
    # (p2 - p1) . (sin phi, -cos phi) = 0 => (c2 - c1).(sin phi, -cos phi) + (r2*s2 - r1*s1) = 0
    # => d * sin(phi - base) = r1*s1 - r2*s2
    val = (r1 * s1 - r2 * s2) / max(1e-6, d)
    val = max(-0.999, min(0.999, val))
    phi = base + math.asin(val)
    # Radial angles: n_i = s_i * (sin phi, -cos phi)
    n1x, n1z = s1 * math.sin(phi), -s1 * math.cos(phi)
    n2x, n2z = s2 * math.sin(phi), -s2 * math.cos(phi)
    a1 = math.atan2(n1z, n1x)
    a2 = math.atan2(n2z, n2x)
    return a1, a2


def sample_arc_2d(c, r, a_start, a_end, spin, step_arc=0.003):
    """Sample circular arc from a_start to a_end following spin (+1=CCW increasing angle, -1=CW decreasing angle)."""
    da = (a_end - a_start) % (2.0 * math.pi)
    if spin < 0:
        da = da - 2.0 * math.pi  # negative angle delta
        if abs(da) < 1e-6:
            da = 0.0
    arc_len = abs(da) * r
    n_steps = max(2, int(math.ceil(arc_len / step_arc)))
    pts = []
    for k in range(n_steps):
        t = k / float(n_steps)
        ang = a_start + da * t
        pts.append((c[0] + r * math.cos(ang), c[1] + r * math.sin(ang)))
    return pts


def create_chain_link_prototypes(col_proto, mat_chain, mat_pin):
    """Create detailed 12-speed Outer Link and Inner Link + Roller prototypes (local +X = chain travel, +Y = lateral, +Z = radial)."""
    pitch = 0.0127
    half_p = pitch * 0.5

    def add_figure8_plate(bm, y_center, plate_thick, plate_h):
        # Authentic hourglass figure-8 chain plate profile (19.5mm long x 8.0mm tall waisted to 5.6mm)
        profile_xz = [
            (-half_p - 0.0038, 0.0),
            (-half_p - 0.0028, +plate_h * 0.48),
            (-half_p + 0.0022, +plate_h * 0.48),
            (0.0,              +plate_h * 0.34),
            (+half_p - 0.0022, +plate_h * 0.48),
            (+half_p + 0.0028, +plate_h * 0.48),
            (+half_p + 0.0038, 0.0),
            (+half_p + 0.0028, -plate_h * 0.48),
            (+half_p - 0.0022, -plate_h * 0.48),
            (0.0,              -plate_h * 0.34),
            (-half_p + 0.0022, -plate_h * 0.48),
            (-half_p - 0.0028, -plate_h * 0.48),
        ]
        ht = plate_thick * 0.5
        v0 = [bm.verts.new((px, y_center - ht, pz)) for px, pz in profile_xz]
        v1 = [bm.verts.new((px, y_center + ht, pz)) for px, pz in profile_xz]
        bm.faces.new(list(reversed(v0)))
        bm.faces.new(v1)
        for k in range(len(profile_xz)):
            kn = (k + 1) % len(profile_xz)
            bm.faces.new((v0[k], v0[kn], v1[kn], v1[k]))

    # 1. Outer Link Prototype (centered between pin -half_p and pin +half_p!)
    bm_out = bmesh.new()
    add_figure8_plate(bm_out, -0.0024, 0.00085, 0.0080)
    add_figure8_plate(bm_out, +0.0024, 0.00085, 0.0080)
    # Twin recessed chromized steel pins at ±half_p
    for sx in (-half_p, +half_p):
        m_pin = Matrix.Translation((sx, 0.0, 0.0)) @ Matrix.Rotation(math.radians(90.0), 4, 'X')
        bmesh.ops.create_cone(bm_out, cap_ends=True, cap_tris=False, segments=12,
                              radius1=0.0018, radius2=0.0018, depth=0.0058, matrix=m_pin)
    bmesh.ops.recalc_face_normals(bm_out, faces=bm_out.faces)
    me_out = bpy.data.meshes.new("Proto_ChainOuterLink")
    bm_out.to_mesh(me_out)
    bm_out.free()
    common.set_smooth(me_out)
    p_out = bpy.data.objects.new("Proto_ChainOuterLink", me_out)
    col_proto.objects.link(p_out)
    common.assign_material(p_out, mat_chain)
    p_out.hide_viewport = True
    p_out.hide_render = True

    # 2. Inner Link + Rollers Prototype
    bm_in = bmesh.new()
    add_figure8_plate(bm_in, -0.00155, 0.00075, 0.0074)
    add_figure8_plate(bm_in, +0.00155, 0.00075, 0.0074)
    # Twin hardened steel chain rollers at ±half_p (7.6mm OD seating smoothly in sprocket valleys!)
    for sx in (-half_p, +half_p):
        m_rol = Matrix.Translation((sx, 0.0, 0.0)) @ Matrix.Rotation(math.radians(90.0), 4, 'X')
        bmesh.ops.create_cone(bm_in, cap_ends=True, cap_tris=False, segments=14,
                              radius1=0.00375, radius2=0.00375, depth=0.0023, matrix=m_rol)
    bmesh.ops.recalc_face_normals(bm_in, faces=bm_in.faces)
    me_in = bpy.data.meshes.new("Proto_ChainInnerLink")
    bm_in.to_mesh(me_in)
    bm_in.free()
    common.set_smooth(me_in)
    p_in = bpy.data.objects.new("Proto_ChainInnerLink", me_in)
    col_proto.objects.link(p_in)
    common.assign_material(p_in, mat_pin)
    p_in.hide_viewport = True
    p_in.hide_render = True

    return p_out, p_in


def build_closed_12s_chain_gn(bb, ra, r_front, y_front, r_rear, y_rear, p_guide, p_tens, r_pulley,
                              col_proto, col_drive, mat_chain, mat_pin):
    """Compute exact closed tangent path around 30T ring -> 24T cog -> upper 13T -> lower 13T and GN-instance all 12.7mm links!"""
    # Seat chain rollers DEEP into sprocket tooth valleys (-2.2mm radial seating -> zero air gap on 30T, 24T, & 13T pulleys!)
    r_front = r_front - 0.0022
    r_rear = r_rear - 0.0020
    r_pulley = r_pulley - 0.0024

    c1 = (bb.x, bb.z)             # Front 30T (CW: spin = -1)
    c2 = (ra.x, ra.z)             # Rear 24T  (CW: spin = -1)
    c3 = (p_guide.x, p_guide.z)   # Upper 13T Guide Pulley (CCW: spin = +1, S-wrap front!)
    c4 = (p_tens.x, p_tens.z)     # Lower 13T Tension Pulley (CW: spin = -1)

    # Exact tangent pairs along the chain loop:
    # 1. C1 (CW, -1) -> C2 (CW, -1): upper span (Wait: upper span goes RIGHT-to-LEFT -X! Let's check spin!
    #    On a bike driven forward, chainring rotates CLOCKWISE (-1) when viewed from -Y!
    #    Wait: from -Y looking toward +Y, +X is RIGHT and +Z is UP.
    #    Clockwise rotation means TOP moves to the RIGHT (+X)! So chain moves C2(top) -> C1(top) (+X)!
    #    Let's trace in travel direction (forward pedaling direction):
    #    C2 (CW=-1, top) -> C1 (CW=-1, top) -> wrap C1 front CW -> C1 (bottom) -> C4 (CW=-1, bottom) -> wrap C4 back CW -> C3 (CCW=+1, front) -> wrap C3 front CCW -> C2 (CW=-1, bottom-back) -> wrap C2 back CW!
    #    Verify tangent_segment_2d convention: u=(1,0) (+X) has n = s*(0, -1). For top of circle (n = (0, +1)), we need s = -1! YES!!
    a2_top, a1_top = tangent_segment_2d(c2, r_rear, -1, c1, r_front, -1)
    a1_bot, a4_bot = tangent_segment_2d(c1, r_front, -1, c4, r_pulley, -1)
    a4_up,  a3_lo  = tangent_segment_2d(c4, r_pulley, -1, c3, r_pulley, +1)
    a3_hi,  a2_lo  = tangent_segment_2d(c3, r_pulley, +1, c2, r_rear, -1)

    # Assemble dense closed 2D polyline in exact chain travel order
    loop_2d = []
    # Arc on C1 (front chainring, CW from a1_top to a1_bot)
    loop_2d.extend(sample_arc_2d(c1, r_front, a1_top, a1_bot, -1))
    # Lower straight span C1 -> C4 (sampled finely for smooth Y interpolation)
    p_s1 = (c1[0] + r_front * math.cos(a1_bot), c1[1] + r_front * math.sin(a1_bot))
    p_e1 = (c4[0] + r_pulley * math.cos(a4_bot), c4[1] + r_pulley * math.sin(a4_bot))
    for k in range(40):
        t = k / 40.0
        loop_2d.append((p_s1[0] * (1 - t) + p_e1[0] * t, p_s1[1] * (1 - t) + p_e1[1] * t))
    # Arc on C4 (lower tension pulley, CW from a4_bot to a4_up)
    loop_2d.extend(sample_arc_2d(c4, r_pulley, a4_bot, a4_up, -1))
    # Short internal span C4 -> C3
    p_s2 = (c4[0] + r_pulley * math.cos(a4_up), c4[1] + r_pulley * math.sin(a4_up))
    p_e2 = (c3[0] + r_pulley * math.cos(a3_lo), c3[1] + r_pulley * math.sin(a3_lo))
    for k in range(12):
        t = k / 12.0
        loop_2d.append((p_s2[0] * (1 - t) + p_e2[0] * t, p_s2[1] * (1 - t) + p_e2[1] * t))
    # Arc on C3 (upper guide pulley, CCW from a3_lo to a3_hi)
    loop_2d.extend(sample_arc_2d(c3, r_pulley, a3_lo, a3_hi, +1))
    # Short internal span C3 -> C2
    p_s3 = (c3[0] + r_pulley * math.cos(a3_hi), c3[1] + r_pulley * math.sin(a3_hi))
    p_e3 = (c2[0] + r_rear * math.cos(a2_lo), c2[1] + r_rear * math.sin(a2_lo))
    for k in range(10):
        t = k / 10.0
        loop_2d.append((p_s3[0] * (1 - t) + p_e3[0] * t, p_s3[1] * (1 - t) + p_e3[1] * t))
    # Arc on C2 (rear 24T cog, CW from a2_lo to a2_top)
    loop_2d.extend(sample_arc_2d(c2, r_rear, a2_lo, a2_top, -1))
    # Upper straight span C2 -> C1
    p_s4 = (c2[0] + r_rear * math.cos(a2_top), c2[1] + r_rear * math.sin(a2_top))
    p_e4 = (c1[0] + r_front * math.cos(a1_top), c1[1] + r_front * math.sin(a1_top))
    for k in range(40):
        t = k / 40.0
        loop_2d.append((p_s4[0] * (1 - t) + p_e4[0] * t, p_s4[1] * (1 - t) + p_e4[1] * t))

    # Map smooth 3D Y coordinate along X (chainline Y=-0.052 on front ring -> Y=y_rear on rear cog & pulleys!)
    loop_3d = []
    for x, z in loop_2d:
        # Smooth lateral transition across the free spans between x = ra.x and x = bb.x
        tx = max(0.0, min(1.0, (x - ra.x) / max(1e-6, bb.x - ra.x)))
        y = y_rear * (1.0 - tx) + y_front * tx
        loop_3d.append(Vector((x, y, z)))

    # Compute closed cumulative arc length
    n_v = len(loop_3d)
    cum = [0.0]
    for i in range(n_v):
        nxt = loop_3d[(i + 1) % n_v]
        cum.append(cum[-1] + (nxt - loop_3d[i]).length)
    total_len = cum[-1]

    # Exact even number of 12.7mm links so Outer/Inner alternate seamlessly!
    n_links = max(20, int(round(total_len / 0.0127)))
    if n_links % 2 != 0:
        n_links += 1
    actual_pitch = total_len / n_links

    def eval_loop(s):
        s = s % total_len
        # Binary search in cum
        lo, hi = 0, n_v
        while lo + 1 < hi:
            mid = (lo + hi) // 2
            if cum[mid] <= s:
                lo = mid
            else:
                hi = mid
        seg_l = max(1e-8, cum[lo + 1] - cum[lo])
        t = (s - cum[lo]) / seg_l
        return loop_3d[lo].lerp(loop_3d[(lo + 1) % n_v], t)

    # Evaluate exact pin positions P[0..n_links-1]; link i spans P[i] -> P[i+1]
    pins = [eval_loop(i * actual_pitch) for i in range(n_links)]

    out_pts, out_rots, out_scls = [], [], []
    in_pts, in_rots, in_scls = [], [], []
    scale_x = actual_pitch / 0.0127

    for i in range(n_links):
        p0 = pins[i]
        p1 = pins[(i + 1) % n_links]
        mid = 0.5 * (p0 + p1)
        dx = (p1 - p0).normalized()
        # Local +Y stays nearly global +Y, local +Z = dx x dy
        dy_approx = Vector((0.0, 1.0, 0.0))
        dz = dx.cross(dy_approx).normalized()
        dy = dz.cross(dx).normalized()
        rot_m = Matrix((
            (dx.x, dy.x, dz.x),
            (dx.y, dy.y, dz.y),
            (dx.z, dy.z, dz.z),
        ))
        eul = rot_m.to_euler('XYZ')
        if i % 2 == 0:
            out_pts.append(mid)
            out_rots.append((eul.x, eul.y, eul.z))
            out_scls.append((scale_x, 1.0, 1.0))
        else:
            in_pts.append(mid)
            in_rots.append((eul.x, eul.y, eul.z))
            in_scls.append((scale_x, 1.0, 1.0))

    proto_out, proto_in = create_chain_link_prototypes(col_proto, mat_chain, mat_pin)
    common.build_gn_instancer("Chain_12s_OuterLinks_GN", out_pts, out_rots, out_scls, proto_out, col_drive)
    common.build_gn_instancer("Chain_12s_InnerLinks_GN", in_pts, in_rots, in_scls, proto_in, col_drive)
    print(f"[STAGE 5] Closed 12-speed chain built: {n_links} GN-instanced links (pitch={actual_pitch*1000:.2f}mm, loop={total_len*1000:.1f}mm)")


def build_deore_shifter(scene, col_drive, proto_m5, mat_black, mat_dark):
    """Shimano Deore SL-M6100 12-Speed Right Trigger Shifter (-Y handlebar side)."""
    p_bar = Vector(scene["bar_shifter_R"])
    t_out = Vector(scene["bar_tan_R"])
    if t_out.y > 0:
        t_out = -t_out  # Points toward right grip (-Y)
    t_in = -t_out
    u_fwd = Vector((0.88, 0.12, -0.45)).normalized()
    u_dn = Vector((0.0, 0.0, -1.0))

    # Split bar clamp
    common.create_cylinder_between(
        "Shifter_Clamp_R",
        p_bar - t_out * 0.0065, p_bar + t_out * 0.0065,
        0.0145, 0.0145, segs=20, col=col_drive, mat=mat_black
    )
    common.instance_bolt("Bolt_ShifterClamp", proto_m5, p_bar - u_fwd * 0.015, -u_fwd, scale=0.80, col=col_drive)

    # Shifter main pod housing tucked sleekly underneath the bar
    p_pod0 = p_bar + Vector((0.004, 0.004, -0.022))
    p_pod1 = p_pod0 + t_in * 0.036 + Vector((0.008, 0.0, -0.004))
    pod = common.create_loft_mesh(
        "Shifter_M6100_Body", [p_pod0, p_pod0.lerp(p_pod1, 0.5), p_pod1],
        lambda u: (0.0145 * (1.0 - 0.15 * u), 0.0165 * (1.0 - 0.12 * u)),
        segs=16,
        profile_fn=lambda u, ang, cn, sb: ((abs(cn)**0.62) * (1 if cn >= 0 else -1), (abs(sb)**0.62) * (1 if sb >= 0 else -1)),
        init_up=Vector((0, 0, 1)), col=col_drive, mat=mat_black
    )
    common.add_bevel_and_weighted_normal(pod, width=0.0005, segments=2)

    # Lower thumb upshift paddle (sweeping toward rider/thumb)
    p_th = common.catmull_rom([
        p_pod0 + Vector((-0.006, 0.0, -0.010)),
        p_pod0 + Vector((-0.024, -0.016, -0.018)),
        p_pod0 + Vector((-0.036, -0.030, -0.022)),
    ], 4)
    common.create_loft_mesh("Shifter_ThumbPaddle", p_th, lambda u: (0.0025, 0.0055), segs=10, init_up=Vector((0, 0, 1)), col=col_drive, mat=mat_dark)

    # Upper index-finger release trigger
    p_tr = common.catmull_rom([
        p_pod0 + Vector((0.008, -0.004, -0.004)),
        p_pod0 + Vector((0.022, -0.020, -0.010)),
        p_pod0 + Vector((0.030, -0.034, -0.012)),
    ], 4)
    common.create_loft_mesh("Shifter_ReleaseTrigger", p_tr, lambda u: (0.0022, 0.0048), segs=10, init_up=Vector((0, 0, 1)), col=col_drive, mat=mat_black)

    # Barrel adjuster cable exit on inboard front of shifter pod
    p_exit = p_pod1 + t_in * 0.016 + Vector((0.008, 0.0, 0.002))
    common.create_cylinder_between("Shifter_BarrelAdjuster", p_pod1, p_exit, 0.0046, 0.0038, segs=12, col=col_drive, mat=mat_dark)
    scene["shifter_cable_exit"] = [p_exit.x, p_exit.y, p_exit.z]


def build_cables_and_hoses(anchors, scene, col_cables, mat_cable, mat_steel):
    """Smooth natural Bezier hydraulic hoses & shift cable routing into DownTube internal ports & under-BB exit!"""
    ht_top = Vector(anchors["head_tube_top"])
    ht_bot = Vector(anchors["head_tube_bottom"])
    fc = Vector(anchors["fork_crown"])
    bb = Vector(anchors["bb_center"])
    ra = Vector(anchors["rear_axle"])

    p_lev_L = Vector(scene["lever_hose_L"])
    p_lev_R = Vector(scene["lever_hose_R"])
    p_sh_R = Vector(scene["shifter_cable_exit"])
    p_dt_L = Vector(scene["dt_port_L"])
    p_dt_R = Vector(scene["dt_port_R"])
    p_bb_exit = Vector(scene["bb_cable_exit"])
    p_cal_F = Vector(scene["caliper_hose_front"])
    p_cal_R = Vector(scene["caliper_hose_rear"])
    p_rd_port = Vector(scene["rd_cable_port"])

    # 1. Front Hydraulic Brake Hose: Left Lever (+Y) -> taut graceful arc ahead of HT -> behind fork crown -> +Y fork leg -> Front MT200 Caliper!
    front_hose_ctrl = [
        p_lev_L,
        p_lev_L + Vector((0.048, -0.040, -0.015)),
        Vector((ht_top.x + 0.115, +0.055, ht_top.z - 0.012)),
        Vector((ht_bot.x + 0.058, +0.052, ht_bot.z + 0.025)),
        Vector((fc.x + 0.042, +0.054, fc.z - 0.080)),
        Vector((fc.x + 0.092, +0.056, fc.z - 0.205)),
        Vector((p_cal_F.x - 0.012, +0.052, p_cal_F.z + 0.090)),
        p_cal_F + Vector((-0.004, +0.012, +0.026)),
        p_cal_F,
    ]
    pts_f = common.catmull_rom(front_hose_ctrl, samples_per_seg=8)
    common.create_loft_mesh("Cable_FrontBrakeHose", pts_f, lambda u: (0.0024, 0.0024), segs=12, init_up=Vector((0, 0, 1)), col=col_cables, mat=mat_cable)

    # 2. Rear Hydraulic Brake Hose (Front Segment): Taut sweeping arc matching side_view.png -> enters Left (+Y) DownTube Internal Port!
    rear_brake_front_ctrl = [
        p_lev_R,
        p_lev_R + Vector((0.050, +0.052, -0.015)),
        Vector((ht_top.x + 0.125, +0.028, ht_top.z - 0.026)),
        Vector((ht_bot.x + 0.064, +0.046, ht_bot.z + 0.022)),
        Vector((p_dt_L.x + 0.036, +0.036, p_dt_L.z + 0.020)),
        p_dt_L + Vector((0.008, +0.008, 0.004)),
        p_dt_L + Vector((-0.008, -0.004, -0.008)),
    ]
    pts_rbf = common.catmull_rom(rear_brake_front_ctrl, samples_per_seg=8)
    common.create_loft_mesh("Cable_RearBrakeHose_Front", pts_rbf, lambda u: (0.0024, 0.0024), segs=12, init_up=Vector((0, 0, 1)), col=col_cables, mat=mat_cable)

    # Rear Hydraulic Brake Hose (Rear Segment): Low & sleek right along +Y chainstay directly into Rear Inboard MT200 Caliper (no tall hump!)
    rear_brake_back_ctrl = [
        p_bb_exit + Vector((0.006, +0.010, +0.004)),
        p_bb_exit + Vector((-0.032, +0.034, +0.002)),
        Vector((-0.145, +0.056, bb.z + 0.004)),
        Vector((-0.240, +0.062, bb.z + 0.018)),
        p_cal_R + Vector((0.042, +0.006, -0.004)),
        p_cal_R + Vector((0.014, +0.002, +0.000)),
        p_cal_R,
    ]
    pts_rbb = common.catmull_rom(rear_brake_back_ctrl, samples_per_seg=8)
    common.create_loft_mesh("Cable_RearBrakeHose_Rear", pts_rbb, lambda u: (0.0024, 0.0024), segs=12, init_up=Vector((0, 0, 1)), col=col_cables, mat=mat_cable)

    # 3. Rear 12-Speed Shift Housing (Front Segment): Taut parallel arc matching side_view.png -> enters Right (-Y) DownTube Internal Port!
    shift_front_ctrl = [
        p_sh_R,
        p_sh_R + Vector((0.052, +0.042, -0.015)),
        Vector((ht_top.x + 0.118, -0.024, ht_top.z - 0.036)),
        Vector((ht_bot.x + 0.058, -0.044, ht_bot.z + 0.012)),
        Vector((p_dt_R.x + 0.034, -0.036, p_dt_R.z + 0.018)),
        p_dt_R + Vector((0.008, -0.008, 0.004)),
        p_dt_R + Vector((-0.008, +0.004, -0.008)),
    ]
    pts_sf = common.catmull_rom(shift_front_ctrl, samples_per_seg=8)
    common.create_loft_mesh("Cable_ShiftHousing_Front", pts_sf, lambda u: (0.0021, 0.0021), segs=12, init_up=Vector((0, 0, 1)), col=col_cables, mat=mat_cable)

    # Rear Shift Housing (Rear Segment): Hugs underside of drive-side (-Y) chainstay smoothly straight into Shadow+ RD-M6100 cable stop!
    shift_back_ctrl = [
        p_bb_exit + Vector((0.006, -0.010, +0.004)),
        Vector((-0.055, -0.032, bb.z - 0.016)),
        Vector((-0.155, -0.052, bb.z - 0.002)),
        Vector((-0.285, -0.065, bb.z + 0.018)),
        Vector((ra.x + 0.060, -0.072, ra.z - 0.016)),
        p_rd_port + Vector((+0.018, -0.004, -0.004)),
        p_rd_port,
    ]
    pts_sb = common.catmull_rom(shift_back_ctrl, samples_per_seg=8)
    common.create_loft_mesh("Cable_ShiftHousing_Rear", pts_sb, lambda u: (0.0021, 0.0021), segs=12, init_up=Vector((0, 0, 1)), col=col_cables, mat=mat_cable)


def run(render_checks=True):
    common.open_checkpoint(4)
    scene = bpy.context.scene
    geo = common.load_geo()
    anchors = geo["anchors_world_m"]
    dims = geo["y_axis_widths_and_diameters_m"]

    col_proto = common.ensure_collection("00_Prototypes")
    col_drive = common.ensure_collection("05_Drivetrain_Deore12s")
    col_cables = common.ensure_collection("05_Cables_Hoses")

    mat_black = common.get_or_create_material("Mat_BlackAnodized", (0.045, 0.048, 0.052, 1.0), metallic=0.82, roughness=0.28)
    mat_crank = common.get_or_create_material("Mat_DeoreCrank", (0.065, 0.068, 0.074, 1.0), metallic=0.86, roughness=0.26)
    mat_dark = common.get_or_create_material("Mat_DarkGunmetal", (0.12, 0.125, 0.135, 1.0), metallic=0.72, roughness=0.34)
    mat_silver = common.get_or_create_material("Mat_CassetteSilver", (0.78, 0.80, 0.82, 1.0), metallic=0.96, roughness=0.20)
    mat_steel = common.get_or_create_material("Mat_StainlessSteel", (0.78, 0.80, 0.82, 1.0), metallic=0.96, roughness=0.18)
    mat_chain = common.get_or_create_material("Mat_ChainSilver", (0.66, 0.68, 0.71, 1.0), metallic=0.94, roughness=0.22)
    mat_cable = common.get_or_create_material("Mat_CableHousing", (0.032, 0.034, 0.038, 1.0), metallic=0.05, roughness=0.35, coat_weight=0.45)

    proto_m5 = common.create_bolt_prototype("Proto_M5_Bolt", head_r=0.0042, head_h=0.0042, shaft_r=0.0025, shaft_h=0.010, mat=mat_steel, col=col_proto)
    proto_m6 = common.create_bolt_prototype("Proto_M6_Bolt", head_r=0.0050, head_h=0.0048, shaft_r=0.0030, shaft_h=0.012, mat=mat_steel, col=col_proto)

    r_front = build_deore_crankset(anchors, dims, col_drive, proto_m6, mat_crank, mat_black, mat_steel)
    n_act, y_cog, r_rear = build_deore_cassette_12s(anchors, col_drive, mat_silver, mat_dark)
    p_guide, p_tens, r_pulley = build_deore_rd_m6100(anchors, scene, y_cog, r_rear, col_drive, proto_m5, mat_black, mat_dark, mat_steel)

    build_closed_12s_chain_gn(
        Vector(anchors["bb_center"]), Vector(anchors["rear_axle"]),
        r_front, dims["chainline_y_offset"], r_rear, y_cog,
        p_guide, p_tens, r_pulley,
        col_proto, col_drive, mat_chain, mat_steel
    )
    build_deore_shifter(scene, col_drive, proto_m5, mat_black, mat_dark)
    build_cables_and_hoses(anchors, scene, col_cables, mat_cable, mat_steel)

    common.save_checkpoint(5)
    print(f"[STAGE 5] Deore M6100 1x12 Drivetrain (active {n_act}T cog) & Cables complete.")

    if render_checks:
        os.makedirs(common.CHECKS_DIR, exist_ok=True)
        # Visual Self-Check 2A: Full Orthographic Side Overlay against refs/side_view.png
        common.render_side_overlay_image(
            os.path.join(common.CHECKS_DIR, "check_s5_side_overlay.png"),
            samples=20, width=1200, height=706, mode='overlay'
        )
        # Visual Self-Check 2B: Drivetrain Macro (Full Crankset, 30T, 10-51T Cassette, RD-M6100, Chain)
        common.render_camera_shot(
            os.path.join(common.CHECKS_DIR, "check_s5_drivetrain.png"),
            cam_loc=(-0.15, -0.98, 0.32),
            target_loc=(-0.18, -0.04, 0.30),
            lens=54.0, samples=28, width=1200, height=850
        )
        # Visual Self-Check 2C: Front Disc Brake Macro (Judy Fork + 160mm RT10 Rotor + BR-MT200 Caliper)
        common.render_camera_shot(
            os.path.join(common.CHECKS_DIR, "check_s5_front_brake.png"),
            cam_loc=(0.48, +0.46, 0.42),
            target_loc=(0.61, +0.04, 0.40),
            lens=68.0, samples=28, width=1200, height=850
        )


if __name__ == "__main__":
    run(render_checks=True)
