import os
import sys
import math
import bpy
import bmesh
from mathutils import Vector, Matrix, Euler

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
if SCRIPT_DIR not in sys.path:
    sys.path.insert(0, SCRIPT_DIR)

import common


def build_rim(name, center, dims, col, mat_rim):
    """Double-wall MERIDA CC 29\" alloy rim (BSD 622mm, sleek 14.5mm visible XC profile matching side_view.png!)."""
    r_bsd = 0.3125
    r_lip = 0.3180
    r_bed = 0.3035  # Matches photo inner rim silhouette to ~1mm!
    w_out = dims["rim_outer_width"] * 0.5  # 0.0115 m
    w_in = dims["rim_inner_width"] * 0.5   # 0.0085 m

    # True double-wall clincher cross-section with crisp tire bead hook step
    profile = [
        (r_lip, -w_out),
        (r_lip, -w_in),
        (r_bsd, -w_in),
        (r_bsd - 0.0030, -w_in * 0.65),
        (r_bsd - 0.0030, +w_in * 0.65),
        (r_bsd, +w_in),
        (r_lip, +w_in),
        (r_lip, +w_out),
        (r_lip - 0.0035, +w_out),
        (r_bed + 0.0035, +w_out * 0.72),
        (r_bed, +w_out * 0.36),
        (r_bed, -w_out * 0.36),
        (r_bed + 0.0035, -w_out * 0.72),
        (r_lip - 0.0035, -w_out),
    ]
    obj = common.create_lathe_mesh(name, profile, segs=96, axis='Y', center=center, closed=True, col=col, mat=mat_rim)
    common.add_bevel_and_weighted_normal(obj, width=0.0003, segments=2, angle_deg=32.0)
    return obj


def build_tire_carcass(name, center, dims, tire_r, col, mat_tire):
    """Smooth 29x2.2\" MTB tire casing (carcass crown 4.5mm under outer tread tip R=0.365m)."""
    r_bead = 0.3135
    r_crown = tire_r - 0.0045  # 0.3605 m (tread knobs add 4.5mm -> exact 0.3650m!)
    half_w = dims["tire_width"] * 0.5  # 0.0275 m
    r_mid = 0.5 * (r_bead + r_crown) + 0.002

    # Smooth 18-point rounded MTB casing profile from -bead over crown to +bead
    profile = []
    n_arc = 20
    for i in range(n_arc + 1):
        t = i / float(n_arc)  # 0..1 from -Y bead to +Y bead
        ang = -math.pi * 0.5 + t * math.pi  # -pi/2 .. +pi/2
        if i == 0:
            profile.append((r_bead, -0.0095))
        elif i == n_arc:
            profile.append((r_bead, +0.0095))
        else:
            # Slightly flattened crown, rounded sidewalls
            s = math.sin(ang)  # -1..+1 (lateral)
            c = math.cos(ang)  # 0..1..0 (radial)
            y = half_w * (abs(s) ** 0.88) * (1.0 if s >= 0 else -1.0)
            r = r_bead + (r_crown - r_bead) * (c ** 0.72)
            profile.append((r, y))
    # Close along rim bead bed
    profile.append((r_bead - 0.001, 0.0080))
    profile.append((r_bead - 0.001, -0.0080))

    obj = common.create_lathe_mesh(
        name, profile, segs=96, axis='Y', center=center,
        closed=True, col=col, mat=mat_tire, uv_polar=True
    )
    return obj


