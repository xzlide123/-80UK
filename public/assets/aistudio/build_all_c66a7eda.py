import os
import subprocess
import sys
import time

ROOT_DIR = r"D:\Merida_BigNine80"
SCRIPT_DIR = os.path.join(ROOT_DIR, "scripts")
BLENDER_EXE = r"D:\blender\blender.exe"

STAGES = [
    ("Stage 1: Rig Empties & Side Ref",      "01_rig_empties.py"),
    ("Stage 2: 29er Wheelset & Tires",       "02_wheelset.py"),
    ("Stage 3: TFS III Frame & Judy Fork",   "03_frame_fork.py"),
    ("Stage 4: Cockpit, Saddle & MT200",     "04_cockpit_brakes.py"),
    ("Stage 5: Deore 1x12 & Cables",         "05_drivetrain_cables.py"),
    ("Stage 6: Shaders, Decals & Renders",   "06_materials_render.py"),
]


def main():
    t0 = time.time()
    print("=" * 68)
    print("2021 MERIDA BIG.NINE 80 (M) - Full Procedural Pipeline (build_all.py)")
    print("=" * 68)
    for label, fname in STAGES:
        script_path = os.path.join(SCRIPT_DIR, fname)
        st = time.time()
        print(f"\n>>> Running {label} ({fname}) ...")
        cmd = [BLENDER_EXE, "--background", "--python", script_path]
        res = subprocess.run(cmd, capture_output=True, text=True)
        for line in res.stdout.splitlines():
            if any(tag in line for tag in ("[STAGE", "[CHECKPOINT]", "[RENDER]", "[DECAL]", "[PACK]", "Error", "Traceback")):
                print("  ", line)
        if res.returncode != 0:
            print(f"!!! FAILED {fname} (exit {res.returncode})")
            print(res.stderr[-2000:])
            sys.exit(res.returncode)
        print(f"<<< Completed {label} in {time.time() - st:.1f}s")
    print(f"\nALL 6 STAGES COMPLETED SUCCESSFULLY in {time.time() - t0:.1f}s!")


if __name__ == "__main__":
    main()
