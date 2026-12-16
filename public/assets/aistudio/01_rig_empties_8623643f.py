import os
import sys
import math
import bpy
from mathutils import Vector

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
if SCRIPT_DIR not in sys.path:
    sys.path.insert(0, SCRIPT_DIR)

import common


def run():
    # Clean factory startup scene
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.unit_settings.system = 'METRIC'
    scene.unit_settings.scale_length = 1.0
    scene.unit_settings.length_unit = 'METERS'

    geo = common.load_geo()
    anchors = geo["anchors_world_m"]
    dims = geo["y_axis_widths_and_diameters_m"]
    gmm = geo["geometry_mm_deg"]

    col_rig = common.ensure_collection("01_Rig_Anchors")

    # Root Bike Empty at world origin
    bike_root = bpy.data.objects.new("Merida_BigNine80_Root", None)
    bike_root.empty_display_type = 'PLAIN_AXES'
    bike_root.empty_display_size = 0.25
    bike_root.location = (0.0, 0.0, 0.0)
    col_rig.objects.link(bike_root)

    # Create all named anchors directly from geo_m_size.json
    for key, coords in anchors.items():
        emp = bpy.data.objects.new(f"Anchor_{key}", None)
        emp.empty_display_type = 'ARROWS' if 'axle' in key or 'bb' in key else 'PLAIN_AXES'
        emp.empty_display_size = 0.06
        emp.location = tuple(coords)
        emp.parent = bike_root
        col_rig.objects.link(emp)

    # Store derived engineering constants in scene custom properties for downstream stages
    ra = Vector(anchors["rear_axle"])
    fa = Vector(anchors["front_axle"])
    bb = Vector(anchors["bb_center"])
    st_top = Vector(anchors["seat_tube_top"])
    ht_top = Vector(anchors["head_tube_top"])
    ht_bot = Vector(anchors["head_tube_bottom"])
    fc = Vector(anchors["fork_crown"])

    tire_r = (gmm["tire_outer_diameter_mm"] * 0.001) * 0.5  # 0.365 m
    wheelbase = gmm["wheelbase_mm"] * 0.001                # 1.090 m

    # Exact Centerlock rotor Y-planes (standard 15.3 mm inboard of left (+Y) dropout)
    front_rotor_y = dims["front_hub_old"] * 0.5 - 0.0153   # +0.0347 m
    rear_rotor_y = dims["rear_hub_old"] * 0.5 - 0.0153     # +0.0522 m

    scene["front_rotor_y"] = front_rotor_y
    scene["rear_rotor_y"] = rear_rotor_y
    scene["tire_outer_radius"] = tire_r
    scene["wheelbase"] = wheelbase

    # Additional derived anchor empties (dropouts & rotor planes)
    derived = {
        "front_dropout_L_disc": (fa.x, +dims["front_hub_old"] * 0.5, fa.z),
        "front_dropout_R_nd":   (fa.x, -dims["front_hub_old"] * 0.5, fa.z),
        "rear_dropout_L_disc":  (ra.x, +dims["rear_hub_old"] * 0.5, ra.z),
        "rear_dropout_R_drive": (ra.x, -dims["rear_hub_old"] * 0.5, ra.z),
        "front_rotor_plane":    (fa.x, front_rotor_y, fa.z),
        "rear_rotor_plane":     (ra.x, rear_rotor_y, ra.z),
        "chainline_bb":         (bb.x, dims["chainline_y_offset"], bb.z),
    }
    for key, coords in derived.items():
        emp = bpy.data.objects.new(f"Anchor_{key}", None)
        emp.empty_display_type = 'SPHERE'
        emp.empty_display_size = 0.015
        emp.location = coords
        emp.parent = bike_root
        col_rig.objects.link(emp)

    # Align official orthographic side reference image (refs/side_view.png, 1000x589)
    # Real bike outer X span: [rear_axle.x - tire_r, front_axle.x + tire_r] = [-0.8009, +1.0191] -> width = 1.8200 m
    x_min = ra.x - tire_r
    x_max = fa.x + tire_r
    total_w = x_max - x_min  # 1.8200 m
    img = bpy.data.images.load(common.REF_IMAGE_PATH, check_existing=True)
    aspect = img.size[1] / float(img.size[0])  # 589 / 1000 = 0.589
    total_h = total_w * aspect  # 1.07198 m
    x_mid = 0.5 * (x_min + x_max)  # +0.1091 m
    z_mid = 0.5 * total_h          # +0.5360 m

    ref_emp = bpy.data.objects.new("Ref_SideView", None)
    ref_emp.empty_display_type = 'IMAGE'
    ref_emp.data = img
    ref_emp.empty_display_size = total_w
    ref_emp.empty_image_offset = (-0.5, -0.5)
    ref_emp.use_empty_image_alpha = True
    ref_emp.color = (1.0, 1.0, 1.0, 0.45)
    ref_emp.location = (x_mid, 0.35, z_mid)
    ref_emp.rotation_euler = (math.radians(90.0), 0.0, 0.0)
    ref_emp.hide_render = True
    col_rig.objects.link(ref_emp)

    # Orthographic side check camera looking from -Y (drive side) toward +Y
    cam_data = bpy.data.cameras.new("Cam_SideCheck")
    cam_data.type = 'ORTHO'
    cam_data.ortho_scale = total_w
    cam_data.clip_start = 0.05
    cam_data.clip_end = 25.0
    cam = bpy.data.objects.new("Cam_SideCheck", cam_data)
    cam.location = (x_mid, -4.5, z_mid)
    cam.rotation_euler = (math.radians(90.0), 0.0, 0.0)
    col_rig.objects.link(cam)
    scene.camera = cam

    # Verification summary
    wb_calc = (fa - ra).length
    ht_len = (ht_top - ht_bot).length
    st_len = (st_top - bb).length
    atc = (fa - fc).length
    print(f"[STAGE 1] Anchors verified: WB={wb_calc*1000:.1f}mm (spec {gmm['wheelbase_mm']}mm), "
          f"HT={ht_len*1000:.1f}mm (spec {gmm['head_tube_length_mm']}mm), "
          f"ST={st_len*1000:.1f}mm (spec {gmm['seat_tube_length_mm']}mm), "
          f"ATC={atc*1000:.1f}mm (spec {gmm['fork_axle_to_crown_mm']}mm)")
    print(f"[STAGE 1] Ref_SideView aligned at ({x_mid:.4f}, 0.35, {z_mid:.4f}), span={total_w:.4f}x{total_h:.4f}m")

    common.save_checkpoint(1)


if __name__ == "__main__":
    run()