def create_tread_cluster_prototype(col_proto, mat_tire):
    """Create a realistic MERIDA K1080 multi-row MTB tread cluster prototype (local +Z = radial out, +X = tangent, Y = lateral)."""
    existing = bpy.data.objects.get("Proto_TireTreadCluster")
    if existing is not None:
        return existing

    bm = bmesh.new()

    def add_knob(cx, cy, cz, lx, ly, hz, yaw_deg=0.0, roll_deg=0.0, taper=0.76, ramp=0.0):
        """Add a sculpted ramped/beveled rubber lug block."""
        verts_bot = [
            Vector((-lx * 0.5, -ly * 0.5, 0.0)),
            Vector((+lx * 0.5, -ly * 0.5, 0.0)),
            Vector((+lx * 0.5, +ly * 0.5, 0.0)),
            Vector((-lx * 0.5, +ly * 0.5, 0.0)),
        ]
        verts_top = [
            Vector((-lx * 0.5 * taper, -ly * 0.5 * taper, hz * (1.0 - ramp))),
            Vector((+lx * 0.5 * taper, -ly * 0.5 * taper, hz)),
            Vector((+lx * 0.5 * taper, +ly * 0.5 * taper, hz)),
            Vector((-lx * 0.5 * taper, +ly * 0.5 * taper, hz * (1.0 - ramp))),
        ]
        rot = Euler((math.radians(roll_deg), 0.0, math.radians(yaw_deg)), 'XYZ').to_matrix()
        offset = Vector((cx, cy, cz))
        bvs = [bm.verts.new(offset + rot @ v) for v in verts_bot]
        tvs = [bm.verts.new(offset + rot @ v) for v in verts_top]
        bm.faces.new((bvs[3], bvs[2], bvs[1], bvs[0]))
        bm.faces.new((tvs[0], tvs[1], tvs[2], tvs[3]))
        for k in range(4):
            kn = (k + 1) % 4
            bm.faces.new((bvs[k], bvs[kn], tvs[kn], tvs[k]))

    # Pitch spacing for 60 clusters around R=0.360m -> ~37.7mm arc per cluster
    # Centerline ramped fast-rolling XC blocks (double-row staggered)
    add_knob(-0.0085, -0.0038, -0.0012, 0.0115, 0.0055, 0.0057, yaw_deg=12.0, taper=0.74, ramp=0.22)
    add_knob(-0.0085, +0.0038, -0.0012, 0.0115, 0.0055, 0.0057, yaw_deg=-12.0, taper=0.74, ramp=0.22)
    add_knob(+0.0105,  0.0000, -0.0012, 0.0120, 0.0085, 0.0057, yaw_deg=0.0, taper=0.72, ramp=0.18)

    # Intermediate transition knobs
    add_knob(+0.0005, -0.0135, -0.0038, 0.0110, 0.0068, 0.0058, yaw_deg=-22.0, roll_deg=-16.0, taper=0.72)
    add_knob(+0.0005, +0.0135, -0.0038, 0.0110, 0.0068, 0.0058, yaw_deg=+22.0, roll_deg=+16.0, taper=0.72)

    # Aggressive staggered cornering shoulder lugs (left & right sidewalls)
    add_knob(-0.0095, -0.0215, -0.0082, 0.0135, 0.0065, 0.0066, yaw_deg=14.0, roll_deg=-34.0, taper=0.70)
    add_knob(+0.0095, -0.0220, -0.0085, 0.0095, 0.0062, 0.0065, yaw_deg=-10.0, roll_deg=-36.0, taper=0.72)
    add_knob(-0.0095, +0.0215, -0.0082, 0.0135, 0.0065, 0.0066, yaw_deg=-14.0, roll_deg=+34.0, taper=0.70)
    add_knob(+0.0095, +0.0220, -0.0085, 0.0095, 0.0062, 0.0065, yaw_deg=+10.0, roll_deg=+36.0, taper=0.72)

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new("Proto_TireTreadCluster")
    bm.to_mesh(mesh)
    bm.free()
    common.set_smooth(mesh)
    obj = bpy.data.objects.new("Proto_TireTreadCluster", mesh)
    col_proto.objects.link(obj)
    common.assign_material(obj, mat_tire)
    common.add_bevel_and_weighted_normal(obj, width=0.00035, segments=1, angle_deg=35.0)
    obj.hide_viewport = True
    obj.hide_render = True
    return obj


def build_instanced_tread(name, center, tire_r, proto_tread, col):
    """Instance 60 tread clusters around tire circumference using Geometry Nodes."""
    r_base = tire_r - 0.0045  # 0.3605 m -> knob top (+0.0045m) lands at exact 0.3650m!
    n_clusters = 60
    cx, cy, cz = center
    pts, rots, scls = [], [], []
    for i in range(n_clusters):
        ang = 2.0 * math.pi * i / n_clusters
        # Radial out in XZ plane: (cos a, 0, sin a)
        rad = Vector((math.cos(ang), 0.0, math.sin(ang)))
        tang = Vector((-math.sin(ang), 0.0, math.cos(ang)))
        lat = Vector((0.0, 1.0, 0.0))
        # Build rotation matrix whose columns are (tang, lat, rad) -> local +X=tang, +Y=lat, +Z=rad
        mat3 = Matrix((
            (tang.x, lat.x, rad.x),
            (tang.y, lat.y, rad.y),
            (tang.z, lat.z, rad.z),
        ))
        eul = mat3.to_euler('XYZ')
        pts.append(Vector((cx, cy, cz)) + rad * r_base)
        rots.append((eul.x, eul.y, eul.z))
        scls.append((1.0, 1.0, 1.0))

    return common.build_gn_instancer(name, pts, rots, scls, proto_tread, col)


def create_spoke_and_nipple_prototypes(col_proto, mat_spoke, mat_nipple):
    proto_s = bpy.data.objects.get("Proto_Spoke")
    if proto_s is None:
        # Unit-length cylinder along +Z (0 -> 1) of radius 0.95mm (1.9mm spoke gauge)
        bm = bmesh.new()
        bmesh.ops.create_cone(
            bm, cap_ends=True, cap_tris=False, segments=8,
            radius1=0.0010, radius2=0.00095, depth=1.0,
            matrix=Matrix.Translation((0.0, 0.0, 0.5))
        )
        # Small J-bend brass head at Z=0
        bmesh.ops.create_icosphere(bm, subdivisions=1, radius=0.0018, matrix=Matrix.Translation((0.0, 0.0, 0.0)))
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        mesh = bpy.data.meshes.new("Proto_Spoke")
        bm.to_mesh(mesh)
        bm.free()
        common.set_smooth(mesh)
        proto_s = bpy.data.objects.new("Proto_Spoke", mesh)
        col_proto.objects.link(proto_s)
        common.assign_material(proto_s, mat_spoke)
        proto_s.hide_viewport = True
        proto_s.hide_render = True

    proto_n = bpy.data.objects.get("Proto_Nipple")
    if proto_n is None:
        # Realistic 12mm spoke nipple along +Z (0 -> 0.012m from rim bed inward)
        bm = bmesh.new()
        prof = [
            (0.0028, -0.0015),
            (0.0028, 0.0005),
            (0.0019, 0.0015),
            (0.0018, 0.0110),
            (0.0011, 0.0120),
        ]
        segs = 8
        rings = []
        for k in range(segs):
            a = 2.0 * math.pi * k / segs
            rings.append([bm.verts.new((r * math.cos(a), r * math.sin(a), z)) for r, z in prof])
        for k in range(segs):
            kn = (k + 1) % segs
            for i in range(len(prof) - 1):
                bm.faces.new((rings[k][i], rings[kn][i], rings[kn][i + 1], rings[k][i + 1]))
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        mesh = bpy.data.meshes.new("Proto_Nipple")
        bm.to_mesh(mesh)
        bm.free()
        common.set_smooth(mesh)
        proto_n = bpy.data.objects.new("Proto_Nipple", mesh)
        col_proto.objects.link(proto_n)
        common.assign_material(proto_n, mat_nipple)
        proto_n.hide_viewport = True
        proto_n.hide_render = True

    return proto_s, proto_n


def build_3x_spokes_gn(prefix, center, y_flange_pos, y_flange_neg, r_flange, proto_spoke, proto_nipple, col):
    """Build 32 true 3-Cross (3X) tangentially laced spokes + 32 silver nipples using Geometry Nodes instancing."""
    cx, cy, cz = center
    r_rim = 0.3040
    n_spokes = 32
    cross_angle = math.radians(76.0)  # True tangential 3X lacing off 57mm Shimano flange!

    s_pts, s_rots, s_scls = [], [], []
    n_pts, n_rots, n_scls = [], [], []

    for i in range(n_spokes):
        # Offset angles slightly so valve at exact -90 deg sits cleanly between two spokes!
        theta_rim = -math.pi * 0.5 + (i + 0.5) * (2.0 * math.pi / n_spokes)
        is_left = (i % 2 == 0)  # +Y flange vs -Y flange
        pair_idx = i // 2       # 0..15 per flange
        leading = (pair_idx % 2 == 0)
        sign_dir = 1.0 if leading else -1.0

        y_rim = +0.0018 if is_left else -0.0018
        y_flange_base = y_flange_pos if is_left else y_flange_neg
        # Heads-in / heads-out lateral stagger so 3X crossing spokes pass cleanly without colliding
        y_hub = y_flange_base + (0.0014 if leading else -0.0014) * (1.0 if is_left else -1.0)

        theta_hub = theta_rim + sign_dir * cross_angle

        p_hub = Vector((cx + r_flange * math.cos(theta_hub), cy + y_hub, cz + r_flange * math.sin(theta_hub)))
        p_rim = Vector((cx + r_rim * math.cos(theta_rim), cy + y_rim, cz + r_rim * math.sin(theta_rim)))

        vec = p_rim - p_hub
        length = vec.length
        eul_s = vec.normalized().to_track_quat('Z', 'Y').to_euler('XYZ')
        s_pts.append(p_hub)
        s_rots.append((eul_s.x, eul_s.y, eul_s.z))
        s_scls.append((1.0, 1.0, length))

        # Nipple points inward from rim bed toward hub along -vec
        eul_n = (-vec).normalized().to_track_quat('Z', 'Y').to_euler('XYZ')
        n_pts.append(p_rim)
        n_rots.append((eul_n.x, eul_n.y, eul_n.z))
        n_scls.append((1.0, 1.0, 1.0))

    obj_s = common.build_gn_instancer(f"{prefix}_Spokes_3X_GN", s_pts, s_rots, s_scls, proto_spoke, col)
    obj_n = common.build_gn_instancer(f"{prefix}_Nipples_GN", n_pts, n_rots, n_scls, proto_nipple, col)
    return obj_s, obj_n


def build_hub_and_qr(prefix, center, old_w, is_rear, y_fl_pos, y_fl_neg, r_flange, col,
                     mat_hub, mat_steel, mat_freehub, mat_black):
    """Build Shimano TX505 (front) or MT401 (rear) Centerlock hub + QR skewer."""
    cx, cy, cz = center
    half_old = old_w * 0.5
    r_shell = 0.0145
    r_axle = 0.0050
    r_cl = 0.0195  # Centerlock spline boss

    # Multi-step machined hub shell profile (r, y) from -half_old to +half_old
    profile = [
        (0.0025, -half_old - 0.004),
        (r_axle, -half_old - 0.004),
        (r_axle, -half_old),
        (0.0110, -half_old),
        (0.0110, -half_old + 0.006),
    ]
    if is_rear:
        # Micro Spline 12-speed freehub body zone (-0.0615 to -0.0235)
        profile.extend([
            (0.0168, -half_old + 0.008),
            (0.0168, y_fl_neg - 0.004),
            (r_shell, y_fl_neg - 0.003),
        ])
    else:
        profile.extend([
            (0.0135, y_fl_neg - 0.004),
        ])

    # Right (-Y) spoke flange
    profile.extend([
        (r_flange + 0.0025, y_fl_neg - 0.0020),
        (r_flange + 0.0025, y_fl_neg + 0.0020),
        (r_shell, y_fl_neg + 0.0035),
        # Tapered center barrel
        (r_shell - 0.0018, 0.5 * (y_fl_neg + y_fl_pos)),
        (r_shell, y_fl_pos - 0.0035),
        # Left (+Y) spoke flange
        (r_flange + 0.0025, y_fl_pos - 0.0020),
        (r_flange + 0.0025, y_fl_pos + 0.0020),
        (r_cl, y_fl_pos + 0.0035),
        # Centerlock mount shelf (+Y disc side)
        (r_cl, half_old - 0.010),
        (0.0125, half_old - 0.008),
        (0.0125, half_old),
        (r_axle, half_old),
        (r_axle, half_old + 0.004),
        (0.0025, half_old + 0.004),
    ])

    hub = common.create_lathe_mesh(f"{prefix}_Hub", profile, segs=48, axis='Y', center=center, closed=True, col=col, mat=mat_hub)
    common.add_bevel_and_weighted_normal(hub, width=0.0003, segments=2, angle_deg=35.0)

    # Quick-Release Skewer: Steel shaft + Knurled Acorn Nut (-Y) + Cam Lever (+Y)
    qr_rod = common.create_cylinder_between(
        f"{prefix}_QR_Rod",
        (cx, -half_old - 0.014, cz),
        (cx, +half_old + 0.014, cz),
        0.0025, 0.0025, segs=16, col=col, mat=mat_steel
    )
    # Acorn nut on -Y
    nut_prof = [
        (0.0025, -half_old - 0.004),
        (0.0095, -half_old - 0.004),
        (0.0095, -half_old - 0.014),
        (0.0075, -half_old - 0.019),
        (0.0001, -half_old - 0.021),
    ]
    common.create_lathe_mesh(f"{prefix}_QR_Nut", nut_prof, segs=24, axis='Y', center=center, closed=False, col=col, mat=mat_black)

    # Cam housing + curved ergonomic QR lever arm on +Y (disc side)
    cam_prof = [
        (0.0025, half_old + 0.004),
        (0.0105, half_old + 0.004),
        (0.0105, half_old + 0.016),
        (0.0075, half_old + 0.020),
        (0.0001, half_old + 0.021),
    ]
    common.create_lathe_mesh(f"{prefix}_QR_Cam", cam_prof, segs=24, axis='Y', center=center, closed=False, col=col, mat=mat_black)

    # Swept ergonomic QR lever blade neatly tucked outboard along front/rear fork/stay (zero fork leg clipping!)
    y_lev = half_old + 0.022 if not is_rear else half_old + 0.019
    lever_pts = common.catmull_rom([
        (cx, half_old + 0.015, cz),
        (cx - 0.008, y_lev + 0.004, cz + 0.016),
        (cx - 0.018, y_lev + 0.006, cz + 0.038),
        (cx - 0.024, y_lev + 0.005, cz + 0.054),
    ], 5)
    qr_lev = common.create_loft_mesh(
        f"{prefix}_QR_Lever", lever_pts,
        lambda u: (0.0024, 0.0048 * (0.75 + 0.35 * u)),
        segs=12, init_up=Vector((0, 1, 0)), col=col, mat=mat_black
    )
    return hub


def build_valve_6oclock(prefix, center, col, mat_steel, mat_black):
    """Slim Presta valve stem strictly at 6 o'clock pointing vertically +Z toward hub center."""
    cx, cy, cz = center
    z_rim = cz - 0.3035
    # Slim silver threaded Presta stem
    stem = common.create_cylinder_between(
        f"{prefix}_Valve_Stem",
        (cx, cy, z_rim - 0.002),
        (cx, cy, z_rim + 0.036),
        0.0024, 0.0022, segs=16, col=col, mat=mat_steel
    )
    # Locknut against rim bed
    nut = common.create_cylinder_between(
        f"{prefix}_Valve_Nut",
        (cx, cy, z_rim),
        (cx, cy, z_rim + 0.0040),
        0.0042, 0.0042, segs=12, col=col, mat=mat_steel
    )
    # Slim black Presta cap
    cap = common.create_cylinder_between(
        f"{prefix}_Valve_Cap",
        (cx, cy, z_rim + 0.033),
        (cx, cy, z_rim + 0.045),
        0.0030, 0.0027, segs=16, col=col, mat=mat_black
    )
    return stem


def build_rt10_rotor(prefix, center, rotor_y, dims, col, mat_rotor, mat_black, mat_steel):
    """Shimano RT10 160mm Centerlock disc rotor: scalloped ventilated stainless track + 5-arm black spider + Centerlock ring."""
    cx, _, cz = center
    r_out = dims["rotor_diameter"] * 0.5  # 0.080 m
    r_in = 0.0645                         # 15.5mm braking track width
    half_t = dims["rotor_thickness"] * 0.5  # 0.0009 m (1.8mm thick)

    # 1. Precision ventilated stainless braking ring with true through-slots (15 bays x 2 slot bands)
    bm = bmesh.new()
    n_bays = 15
    sub_per_bay = 8  # 120 angular divisions
    n_ang = n_bays * sub_per_bay
    # 5 radial rings: inner edge, slot-inner, slot-outer, outer edge (with subtle wave)
    r_levels = [r_in, r_in + 0.0042, r_in + 0.0082, r_in + 0.0115, r_out]

    # Create front (+half_t) and back (-half_t) vertex grids
    grid_f = []
    grid_b = []
    for ir, r_base in enumerate(r_levels):
        ring_f, ring_b = [], []
        for ia in range(n_ang):
            ang = 2.0 * math.pi * ia / n_ang
            r = r_base
            # Subtle scalloped Shimano wave on outermost radius
            if ir == len(r_levels) - 1:
                r += 0.0007 * math.sin(n_bays * ang)
            x = cx + r * math.cos(ang)
            z = cz + r * math.sin(ang)
            ring_f.append(bm.verts.new((x, rotor_y + half_t, z)))
            ring_b.append(bm.verts.new((x, rotor_y - half_t, z)))
        grid_f.append(ring_f)
        grid_b.append(ring_b)

    # Determine which radial/angular cells are solid vs ventilation slots
    solid = [[True] * n_ang for _ in range(len(r_levels) - 1)]
    for ia in range(n_ang):
        local = ia % sub_per_bay
        # Inner ventilation oblong slots (band 1)
        if local in (1, 2):
            solid[1][ia] = False
        # Outer staggered ventilation oblong slots (band 2)
        if local in (4, 5):
            solid[2][ia] = False

    # Build faces + side walls around every solid cell edge bordering empty/boundary
    for ir in range(len(r_levels) - 1):
        for ia in range(n_ang):
            if not solid[ir][ia]:
                continue
            ian = (ia + 1) % n_ang
            # +Y face and -Y face
            bm.faces.new((grid_f[ir][ia], grid_f[ir + 1][ia], grid_f[ir + 1][ian], grid_f[ir][ian]))
            bm.faces.new((grid_b[ir][ia], grid_b[ir][ian], grid_b[ir + 1][ian], grid_b[ir + 1][ia]))

            # Inner radial boundary wall
            if ir == 0 or not solid[ir - 1][ia]:
                bm.faces.new((grid_b[ir][ia], grid_f[ir][ia], grid_f[ir][ian], grid_b[ir][ian]))
            # Outer radial boundary wall
            if ir == len(r_levels) - 2 or not solid[ir + 1][ia]:
                bm.faces.new((grid_f[ir + 1][ia], grid_b[ir + 1][ia], grid_b[ir + 1][ian], grid_f[ir + 1][ian]))
            # Left angular wall
            iap = (ia - 1) % n_ang
            if not solid[ir][iap]:
                bm.faces.new((grid_b[ir][ia], grid_b[ir + 1][ia], grid_f[ir + 1][ia], grid_f[ir][ia]))
            # Right angular wall
            if not solid[ir][ian]:
                bm.faces.new((grid_f[ir][ian], grid_f[ir + 1][ian], grid_b[ir + 1][ian], grid_b[ir][ian]))

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(f"{prefix}_Rotor_Track")
    bm.to_mesh(mesh)
    bm.free()
    common.set_smooth(mesh)
    obj_track = bpy.data.objects.new(f"{prefix}_Rotor_Track", mesh)
    col.objects.link(obj_track)
    common.assign_material(obj_track, mat_rotor)
    common.add_bevel_and_weighted_normal(obj_track, width=0.0002, segments=1, angle_deg=35.0)

    # 2. Five-Arm Flat Stamped Stainless Shimano RT10 Spider Arms (1.8mm thin brushed steel!) + Black Centerlock Ring
    n_arms = 5
    for a_idx in range(n_arms):
        ang0 = 2.0 * math.pi * a_idx / n_arms
        ang1 = ang0 + math.radians(26.0)  # Authentic Shimano RT10 swept braking-load stamped spider arm
        bm_arm = bmesh.new()
        n_seg_arm = 7
        left_f, left_b, right_f, right_b = [], [], [], []
        for s_i in range(n_seg_arm + 1):
            t = s_i / float(n_seg_arm)
            r_cur = 0.022 + t * (0.067 - 0.022)
            ang_cur = ang0 + t * (ang1 - ang0) + 0.06 * math.sin(t * math.pi)
            hw = 0.0052 * (1.18 - 0.36 * t)  # Wide flat stamped steel blade (10mm -> 6.5mm)
            ca, sa = math.cos(ang_cur), math.sin(ang_cur)
            tx, tz = -sa, ca  # Tangential perpendicular in XZ plane
            px, pz = cx + r_cur * ca, cz + r_cur * sa
            left_f.append(bm_arm.verts.new((px - hw * tx, rotor_y + half_t, pz - hw * tz)))
            left_b.append(bm_arm.verts.new((px - hw * tx, rotor_y - half_t, pz - hw * tz)))
            right_f.append(bm_arm.verts.new((px + hw * tx, rotor_y + half_t, pz + hw * tz)))
            right_b.append(bm_arm.verts.new((px + hw * tx, rotor_y - half_t, pz + hw * tz)))
        for s_i in range(n_seg_arm):
            bm_arm.faces.new((left_f[s_i], right_f[s_i], right_f[s_i + 1], left_f[s_i + 1]))
            bm_arm.faces.new((right_b[s_i], left_b[s_i], left_b[s_i + 1], right_b[s_i + 1]))
            bm_arm.faces.new((left_b[s_i], left_f[s_i], left_f[s_i + 1], left_b[s_i + 1]))
            bm_arm.faces.new((right_f[s_i], right_b[s_i], right_b[s_i + 1], right_f[s_i + 1]))
        bm_arm.faces.new((left_b[0], right_b[0], right_f[0], left_f[0]))
        bm_arm.faces.new((left_f[-1], right_f[-1], right_b[-1], left_b[-1]))
        bmesh.ops.recalc_face_normals(bm_arm, faces=bm_arm.faces)
        me_arm = bpy.data.meshes.new(f"{prefix}_Rotor_Arm_{a_idx}")
        bm_arm.to_mesh(me_arm)
        bm_arm.free()
        common.set_smooth(me_arm)
        o_arm = bpy.data.objects.new(me_arm.name, me_arm)
        col.objects.link(o_arm)
        common.assign_material(o_arm, mat_rotor)
        common.add_bevel_and_weighted_normal(o_arm, width=0.0002, segments=1, angle_deg=35.0)

        # Stainless rivet joining spider arm to braking track
        p2x = cx + 0.066 * math.cos(ang1)
        p2z = cz + 0.066 * math.sin(ang1)
        common.create_cylinder_between(
            f"{prefix}_Rotor_Rivet_{a_idx}",
            (p2x, rotor_y - 0.0018, p2z),
            (p2x, rotor_y + 0.0018, p2z),
            0.0034, 0.0034, segs=16, col=col, mat=mat_steel
        )

    # Center spider hub ring + serrated black Centerlock lockring
    cl_prof = [
        (0.0185, rotor_y - 0.0030),
        (0.0285, rotor_y - 0.0030),
        (0.0285, rotor_y + 0.0025),
        (0.0225, rotor_y + 0.0030),
        (0.0225, rotor_y + 0.0068),
        (0.0155, rotor_y + 0.0068),
        (0.0155, rotor_y + 0.0035),
        (0.0185, rotor_y + 0.0035),
    ]
    cl_ring = common.create_lathe_mesh(
        f"{prefix}_Centerlock_Ring", cl_prof, segs=36, axis='Y',
        center=(cx, 0.0, cz), closed=True, col=col, mat=mat_black
    )
    common.add_bevel_and_weighted_normal(cl_ring, width=0.0003, segments=1, angle_deg=35.0)
    return obj_track


def run():
    common.open_checkpoint(1)
    scene = bpy.context.scene
    geo = common.load_geo()
    anchors = geo["anchors_world_m"]
    dims = geo["y_axis_widths_and_diameters_m"]

    tire_r = float(scene["tire_outer_radius"])
    front_rotor_y = float(scene["front_rotor_y"])
    rear_rotor_y = float(scene["rear_rotor_y"])

    col_proto = common.ensure_collection("00_Prototypes")
    col_wheels = common.ensure_collection("02_Wheelset")
    col_front = common.ensure_collection("Wheel_Front", parent=col_wheels)
    col_rear = common.ensure_collection("Wheel_Rear", parent=col_wheels)

    # Synced viewport + Cycles materials (upgraded further in Stage 6 with full PBR/decals)
    mat_rim = common.get_or_create_material("Mat_BlackAnodized", (0.045, 0.048, 0.052, 1.0), metallic=0.82, roughness=0.28)
    mat_tire = common.get_or_create_material("Mat_TireRubber", (0.042, 0.044, 0.046, 1.0), metallic=0.0, roughness=0.76)
    mat_spoke = common.get_or_create_material("Mat_SpokeBlack", (0.010, 0.011, 0.013, 1.0), metallic=0.38, roughness=0.42)
    mat_nipple = common.get_or_create_material("Mat_StainlessSteel", (0.78, 0.80, 0.82, 1.0), metallic=0.96, roughness=0.18)
    mat_rotor = common.get_or_create_material("Mat_BrushedRotor", (0.74, 0.76, 0.79, 1.0), metallic=0.95, roughness=0.22)
    mat_freehub = common.get_or_create_material("Mat_FreehubAlloy", (0.35, 0.36, 0.38, 1.0), metallic=0.88, roughness=0.32)

    proto_tread = create_tread_cluster_prototype(col_proto, mat_tire)
    proto_spoke, proto_nipple = create_spoke_and_nipple_prototypes(col_proto, mat_spoke, mat_nipple)

    # --- Build Front Wheel (29", 100mm OLD, 160mm RT10 Rotor at +0.0347m) ---
    fa = tuple(anchors["front_axle"])
    build_rim("Front_Rim", fa, dims, col_front, mat_rim)
    build_tire_carcass("Front_Tire_Carcass", fa, dims, tire_r, col_front, mat_tire)
    build_instanced_tread("Front_Tire_Tread_GN", fa, tire_r, proto_tread, col_front)
    build_3x_spokes_gn("Front", fa, +0.023, -0.031, 0.0285, proto_spoke, proto_nipple, col_front)
    build_hub_and_qr("Front", fa, dims["front_hub_old"], False, +0.023, -0.031, 0.0285,
                     col_front, mat_rim, mat_nipple, mat_freehub, mat_rim)
    build_valve_6oclock("Front", fa, col_front, mat_nipple, mat_rim)
    build_rt10_rotor("Front", fa, front_rotor_y, dims, col_front, mat_rotor, mat_rim, mat_nipple)

    # --- Build Rear Wheel (29", 135mm OLD, 160mm RT10 Rotor at +0.0522m) ---
    ra = tuple(anchors["rear_axle"])
    build_rim("Rear_Rim", ra, dims, col_rear, mat_rim)
    build_tire_carcass("Rear_Tire_Carcass", ra, dims, tire_r, col_rear, mat_tire)
    build_instanced_tread("Rear_Tire_Tread_GN", ra, tire_r, proto_tread, col_rear)
    build_3x_spokes_gn("Rear", ra, +0.033, -0.019, 0.0295, proto_spoke, proto_nipple, col_rear)
    build_hub_and_qr("Rear", ra, dims["rear_hub_old"], True, +0.033, -0.019, 0.0295,
                     col_rear, mat_rim, mat_nipple, mat_freehub, mat_rim)
    build_valve_6oclock("Rear", ra, col_rear, mat_nipple, mat_rim)
    build_rt10_rotor("Rear", ra, rear_rotor_y, dims, col_rear, mat_rotor, mat_rim, mat_nipple)

    # Verify tire ground contact Z=0
    bpy.context.view_layer.update()
    deps = bpy.context.evaluated_depsgraph_get()
    min_z = 999.0
    for obj_name in ("Front_Tire_Tread_GN", "Rear_Tire_Tread_GN"):
        eo = bpy.data.objects[obj_name].evaluated_get(deps)
        for inst in deps.object_instances:
            if inst.parent and inst.parent.original.name == obj_name:
                me = inst.object.data
                mat_w = inst.matrix_world
                for v in me.vertices:
                    wz = (mat_w @ v.co).z
                    if wz < min_z:
                        min_z = wz
    print(f"[STAGE 2] Wheelset complete (32x 3X spokes + 60x tread clusters GN-instanced per wheel). Lowest tire tread Z={min_z*1000:.2f} mm")
    common.save_checkpoint(2)


if __name__ == "__main__":
    run()
